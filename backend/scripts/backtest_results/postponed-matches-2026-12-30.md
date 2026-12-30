# Where matches lost to the cups are replayed — 2026-12-30

Can we say which gameweek doubles because of a cup (#312)? For the FA Cup semi-finals, yes. For the EFL Cup final, only a range.

**FA Cup semi-finals.** It depends on the midweek just before them:

| season | midweek before | matches moved to |
|---|---|---|
| 2021-22 | Champions League quarter-finals | 3-4 gameweeks later |
| 2022-23 | Champions League quarter-finals | 5 gameweeks later |
| 2023-24 | Champions League quarter-finals | 3 gameweeks later |
| 2024-25 | free | the gameweek before |
| 2025-26 | free | the gameweek before |

In 2026-27 the quarter-finals end on 14 April and the semi-finals start on 27 April, so 20-22 April is free. That midweek belongs to **GW32**.

**EFL Cup final.** No pattern. In each of the last three seasons one match moved up to February and the other waited until April or May; before that both moved later. The app shows GW25 or GW32-36.

Five seasons is little evidence, and only two had a free midweek. The app says doubles are less certain than blanks.

## Every match moved from GW25 on

Output of `spikes/postponed_matches.py`. It includes a few moves with other causes, such as FA Cup quarter-finals (GW30 in 2021-22, GW28 in 2022-23, GW29 in 2023-24) and European finals.

| season | first in | played in | date | match |
|---|---|---|---|---|
| 2021-22 | GW25 | GW33 | 2022-04-20 | Chelsea v Arsenal |
| 2021-22 | GW27 | GW29 | 2022-03-16 | Arsenal v Liverpool |
| 2021-22 | GW27 | GW37 | 2022-05-19 | Chelsea v Leicester |
| 2021-22 | GW30 | GW33 | 2022-04-21 | Burnley v Southampton |
| 2021-22 | GW30 | GW33 | 2022-04-19 | Liverpool v Man Utd |
| 2021-22 | GW30 | GW33 | 2022-04-20 | Man City v Brighton |
| 2021-22 | GW30 | GW33 | 2022-04-20 | Newcastle v Crystal Palace |
| 2021-22 | GW30 | GW28 | 2022-03-10 | Norwich v Chelsea |
| 2021-22 | GW30 | GW36 | 2022-05-11 | Watford v Everton |
| 2021-22 | GW33 | GW36 | 2022-05-10 | Aston Villa v Liverpool |
| 2021-22 | GW33 | GW37 | 2022-05-19 | Everton v Crystal Palace |
| 2021-22 | GW33 | GW36 | 2022-05-11 | Leeds v Chelsea |
| 2021-22 | GW33 | GW36 | 2022-05-11 | Wolves v Man City |
| 2021-22 | GW37 | GW34 | 2022-04-28 | Man Utd v Chelsea |
| 2022-23 | GW25 | GW29 | 2023-04-05 | Man Utd v Brentford |
| 2022-23 | GW25 | GW36 | 2023-05-18 | Newcastle v Brighton |
| 2022-23 | GW28 | GW34 | 2023-05-04 | Brighton v Man Utd |
| 2022-23 | GW28 | GW34 | 2023-05-03 | Liverpool v Fulham |
| 2022-23 | GW28 | GW34 | 2023-05-03 | Man City v West Ham |
| 2022-23 | GW32 | GW37 | 2023-05-24 | Brighton v Man City |
| 2022-23 | GW32 | GW37 | 2023-05-25 | Man Utd v Chelsea |
| 2023-24 | GW26 | GW35 | 2024-05-02 | Chelsea v Spurs |
| 2023-24 | GW26 | GW25 | 2024-02-21 | Liverpool v Luton |
| 2023-24 | GW29 | GW34 | 2024-04-23 | Arsenal v Chelsea |
| 2023-24 | GW29 | GW34 | 2024-04-25 | Brighton v Man City |
| 2023-24 | GW29 | GW34 | 2024-04-24 | Crystal Palace v Newcastle |
| 2023-24 | GW29 | GW34 | 2024-04-24 | Everton v Liverpool |
| 2023-24 | GW29 | GW34 | 2024-04-24 | Man Utd v Sheffield Utd |
| 2023-24 | GW29 | GW34 | 2024-04-24 | Wolves v Bournemouth |
| 2023-24 | GW34 | GW37 | 2024-05-15 | Brighton v Chelsea |
| 2023-24 | GW34 | GW37 | 2024-05-15 | Man Utd v Newcastle |
| 2023-24 | GW34 | GW37 | 2024-05-14 | Spurs v Man City |
| 2024-25 | GW29 | GW25 | 2025-02-19 | Aston Villa v Liverpool |
| 2024-25 | GW29 | GW32 | 2025-04-16 | Newcastle v Crystal Palace |
| 2024-25 | GW34 | GW33 | 2025-04-23 | Arsenal v Crystal Palace |
| 2024-25 | GW34 | GW33 | 2025-04-22 | Man City v Aston Villa |
| 2025-26 | GW31 | GW36 | 2026-05-13 | Man City v Crystal Palace |
| 2025-26 | GW31 | GW26 | 2026-02-18 | Wolves v Arsenal |
| 2025-26 | GW34 | GW33 | 2026-04-22 | Bournemouth v Leeds |
| 2025-26 | GW34 | GW33 | 2026-04-21 | Brighton v Chelsea |
| 2025-26 | GW34 | GW33 | 2026-04-22 | Burnley v Man City |
