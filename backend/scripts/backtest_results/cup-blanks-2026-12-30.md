# Predicting cup blanks — 2026-12-30

Can cup progress tell us which clubs will blank before FPL announces it (#312)? Yes, well enough to show as a likelihood.

- **Which weeks:** the EFL Cup final and FA Cup semi-finals. This season they land on GW30 and GW33; the FA Cup quarter-finals fall on a free weekend.
- **Doubles aren't given a week.** Lost matches return as doubles, but not on a pattern: the FA Cup semi-final week's matches moved to the gameweek *before* in 2024-25 and 2025-26, and to several weeks later in 2022-23.

Output of `spikes/cup_blanks.py`. The weights in `cup_blanks.py` come from the first line.

skipped 2021-22 FA Cup: 0 third round ties, 2 semi-finals
skipped 2022-23 FA Cup: 0 third round ties, 2 semi-finals

366 ties. Rating weight, home edge, tier 2, 3, 4+ deficits: 0.87, 0.25, 1.73, 2.10, 2.35

| season left out | ties | log loss (coin flip 0.693) |
|---|---|---|
| 2021-22 | 77 | 0.454 |
| 2022-23 | 70 | 0.636 |
| 2023-24 | 63 | 0.498 |
| 2024-25 | 81 | 0.450 |
| 2025-26 | 75 | 0.547 |

Reaching the clash weekend: Brier 0.129, against 0.166 for giving every club the same chance

| claimed | average claim | happened | n |
|---|---|---|---|
| 0%-10% | 7% | 0% | 18 |
| 10%-20% | 14% | 12% | 34 |
| 20%-35% | 26% | 24% | 25 |
| 35%-60% | 45% | 59% | 17 |
| 60%-100% | 60% | 0% | 1 |

## Caveats

- Ratings are goal difference up to 1 January, so autumn ties in the fit are rated partly on later results. The EFL Cup forecasts share a little of that, as their quarter-finals are mostly in December. All forecasts use weights fitted on all five seasons.
- The forecast sample is small: eight cup runs. The two skipped ones list their third round in a layout the parser doesn't read.
- The first-leg weight is set by hand.
