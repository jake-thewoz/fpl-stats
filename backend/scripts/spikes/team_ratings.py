"""Spike for #226: do our club ratings predict goals better than FPL difficulty?

Predicts both sides' goals in every match from GW5, standing just before
the gameweek (and again five gameweeks earlier), and scores the forecasts
against real goals. Each season's settings are chosen on the other three.

The archive's ``fixtures.csv`` holds FPL's end-of-season difficulty, so the
fair comparison uses the dated copies in the archive's git history. Those
are cached under ``.season_cache/<season>/fixture_versions/``.

    python3 spikes/team_ratings.py
"""
from __future__ import annotations

import json
import sys
import urllib.request
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from dataclasses import dataclass, replace
from datetime import date
from functools import cache
from itertools import product
from pathlib import Path
from statistics import mean, stdev

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import season_archive as archive  # noqa: E402
from fit import spearman  # noqa: E402
from odds import expected_goals_by_team_ids, parse_odds_csv  # noqa: E402
from season_data import parse_fixtures  # noqa: E402
from team_ratings import (  # noqa: E402
    DEFAULT_SETTINGS, PlayedMatch, RatingSettings, goal_deviance, kickoff_day, rate_teams,
)

SEASONS = archive.ARCHIVE_SEASONS
HISTORY_SEASONS = (archive.previous_season(SEASONS[0]), *SEASONS)
FIRST_GAMEWEEK = 5
WEEKS_AHEAD = 5
GRID = [
    RatingSettings(xg_share=xg, half_life_days=half_life, prior_goals=prior, season_carry=carry)
    for xg, half_life, prior, carry in product((0, 0.5, 0.7, 1), (120, 240, 400), (5, 10, 20), (0.5, 0.8))
]
WORKERS = 6
COMMITS_URL = ("https://api.github.com/repos/vaastav/Fantasy-Premier-League/commits"
               "?path=data/{season}/fixtures.csv&per_page=100&page={page}")
VERSION_URL = "https://raw.githubusercontent.com/vaastav/Fantasy-Premier-League/{sha}/data/{season}/fixtures.csv"
COMMITS_PER_PAGE = 100
FIXTURES_PER_SEASON = 380
DIFFICULTIES = range(1, 6)
SCALE_ROUNDS = 40
SCALE_PRIOR_GOALS = 3.0

Goals = tuple[float, float]


@dataclass(frozen=True)
class Match:
    season: str
    gameweek: int
    fixture_id: int
    home: str
    away: str
    goals: tuple[int, int]
    difficulty: tuple[int, int]

    @property
    def key(self) -> tuple[str, int]:
        return self.season, self.fixture_id


@cache
def load_matches(season: str) -> tuple[list[Match], dict[int, date]]:
    clubs = {team_id: club for club, team_id in archive.load_team_ids(season).items()}
    matches, first_day = [], {}
    for f in parse_fixtures(archive._cached_archive_file(season, archive.FIXTURES_PATH)):
        if f.event is None or f.team_h_score is None:
            continue
        matches.append(Match(season, f.event, f.id, clubs[f.team_h], clubs[f.team_a],
                             (f.team_h_score, f.team_a_score),
                             (f.team_h_difficulty, f.team_a_difficulty)))
        first_day[f.event] = min(first_day.get(f.event, date.max), kickoff_day(f))
    return matches, first_day


@cache
def past_results() -> list[PlayedMatch]:
    return [m for season in HISTORY_SEASONS for m in archive.load_played_matches(season)]


def our_forecasts(settings: RatingSettings, weeks_ahead: int = 0) -> dict[tuple[str, int], Goals]:
    """Match key -> goals forecast ``weeks_ahead`` gameweeks before its own."""
    played = past_results()
    forecasts = {}
    for season in SEASONS:
        matches, first_day = load_matches(season)
        clubs = {m.home for m in matches}
        by_as_of: dict[int, list[Match]] = defaultdict(list)
        for m in matches:
            if m.gameweek >= FIRST_GAMEWEEK:
                wanted = max(1, m.gameweek - weeks_ahead)
                # GW7 of 2022-23 was postponed as a whole, so step back over gaps.
                by_as_of[max(gw for gw in first_day if gw <= wanted)].append(m)
        for gameweek, due in by_as_of.items():
            ratings = rate_teams(played, season=season, clubs=clubs, as_of=first_day[gameweek],
                                 settings=settings)
            forecasts |= {m.key: ratings.expected_goals(m.home, m.away) for m in due}
    return forecasts


def _get(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=archive.DOWNLOAD_TIMEOUT_SECONDS) as response:
        return response.read()


def difficulty_versions(season: str) -> dict[date, dict[int, tuple[int, int]]]:
    """day -> {fixture id: (home, away) difficulty}, for each dated copy."""
    folder = archive.SEASON_CACHE_DIR / season / "fixture_versions"
    if not folder.exists():
        commits, page = [], 1
        while True:
            batch = json.loads(_get(COMMITS_URL.format(season=season, page=page)))
            commits += batch
            if len(batch) < COMMITS_PER_PAGE:
                break
            page += 1
        # Newest first, so the day's last copy wins when written in reverse.
        sha_by_day = {c["commit"]["committer"]["date"][:10]: c["sha"] for c in reversed(commits)}
        with ThreadPoolExecutor(WORKERS) as pool:
            texts = list(pool.map(
                lambda sha: _get(VERSION_URL.format(sha=sha, season=season)), sha_by_day.values()))
        folder.mkdir(parents=True)
        for day, text in zip(sha_by_day, texts):
            (folder / f"{day}.csv").write_bytes(text)
    versions = {}
    for path in sorted(folder.glob("*.csv")):
        fixtures = parse_fixtures(path.read_text(encoding=archive.ARCHIVE_TEXT_ENCODING))
        if len(fixtures) == FIXTURES_PER_SEASON:
            versions[date.fromisoformat(path.stem)] = {
                f.id: (f.team_h_difficulty, f.team_a_difficulty) for f in fixtures}
    return versions


def difficulty_at_the_time(matches: list[Match], first_day: dict[int, date],
                           versions: dict[date, dict]) -> tuple[list[Match], list[int]]:
    """The matches with the difficulty shown before their gameweek (the
    earliest copy when none is older), and each copy's age in days."""
    dated, ages = [], []
    for m in matches:
        before = [day for day in versions if day < first_day[m.gameweek]]
        day = max(before) if before else min(versions)
        dated.append(replace(m, difficulty=versions[day][m.fixture_id]))
        ages.append((first_day[m.gameweek] - day).days)
    return dated, ages


def difficulty_forecasts(train: list[Match], test: list[Match]) -> dict[tuple[str, int], Goals]:
    """Goals from both sides' difficulty: venue average × a multiplier for
    your own fixture's difficulty × one for the opponent's."""
    rows = [(side, m.difficulty[side], m.difficulty[1 - side], m.goals[side])
            for m in train for side in (0, 1)]
    scales = [{0: 1.5, 1: 1.2}, dict.fromkeys(DIFFICULTIES, 1.0), dict.fromkeys(DIFFICULTIES, 1.0)]
    for _ in range(SCALE_ROUNDS):
        for index, scale in enumerate(scales):
            actual, expected = defaultdict(float), defaultdict(float)
            for row in rows:
                actual[row[index]] += row[3]
                expected[row[index]] += (
                    scales[0][row[0]] * scales[1][row[1]] * scales[2][row[2]] / scale[row[index]])
            prior = SCALE_PRIOR_GOALS if index else 0.0
            for level in scale:
                scale[level] = (actual[level] + prior) / (expected[level] + prior)
    venue, own, other = scales
    return {m.key: tuple(venue[s] * own[m.difficulty[s]] * other[m.difficulty[1 - s]]
                         for s in (0, 1)) for m in test}


def deviances(matches: list[Match], forecasts: dict) -> list[float]:
    """Mean of both sides' deviance, per match."""
    return [mean(goal_deviance(forecasts[m.key][s], m.goals[s]) for s in (0, 1)) for m in matches]


def describe(settings: RatingSettings) -> str:
    return (f"xG share {settings.xg_share}, half-life {settings.half_life_days} days, "
            f"prior {settings.prior_goals} goals, season carry {settings.season_carry}")


def main() -> None:
    loaded = {season: load_matches(season) for season in SEASONS}
    scored = {s: [m for m in loaded[s][0] if m.gameweek >= FIRST_GAMEWEEK] for s in SEASONS}

    with ProcessPoolExecutor(WORKERS) as pool:
        by_settings = dict(zip(GRID, pool.map(our_forecasts, GRID)))
        error = {settings: {s: mean(deviances(scored[s], forecasts)) for s in SEASONS}
                 for settings, forecasts in by_settings.items()}

        def best(seasons) -> RatingSettings:
            return min(GRID, key=lambda settings: sum(error[settings][s] for s in seasons))

        chosen = {s: best([other for other in SEASONS if other != s]) for s in SEASONS}
        distinct = list(dict.fromkeys((*chosen.values(), DEFAULT_SETTINGS)))
        ahead = dict(zip(distinct, pool.map(our_forecasts, distinct, [WEEKS_AHEAD] * len(distinct))))

    print("| settings | deviance |\n|---|---|")
    for settings in sorted(GRID, key=lambda g: sum(error[g].values()))[:8]:
        print(f"| {describe(settings)} | {mean(error[settings].values()):.4f} |")
    print(f"| worst in the grid | {max(mean(e.values()) for e in error.values()):.4f} |")
    print("\nChosen on the other three seasons:")
    for season, settings in chosen.items():
        print(f"- {season}: {describe(settings)}")

    dated, sources = {}, defaultdict(dict)
    for season in SEASONS:
        matches, first_day = loaded[season]
        dated[season], ages = difficulty_at_the_time(matches, first_day, difficulty_versions(season))
        changed = sum(a != b for m, d in zip(matches, dated[season])
                      for a, b in zip(m.difficulty, d.difficulty))
        print(f"- {season} FPL difficulty: copy is {mean(ages):.0f} days old on average "
              f"(oldest {max(ages)}, {sum(a <= 0 for a in ages)} matches with none before kickoff); "
              f"{changed} of {2 * len(matches)} values differ from the final file")
    for season in SEASONS:
        others = [s for s in SEASONS if s != season]
        ids = archive.load_team_ids(season)
        odds = expected_goals_by_team_ids(
            parse_odds_csv(archive.load_odds_csv(season), closing=False), ids)
        sources["FPL difficulty, final (hindsight)"] |= difficulty_forecasts(
            [m for s in others for m in loaded[s][0]], scored[season])
        sources["FPL difficulty, at the time"] |= difficulty_forecasts(
            [m for s in others for m in dated[s]], [m for m in dated[season] if m.gameweek >= FIRST_GAMEWEEK])
        ours = by_settings[chosen[season]]
        sources["our ratings"] |= {m.key: ours[m.key] for m in scored[season]}
        early = ahead[chosen[season]]
        sources[f"our ratings, {WEEKS_AHEAD} gameweeks ahead"] |= {
            m.key: early[m.key] for m in scored[season]}
        sources["bookmaker odds"] |= {m.key: odds[ids[m.home], ids[m.away]] for m in scored[season]}

    everything = [m for s in SEASONS for m in scored[s]]
    ours_all = deviances(everything, sources["our ratings"])
    print("\n| source | " + " | ".join(SEASONS) + " | all | ρ with goals | worse than ours by |")
    print("|---|" + "---|" * (len(SEASONS) + 3))
    for name, forecasts in sources.items():
        cells = [f"{mean(deviances(scored[s], forecasts)):.3f}" for s in SEASONS]
        errors = deviances(everything, forecasts)
        rho = spearman([(forecasts[m.key][s], m.goals[s]) for m in everything for s in (0, 1)])
        gaps = [e - o for e, o in zip(errors, ours_all)]
        standard_error = stdev(gaps) / len(gaps) ** 0.5
        print(f"| {name} | {' | '.join(cells)} | {mean(errors):.3f} | {rho:.3f} "
              f"| {mean(gaps):+.3f} ± {standard_error:.3f} |")


if __name__ == "__main__":
    main()
