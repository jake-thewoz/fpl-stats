"""Player-xP-v2 analyzer Lambda — shadow-mode writer.

Per-player xP for the upcoming gameweek, computed via the per-component
v2 model from the layer (``xp_v2.py`` + ``xp_v2_features.py``). Writes
to a **separate DDB partition** (``pk=analytics#player_xp_v2``) alongside
the existing v1 analyzer, which keeps writing ``pk=analytics#player_xp``
unchanged. No live consumer reads the v2 partition yet — this is shadow
mode for sanity-checking before Phase 6 promotes the read path.

Pipeline
--------
1. Match-window guard: defer when a match is live (mirrors v1).
2. Read ``fpl#bootstrap``, ``fpl#fixtures``, and **scan**
   ``fpl#player_history#*`` (the per-fixture rows landed by Phase 0).
3. Find the upcoming gameweek (``upcoming_gameweek`` from ``xp_compute``).
4. Group history rows by player and team for O(1) feature lookups.
5. Per team: compute team_xgc once via Phase 2's ``compute_team_xgc_at_gw``,
   and rate every club's attack and defence (``team_ratings``).
6. Per player: compute per-90 rates (Phase 2), build fixture contexts
   from this GW's fixtures (club ratings, plus FPL difficulty for saves,
   bonus and defensive contributions), call
   ``xp_v2.xp_for_gameweek``, write a row to DDB.

Output row
----------
    pk:              "analytics#player_xp_v2"
    sk:              "<player_id>"
    schema_version:  1
    model_version:   "v2.0"
    computed_at:     ISO 8601
    player_id, web_name, team_id, position_id, gameweek
    xp:              total predicted points (Decimal)
    components:      per-component breakdown, plus ``rates`` and
                     ``fixtures`` sub-maps for explainability.

The club ratings themselves go to ``analytics#club_ratings``, which the
fixture colours and the fixture detail are drawn from
(``fixture_outlook``).

Skipped players (blank GW for their team) are NOT written — same
convention as v1. A reader missing a row knows "no fixture this GW";
a row with xp=0 would mean "predicted to score nothing", a different
signal.

Schedule
--------
Daily at 04:30 UTC, and again at 16:00 UTC so injury flags FPL updates
after Friday press conferences reach evening deadlines (#260). The
match-window guard skips a run while a match is live; the next scheduled
run picks up the work.
"""
from __future__ import annotations

import logging
import os
from collections import defaultdict
from decimal import Decimal
from typing import Any

import boto3
from boto3.dynamodb.conditions import Attr

from compute import (
    LeagueRatings,
    build_fixture_context,
    opponent_team_id,
    player_difficulty,
    rate_league,
)
from fixture_outlook import club_codes, write_club_ratings
from ddb_prune import prune_partition, sort_keys_in_partition
from match_window import get_match_window
from team_ratings import load_past_results
from schemas import SCHEMA_VERSION, Bootstrap, Fixture, PlayerHistoryRow, utc_now
from minutes_drift import minutes_drift
from xp_compute import (
    fixtures_in_gw_for_team,
    has_availability_flag,
    is_expected_back,
    minutes_probability_with_selection,
    upcoming_gameweek_ids,
)
from xp_v2 import (
    XpV2Components,
    load_default_coefficients,
    xp_for_horizon,
)
from xp_v2_features import (
    FeatureWindow,
    compute_rates_at_gw,
    compute_team_xgc_at_gw,
    play_rate_at_gw,
    load_default_priors,
    merge_team_xgc,
)

log = logging.getLogger()
log.setLevel(logging.INFO)


# Bumped manually whenever the bundled coefficients JSON or the
# math in xp_v2 changes meaningfully — surfaced on every stored row
# so consumers can correlate predictions with the model that produced
# them. After Phase 3 fits a new coefficient set, that PR should bump
# this string (e.g. "v2.0-fit-2026-04-28").
MODEL_VERSION = "v2.4-club-ratings"
PLAYER_XP_PK = "analytics#player_xp_v2"

# Number of upcoming GWs to pre-compute horizon predictions for. Mirrors
# analyze_transfer_suggestions.MAX_HORIZON — that endpoint clamps user
# requests to this same ceiling and reads the per-GW values written here.
MAX_HORIZON = 5


def _to_ddb_number(value: float) -> Decimal:
    """DDB resource API rejects raw floats — round + cast to Decimal.
    4 decimal places matches the v1 analyzer's precision."""
    return Decimal(str(round(value, 4)))


def _read_bootstrap(table: Any) -> Bootstrap:
    item = table.get_item(
        Key={"pk": "fpl#bootstrap", "sk": "latest"}
    ).get("Item")
    if not item:
        raise RuntimeError("fpl#bootstrap / latest missing — has ingest run?")
    return Bootstrap.model_validate(item["data"])


def _read_fixtures(table: Any) -> list[Fixture]:
    item = table.get_item(
        Key={"pk": "fpl#fixtures", "sk": "latest"}
    ).get("Item")
    if not item:
        raise RuntimeError("fpl#fixtures / latest missing — has ingest run?")
    return [Fixture.model_validate(f) for f in item["data"]]


def _scan_player_history(table: Any) -> list[PlayerHistoryRow]:
    """Scan ``fpl#player_history#*`` rows and parse the ``data`` slice.

    Skips ``season_summary#*`` rows — those are per-season aggregates,
    not per-fixture, and v2 features only consume the per-fixture rows.
    Pagination via LastEvaluatedKey covers tables larger than one page.

    A daily Scan over ~50k items is well within free-tier RCUs and runs
    in under a second; we'd revisit this if the cache table grew
    materially (~10x), at which point per-player Query would win.
    """
    rows: list[PlayerHistoryRow] = []
    kwargs: dict[str, Any] = {
        "FilterExpression": (
            Attr("pk").begins_with("fpl#player_history#")
            & Attr("sk").begins_with("gw#")
        ),
    }
    while True:
        response = table.scan(**kwargs)
        for item in response.get("Items", []):
            try:
                rows.append(PlayerHistoryRow.model_validate(item["data"]))
            except Exception:
                # One bad row shouldn't kill the run — log and skip,
                # mirroring the conservative choice in
                # analyze_player_xp's malformed-row handling.
                log.warning("Skipping malformed player_history row: pk=%s sk=%s",
                            item.get("pk"), item.get("sk"))
        if "LastEvaluatedKey" not in response:
            break
        kwargs["ExclusiveStartKey"] = response["LastEvaluatedKey"]
    return rows


def _components_to_ddb(
    comp: Any,
    rates: Any,
    fixture_map: list[dict],
    *,
    play_rate: float,
) -> dict:
    """Translate XpV2Components + the per-90 rates + per-fixture meta
    into a DDB-friendly nested map. Floats → Decimal everywhere.

    ``play_rate`` is the recency-weighted selection rate folded into
    ``minutes_prob`` — surfaced separately so debug consumers can tell
    "low xP because injured (cop=0)" from "low xP because never picked".
    """
    return {
        "minutes_prob": _to_ddb_number(comp.minutes_prob),
        "play_rate": _to_ddb_number(play_rate),
        "p60": _to_ddb_number(comp.p60),
        "appearance_xp": _to_ddb_number(comp.appearance_xp),
        "goals_xp": _to_ddb_number(comp.goals_xp),
        "assists_xp": _to_ddb_number(comp.assists_xp),
        "cs_xp": _to_ddb_number(comp.cs_xp),
        "concede_xp": _to_ddb_number(comp.concede_xp),
        "saves_xp": _to_ddb_number(comp.saves_xp),
        "bonus_xp": _to_ddb_number(comp.bonus_xp),
        "defcon_xp": _to_ddb_number(comp.defcon_xp),
        "discipline_xp": _to_ddb_number(comp.discipline_xp),
        "rates": {
            "npxg_p90": _to_ddb_number(rates.npxg_p90),
            "xa_p90": _to_ddb_number(rates.xa_p90),
            "team_xgc_p90": _to_ddb_number(rates.team_xgc_p90),
            "saves_p90": _to_ddb_number(rates.saves_p90),
            "bonus_p90": _to_ddb_number(rates.bonus_p90),
            "defcon_per_match_rate": _to_ddb_number(rates.defcon_per_match_rate),
            "yc_p90": _to_ddb_number(rates.yc_p90),
            "rc_p90": _to_ddb_number(rates.rc_p90),
            "historical_p60": _to_ddb_number(rates.historical_p60),
        },
        "fixtures": fixture_map,
    }


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    table_name = os.environ["CACHE_TABLE_NAME"]
    table = boto3.resource("dynamodb").Table(table_name)

    now = utc_now()
    window = get_match_window(table, now)
    if window.is_live:
        log.info("Match live, skipping player-xp-v2 analysis this tick")
        return {"ok": True, "skipped": "match_live"}

    bootstrap = _read_bootstrap(table)
    fixtures = _read_fixtures(table)

    horizon_gw_ids = upcoming_gameweek_ids(bootstrap.gameweeks, MAX_HORIZON, now)
    if not horizon_gw_ids:
        log.info("No upcoming gameweek — season over, nothing to analyze")
        return {"ok": True, "skipped": "no_upcoming_gameweek"}

    # Season-cumulative play-rate denominator. Counted once per run and
    # reused per player below to dampen ``minutes_probability`` for
    # fringe / never-picked players (closes the "available but never
    # plays" gap that FPL's status fields don't expose).
    gws_completed = sum(1 for gw_obj in bootstrap.gameweeks if gw_obj.finished)
    # The "single GW" fields on the stored row (xp / components / gameweek)
    # describe the immediate-next GW — what the players-list xP column
    # surfaces. The horizon adds GW+1..GW+(MAX_HORIZON-1) so transfer
    # suggestions can sum any user-requested horizon (1..MAX_HORIZON)
    # without re-running the per-90 features pipeline.
    gw = horizon_gw_ids[0]

    history_rows = _scan_player_history(table)
    if not history_rows:
        # v2 is downstream of ingest_player_history. If its output is
        # missing, every prediction would collapse to position priors —
        # technically not zero, but a misleading signal. Fail loud so
        # the dependency break gets noticed.
        raise RuntimeError(
            "fpl#player_history#* rows missing — has ingest_player_history run?"
        )

    coefs = load_default_coefficients()
    priors = load_default_priors()
    feature_window = FeatureWindow()

    # Group history rows for O(1) per-player and per-team lookups.
    # (Used inside the per-player loop, where a quadratic scan would
    # be 700 × 21k = unacceptable.)
    rows_by_player: dict[int, list[PlayerHistoryRow]] = defaultdict(list)
    rows_by_team: dict[int, list[PlayerHistoryRow]] = defaultdict(list)
    player_team = {p.id: p.team for p in bootstrap.players}
    for row in history_rows:
        rows_by_player[row.element].append(row)
        team_id = player_team.get(row.element)
        if team_id is not None:
            rows_by_team[team_id].append(row)

    # Once per team, not once per player. Every team is needed up front:
    # the club ratings are scaled by the league's mean.
    team_xgc_by_team = {
        team.id: compute_team_xgc_at_gw(
            team_history_rows=rows_by_team[team.id],
            as_of_gw=gw,
            priors=priors,
            window=feature_window,
        )
        for team in bootstrap.teams
    }
    league = LeagueRatings(
        ratings=rate_league(
            teams=bootstrap.teams, fixtures=fixtures, history_rows=history_rows,
            past_results=load_past_results(), today=now.date(),
        ),
        code_by_team_id=club_codes(bootstrap.teams),
        team_xgc_by_team_id=team_xgc_by_team,
    )

    computed_at = now.isoformat()
    write_club_ratings(table, league.ratings, computed_at)
    written = 0
    skipped_blank = 0
    stored_sort_keys = sort_keys_in_partition(table, PLAYER_XP_PK)
    written_sort_keys: set[str] = set()

    with table.batch_writer() as batch:
        for player in bootstrap.players:
            # Skip players whose team blanks the immediate-next GW. Same
            # rationale as Phase 5: a missing row means "no fixture this
            # GW", whereas xp=0 would mean "predicted to score nothing".
            # Players who blank GW+0 but play GW+1..GW+4 don't appear in
            # transfer suggestions; that edge case is acceptable for the
            # opt-out version of v2 and a Phase 7.x refinement if needed.
            upcoming_team_fixtures = fixtures_in_gw_for_team(
                fixtures, player.team, gw,
            )
            if not upcoming_team_fixtures:
                skipped_blank += 1
                continue

            team_xgc = team_xgc_by_team[player.team]

            rates = compute_rates_at_gw(
                history=rows_by_player[player.id],
                position=player.element_type,
                as_of_gw=gw,
                priors=priors,
                window=feature_window,
            )
            rates = merge_team_xgc(rates, team_xgc)

            # Build fixture contexts for every GW in the horizon. Blank
            # GWs naturally fall out as empty lists; xp_for_horizon's
            # internal xp_for_gameweek then returns zero components for
            # those, which is the right per-GW signal to store.
            fixtures_by_gw: dict[int, list] = {}
            for h_gw in horizon_gw_ids:
                team_fixtures = fixtures_in_gw_for_team(
                    fixtures, player.team, h_gw,
                )
                fixtures_by_gw[h_gw] = [
                    build_fixture_context(fx, player.team, league)
                    for fx in team_fixtures
                ]

            play_rate = play_rate_at_gw(
                history=rows_by_player[player.id],
                season_minutes=player.minutes or 0,
                as_of_gw=gw,
                gws_completed=gws_completed,
                window=feature_window,
            )
            mins_prob = minutes_probability_with_selection(player, play_rate)
            # What later gameweeks recover toward. For a regular on his way
            # back that isn't his play rate, which the absence dragged down.
            recovered_rate = play_rate
            if is_expected_back(player.chance_of_playing_next_round):
                recovered_rate = play_rate_at_gw(
                    history=rows_by_player[player.id],
                    season_minutes=player.minutes or 0,
                    as_of_gw=gw,
                    gws_completed=gws_completed,
                    window=feature_window,
                    is_returning=True,
                )

            horizon_components: dict[int, XpV2Components] = xp_for_horizon(
                position=player.element_type,
                rates=rates,
                fixtures_by_gw=fixtures_by_gw,
                base_minutes_prob=mins_prob,
                recovered_minutes_prob=recovered_rate,
                coefs=coefs,
            )

            single_gw_components = horizon_components[gw]
            fixture_meta = [
                {
                    "opponent_team_id": opponent_team_id(fx, player.team),
                    "home": fx.team_h == player.team,
                    "fpl_difficulty": player_difficulty(fx, player.team),
                }
                for fx in upcoming_team_fixtures
            ]
            horizon_xp_by_gw = {
                str(h_gw): _to_ddb_number(comp.total)
                for h_gw, comp in horizon_components.items()
            }
            # For ranking chip weeks only (#308): later weeks drift with
            # the play rate. A flagged player's xP already recovers
            # toward his play rate, so his series is left as it is.
            flagged = has_availability_flag(player.status, player.chance_of_playing_next_round)
            chip_xp_by_gw = {
                str(h_gw): _to_ddb_number(
                    comp.total if flagged
                    else comp.total * minutes_drift(play_rate, offset)
                )
                for offset, (h_gw, comp) in enumerate(sorted(horizon_components.items()))
            }

            batch.put_item(Item={
                "pk": PLAYER_XP_PK,
                "sk": str(player.id),
                "schema_version": SCHEMA_VERSION,
                "model_version": MODEL_VERSION,
                "computed_at": computed_at,
                "player_id": player.id,
                "web_name": player.web_name,
                "team_id": player.team,
                "position_id": player.element_type,
                "gameweek": gw,
                "xp": _to_ddb_number(single_gw_components.total),
                "components": _components_to_ddb(
                    single_gw_components, rates, fixture_meta,
                    play_rate=play_rate,
                ),
                # Horizon view — keyed by GW id (string, DDB Map keys are
                # strings). Consumers (analyze_transfer_suggestions) sum
                # whatever subset of GWs the user's horizon parameter
                # selects. ``horizon_gw_ids`` is repeated as a top-level
                # list so the read path doesn't have to coerce sorted
                # int keys back from the map.
                "horizon_gw_ids": list(horizon_gw_ids),
                "horizon_xp_by_gw": horizon_xp_by_gw,
                "horizon_chip_xp_by_gw": chip_xp_by_gw,
            })
            written += 1
            written_sort_keys.add(str(player.id))

        # Deletes rows for departed or renumbered players, and also for
        # players whose team blanks this GW: a missing row is how readers
        # learn "no fixture", so last week's row must not linger.
        stale_rows_deleted = (
            prune_partition(batch, PLAYER_XP_PK, stored_sort_keys, written_sort_keys)
            if written_sort_keys
            else 0
        )

    log.info(
        "Player-xp-v2 analysis complete: gw=%d players_scored=%d skipped_blank=%d "
        "stale_rows_deleted=%d",
        gw, written, skipped_blank, stale_rows_deleted,
    )
    return {
        "ok": True,
        "schema_version": SCHEMA_VERSION,
        "model_version": MODEL_VERSION,
        "computed_at": computed_at,
        "gameweek": gw,
        "players_scored": written,
        "skipped_blank": skipped_blank,
        "stale_rows_deleted": stale_rows_deleted,
    }
