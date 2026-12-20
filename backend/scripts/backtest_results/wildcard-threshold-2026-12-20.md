# Wildcard threshold sweep (#311) — 2026-12-20

Strategy `xp` (one transfer a week), wildcard only. Each cell: season points, then the weeks the wildcards were played. *vs last week* is the points gained over waiting for the window's last week.

## 3-week horizon

| threshold | 2023-24 | 2024-25 | 2025-26 | total | vs last week |
|---|---|---|---|---|---|
| ≥ 0 | 1931 (GW6, GW21) | 2053 (GW6, GW20) | 1957 (GW6, GW20) | 5941 | +122 |
| ≥ 4 | 1977 (GW7, GW21) | 2048 (GW8, GW20) | 2025 (GW18, GW28) | 6050 | +231 |
| ≥ 8 | 2009 (GW9, GW21) | 2093 (GW11, GW22) | 1976 (GW19, GW29) | 6078 | +259 |
| ≥ 12 | 2006 (GW10, GW35) | 2026 (GW13, GW22) | 1951 (GW19, GW35) | 5983 | +164 |
| ≥ 16 | 2021 (GW17, GW35) | 2040 (GW16, GW23) | 1951 (GW19, GW35) | 6012 | +193 |
| ≥ 20 | 1981 (GW20, GW35) | 1910 (GW19, GW38) | 1975 (GW19, GW38) | 5866 | +47 |
| ≥ 25 | 1934 (GW20, GW38) | 1910 (GW19, GW38) | 1975 (GW19, GW38) | 5819 | +0 |
| ≥ 30 | 1934 (GW20, GW38) | 1910 (GW19, GW38) | 1975 (GW19, GW38) | 5819 | +0 |
| ≥ 40 | 1934 (GW20, GW38) | 1910 (GW19, GW38) | 1975 (GW19, GW38) | 5819 | +0 |
| last week | 1934 (GW20, GW38) | 1910 (GW19, GW38) | 1975 (GW19, GW38) | 5819 | +0 |

## 5-week horizon

| threshold | 2023-24 | 2024-25 | 2025-26 | total | vs last week |
|---|---|---|---|---|---|
| ≥ 0 | 1950 (GW6, GW21) | 2136 (GW6, GW20) | 1889 (GW6, GW20) | 5975 | -30 |
| ≥ 4 | 1950 (GW6, GW21) | 2125 (GW7, GW20) | 2000 (GW8, GW26) | 6075 | +70 |
| ≥ 8 | 1978 (GW9, GW21) | 2109 (GW9, GW20) | 1990 (GW9, GW27) | 6077 | +72 |
| ≥ 12 | 1994 (GW10, GW21) | 1968 (GW11, GW20) | 1957 (GW19, GW32) | 5919 | -86 |
| ≥ 16 | 1994 (GW10, GW21) | 1968 (GW11, GW20) | 1973 (GW19, GW38) | 5935 | -70 |
| ≥ 20 | 1945 (GW14, GW21) | 1968 (GW11, GW20) | 1973 (GW19, GW38) | 5886 | -119 |
| ≥ 25 | 1945 (GW14, GW21) | 2018 (GW19, GW38) | 1973 (GW19, GW38) | 5936 | -69 |
| ≥ 30 | 2048 (GW17, GW38) | 2018 (GW19, GW38) | 1973 (GW19, GW38) | 6039 | +34 |
| ≥ 40 | 2014 (GW20, GW38) | 2018 (GW19, GW38) | 1973 (GW19, GW38) | 6005 | +0 |
| last week | 2014 (GW20, GW38) | 2018 (GW19, GW38) | 1973 (GW19, GW38) | 6005 | +0 |

## Conclusion

- **3 weeks over 5.** On the 3-week horizon every threshold from 4 to 16 beats holding the wildcard to the window's last week, by 164–259 points over three seasons (about 55–85 a season). On the 5-week horizon only 4 and 8 beat it, and the rest lose to waiting.
- **The app calls a wildcard "worth it" at 8 points or more over 3 weeks** (`WILDCARD_WORTH_IT_POINTS` in `mobile/src/chips/wildcard.ts`). It is the best total on the 3-week horizon and the only threshold that gains on both.
- **Read it as a plateau, not a peak.** Three seasons is a small sample, and the season totals move by ±50 between neighbouring thresholds. The robust finding is that a moderate line beats sitting on the wildcard.
- **Simplifications.** The replay transfers one a week, never banking free transfers, and plays no other chip. The app instead compares against the best suggested plan for your real free transfers.
