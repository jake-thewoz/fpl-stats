# Availability-weighted xP for chip weeks (#308) — 2026-12-20

Each decision week from GW5, the next 5 weeks ranked for each chip, squad as held. Cells: mean regret in points (lower is better) / share of decisions that picked the best week. Curves fitted on the other seasons. *W–L*: decisions, over all seasons, where the variant's pick truly scored more than the current xP's pick, and fewer.

## Bench boost

| variant | 2023-24 | 2024-25 | 2025-26 | seasons better than now | W–L |
|---|---|---|---|---|---|
| xP as now | 4.73 / 43% | 5.23 / 20% | 7.27 / 30% | — | — |
| fit | 4.60 / 47% | 4.67 / 20% | 7.00 / 27% | 3 of 3 | 24–20 |
| squad | 6.37 / 30% | 5.00 / 20% | 7.03 / 23% | 2 of 3 | 27–31 |
| fit × squad | 6.37 / 30% | 5.00 / 20% | 7.03 / 23% | 2 of 3 | 27–31 |
| always this week | 7.10 / 27% | 5.00 / 20% | 7.67 / 20% | 1 of 3 | 26–36 |

## Triple captain

| variant | 2023-24 | 2024-25 | 2025-26 | seasons better than now | W–L |
|---|---|---|---|---|---|
| xP as now | 7.03 / 23% | 7.07 / 27% | 4.53 / 47% | — | — |
| fit | 7.43 / 23% | 5.77 / 37% | 4.40 / 53% | 2 of 3 | 15–8 |
| squad | 7.47 / 23% | 5.77 / 37% | 4.37 / 53% | 2 of 3 | 16–9 |
| fit × squad | 7.50 / 23% | 6.33 / 37% | 4.40 / 53% | 2 of 3 | 19–15 |
| always this week | 8.03 / 23% | 8.33 / 23% | 6.03 / 20% | 0 of 3 | 26–41 |

## Curves, fitted on all four seasons

Minutes share at k weeks ahead over the share now, by play rate now:

| play rate | k=0 | k=1 | k=2 | k=3 | k=4 |
|---|---|---|---|---|---|
| 0.0–0.1 | 1.00 | 1.38 | 1.66 | 1.88 | 2.07 |
| 0.1–0.2 | 1.00 | 1.19 | 1.32 | 1.46 | 1.53 |
| 0.2–0.3 | 1.00 | 1.07 | 1.13 | 1.16 | 1.22 |
| 0.3–0.4 | 1.00 | 1.04 | 1.08 | 1.07 | 1.05 |
| 0.4–0.5 | 1.00 | 1.02 | 1.03 | 1.04 | 1.02 |
| 0.5–0.6 | 1.00 | 0.98 | 0.96 | 0.95 | 0.95 |
| 0.6–0.7 | 1.00 | 0.97 | 0.94 | 0.91 | 0.89 |
| 0.7–0.8 | 1.00 | 0.95 | 0.91 | 0.90 | 0.88 |
| 0.8–0.9 | 1.00 | 0.95 | 0.91 | 0.88 | 0.86 |
| 0.9–1.0 | 1.00 | 0.96 | 0.93 | 0.91 | 0.89 |

Chance a player is still in the squad k weeks on, by squad rank on xP:

| rank | k=0 | k=1 | k=2 | k=3 | k=4 |
|---|---|---|---|---|---|
| 1–5 | 1.00 | 0.98 | 0.94 | 0.90 | 0.86 |
| 6–10 | 1.00 | 0.93 | 0.88 | 0.82 | 0.75 |
| 11–15 | 1.00 | 0.89 | 0.79 | 0.71 | 0.66 |

## Conclusion

- **"fit" passes the gate:** it ranks bench boost weeks better in 3 of 3 seasons and triple captain weeks in 2 of 3. Per decision the edge is modest: 24–20 for bench boost and 15–8 for triple captain. Treat it as a small, consistent improvement, not a big one.
- **"squad" fails for bench boost:** it is 27–31 against the current xP, and much worse in 2023-24. It does help triple captain, but no more than "fit". Discounting the weakest players for being sold ignores that someone replaces them, and the bench is exactly where that happens. Dropped.
- **What "fit" does:** a regular's minutes drift down about 10% over 5 weeks, from injuries, suspensions and rotation. A player barely playing now drifts up as players come back. The current xP assumes neither.
- **Overlap with injury flags:** in the live app, injury flags already make a flagged player recover toward his play rate in later weeks, and the archive has no flags. So in production, "fit" should apply only to players without a flag, or the recovery would be counted twice.
- **Limits:** about 30 decisions a season, a 5-week horizon, and free hit and wildcard not tested (each would need a squad search per week).
