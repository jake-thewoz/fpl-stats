# Our own club ratings against FPL difficulty and odds — 2026-12-30

Can we predict goals better than FPL's 1-5 difficulty, using only past results (#226)? **Yes.** Our ratings beat the difficulty FPL showed at the time in all four seasons, and come close to bookmaker odds.

| source | 2022-23 | 2023-24 | 2024-25 | 2025-26 | all | ρ with goals | worse than ours by |
|---|---|---|---|---|---|---|---|
| FPL difficulty, final (hindsight) | 1.224 | 1.111 | 1.072 | 0.995 | 1.100 | 0.325 | +0.002 ± 0.009 |
| FPL difficulty, at the time | 1.229 | 1.142 | 1.132 | 1.047 | 1.137 | 0.274 | +0.039 ± 0.008 |
| our ratings | 1.219 | 1.080 | 1.070 | 1.023 | 1.098 | 0.323 | +0.000 ± 0.000 |
| our ratings, 5 gameweeks ahead | 1.232 | 1.092 | 1.072 | 1.028 | 1.106 | 0.318 | +0.008 ± 0.003 |
| bookmaker odds | 1.197 | 1.061 | 1.079 | 1.006 | 1.086 | 0.348 | -0.012 ± 0.006 |

The numbers are Poisson deviance per side (error in predicted goals, lower is better), GW5-38, each match predicted from before its gameweek. "±" is one standard error.

**FPL's archived difficulty has hindsight.** The archive's `fixtures.csv` keeps only the end-of-season values. "At the time" uses the dated copies in the archive's git history. Every earlier replay with `--strength fpl` used the final values, so those results flatter FPL difficulty.

**Five gameweeks ahead** the ratings lose little. Odds only exist for the next gameweek or so, so the ratings suit the multi-week planner better.

**The settings barely matter** near the best ones, so the defaults (xG share 0.7, half-life 240 days, prior 10 goals, season carry 0.5) aren't finely tuned.

## Caveats

- In 2025-26 FPL's dated copies are about a month old, so FPL's real result that season was probably better than shown. In the other seasons they are 4-5 days old.
- The starting point for promoted clubs is their average over these same four seasons, a small leak in our favour. The other settings for each season were chosen on the other three.
- Both FPL rows use both clubs' difficulty, turned into goals with the other three seasons. The app only uses the opponent's.
- 2022-23 has no xG before GW16, so goals alone are used there.
- Predicting goals better doesn't prove better FPL picks. That is the next step in #226.

## Settings tried

Output of `spikes/team_ratings.py`:

| settings | deviance |
|---|---|
| xG share 0.7, half-life 120 days, prior 10 goals, season carry 0.8 | 1.0953 |
| xG share 0.7, half-life 240 days, prior 10 goals, season carry 0.5 | 1.0954 |
| xG share 1, half-life 240 days, prior 10 goals, season carry 0.5 | 1.0957 |
| xG share 0.7, half-life 120 days, prior 10 goals, season carry 0.5 | 1.0960 |
| xG share 1, half-life 120 days, prior 10 goals, season carry 0.8 | 1.0960 |
| xG share 0.7, half-life 120 days, prior 5 goals, season carry 0.8 | 1.0964 |
| xG share 0.7, half-life 400 days, prior 10 goals, season carry 0.5 | 1.0965 |
| xG share 1, half-life 400 days, prior 10 goals, season carry 0.5 | 1.0966 |
| worst in the grid | 1.1187 |

Chosen on the other three seasons:
- 2022-23: xG share 1, half-life 240 days, prior 10 goals, season carry 0.5
- 2023-24: xG share 1, half-life 120 days, prior 10 goals, season carry 0.8
- 2024-25: xG share 0.7, half-life 240 days, prior 10 goals, season carry 0.5
- 2025-26: xG share 0.7, half-life 120 days, prior 10 goals, season carry 0.5
- 2022-23 FPL difficulty: copy is 5 days old on average (oldest 33, 0 matches with none before kickoff); 81 of 760 values differ from the final file
- 2023-24 FPL difficulty: copy is 4 days old on average (oldest 11, 0 matches with none before kickoff); 126 of 760 values differ from the final file
- 2024-25 FPL difficulty: copy is 5 days old on average (oldest 15, 0 matches with none before kickoff); 335 of 760 values differ from the final file
- 2025-26 FPL difficulty: copy is 32 days old on average (oldest 91, 0 matches with none before kickoff); 241 of 760 values differ from the final file
