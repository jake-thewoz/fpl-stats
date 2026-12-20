"""Does availability-weighted xP rank chip weeks better? (#308)

Standing at gameweek ``d`` with the squad you hold, the app ranks the
next ``HORIZON`` weeks for each chip by predicted value: the bench's xP
for bench boost, the captain's for triple captain. The xP treats every
one of those weeks alike, as if each player were as likely to play in
five weeks as next week, and as if he would still be yours. This spike
weights a player's xP for week ``d + k`` by:

- **fit**: how a player's share of minutes actually drifts ``k`` weeks
  out, given his play rate now (injuries and suspensions pile up; the
  injured come back). The ratio of the observed share at ``d + k`` to
  the share at ``d``, per play-rate bin.
- **squad**: the chance he is still in your squad at ``d + k``, by where
  he ranks in it on xP (weak players are sold first), taken from the
  replay manager's own transfers.

Each curve is fitted on the other archive seasons and tested on the
held-out one. Truth is the ``xp`` replay (one transfer a week, no
chips): the bench's points and the captain's points each week, from
the squad actually held then. Per decision week: *regret* is the best
week's truth minus the chosen week's; *hit* is choosing the best week.

The archive has no injury flags, so ``fit`` stands in for the flag
history the live app could add; see the report.

Usage
-----
    cd backend/scripts
    source .venv/bin/activate
    python3 spikes/availability_weighting.py

Writes ``backtest_results/availability-weighting-<date>.md``.
"""
from __future__ import annotations

import logging
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from statistics import mean

_SCRIPTS_DIR = Path(__file__).parent.parent
sys.path.insert(0, str(_SCRIPTS_DIR.parent / "lambdas" / "analyze_transfer_suggestions"))
sys.path.insert(0, str(_SCRIPTS_DIR.parent / "layers" / "fpl_schemas" / "python"))
sys.path.insert(0, str(_SCRIPTS_DIR))

from replay_accuracy import FPL, build_fixture_strength  # noqa: E402
from replay_chips import CHIP_WINDOWS_BY_SEASON  # noqa: E402
from replay_policies import one_a_week  # noqa: E402
from replay_strategies import XpScorer  # noqa: E402
from season_archive import ARCHIVE_SEASONS, load_archive_season  # noqa: E402
from season_replay import START_GAMEWEEK, ReplayConfig, pick_lineup, run_replay  # noqa: E402
from xp_v2 import load_default_coefficients  # noqa: E402
from xp_v2_features import FULL_MATCH_MINUTES, FeatureWindow, load_default_priors, play_rate_at_gw  # noqa: E402

log = logging.getLogger(__name__)

HORIZON = 5
LAST_GAMEWEEK = 38
PLAY_RATE_BINS = 10
# Squad ranks on horizon xP, best first, grouped: 1-5, 6-10, 11-15.
RANK_GROUP_SIZE = 5
BENCH_BOOST, TRIPLE_CAPTAIN = "bench boost", "triple captain"
CHIPS = (BENCH_BOOST, TRIPLE_CAPTAIN)
VARIANTS = ("xP as now", "fit", "squad", "fit × squad", "always this week")
_RESULTS_DIR = _SCRIPTS_DIR / "backtest_results"

Curve = dict[tuple[int, int], float]
"""(bin or rank group, weeks ahead) -> multiplier."""


@dataclass
class Case:
    """One decision week: the squad, its xP for the weeks ahead, what
    each player's curves are keyed on, and what each week truly gave."""

    gameweek: int
    squad: frozenset[int]
    scores: dict[int, dict[int, float]]
    play_rate_bin: dict[int, int]
    rank_group: dict[int, int]
    truth: dict[str, dict[int, int]]


@dataclass
class SeasonStats:
    season: str
    # (bin, k) -> [summed minutes share at d + k, count]; same for the squad curve.
    minutes: dict[tuple[int, int], list[float]]
    stays: dict[tuple[int, int], list[float]]
    cases: list[Case]


def _bin(play_rate: float) -> int:
    return min(int(play_rate * PLAY_RATE_BINS), PLAY_RATE_BINS - 1)


def _collect(season_name: str) -> SeasonStats:
    season = load_archive_season(season_name)
    scorer = XpScorer(coefs=load_default_coefficients(), priors=load_default_priors(),
                      window=FeatureWindow(),
                      fixture_strength=build_fixture_strength(FPL, season.season))
    config = ReplayConfig(transfer_policy=one_a_week)
    result = run_replay(season, scorer, config)
    week_by_gameweek = {week.gameweek: week for week in result.gameweeks}
    window = FeatureWindow()

    rows_by_player = defaultdict(list)
    share_parts: dict[tuple[int, int], list[float]] = defaultdict(list)
    for row in season.rows:
        rows_by_player[row.element].append(row)
        share_parts[(row.element, row.round)].append(min(row.minutes, FULL_MATCH_MINUTES)
                                                     / FULL_MATCH_MINUTES)
    share = {key: mean(parts) for key, parts in share_parts.items()}

    minutes: dict[tuple[int, int], list[float]] = defaultdict(lambda: [0.0, 0])
    stays: dict[tuple[int, int], list[float]] = defaultdict(lambda: [0.0, 0])
    cases = []
    for decision in range(START_GAMEWEEK, LAST_GAMEWEEK - HORIZON + 2):
        play_rate = {}
        for player, rows in rows_by_player.items():
            if min(row.round for row in rows) >= decision:
                continue
            play_rate[player] = play_rate_at_gw(
                history=rows,
                season_minutes=sum(row.minutes for row in rows if row.round < decision),
                as_of_gw=decision, gws_completed=decision - 1, window=window,
            )
        for player, rate in play_rate.items():
            for ahead in range(HORIZON):
                observed = share.get((player, decision + ahead))
                if observed is not None:
                    cell = minutes[(_bin(rate), ahead)]
                    cell[0] += observed
                    cell[1] += 1

        squad = week_by_gameweek[decision].squad
        scores = scorer(season, decision, HORIZON)
        ranked = sorted(squad, key=lambda p: (-sum(scores.get(p, {}).values()), p))
        rank_group = {player: index // RANK_GROUP_SIZE for index, player in enumerate(ranked)}
        for player in squad:
            for ahead in range(HORIZON):
                later = week_by_gameweek.get(decision + ahead)
                if later is not None:
                    cell = stays[(rank_group[player], ahead)]
                    cell[0] += player in later.squad
                    cell[1] += 1
        weeks = range(decision, decision + HORIZON)
        cases.append(Case(
            gameweek=decision,
            squad=squad,
            scores={p: scores.get(p, {}) for p in squad},
            play_rate_bin={p: _bin(play_rate.get(p, 0.0)) for p in squad},
            rank_group=rank_group,
            truth={
                BENCH_BOOST: {w: week_by_gameweek[w].bench_points for w in weeks},
                TRIPLE_CAPTAIN: {w: week_by_gameweek[w].captain_bonus for w in weeks},
            },
        ))
    return SeasonStats(season_name, dict(minutes), dict(stays), cases)


def _curve(tables: list[dict[tuple[int, int], list[float]]]) -> Curve:
    """Each key's mean at k weeks ahead over its mean now."""
    summed: dict[tuple[int, int], list[float]] = defaultdict(lambda: [0.0, 0])
    for table in tables:
        for key, (total, count) in table.items():
            summed[key][0] += total
            summed[key][1] += count
    curve = {}
    for (group, ahead), (total, count) in summed.items():
        now_total, now_count = summed.get((group, 0), (0.0, 0))
        if count and now_count and now_total:
            curve[(group, ahead)] = (total / count) / (now_total / now_count)
    return curve


def _choose(case: Case, chip: str, variant: str, fit: Curve, squad_curve: Curve,
            position_by_player: dict[int, int], config: ReplayConfig) -> int:
    weeks = sorted(case.truth[chip])
    if variant == "always this week":
        return weeks[0]
    predicted = {}
    for week in weeks:
        ahead = week - case.gameweek
        score = {}
        for player in case.squad:
            value = case.scores[player].get(week, 0.0)
            if variant in ("fit", "fit × squad"):
                value *= fit.get((case.play_rate_bin[player], ahead), 1.0)
            if variant in ("squad", "fit × squad"):
                value *= squad_curve.get((case.rank_group[player], ahead), 1.0)
            score[player] = value
        lineup = pick_lineup(squad=case.squad, score_by_player=score,
                             position_by_player=position_by_player, rules=config.rules)
        predicted[week] = (sum(score[p] for p in lineup.bench) if chip == BENCH_BOOST
                           else score[lineup.captain])
    return max(weeks, key=lambda w: (predicted[w], -w))


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    with ProcessPoolExecutor() as pool:
        stats = {s.season: s for s in pool.map(_collect, ARCHIVE_SEASONS)}
    tested = [s for s in ARCHIVE_SEASONS if s in CHIP_WINDOWS_BY_SEASON]
    config = ReplayConfig(transfer_policy=one_a_week)

    results: dict[tuple[str, str, str], tuple[float, float]] = {}
    regrets_by_key: dict[tuple[str, str, str], list[int]] = {}
    curves_shown: dict[str, tuple[Curve, Curve]] = {}
    for season_name in tested:
        others = [stats[s] for s in ARCHIVE_SEASONS if s != season_name]
        fit = _curve([s.minutes for s in others])
        squad_curve = _curve([s.stays for s in others])
        curves_shown[season_name] = (fit, squad_curve)
        position_by_player = load_archive_season(season_name).position_by_player
        for chip in CHIPS:
            for variant in VARIANTS:
                regrets, hits = [], []
                for case in stats[season_name].cases:
                    truth = case.truth[chip]
                    chosen = _choose(case, chip, variant, fit, squad_curve,
                                     position_by_player, config)
                    regrets.append(max(truth.values()) - truth[chosen])
                    hits.append(truth[chosen] == max(truth.values()))
                results[(season_name, chip, variant)] = (mean(regrets), mean(hits))
                regrets_by_key[(season_name, chip, variant)] = regrets

    date = f"{datetime.now(timezone.utc):%Y-%m-%d}"
    lines = [f"# Availability-weighted xP for chip weeks (#308) — {date}", "",
             f"Each decision week from GW{START_GAMEWEEK}, the next {HORIZON} weeks ranked for "
             "each chip, squad as held. Cells: mean regret in points (lower is better) / share "
             "of decisions that picked the best week. Curves fitted on the other seasons. "
             "*W–L*: decisions, over all seasons, where the variant's pick truly scored more "
             "than the current xP's pick, and fewer.", ""]
    for chip in CHIPS:
        lines += [f"## {chip.capitalize()}", "",
                  "| variant | " + " | ".join(tested) + " | seasons better than now | W–L |",
                  "|---|" + "---|" * (len(tested) + 2)]
        for variant in VARIANTS:
            cells, better = [], 0
            for season_name in tested:
                regret, hit = results[(season_name, chip, variant)]
                base_regret, _ = results[(season_name, chip, "xP as now")]
                better += regret < base_regret
                cells.append(f"{regret:.2f} / {hit:.0%}")
            pairs = [(mine, base) for season_name in tested for mine, base in zip(
                regrets_by_key[(season_name, chip, variant)],
                regrets_by_key[(season_name, chip, "xP as now")])]
            wins = sum(mine < base for mine, base in pairs)
            losses = sum(mine > base for mine, base in pairs)
            verdict = "—" if variant == "xP as now" else f"{better} of {len(tested)}"
            record = "—" if variant == "xP as now" else f"{wins}–{losses}"
            lines.append(f"| {variant} | " + " | ".join(cells) + f" | {verdict} | {record} |")
        lines.append("")

    fit, squad_curve = _curve([s.minutes for s in stats.values()]), _curve(
        [s.stays for s in stats.values()])
    lines += ["## Curves, fitted on all four seasons", "",
              "Minutes share at k weeks ahead over the share now, by play rate now:", "",
              "| play rate | " + " | ".join(f"k={k}" for k in range(HORIZON)) + " |",
              "|---|" + "---|" * HORIZON]
    for group in range(PLAY_RATE_BINS):
        low = group / PLAY_RATE_BINS
        lines.append(f"| {low:.1f}–{low + 1 / PLAY_RATE_BINS:.1f} | "
                     + " | ".join(f"{fit.get((group, k), float('nan')):.2f}"
                                  for k in range(HORIZON)) + " |")
    lines += ["", "Chance a player is still in the squad k weeks on, by squad rank on xP:", "",
              "| rank | " + " | ".join(f"k={k}" for k in range(HORIZON)) + " |",
              "|---|" + "---|" * HORIZON]
    for group in range(15 // RANK_GROUP_SIZE):
        first = group * RANK_GROUP_SIZE + 1
        lines.append(f"| {first}–{first + RANK_GROUP_SIZE - 1} | "
                     + " | ".join(f"{squad_curve.get((group, k), float('nan')):.2f}"
                                  for k in range(HORIZON)) + " |")
    report = "\n".join(lines) + "\n"
    print(report)
    _RESULTS_DIR.mkdir(exist_ok=True)
    path = _RESULTS_DIR / f"availability-weighting-{date}.md"
    path.write_text(report)
    log.info("Wrote %s", path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
