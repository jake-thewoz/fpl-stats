"""Spike for #312: fit the cup advance odds, and check the predictions they give.

1. Fits ``cup_blanks.py``'s rating weights on single-match cup ties involving
   a Premier League club, and scores them on the season left out.
2. Predicts, from ratings on 1 January each season, who reaches the weekend that
   costs clubs a league match, and compares that with who did.

    python3 spikes/cup_blanks.py

Cup articles are cached under ``.season_cache/cups/``; Wikipedia rate-limits,
so the first run pauses between downloads.
"""
from __future__ import annotations

import csv
import io
import json
import math
import random
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import season_archive as archive  # noqa: E402  (puts the layer on sys.path)
from cup_blanks import rating_by_club, simulate_participants  # noqa: E402
from cup_ties import TOP_TIER, CupClub, CupTie, fpl_club_name, parse_rounds  # noqa: E402
from schemas import Fixture  # noqa: E402

SEASONS = ("2021-22", "2022-23", "2023-24", "2024-25", "2025-26")
CUPS = ("EFL Cup", "FA Cup")
CUP_CACHE_DIR = archive.SEASON_CACHE_DIR / "cups"
WIKIPEDIA_API_URL = "https://en.wikipedia.org/w/api.php"
USER_AGENT = "cup-fixture-reader/1.0"
PAUSE_SECONDS = 2
SIMULATIONS = 3000
# (cup, round simulated from, its ties, clubs left, round they're read from)
FORECASTS = (
    ("EFL Cup", "quarter-finals", 4, 2),
    ("FA Cup", "third round", 32, 4),
)
BUCKETS = ((0, 0.1), (0.1, 0.2), (0.2, 0.35), (0.35, 0.6), (0.6, 1.01))
START_WEIGHTS = (1.0, 0.25, 1.5, 1.8, 1.8)
MIN_STEP = 0.02


def cup_rounds(season: str, cup: str) -> dict[str, list[CupTie]]:
    path = CUP_CACHE_DIR / f"{season}-{cup.replace(' ', '-')}.json"
    if not path.exists():
        query = urllib.parse.urlencode({
            "action": "parse", "page": f"{season.replace('-', '–')} {cup}",
            "prop": "wikitext", "format": "json", "formatversion": "2",
        })
        request = urllib.request.Request(
            f"{WIKIPEDIA_API_URL}?{query}", headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=archive.DOWNLOAD_TIMEOUT_SECONDS) as response:
            body = response.read()
        json.loads(body)["parse"]  # an error page must not reach the cache
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)
        time.sleep(PAUSE_SECONDS)
    return parse_rounds(json.loads(path.read_text())["parse"]["wikitext"])


def ratings_on_new_year(season: str) -> dict[str, float]:
    """Each club's rating by FPL name, from results before 1 January."""
    new_year = f"{int(season[:4]) + 1}-01-01"
    rows = csv.DictReader(io.StringIO(archive._cached_archive_file(season, archive.FIXTURES_PATH)))
    fixtures = [
        Fixture(
            id=index, team_h=int(row["team_h"]), team_a=int(row["team_a"]), finished=True,
            team_h_score=int(float(row["team_h_score"])),
            team_a_score=int(float(row["team_a_score"])),
        )
        for index, row in enumerate(rows)
        if row["team_h_score"] and row["kickoff_time"] and row["kickoff_time"] < new_year
    ]
    by_id = rating_by_club(fixtures)
    return {name: by_id[team_id] for name, team_id in archive.load_team_ids(season).items()}


def club_ratings(ties: list[CupTie], by_name: dict[str, float]) -> dict[CupClub, float]:
    clubs = {club for tie in ties for club in (tie.first, tie.second)}
    return {
        club: by_name[fpl_club_name(club.name, by_name)] for club in clubs if club.tier == TOP_TIER
    }


def probability(row: tuple, weights: tuple[float, ...]) -> float:
    first, second, first_tier, second_tier, _ = row
    rate = lambda rating, tier: rating if tier == TOP_TIER else -weights[min(tier, 4)]
    return 1 / (1 + math.exp(
        -weights[0] * (rate(first, first_tier) - rate(second, second_tier)) - weights[1]))


def log_loss(rows: list[tuple], weights: tuple[float, ...]) -> float:
    return -sum(
        math.log(probability(row, weights) if row[-1] else 1 - probability(row, weights))
        for row in rows
    ) / len(rows)


def fit(rows: list[tuple]) -> tuple[float, ...]:
    weights, step, best = START_WEIGHTS, 0.4, log_loss(rows, START_WEIGHTS)
    while step > MIN_STEP:
        improved = False
        for index in range(len(weights)):
            for change in (step, -step):
                trial = (*weights[:index], weights[index] + change, *weights[index + 1:])
                loss = log_loss(rows, trial)
                if loss < best:
                    weights, best, improved = trial, loss, True
        if not improved:
            step /= 2
    return weights


def calibration(rows: list[tuple[float, bool]]) -> None:
    print("| claimed | average claim | happened | n |\n|---|---|---|---|")
    for low, high in BUCKETS:
        inside = [row for row in rows if low <= row[0] < high]
        if inside:
            claim, actual = (sum(column) / len(inside) for column in zip(*inside))
            print(f"| {low:.0%}-{min(high, 1):.0%} | {claim:.0%} | {actual:.0%} | {len(inside)} |")


def main() -> None:
    rows_by_season: dict[str, list[tuple]] = {}
    forecasts: list[tuple[float, bool]] = []
    for season in SEASONS:
        by_name = ratings_on_new_year(season)
        rounds_by_cup = {cup: cup_rounds(season, cup) for cup in CUPS}
        rows_by_season[season] = []
        for rounds in rounds_by_cup.values():
            for ties in rounds.values():
                ratings = club_ratings(ties, by_name)
                rows_by_season[season] += [
                    (ratings.get(tie.first), ratings.get(tie.second),
                     tie.first.tier, tie.second.tier, tie.winner == tie.first)
                    for tie in ties
                    if tie.winner and tie.legs == 1 and TOP_TIER in (tie.first.tier, tie.second.tier)
                ]
        for cup, start, tie_count, clubs_left in FORECASTS:
            rounds = rounds_by_cup[cup]
            drawn = rounds.get(start, [])
            semis = rounds.get("semi-finals", [])
            if len(drawn) != tie_count or len(semis) != 2:
                print(f"skipped {season} {cup}: {len(drawn)} {start} ties, {len(semis)} semi-finals")
                continue
            reached = (
                {tie.winner for tie in semis} if clubs_left == 2
                else {club for tie in semis for club in (tie.first, tie.second)}
            )
            unplayed = [CupTie(tie.first, tie.second) for tie in drawn]
            ratings = club_ratings(drawn, by_name)
            rng, counts = random.Random(0), Counter()
            for _ in range(SIMULATIONS):
                counts.update(simulate_participants(unplayed, clubs_left, ratings, rng))
            forecasts += [(counts[club] / SIMULATIONS, club in reached) for club in ratings]

    every_row = [row for rows in rows_by_season.values() for row in rows]
    print(f"\n{len(every_row)} ties. Rating weight, home edge, tier 2, 3, 4+ deficits: "
          + ", ".join(f"{weight:.2f}" for weight in fit(every_row)))
    print("\n| season left out | ties | log loss (coin flip 0.693) |\n|---|---|---|")
    for held_out, rows in rows_by_season.items():
        weights = fit([row for season, others in rows_by_season.items()
                       if season != held_out for row in others])
        print(f"| {held_out} | {len(rows)} | {log_loss(rows, weights):.3f} |")
    base = sum(hit for _, hit in forecasts) / len(forecasts)
    brier = sum((chance - hit) ** 2 for chance, hit in forecasts) / len(forecasts)
    print(f"\nReaching the clash weekend: Brier {brier:.3f}, against {base * (1 - base):.3f} "
          "for giving every club the same chance\n")
    calibration(forecasts)


if __name__ == "__main__":
    main()
