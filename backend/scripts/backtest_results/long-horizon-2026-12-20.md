# Chip weeks past the xP horizon (#309) — 2026-12-20

Each decision week from GW5, the next 10 weeks, squad as held. Doubles and blanks hidden past 4 weeks. Cells: mean regret against the best of all 10 weeks, in points (lower is better) / share of decisions that picked it. *W–L*: decisions over all seasons where the variant's pick truly scored more than the app's 5-week pick, and fewer.

## Bench boost

| variant | 2023-24 | 2024-25 | 2025-26 | seasons better than now | W–L |
|---|---|---|---|---|---|
| next 5 weeks (app now) | 5.44 / 16% | 7.08 / 12% | 9.52 / 20% | — | — |
| 10 weeks, raw | 5.44 / 16% | 7.08 / 12% | 9.52 / 20% | 0 of 3 | 0–0 |
| 10 weeks, shrunk τ=1 | 7.64 / 12% | 7.08 / 12% | 9.56 / 16% | 0 of 3 | 2–8 |
| 10 weeks, shrunk τ=2 | 7.76 / 12% | 7.08 / 12% | 9.52 / 20% | 0 of 3 | 1–7 |
| 10 weeks, shrunk τ=4 | 6.96 / 12% | 7.08 / 12% | 9.52 / 20% | 0 of 3 | 1–5 |
| 10 weeks, shrunk τ=8 | 5.28 / 16% | 7.08 / 12% | 9.52 / 20% | 1 of 3 | 1–0 |
| 10 weeks, shrunk τ=16 | 5.28 / 16% | 7.08 / 12% | 9.52 / 20% | 1 of 3 | 1–0 |
| always this week | 8.16 / 8% | 7.08 / 12% | 9.56 / 16% | 0 of 3 | 3–12 |

## Triple captain

| variant | 2023-24 | 2024-25 | 2025-26 | seasons better than now | W–L |
|---|---|---|---|---|---|
| next 5 weeks (app now) | 11.44 / 4% | 10.68 / 36% | 7.00 / 28% | — | — |
| 10 weeks, raw | 11.44 / 4% | 10.84 / 36% | 7.04 / 28% | 0 of 3 | 0–2 |
| 10 weeks, shrunk τ=1 | 11.04 / 8% | 10.52 / 24% | 7.04 / 28% | 2 of 3 | 5–7 |
| 10 weeks, shrunk τ=2 | 11.04 / 8% | 10.52 / 24% | 7.04 / 28% | 2 of 3 | 5–7 |
| 10 weeks, shrunk τ=4 | 11.20 / 8% | 10.60 / 32% | 7.04 / 28% | 2 of 3 | 3–5 |
| 10 weeks, shrunk τ=8 | 11.44 / 4% | 10.60 / 32% | 7.04 / 28% | 1 of 3 | 2–4 |
| 10 weeks, shrunk τ=16 | 11.44 / 4% | 10.80 / 32% | 7.04 / 28% | 0 of 3 | 1–3 |
| always this week | 11.88 / 8% | 12.84 / 12% | 8.12 / 12% | 0 of 3 | 16–28 |

## Conclusion

**This fails the gate.** Looking 10 weeks ahead doesn't pick better chip weeks than the app's 5:

- **Raw:** the player's own xP, run out to 10 weeks, almost never picks a week past the fifth. Bench boost is 0–0 against the app; triple captain is 0–2.
- **Shrunk:** blending toward a prior that knows only club, fixture and position does no better.
  - For bench boost it's worse with a strong blend (τ 1–4) and only matches the app with a weak one (τ 8–16).
  - For triple captain, τ 1–2 has lower mean regret in 2 of 3 seasons, but loses 5–7 decision by decision.

**Why:** with doubles and blanks hidden, a squad's predicted bench points move by about ±1 a week past the first few, while actual bench points swing from 3 to 19. Fixture difficulty alone barely separates one ordinary week from another. A prior built from club, fixture and position can't add a signal the fixtures don't have.

**What actually separates weeks far ahead is fixture count: doubles and blanks.** The app already shows the announced ones (#307). Predicting the rest from the cup draws (#312) is the long-range signal worth having.

Simplifications: the squad as held, a 10-week horizon rather than the whole chip window, free hit and wildcard not tested.
