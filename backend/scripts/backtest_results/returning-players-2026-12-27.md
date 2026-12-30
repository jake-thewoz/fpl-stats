# Regulars back from an absence — 2026-12-27

A regular who misses several matches used to be rated as if he'd been dropped: every missed match counted as zero minutes in his play rate. João Pedro (GW17 2026-27) had a play rate of 0.15 and 0.7 xP going into the match where he scored a hat trick, after eight straight matches out.

**Chosen: leave the absence out entirely (`absence_discount` 1).** An absence is 3 or more club matches missed in a row by a player whose play rate before it was at least 0.7 over at least 4 matches. It's left out once he has played again. If FPL gives him a 25–75% chance, his later gameweeks also recover toward the rate he had before it. Everyone else is unchanged, including a player with a 0% flag and an unflagged one who hasn't come back.

João Pedro going into GW17: play rate 0.68, 3.4 xP.

## The players it changes (`spikes/returning_players.py`), four archive seasons

| group | discount | n | actual | predicted | squared error | absolute error |
|---|---|---|---|---|---|---|
| Back on the pitch | 0 | 3416 | 2.20 | 1.31 | 8.49 | 1.74 |
| Back on the pitch | 0.35 | 3416 | 2.20 | 1.52 | 8.04 | 1.73 |
| Back on the pitch | 0.5 | 3416 | 2.20 | 1.61 | 7.89 | 1.74 |
| Back on the pitch | 0.65 | 3416 | 2.20 | 1.70 | 7.76 | 1.75 |
| Back on the pitch | 0.8 | 3416 | 2.20 | 1.79 | 7.67 | 1.77 |
| Back on the pitch | 1 | 3416 | 2.20 | 1.91 | 7.58 | 1.80 |
| On his way back | 0 | 1656 | 2.31 | 1.03 | 10.22 | 1.92 |
| On his way back | 0.35 | 1656 | 2.31 | 1.45 | 9.14 | 1.87 |
| On his way back | 0.5 | 1656 | 2.31 | 1.64 | 8.83 | 1.88 |
| On his way back | 0.65 | 1656 | 2.31 | 1.82 | 8.61 | 1.91 |
| On his way back | 0.8 | 1656 | 2.31 | 2.00 | 8.49 | 1.96 |
| On his way back | 1 | 1656 | 2.31 | 2.24 | 8.46 | 2.05 |

Squared error is the one to read: xP is an average, and absolute error rewards predicting too low when most scores are small. Discount 1 has the lowest squared error in all four seasons for players back on the pitch.

## Everyone (`replay_accuracy.py`): overall MAE / Spearman ρ

| discount | 2022-23 | 2023-24 | 2024-25 | 2025-26 |
|---|---|---|---|---|
| 0 (old) | 0.952 / 0.700 | 0.855 / 0.692 | 0.905 / 0.699 | 0.892 / 0.725 |
| 0.5 | 0.953 / 0.700 | 0.855 / 0.693 | 0.906 / 0.699 | 0.891 / 0.726 |
| **1** | 0.957 / 0.698 | 0.857 / 0.692 | 0.908 / 0.699 | 0.892 / 0.726 |

Overall squared error falls in every season (4.174 → 4.153, 3.976 → 3.941, 3.956 → 3.929, 4.012 → 3.969).

**This misses the usual ship rule** in `docs/xp-model.md`, which wants overall MAE strictly lower: it is up to 0.005 higher. ρ is also 0.002 lower in 2022-23. The other two rules pass: no position's MAE worsens by more than 1.5%, and the captain total rises from 1,015 to 1,034.

## Season replay (`replay_season.py`): points

| discount | strategy | 2022-23 | 2023-24 | 2024-25 | 2025-26 | total |
|---|---|---|---|---|---|---|
| 0 (old) | xp | 2024 | 1991 | 1917 | 2029 | 7961 |
| | xp_use_banked | 2054 | 1983 | 2001 | 1986 | 8024 |
| | xp_planner_h3 | 2040 | 1998 | 1968 | 1957 | 7963 |
| **1** | xp | 2039 | 1963 | 2001 | 2030 | 8033 |
| | xp_use_banked | 2054 | 1943 | 2033 | 1984 | 8014 |
| | xp_planner_h3 | 2040 | 1974 | 2033 | 2025 | 8072 |

Totals over the 12 runs, by discount: 0: 23,948; 0.35: 23,843; 0.5: 23,840; 0.65: 23,973; 0.8: 23,953; 1: 24,119. Discount 1 is ahead in 6 runs, behind in 4 and level in 2. That's within the noise: read it as "doesn't cost points", not as a gain.

## Caveats

- The archive has no injury flags. "On his way back" gives a 75% flag to players who did return, so it can't show the cost of a flag that turned out wrong.
- Injured and dropped players look the same here. Flag history would separate them.

## Reproduce

```bash
cd backend/scripts && source .venv/bin/activate
python3 spikes/returning_players.py
for d in 0 1; do for s in 2022-23 2023-24 2024-25 2025-26; do
  python3 replay_accuracy.py --season $s --strength fpl --absence-discount $d --dry-run | grep overall
  python3 replay_season.py --season $s --strength fpl --absence-discount $d --strategy xp --strategy xp_use_banked --strategy xp_planner_h3 --dry-run | grep -E "^\| xp"
done; done
```
