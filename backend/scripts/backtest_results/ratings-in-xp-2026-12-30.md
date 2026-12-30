# Clean-sheet fix and club ratings inside xP — 2026-12-30

Do the clean-sheet fix and our own club ratings (#226) make xP better? **They rank players better. The points gain is probably small and isn't proven.**

Compared, all with only what was known at the time:

- **old formula**: clean sheets reversed, FPL's dated difficulty. What the app did until now.
- **fixed formula**: clean sheets and home advantage the right way round, same difficulty.
- **ratings**: fixed formula, with goals, assists, clean sheets and goals conceded from our ratings.
- **ratings, opponent only**: the same, but keeping the model's own view of the player's defence.

## Ranking players

Spearman ρ among players who played 60+ minutes, within each gameweek, averaged over 2022-23 to 2025-26:

| | GK | DEF | MID | FWD | overall error (everyone) | captain points |
|---|---|---|---|---|---|---|
| old formula | 0.073 | 0.113 | 0.137 | 0.128 | 0.904 | 265 |
| fixed formula | 0.108 | 0.149 | 0.141 | 0.128 | 0.903 | 260 |
| **ratings** | **0.124** | **0.175** | **0.151** | **0.134** | **0.901** | 263 |
| ratings, opponent only | 0.120 | 0.168 | 0.151 | 0.134 | 0.902 | 264 |

Against the old formula, the ratings are ahead at every position in every season. The fix alone improves defenders in all four seasons and goalkeepers in three (2024-25: 0.082 to 0.079).

## Season points

Points per 38-gameweek season compared with the old formula, ± one standard error. Four seasons, eight starting gameweeks each (seven in 2022-23, where GW7 was postponed), 384 replays asked for and 372 played:

| source | strategy | gain | 2022-23 | 2023-24 | 2024-25 | 2025-26 |
|---|---|---|---|---|---|---|
| fixed formula | xp | +5 ± 13 | +12 | -24 | +18 | +15 |
| fixed formula | xp_planner_h3 | -0 ± 15 | +13 | -61 | +14 | +33 |
| fixed formula | xp_use_banked | -4 ± 10 | -20 | -2 | +2 | +5 |
| fixed formula | all strategies | +0 ± 10 | +2 | -29 | +11 | +18 |
| ratings | xp | +22 ± 24 | +83 | +51 | -28 | -19 |
| ratings | xp_planner_h3 | +19 ± 23 | +19 | +60 | +19 | -22 |
| ratings | xp_use_banked | +29 ± 22 | +32 | +46 | +11 | +26 |
| ratings | **all strategies** | **+23 ± 20** | +44 | +52 | +1 | -5 |
| ratings, opponent only | all strategies | +1 ± 15 | +27 | +5 | -14 | -14 |

- The fix is worth about nothing in points, but it isn't a loss, and it is plainly the right way round.
- The ratings' gain is about one standard error, so luck could explain it. It came from the two earlier seasons; the last two are flat.
- `ratings` was the better of two variants tried, which flatters it a little.

## This season, unseen when the settings were chosen

2026-27, GW5-18, against FPL's dated difficulty with the fixed formula. Change in the ranking of players who started, ± one standard error over the weeks:

| | GK | DEF | MID | FWD | all four |
|---|---|---|---|---|---|
| 2026-27 (14 weeks) | -0.027 ± 0.028 | +0.019 ± 0.008 | +0.007 ± 0.002 | +0.009 ± 0.013 | +0.002 ± 0.009 |
| four past seasons (135 weeks) | | | | | +0.015 ± 0.003 |

Defenders and midfielders improve on unseen matches too. Goalkeepers are within noise, and 14 weeks can't settle the total. Goals themselves are predicted better than by league averages (deviance 1.162 against 1.228 over 138 matches).

## Decision

Ship the fix (#331), then `ratings` (#166): better rankings, a likely small gain, no sign of a loss.

Run with `replay_accuracy.py --strength ...` and `replay_paired.py`; the old formula's points came from the previous `xp_v2.py` through `--save` and `--load`.
