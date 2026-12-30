# Architecture

How FPL Stats is put together, as of October 2026 (after PR #213). For the clickable version with animated data-flow scenarios, open the [Field Guide](artifacts/README.md).

## The big picture

```
                         ┌───────────────────── EventBridge (5 rules, UTC) ─────────────────────┐
                         │ every 30 min        daily 02:00           daily 04:00  04:30 + 16:00 │
                         ▼                     ▼                     ▼               ▼
 FPL API ───────► ingest_fpl         ingest_player_history   analyze_player_form  analyze_player_xp_v2
 (public)            │    │                   │                     │  ▲               │  ▲
                     │    └──► S3 snapshots   │                     ▼  │               ▼  │
                     └──────────────────────► DynamoDB CacheTable ◄────┴───────────────────┘
                                                   ▲          ▲
                                   cache only      │          │ cache-aside (refetch from FPL on a miss)
                                                   │          │
 Expo app (web via Amplify, iOS, Android) ──► API Gateway HTTP API ──► 14 read Lambdas

 CloudWatch alarms (5 Errors + 1 FPL upstream failures) ──► SNS IngestionAlertsTopic ──► email
```

Three principles hold throughout:

1. **The app only talks to our API.** FPL rate-limits and 403s anything that looks scripted, so every FPL call happens server-side through `make_fpl_session()` (browser User-Agent plus retries on 429/5xx, never on 403) in the shared layer.
2. **Shared data is precomputed; per-team data is cached on demand.** Players, fixtures, form and xP are written by schedules and read straight from DynamoDB. A manager's entry, picks and leagues are fetched from FPL on a cache miss and kept for 30 minutes. The two that move during matches, the entry (GW points, live rank) and gameweek live points, are kept for 60 seconds while a match is live, and otherwise never past the next kickoff (`match_window.cache_expiry`, #182).
3. **Stale beats down.** If an ingest fails, the read routes keep serving the last good cache. If an on-demand FPL fetch fails, the cache-aside routes serve their expired copy, marked `"cache": "stale"`, instead of a 502; DynamoDB's `ttl` is set a week past `expires_at` so that copy is still there (`cache_aside`, #217). Alarms tell you; users don't notice.

## Infrastructure

Everything lives in one CDK stack, `FplStatsStack` (`backend/lib/fpl-stats-stack.ts`), except the Amplify web hosting, which was set up in the console.

| Resource | Configuration | Notes |
| --- | --- | --- |
| DynamoDB `CacheTable` | `pk` (S) + `sk` (S), on-demand, TTL attribute `ttl`, `RemovalPolicy.DESTROY` | Single-table design, no GSIs. Every read knows its key. |
| S3 `SnapshotsBucket` | Versioned, Block Public Access, SSE-S3, `enforceSSL`; Standard → Standard-IA at 30 days; `fpl/bootstrap-static/` deleted at 400 days (the injury-flag and price history, #245), everything else at 90. Each prefix has its own rule, so a new prefix never expires until it is added | Raw FPL payloads, never on the request path. |
| Lambda layer `fpl_schemas` | `backend/layers/fpl_schemas/python/` | Attached to every Lambda except `health`. |
| API Gateway HTTP API | 14 `GET` routes, CORS `*` for GET/OPTIONS, no authorizer; `$default` stage throttled to 20 req/s, burst 40 | Throttle set through a `CfnStage` escape hatch, because CDK only exposes `throttle` on stages added with `addStage()`. |
| EventBridge | 4 rules (below) | Cron times are UTC. |
| CloudWatch | One log group per Lambda (1-week retention), 5 `Errors` alarms, plus a metric filter on each cache-aside route's log group feeding `FplStats/FplUpstreamFailure` and its alarm | All alarms publish to the SNS topic. |
| SNS `IngestionAlertsTopic` | One email subscription | |
| Amplify Hosting | Builds `mobile/` with `npx expo export -p web` per `amplify.yml` | Not in CDK. Custom domain deferred (#162). |

Stack outputs: `ApiBaseUrl`, `CacheTableName`, `SnapshotsBucketName`, `IngestFplFunctionName`. `npm run deploy` writes them to `backend/.deploy-outputs.json`.

### Lambda defaults

`FplPythonFunction` (`backend/lib/fpl-python-function.ts`) wraps `PythonFunction` with the project defaults: Python 3.12, **1024 MB**, 10 s timeout, explicit one-week log group. 1024 MB is deliberate: Lambda allocates CPU in proportion to memory, and at 128 MB the read handlers took 2–5 s for 0.3 s of real work (see [performance](performance.md)). A jest test fails if a read-API function drops below the default.

## Background jobs

| Lambda | Schedule (UTC) | Memory / timeout | What it does |
| --- | --- | --- | --- |
| `ingest_fpl` | every 30 min | 256 MB / 60 s | Fetches `bootstrap-static` and `fixtures` (both or nothing). Writes raw JSON to S3 first, then a slim pydantic-validated subset to `fpl#bootstrap` and `fpl#fixtures`, plus the extra per-player stats to `fpl#player_stats`. |
| `ingest_player_history` | daily 02:00 | 256 MB / 5 min | Calls `element-summary/{id}` for every player (~700, 50 ms apart). Replaces each player's history rows and deletes ids no longer in bootstrap, which is how the yearly id renumbering is handled (#158). Also writes each player's return rates to `fpl#player_returns` (#266), and each finished match's xG per side, summed from its players, to `fpl#fixture_xg`. |
| `ingest_cups` | daily 05:00 | 1024 MB / 60 s | Reads both cups' ties from their Wikipedia articles (FPL and the free football APIs don't have them), simulates the rounds left and stores each club's chance of blanking in the gameweeks the EFL Cup final and FA Cup semi-finals fall on, plus the gameweeks the lost matches could be replayed in as doubles (#312). |
| `analyze_player_form` | daily 04:00 | 256 MB / 60 s | Rolling form over the last 5 GWs and difficulty of the next 5 fixtures (FPL's difficulty rating; ClubELO was dropped in #167). Still calls FPL's `event/{gw}/live` directly (#150). |
| `analyze_player_xp_v2` | daily 04:30 and 16:00 | 512 MB / 60 s | The 16:00 run catches injury flags FPL updates after Friday press conferences, before evening deadlines (#260). Skips if any match kicked off in the last 2 hours (`match_window.py`). Otherwise scans ~21k history rows and writes xP for the next 5 gameweeks whose deadline is still ahead. See [xP model](xp-model.md). |

The analyzers are chained by clock, not by events: they assume the 02:00 ingest finished because they run hours later. Step Functions would make that explicit (#40).

Every writer **prunes what it didn't produce** (`ddb_prune` in the layer): departed players, blanking teams and last season's ids disappear instead of lingering as stale rows.

## DynamoDB key shapes

| `pk` | `sk` | Written by | Read by | Freshness |
| --- | --- | --- | --- | --- |
| `fpl#bootstrap` | `latest` | `ingest_fpl` | almost everything | ≤ 30 min |
| `fpl#fixtures` | `latest` | `ingest_fpl` | `gameweek_current`, `fixtures_upcoming`, `league_table`, match-window guard, analyzers, transfers | ≤ 30 min |
| `fpl#player_stats` | `latest` | `ingest_fpl` | `players_stats` | ≤ 30 min |
| `fpl#player_returns` | `latest` | `ingest_player_history` | `players_stats` | daily |
| `fpl#fixture_xg` | `latest` | `ingest_player_history` | `league_table` | daily |
| `fpl#player_history#{id}` | `gw#{round:03d}#fixture#{fixture}`, `season_summary#{season}` | `ingest_player_history` | xP analyzer, transfers, offline fit scripts | daily |
| `cup#blanks` | `EFL Cup`, `FA Cup` | `ingest_cups` | `fixtures_upcoming` | daily |
| `analytics#player_form` | `{player_id}` | `analyze_player_form` | `analytics_player_form`, transfers | daily |
| `analytics#player_xp_v2` | `{player_id}` | `analyze_player_xp_v2` | `analytics_players_xp`, transfers | daily |
| `analytics#club_ratings` | `latest` | `analyze_player_xp_v2` | `fixtures_upcoming`, transfers | daily |
| `league#live_fixtures` | `latest` | `league_table` | same | TTL 60 s; fetched only while a match is in its live window or still in play |
| `entry#{teamId}` | `latest` | `entry`, transfers | same | TTL 30 min; 60 s while a match is live |
| `entry#{teamId}#gw#{gw}` | `latest` | `entry_gameweek`, transfers | same | TTL 30 min |
| `entry#{teamId}#history` | `latest` | transfers, `entry_chips` | same | TTL 30 min |
| `gameweek#{gw}#live` | `latest` | `gameweek_live` | `gameweek_live` | TTL 30 min; 60 s while a match is live |
| `league#{leagueId}` | `latest` | `league_members` | `league_members` | TTL 30 min |

Things worth knowing:

- `fpl#player_stats` holds the ~34 FPL per-player stats that aren't on `fpl#bootstrap` (cards, saves, xGI, ICT parts, transfers, …), stored columnar (`ids` plus one list per stat) and already in API units. They live apart because adding them to the bootstrap item would push it past DynamoDB's 400 KB item limit; it has its own `PLAYER_STATS_SCHEMA_VERSION`. `/players/stats` gzips its response when the client accepts it, since HTTP APIs don't compress.
- `analytics#club_ratings` holds every club's attack and defence rating. `fixture_outlook.py` in the layer turns them into each fixture's expected goals and its 1–5 difficulty for attackers and for defenders. If the item is missing, the app and Transfers fall back to FPL's difficulty.
- `fpl#player_returns` holds each player's **return rate**: the share of his starts this season worth 5+ points, overall and against easy (FPL difficulty ≤ 2) and hard (≥ 4) opponents. Whole-number percentages, null under 3 starts. It's columnar like `fpl#player_stats`, and `/players/stats` merges its columns in, so the app sees them as three more stats. If the item is missing, the other stats still serve.
- `fpl#bootstrap` is the one item nearly every Lambda reads. Its gameweek **deadlines** decide "current" and "next" everywhere (#173, #174), rather than FPL's `is_current` flag, which reaches the cache up to 30 minutes late.
- The zero-padded round in history sort keys (`gw#007`) keeps them in numeric order.
- Cache-aside items carry both `expires_at` (checked in code) and `ttl` (DynamoDB's background deletion, which can lag by days).
- A missing `analytics#player_xp_v2` row means "no fixture in the horizon", so the analyzer deletes rows for blanking players instead of leaving last week's.
- Every item carries `schema_version` and `fetched_at`. Bump `SCHEMA_VERSION` in the layer when a cached shape changes incompatibly.
- DynamoDB items cap at 400 KB, which is why the full bootstrap lives only in S3 and the table holds a parsed subset. Floats must be converted to `Decimal` before `put_item`, and boto3 returns `Decimal` on read.

## API routes

All routes are `GET`. Lambdas marked **cache-aside** call FPL on a miss; the rest read only the cache, so an FPL outage can't break them.

| Route | Lambda | Type | Used by |
| --- | --- | --- | --- |
| `/health` | `health` | no table access | nothing in the app; smoke tests |
| `/gameweek/current` | `gameweek_current` | cache only | every tab (gameweek banner, ● / ✓ markers), Gameweek fixtures screen |
| `/fixtures/upcoming` | `fixtures_upcoming` | cache only | Players and My Team (gameweek grid, fixture strip and its detail sheet), League (a club's next fixtures), Friends (favourite club shirts), Plan (doubles and blanks to GW38 via `?count=38`) |
| `/league/table` | `league_table` | cache, plus FPL `/fixtures/?event={gw}` during matches | League (the Premier League table as it stands: finished fixtures count from the final whistle via `finished_provisional`, and matches in play count at their current score, shown in each club's `live` block. While a match is on, fresher fixtures are laid over the ingest's, cached 60 s under `league#live_fixtures`, and the top-level `live` flag tells the app to poll. Each club also carries every settled match, oldest first, with opponent, score and xG, for the Form chart; a match's xG is null until the overnight history ingest) |
| `/players` | `players` | cache only | My Team, Players, Transfers, Friend Team |
| `/players/stats` | `players_stats` | cache only | Players and My Team extra columns |
| `/entry/{teamId}` | `entry` | cache-aside, 15 s timeout | My Team, Players, Friends |
| `/entry/{teamId}/chips` | `entry_chips` | cache-aside, 15 s | Plan (chip outlook, #270). Every chip window this season from `fpl#bootstrap` (`chips`; since 2025-26 two per chip, GW1/2–19 and GW20–38), each with the gameweek this team used it in or null, from FPL's `/entry/{id}/history/`; plus every gameweek's deadline and the team's points per gameweek played. 503 until the bootstrap carries chips |
| `/entry/{teamId}/gameweek/{gw}` | `entry_gameweek` | cache-aside, 15 s | My Team, Players, Friend Team. Picks, the gameweek's points and ranks, and FPL's `automatic_subs` once made. The previous gameweek's `overall_rank` drives the rank arrow on the score card |
| `/gameweek/{gw}/live` | `gameweek_live` | cache-aside, 15 s | My Team, Players, Friend Team. Per player: points, minutes, match events (goals, assists, clean sheets, cards, saves, defensive contributions), bonus, BPS, Dream Team, and the provisional bonus worked out from each unconfirmed fixture's BPS (from FPL's `/fixtures/?event={gw}`, not inside `total_points`) |
| `/league/{leagueId}/members` | `league_members` | cache-aside, 15 s | Friends → Import league |
| `/analytics/player/{id}/form` | `analytics_player_form` | cache only | nothing in the app yet |
| `/analytics/players/xp` | `analytics_players_xp` | cache only | xP column on My Team and Players, suggested lineup |
| `/analytics/squad/{teamId}/transfers` | `analyze_transfer_suggestions` | cache-aside, 1024 MB / 30 s | Transfers |

`/analytics/players/xp` corrects precomputed data at read time: the analyzer runs once a day, so the handler reads `fpl#bootstrap` and drops any gameweek whose deadline has passed since. xP moves on at the deadline rather than the next morning.

`/analytics/squad/{teamId}/transfers` is the only heavy work on the request path. It derives free transfers from the manager's history (25/26 rules: bank up to 5, Wildcard and Free Hit preserve them), builds 1- to 5-move bundles, subtracts 4 points per transfer beyond the free count, and ranks by net ΔxP. Query parameters:

| Param | Default | Meaning |
| --- | --- | --- |
| `horizon` | 3 (max 5) | Gameweeks to sum xP over, starting at the next open deadline. |
| `max_transfers` | 2 (max 5) | Largest bundle size considered. |
| `free_transfers` | derived | Overrides the derived count, e.g. after transfers the public history doesn't show yet. The derived count is still returned as `derived_free_transfers`. |
| `positions` | all | Comma-separated FPL `element_type` ids (1 GK, 2 DEF, 3 MID, 4 FWD). |
| `keep` | none | Comma-separated squad player ids never to sell. They still count toward the 3-per-team rule. |

API Gateway's integration timeout is capped at 30 s, so the transfers Lambda's timeout is already at the ceiling.

## The shared layer

`backend/layers/fpl_schemas/python/` holds everything more than one Lambda needs:

| Module | Purpose |
| --- | --- |
| `schemas` | pydantic models for FPL payloads, plus `SCHEMA_VERSION`. |
| `fpl_session` | `make_fpl_session()`: browser User-Agent and retries, so FPL doesn't 403 us. |
| `cache_aside` | Freshness and stale-fallback rules for the on-demand routes, and the `FplUpstreamFailure` log marker the alarm counts. |
| `match_window` | "Is a match live?" (kickoff to +2 h), used to skip analyzer runs. |
| deadline helpers | `open_gameweek_ids`, `current_and_next_gameweek`, `utc_now`. Every "which gameweek?" question goes through these. |
| `ddb_prune` | Deletes rows a writer didn't produce this run. |
| `xp_compute`, `xp_v2`, `xp_v2_features` | The xP maths. |
| `xp_v2_coefficients.json`, `xp_v2_priors.json` | Fitted weights and priors, produced offline by `backend/scripts/fit_xp_v2.py`. |

The layer has its own pytest suite (`backend/layers/fpl_schemas`), run in CI.

## The app

One Expo (React Native + TypeScript) codebase, exported for web and hosted on Amplify. Most use today is the installed web app (PWA) on Android.

| Tab | Screens | Calls |
| --- | --- | --- |
| My Team | Pitch / List views, Yours / Suggested lineup / Wildcard squad | entry → picks → live points, plus players, xP, gameweek |
| Players | Sortable, filterable pool with removable filter chips; your players dimmed | players, xP, your team (to dim owned players), gameweek |
| Transfers | Ranked bundle cards with bank and hit pills; horizon, max transfers, free-transfer, position and keep-player controls | transfers, players, gameweek |
| Friends | Friends list, add by team id, import a classic league, manage, tap a friend to see their squad | one `/entry` per friend, league members, picks/live for Friend Team |
| Settings | Team id, theme (light / dark / system) | gameweek (banner only) |

The Gameweek fixtures screen sits on the root stack above the tabs, so the banner on any tab pushes it and back returns to that tab. On web, `src/navigation/linking.ts` gives every screen a URL path (`/friends/:teamId`, `/gameweek`, …). That puts each navigation into browser history, so the Android back gesture in the installed web app steps back through screens instead of closing the app. Amplify's `404-200` rewrite rule serves `index.html` for those paths on reload.

Client-side plumbing worth knowing (details in [`mobile/CLAUDE.md`](../mobile/CLAUDE.md)):

- **TanStack Query** caches every endpoint and persists it to AsyncStorage (#184), so a reopened app renders its last data instantly and refreshes in the background. Live data goes stale after 1 minute, ingested data after 5. Bump `PERSISTED_CACHE_VERSION` in `src/query/client.ts` when a response shape changes incompatibly.
- Transient API errors are retried (#185).
- All requests go through `requestJson<T>()` in `src/api/http.ts`. The base URL comes from `API_BASE_URL` at bundle time via `app.config.ts`.
- Team id, friends list, column and filter choices live in AsyncStorage on the device. There is no account system and no FPL login.
- Live state ("GW 7 live · 3/10 played", ● playing, ✓ done) is worked out on the device from kickoff times, using the same 2-hour rule as the backend's match-window guard. The app refetches `/gameweek/current` a minute after each deadline and every 10 minutes otherwise.
- The suggested XI is picked on the device from the xP rows.
- The wildcard squad is built on the device too (`src/screens/MyTeam/wildcard.ts`, `squadSolver.ts`): the best 15 under budget, 2/5/5/3 and three-per-club for a chosen metric, solved exactly by a per-position knapsack DP plus branch and bound on the club limit. Bench scores count 10% so money goes on the XI. Budget defaults to current squad value plus bank, since selling prices aren't public.

## CI and deploys

CI (`.github/workflows/ci.yml`) runs on every PR and push to `main`, in four jobs: CDK build + jest; pytest for each Lambda in its own virtualenv (so a missing requirement can't hide behind a shared environment); pytest for the layer; and mobile type-check, lint, Prettier and jest. The `backend/scripts` tests are not run in CI.

There is no CD. Backend deploys are a manual `npm run deploy` from a machine with AWS credentials and Docker. Amplify rebuilds the web app on its own from `main`. See the [operations runbook](operations.md).
