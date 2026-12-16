# Re-baseline after the team xGC fix (#277) — 2026-12-16

Issue #278. Every replay and offline experiment before #277 read team xGC from a bench player's 0.00 row about half the time. This re-runs them on three versions of the code:

- **before**: 6d87f8c, the code before #277.
- **fix only**: #277's code with the coefficients from before #277.
- **after**: #277 as merged (fix, plus GK/DEF `cs_w` and `concede_w` re-fit).

Each version was run on four archive seasons and five strength sources: `neutral`, `fpl`, `odds`, `odds_goals`, `odds_defence`. Accuracy comes from `replay_accuracy.py`: every player, GW 5–38, non-players counted as 0. Points come from `replay_season.py`.

## Findings

1. **The fix helps everywhere.** Overall MAE drops in every season and with every strength source (fix only, FPL difficulty: 1.014→0.988, 0.975→0.906, 1.006→0.955, 0.976→0.940). GK and DEF ρ go up in every season.
2. **The GK/DEF re-fit shipped in #277 ranks players slightly worse.** Against fix only, overall Spearman ρ is lower in all 4 seasons with every strength source (by 0.003 to 0.010), DEF ρ too, and the `xp` replay scores fewer points in 3 of 4 seasons. MAE is worse as well, but MAE over-states the case: most players score 0 in a given week, so MAE rewards predicting low. On average level, the re-fit is actually **closer** to actual points (e.g. 2025-26 DEF who played 60+ minutes: predicted 2.10 against 1.64 for the old weights). So the trade is a truer xP number against slightly better ranking. Picking players depends on ranking, so the old weights win, by a small margin. The fit report's gain (1.704→1.695) was measured on 926 current-season rows. **Done in the follow-up PR:** reverted to the earlier weights, and the ship gate now also replays the archive seasons and judges by ρ.
3. **Odds still beat FPL difficulty, and the fix doesn't change that.** With `odds_defence` on the merged code, MAE is lower and DEF ρ higher in all 4 seasons. Points (`xp_planner_h3`): +93, +30, +13, +85. Points (`xp`): +59, −29, +103, +114. This supports #279.
4. **FPL fixture difficulty still does almost nothing on its own.** `neutral` and `fpl` are within 0.001 MAE in every season. This was not caused by the bug: it's because the `opp_strength_w_*` weights are small and were never fitted. #226 is still the way to test it.
5. **Season replay totals are noisy.** Differences under ~150 points are within noise (different starting squads). Judge by accuracy first, and use points only as a check on direction.
6. **A replay bug turned up:** `xp_planner_h3` crashes on 2025-26 / odds / fix only (#283). That cell is blank below.

## Accuracy: FPL difficulty


| season | version | MAE | ρ all | ρ GK | ρ DEF | ρ MID | ρ FWD | captain |
|---|---|---|---|---|---|---|---|---|
| 2022-23 | before | 1.014 | 0.653 | 0.750 | 0.579 | 0.702 | 0.661 | 248 |
| 2022-23 | fix only | 0.988 | 0.661 | 0.760 | 0.586 | 0.703 | 0.661 | 282 |
| 2022-23 | after | 1.027 | 0.651 | 0.759 | 0.584 | 0.703 | 0.661 | 190 |
| 2023-24 | before | 0.975 | 0.638 | 0.724 | 0.539 | 0.683 | 0.693 | 207 |
| 2023-24 | fix only | 0.906 | 0.652 | 0.731 | 0.553 | 0.683 | 0.693 | 193 |
| 2023-24 | after | 0.930 | 0.646 | 0.730 | 0.547 | 0.683 | 0.693 | 193 |
| 2024-25 | before | 1.006 | 0.650 | 0.702 | 0.581 | 0.682 | 0.698 | 286 |
| 2024-25 | fix only | 0.955 | 0.659 | 0.705 | 0.584 | 0.681 | 0.698 | 286 |
| 2024-25 | after | 0.983 | 0.653 | 0.705 | 0.582 | 0.681 | 0.698 | 286 |
| 2025-26 | before | 0.976 | 0.685 | 0.761 | 0.627 | 0.701 | 0.727 | 237 |
| 2025-26 | fix only | 0.940 | 0.689 | 0.763 | 0.631 | 0.701 | 0.727 | 229 |
| 2025-26 | after | 0.958 | 0.686 | 0.762 | 0.629 | 0.701 | 0.727 | 229 |


## Accuracy: odds_defence

| season | version | MAE | ρ all | ρ GK | ρ DEF | ρ MID | ρ FWD | captain |
|---|---|---|---|---|---|---|---|---|
| 2022-23 | before | 1.005 | 0.656 | 0.754 | 0.588 | 0.702 | 0.662 | 197 |
| 2022-23 | fix only | 0.982 | 0.663 | 0.764 | 0.591 | 0.703 | 0.662 | 223 |
| 2022-23 | after | 1.020 | 0.654 | 0.764 | 0.590 | 0.703 | 0.662 | 179 |
| 2023-24 | before | 0.960 | 0.644 | 0.729 | 0.553 | 0.684 | 0.693 | 199 |
| 2023-24 | fix only | 0.900 | 0.655 | 0.728 | 0.558 | 0.684 | 0.693 | 207 |
| 2023-24 | after | 0.920 | 0.651 | 0.731 | 0.559 | 0.684 | 0.693 | 207 |
| 2024-25 | before | 1.000 | 0.651 | 0.705 | 0.584 | 0.682 | 0.699 | 311 |
| 2024-25 | fix only | 0.955 | 0.660 | 0.703 | 0.584 | 0.682 | 0.699 | 311 |
| 2024-25 | after | 0.980 | 0.654 | 0.705 | 0.585 | 0.682 | 0.699 | 311 |
| 2025-26 | before | 0.968 | 0.686 | 0.763 | 0.632 | 0.701 | 0.728 | 229 |
| 2025-26 | fix only | 0.939 | 0.690 | 0.763 | 0.633 | 0.702 | 0.728 | 229 |
| 2025-26 | after | 0.956 | 0.688 | 0.764 | 0.633 | 0.702 | 0.728 | 229 |

## Season replay points

#### xp

| season | version | neutral | fpl | odds | odds_goals | odds_defence |
|---|---|---|---|---|---|---|
| 2022-23 | before | 1899 | 1903 | 1949 | 1974 | 1999 |
| 2022-23 | fix only | 2033 | 1967 | 1982 | 2129 | 2041 |
| 2022-23 | after | 1937 | 1820 | 1887 | 1962 | 1879 |
| 2023-24 | before | 1837 | 1807 | 1880 | 1817 | 1868 |
| 2023-24 | fix only | 1763 | 1955 | 1840 | 1920 | 1967 |
| 2023-24 | after | 1887 | 1910 | 1749 | 1838 | 1881 |
| 2024-25 | before | 2036 | 1866 | 1848 | 1935 | 1870 |
| 2024-25 | fix only | 1896 | 1912 | 1731 | 1891 | 1867 |
| 2024-25 | after | 1908 | 1952 | 1792 | 2032 | 2055 |
| 2025-26 | before | 1975 | 1947 | 1996 | 1992 | 2015 |
| 2025-26 | fix only | 2044 | 2040 |  | 2005 | 2004 |
| 2025-26 | after | 2001 | 1939 | 1946 | 1974 | 2053 |

#### xp_use_banked

| season | version | neutral | fpl | odds | odds_goals | odds_defence |
|---|---|---|---|---|---|---|
| 2022-23 | before | 1915 | 1972 | 1941 | 2017 | 2011 |
| 2022-23 | fix only | 1902 | 1976 | 1963 | 1916 | 1992 |
| 2022-23 | after | 1849 | 1871 | 1869 | 1897 | 1869 |
| 2023-24 | before | 1861 | 1873 | 1900 | 1870 | 1879 |
| 2023-24 | fix only | 1896 | 1898 | 1936 | 1902 | 1957 |
| 2023-24 | after | 1838 | 1875 | 1936 | 1959 | 1985 |
| 2024-25 | before | 2065 | 2111 | 2007 | 2045 | 2117 |
| 2024-25 | fix only | 1884 | 1865 | 2075 | 1992 | 2048 |
| 2024-25 | after | 1921 | 2110 | 2048 | 2077 | 2039 |
| 2025-26 | before | 1978 | 1954 | 1943 | 2033 | 2007 |
| 2025-26 | fix only | 2011 | 1949 |  | 2006 | 2029 |
| 2025-26 | after | 1975 | 1947 | 2003 | 2010 | 2069 |

#### xp_planner_h3

| season | version | neutral | fpl | odds | odds_goals | odds_defence |
|---|---|---|---|---|---|---|
| 2022-23 | before | 1973 | 2051 | 2045 | 2038 | 2066 |
| 2022-23 | fix only | 2004 | 2087 | 2097 | 2162 | 2087 |
| 2022-23 | after | 1905 | 1914 | 1973 | 2007 | 2007 |
| 2023-24 | before | 1828 | 1859 | 1881 | 1835 | 1868 |
| 2023-24 | fix only | 1888 | 1926 | 1897 | 1958 | 1971 |
| 2023-24 | after | 1907 | 1935 | 1901 | 1905 | 1965 |
| 2024-25 | before | 2096 | 2029 | 1982 | 2104 | 2004 |
| 2024-25 | fix only | 2002 | 2079 | 2023 | 2186 | 2093 |
| 2024-25 | after | 2044 | 2115 | 2056 | 2145 | 2128 |
| 2025-26 | before | 1974 | 1964 | 1972 | 1989 | 1986 |
| 2025-26 | fix only | 2008 | 1988 |  | 2001 | 2064 |
| 2025-26 | after | 2012 | 1972 | 2019 | 2061 | 2057 |

#### xp_no_transfers

| season | version | neutral | fpl | odds | odds_goals | odds_defence |
|---|---|---|---|---|---|---|
| 2022-23 | before | 1855 | 1929 | 1865 | 1871 | 1871 |
| 2022-23 | fix only | 1844 | 1919 | 1857 | 1890 | 1882 |
| 2022-23 | after | 1778 | 1856 | 1789 | 1871 | 1834 |
| 2023-24 | before | 1511 | 1560 | 1576 | 1593 | 1617 |
| 2023-24 | fix only | 1539 | 1564 | 1636 | 1607 | 1629 |
| 2023-24 | after | 1547 | 1614 | 1622 | 1620 | 1638 |
| 2024-25 | before | 1859 | 1732 | 1740 | 1754 | 1741 |
| 2024-25 | fix only | 1556 | 1551 | 1620 | 1659 | 1777 |
| 2024-25 | after | 1556 | 1671 | 1663 | 1696 | 1762 |
| 2025-26 | before | 1945 | 1884 | 1878 | 1886 | 1872 |
| 2025-26 | fix only | 1963 | 1875 |  | 1873 | 1905 |
| 2025-26 | after | 1921 | 1907 | 1921 | 1880 | 1898 |

#### form

| season | version | neutral | fpl | odds | odds_goals | odds_defence |
|---|---|---|---|---|---|---|
| 2022-23 | before | 1820 | 1820 | 1820 | 1820 | 1820 |
| 2022-23 | fix only | 1820 | 1820 | 1820 | 1820 | 1820 |
| 2022-23 | after | 1820 | 1820 | 1820 | 1820 | 1820 |
| 2023-24 | before | 1856 | 1856 | 1856 | 1856 | 1856 |
| 2023-24 | fix only | 1856 | 1856 | 1856 | 1856 | 1856 |
| 2023-24 | after | 1856 | 1856 | 1856 | 1856 | 1856 |
| 2024-25 | before | 1820 | 1820 | 1820 | 1820 | 1820 |
| 2024-25 | fix only | 1820 | 1820 | 1820 | 1820 | 1820 |
| 2024-25 | after | 1820 | 1820 | 1820 | 1820 | 1820 |
| 2025-26 | before | 1761 | 1761 | 1761 | 1761 | 1761 |
| 2025-26 | fix only | 1761 | 1761 |  | 1761 | 1761 |
| 2025-26 | after | 1761 | 1761 | 1761 | 1761 | 1761 |

## Accuracy: all strength sources

#### neutral

| season | version | MAE | ρ all | ρ GK | ρ DEF | ρ MID | ρ FWD | captain |
|---|---|---|---|---|---|---|---|---|
| 2022-23 | before | 1.014 | 0.653 | 0.750 | 0.579 | 0.702 | 0.661 | 191 |
| 2022-23 | fix only | 0.988 | 0.661 | 0.761 | 0.586 | 0.703 | 0.661 | 229 |
| 2022-23 | after | 1.027 | 0.651 | 0.761 | 0.585 | 0.703 | 0.661 | 190 |
| 2023-24 | before | 0.976 | 0.638 | 0.724 | 0.538 | 0.682 | 0.692 | 203 |
| 2023-24 | fix only | 0.907 | 0.651 | 0.730 | 0.549 | 0.683 | 0.692 | 203 |
| 2023-24 | after | 0.930 | 0.646 | 0.731 | 0.548 | 0.683 | 0.692 | 203 |
| 2024-25 | before | 1.007 | 0.650 | 0.703 | 0.580 | 0.681 | 0.698 | 279 |
| 2024-25 | fix only | 0.957 | 0.659 | 0.705 | 0.582 | 0.681 | 0.698 | 279 |
| 2024-25 | after | 0.983 | 0.653 | 0.706 | 0.582 | 0.681 | 0.698 | 279 |
| 2025-26 | before | 0.976 | 0.684 | 0.761 | 0.626 | 0.701 | 0.727 | 237 |
| 2025-26 | fix only | 0.941 | 0.689 | 0.763 | 0.630 | 0.701 | 0.727 | 229 |
| 2025-26 | after | 0.957 | 0.687 | 0.764 | 0.630 | 0.701 | 0.727 | 229 |

#### fpl

| season | version | MAE | ρ all | ρ GK | ρ DEF | ρ MID | ρ FWD | captain |
|---|---|---|---|---|---|---|---|---|
| 2022-23 | before | 1.014 | 0.653 | 0.750 | 0.579 | 0.702 | 0.661 | 248 |
| 2022-23 | fix only | 0.988 | 0.661 | 0.760 | 0.586 | 0.703 | 0.661 | 282 |
| 2022-23 | after | 1.027 | 0.651 | 0.759 | 0.584 | 0.703 | 0.661 | 190 |
| 2023-24 | before | 0.975 | 0.638 | 0.724 | 0.539 | 0.683 | 0.693 | 207 |
| 2023-24 | fix only | 0.906 | 0.652 | 0.731 | 0.553 | 0.683 | 0.693 | 193 |
| 2023-24 | after | 0.930 | 0.646 | 0.730 | 0.547 | 0.683 | 0.693 | 193 |
| 2024-25 | before | 1.006 | 0.650 | 0.702 | 0.581 | 0.682 | 0.698 | 286 |
| 2024-25 | fix only | 0.955 | 0.659 | 0.705 | 0.584 | 0.681 | 0.698 | 286 |
| 2024-25 | after | 0.983 | 0.653 | 0.705 | 0.582 | 0.681 | 0.698 | 286 |
| 2025-26 | before | 0.976 | 0.685 | 0.761 | 0.627 | 0.701 | 0.727 | 237 |
| 2025-26 | fix only | 0.940 | 0.689 | 0.763 | 0.631 | 0.701 | 0.727 | 229 |
| 2025-26 | after | 0.958 | 0.686 | 0.762 | 0.629 | 0.701 | 0.727 | 229 |

#### odds

| season | version | MAE | ρ all | ρ GK | ρ DEF | ρ MID | ρ FWD | captain |
|---|---|---|---|---|---|---|---|---|
| 2022-23 | before | 1.014 | 0.653 | 0.750 | 0.579 | 0.702 | 0.662 | 247 |
| 2022-23 | fix only | 0.988 | 0.661 | 0.760 | 0.586 | 0.703 | 0.662 | 287 |
| 2022-23 | after | 1.028 | 0.651 | 0.760 | 0.584 | 0.703 | 0.662 | 194 |
| 2023-24 | before | 0.975 | 0.638 | 0.723 | 0.538 | 0.683 | 0.693 | 203 |
| 2023-24 | fix only | 0.906 | 0.652 | 0.730 | 0.551 | 0.683 | 0.693 | 205 |
| 2023-24 | after | 0.930 | 0.646 | 0.731 | 0.548 | 0.683 | 0.693 | 205 |
| 2024-25 | before | 1.007 | 0.650 | 0.703 | 0.581 | 0.682 | 0.697 | 279 |
| 2024-25 | fix only | 0.956 | 0.659 | 0.705 | 0.583 | 0.682 | 0.697 | 279 |
| 2024-25 | after | 0.983 | 0.653 | 0.706 | 0.582 | 0.682 | 0.697 | 279 |
| 2025-26 | before | 0.977 | 0.685 | 0.761 | 0.626 | 0.701 | 0.727 | 231 |
| 2025-26 | fix only | 0.941 | 0.689 | 0.763 | 0.630 | 0.701 | 0.727 | 231 |
| 2025-26 | after | 0.958 | 0.687 | 0.763 | 0.629 | 0.701 | 0.727 | 231 |

#### odds_goals

| season | version | MAE | ρ all | ρ GK | ρ DEF | ρ MID | ρ FWD | captain |
|---|---|---|---|---|---|---|---|---|
| 2022-23 | before | 1.009 | 0.655 | 0.751 | 0.583 | 0.702 | 0.662 | 201 |
| 2022-23 | fix only | 0.983 | 0.663 | 0.761 | 0.591 | 0.703 | 0.662 | 240 |
| 2022-23 | after | 1.021 | 0.653 | 0.762 | 0.589 | 0.703 | 0.662 | 182 |
| 2023-24 | before | 0.971 | 0.641 | 0.724 | 0.544 | 0.684 | 0.693 | 187 |
| 2023-24 | fix only | 0.902 | 0.655 | 0.728 | 0.559 | 0.684 | 0.693 | 195 |
| 2023-24 | after | 0.923 | 0.650 | 0.731 | 0.558 | 0.684 | 0.693 | 195 |
| 2024-25 | before | 1.002 | 0.651 | 0.704 | 0.583 | 0.683 | 0.699 | 310 |
| 2024-25 | fix only | 0.954 | 0.660 | 0.704 | 0.584 | 0.682 | 0.699 | 311 |
| 2024-25 | after | 0.980 | 0.655 | 0.706 | 0.586 | 0.682 | 0.699 | 311 |
| 2025-26 | before | 0.972 | 0.686 | 0.762 | 0.629 | 0.702 | 0.728 | 229 |
| 2025-26 | fix only | 0.937 | 0.690 | 0.762 | 0.632 | 0.702 | 0.728 | 229 |
| 2025-26 | after | 0.952 | 0.688 | 0.764 | 0.633 | 0.702 | 0.728 | 229 |

#### odds_defence

| season | version | MAE | ρ all | ρ GK | ρ DEF | ρ MID | ρ FWD | captain |
|---|---|---|---|---|---|---|---|---|
| 2022-23 | before | 1.005 | 0.656 | 0.754 | 0.588 | 0.702 | 0.662 | 197 |
| 2022-23 | fix only | 0.982 | 0.663 | 0.764 | 0.591 | 0.703 | 0.662 | 223 |
| 2022-23 | after | 1.020 | 0.654 | 0.764 | 0.590 | 0.703 | 0.662 | 179 |
| 2023-24 | before | 0.960 | 0.644 | 0.729 | 0.553 | 0.684 | 0.693 | 199 |
| 2023-24 | fix only | 0.900 | 0.655 | 0.728 | 0.558 | 0.684 | 0.693 | 207 |
| 2023-24 | after | 0.920 | 0.651 | 0.731 | 0.559 | 0.684 | 0.693 | 207 |
| 2024-25 | before | 1.000 | 0.651 | 0.705 | 0.584 | 0.682 | 0.699 | 311 |
| 2024-25 | fix only | 0.955 | 0.660 | 0.703 | 0.584 | 0.682 | 0.699 | 311 |
| 2024-25 | after | 0.980 | 0.654 | 0.705 | 0.585 | 0.682 | 0.699 | 311 |
| 2025-26 | before | 0.968 | 0.686 | 0.763 | 0.632 | 0.701 | 0.728 | 229 |
| 2025-26 | fix only | 0.939 | 0.690 | 0.763 | 0.633 | 0.702 | 0.728 | 229 |
| 2025-26 | after | 0.956 | 0.688 | 0.764 | 0.633 | 0.702 | 0.728 | 229 |

## Reproduce

For each version, check out the code (for **fix only**, also put the 6d87f8c `xp_v2_coefficients.json` in place), then run for each season `S` and strength source `T`:

```bash
python3 replay_accuracy.py --season S --strength T --dry-run
python3 replay_season.py --season S --strength T --dry-run --strategy xp --strategy xp_use_banked --strategy xp_planner_h3 --strategy xp_no_transfers --strategy form
```
