# Spike: captain by upside instead of xP? (#281)

**In short: no.** Picking the captain with the highest xP scored the most over four seasons. Rules that favour the chance of a haul scored 48 to 206 points less. The app keeps captaining by xP and shows no upside number.

## Method

`backend/scripts/captain_upside.py` turns a player's xP components into the chance of a haul. Given 60+ minutes, goals and assists are Poisson counts and the clean sheet a yes/no event, all with means read back from the components. A haul is goal, assist and clean-sheet points of at least a threshold (appearance and bonus left out).

`backend/scripts/spikes/captain_upside.py` runs the captain test from `replay_accuracy.py` with more rules: for every gameweek from GW5, each rule picks one captain from the whole league, standing just before the gameweek, and scores that player's actual points (not doubled). Code: the recent play rate (#287), FPL difficulty, no injury flags.

## Results (actual points of the captain pick, not doubled)

| rule | 2022-23 | 2023-24 | 2024-25 | 2025-26 | total |
|---|---|---|---|---|---|
| **highest xP (today)** | **287** | 199 | 290 | **239** | **1015** |
| highest P(returns ≥ 6) | 195 | 183 | 273 | 214 | 865 |
| highest P(returns ≥ 8) | 164 | 175 | 254 | 216 | 809 |
| highest P(returns ≥ 10) | 212 | **228** | **314** | 213 | 967 |
| top 3 by xP, then P(returns ≥ 8) | 265 | 196 | 254 | 215 | 930 |
| top 5 by xP, then P(returns ≥ 8) | 266 | 195 | 254 | 216 | 931 |

## Why

The armband doubles the captain's points, so the best captain is the one with the most expected points, which is what xP ranks. Upside matters only for taking a risk on purpose, e.g. to catch a mini-league leader. Only the strictest haul rule (returns ≥ 10) won any seasons (2 of 4), and it lost 75 points in 2022-23. That's no better than chance over 34 picks a season.

## Reproduce

```bash
cd /home/jakob/dev/fpl-stats/backend/scripts && source .venv/bin/activate
python3 spikes/captain_upside.py 2>/dev/null
```
