"""Where should the app call a wildcard "worth it"? (#311)

Replays each archive season that has chip rules with the ``xp`` strategy
and only the wildcard, played the first week its predicted gain over
this week's transfer reaches a threshold (``WildcardIndicator``), for a
sweep of thresholds and both of the app's horizons (3 and 5 weeks). The
last row of each table never fires early: the wildcard waits for the
window's last week. That is the baseline a threshold has to beat.

Usage
-----
    cd backend/scripts
    source .venv/bin/activate
    python3 spikes/wildcard_threshold.py

Writes ``backtest_results/wildcard-threshold-<date>.md``.
"""
from __future__ import annotations

import logging
import math
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path

_SCRIPTS_DIR = Path(__file__).parent.parent
sys.path.insert(0, str(_SCRIPTS_DIR.parent / "lambdas" / "analyze_transfer_suggestions"))
sys.path.insert(0, str(_SCRIPTS_DIR.parent / "layers" / "fpl_schemas" / "python"))
sys.path.insert(0, str(_SCRIPTS_DIR))

from replay_accuracy import FPL, build_fixture_strength  # noqa: E402
from replay_chips import CHIP_WINDOWS_BY_SEASON, WildcardIndicator  # noqa: E402
from replay_policies import one_a_week  # noqa: E402
from replay_strategies import XpScorer  # noqa: E402
from season_archive import ARCHIVE_SEASONS, load_archive_season  # noqa: E402
from season_replay import WILDCARD, ReplayConfig, run_replay  # noqa: E402
from xp_v2 import load_default_coefficients  # noqa: E402
from xp_v2_features import FeatureWindow, load_default_priors  # noqa: E402

log = logging.getLogger(__name__)

THRESHOLDS = (0.0, 4.0, 8.0, 12.0, 16.0, 20.0, 25.0, 30.0, 40.0)
NEVER_EARLY = math.inf
HORIZONS = (3, 5)
_RESULTS_DIR = _SCRIPTS_DIR / "backtest_results"


def _run(season_name: str, horizon: int, threshold: float) -> tuple[str, int, float, int, list[int]]:
    season = load_archive_season(season_name)
    scorer = XpScorer(coefs=load_default_coefficients(), priors=load_default_priors(),
                      window=FeatureWindow(),
                      fixture_strength=build_fixture_strength(FPL, season.season))
    windows = tuple(w for w in CHIP_WINDOWS_BY_SEASON[season_name] if w.chip == WILDCARD)
    config = ReplayConfig(transfer_policy=one_a_week, chip_windows=windows, horizon=horizon)
    policy = WildcardIndicator(threshold=threshold, transfer_policy=one_a_week, config=config)
    result = run_replay(season, scorer, replace(config, chip_policy=policy))
    return season_name, horizon, threshold, result.total_points, sorted(result.chips_played)


def _label(threshold: float) -> str:
    return "last week" if threshold == NEVER_EARLY else f"≥ {threshold:g}"


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    seasons = [s for s in ARCHIVE_SEASONS if s in CHIP_WINDOWS_BY_SEASON]
    jobs = [(s, h, t) for h in HORIZONS for s in seasons for t in (*THRESHOLDS, NEVER_EARLY)]
    with ProcessPoolExecutor() as pool:
        results = list(pool.map(_run, *zip(*jobs)))
    by_key = {(s, h, t): (points, weeks) for s, h, t, points, weeks in results}

    lines = [f"# Wildcard threshold sweep (#311) — {datetime.now(timezone.utc):%Y-%m-%d}", "",
             "Strategy `xp` (one transfer a week), wildcard only. Each cell: season points, "
             "then the weeks the wildcards were played. *vs last week* is the points "
             "gained over waiting for the window's last week.", ""]
    for horizon in HORIZONS:
        lines += [f"## {horizon}-week horizon", "",
                  "| threshold | " + " | ".join(seasons) + " | total | vs last week |",
                  "|---|" + "---|" * (len(seasons) + 2)]
        baseline = sum(by_key[(s, horizon, NEVER_EARLY)][0] for s in seasons)
        for threshold in (*THRESHOLDS, NEVER_EARLY):
            cells = []
            for season in seasons:
                points, weeks = by_key[(season, horizon, threshold)]
                cells.append(f"{points} (GW{', GW'.join(map(str, weeks))})")
            total = sum(by_key[(s, horizon, threshold)][0] for s in seasons)
            lines.append(f"| {_label(threshold)} | " + " | ".join(cells)
                         + f" | {total} | {total - baseline:+d} |")
        lines.append("")
    report = "\n".join(lines)
    print(report)
    _RESULTS_DIR.mkdir(exist_ok=True)
    path = _RESULTS_DIR / f"wildcard-threshold-{datetime.now(timezone.utc):%Y-%m-%d}.md"
    path.write_text(report)
    log.info("Wrote %s", path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
