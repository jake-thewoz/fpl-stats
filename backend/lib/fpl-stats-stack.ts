import * as path from 'path';
import * as cdk from 'aws-cdk-lib/core';
import {
  AttributeType,
  BillingMode,
  Table,
  TableEncryption,
} from 'aws-cdk-lib/aws-dynamodb';
import {
  CfnStage,
  CorsHttpMethod,
  HttpApi,
  HttpMethod,
} from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { ComparisonOperator, Metric, TreatMissingData } from 'aws-cdk-lib/aws-cloudwatch';
import { SnsAction } from 'aws-cdk-lib/aws-cloudwatch-actions';
import { Rule, Schedule } from 'aws-cdk-lib/aws-events';
import { LambdaFunction as LambdaTarget } from 'aws-cdk-lib/aws-events-targets';
import { Code, LayerVersion, Runtime } from 'aws-cdk-lib/aws-lambda';
import { FilterPattern, MetricFilter } from 'aws-cdk-lib/aws-logs';
import {
  BlockPublicAccess,
  Bucket,
  BucketEncryption,
  StorageClass,
} from 'aws-cdk-lib/aws-s3';
import { Topic } from 'aws-cdk-lib/aws-sns';
import { EmailSubscription } from 'aws-cdk-lib/aws-sns-subscriptions';
import { Construct } from 'constructs';
import { FplPythonFunction } from './fpl-python-function';

const ALERT_EMAIL = 'jake.thewoz@gmail.com';

// Logged by cache_aside.log_upstream_failure on every failed FPL fetch in
// a read route. Must match UPSTREAM_FAILURE_MARKER in that module.
export const UPSTREAM_FAILURE_MARKER = 'FplUpstreamFailure';
export const UPSTREAM_FAILURE_METRIC_NAMESPACE = 'FplStats';
const UPSTREAM_FAILURE_PERIOD = cdk.Duration.minutes(30);
const UPSTREAM_FAILURE_THRESHOLD = 5;

// Snapshot bucket prefixes, matching the ingest Lambda's S3 keys.
export const BOOTSTRAP_SNAPSHOT_PREFIX = 'fpl/bootstrap-static/';
const FIXTURES_SNAPSHOT_PREFIX = 'fpl/fixtures/';
const CLUBELO_SNAPSHOT_PREFIX = 'clubelo/';
// A season plus a margin, so last season's flag history survives the rollover.
export const BOOTSTRAP_SNAPSHOT_EXPIRATION_DAYS = 400;
export const SNAPSHOT_EXPIRATION_DAYS = 90;
const SNAPSHOT_TRANSITION_DAYS = 30;
const SNAPSHOT_NONCURRENT_EXPIRATION_DAYS = 30;
const SNAPSHOT_ABORT_UPLOAD_DAYS = 7;

// Applies to every route on the public API (requests per second, steady
// and burst). Far above friends-and-family traffic, low enough that a
// scraper hammering the 1024 MB transfers Lambda can't run up the bill.
// Excess requests get HTTP 429 without invoking any Lambda.
export const API_THROTTLE_RATE_LIMIT = 20;
export const API_THROTTLE_BURST_LIMIT = 40;

// xP analyzer runs (UTC). The early run follows the 04:00 form analyzer
// in the post-match quiet window. The afternoon run catches injury flags
// FPL updates after Friday press conferences: in GW1-11 of 2026-27 it
// would have caught 98 of the 103 flag changes that landed after the
// early run and before a deadline (#245, #260). Friday deadlines are
// 17:30 or 18:30 UTC, and ingest snapshots currently land at :18 and :48
// (a rate rule keeps the phase it was created with), so 16:00
// reads the 15:48 snapshot at least 90 minutes before any of them.
export const XP_DAILY_RUN = { hour: '4', minute: '30' };
export const XP_PRE_DEADLINE_RUN = { hour: '16', minute: '0' };

const CLOCK_FIELD_WIDTH = 2;
const formatUtcTime = (time: { hour: string; minute: string }) =>
  `${time.hour.padStart(CLOCK_FIELD_WIDTH, '0')}:${time.minute.padStart(CLOCK_FIELD_WIDTH, '0')} UTC`;

export class FplStatsStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const cacheTable = new Table(this, 'CacheTable', {
      partitionKey: { name: 'pk', type: AttributeType.STRING },
      sortKey: { name: 'sk', type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      encryption: TableEncryption.AWS_MANAGED,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      // Native TTL — items with a numeric `ttl` attribute (unix seconds) are
      // eventually garbage-collected by DynamoDB. Items without it are
      // unaffected, so bootstrap/fixtures rows stay put.
      timeToLiveAttribute: 'ttl',
    });

    // Cold archive of raw FPL + external payloads. Written by ingest-style
    // Lambdas (Phase 3), read by analyzer Lambdas and Athena — never on the
    // request path. Bootstrap snapshots are the only record of when injury
    // flags and prices changed, so they outlive a season (#245); the rest
    // expires sooner. S3 rules can't exclude a prefix, so each prefix has
    // its own rule: a new prefix gets no expiry until it's added here.
    const transitionToInfrequentAccess = [
      {
        storageClass: StorageClass.INFREQUENT_ACCESS,
        transitionAfter: cdk.Duration.days(SNAPSHOT_TRANSITION_DAYS),
      },
    ];
    const snapshotRule = (id: string, prefix: string, expirationDays: number) => ({
      id,
      prefix,
      enabled: true,
      transitions: transitionToInfrequentAccess,
      expiration: cdk.Duration.days(expirationDays),
      noncurrentVersionExpiration: cdk.Duration.days(SNAPSHOT_NONCURRENT_EXPIRATION_DAYS),
      abortIncompleteMultipartUploadAfter: cdk.Duration.days(SNAPSHOT_ABORT_UPLOAD_DAYS),
    });
    const snapshotsBucket = new Bucket(this, 'SnapshotsBucket', {
      versioned: true,
      encryption: BucketEncryption.S3_MANAGED,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      lifecycleRules: [
        snapshotRule('keep-bootstrap', BOOTSTRAP_SNAPSHOT_PREFIX, BOOTSTRAP_SNAPSHOT_EXPIRATION_DAYS),
        snapshotRule('expire-fixtures', FIXTURES_SNAPSHOT_PREFIX, SNAPSHOT_EXPIRATION_DAYS),
        snapshotRule('expire-clubelo', CLUBELO_SNAPSHOT_PREFIX, SNAPSHOT_EXPIRATION_DAYS),
      ],
    });

    const fplSchemasLayer = new LayerVersion(this, 'FplSchemasLayer', {
      code: Code.fromAsset(
        path.join(__dirname, '..', 'layers', 'fpl_schemas'),
        {
          // Keep the runtime zip tight: exclude test scaffolding and
          // any local dev/test byproducts so only `python/` ships.
          exclude: [
            'tests',
            'conftest.py',
            'requirements-dev.txt',
            '.venv',
            '__pycache__',
            '.pytest_cache',
          ],
        },
      ),
      compatibleRuntimes: [Runtime.PYTHON_3_12],
      description:
        'Shared pydantic schemas + SCHEMA_VERSION + match-window helper for cached FPL entities.',
    });

    const healthFn = new FplPythonFunction(this, 'Health', {
      name: 'health',
      description: 'Health-check Lambda — returns ok + current UTC time.',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
      },
    });

    const ingestFn = new FplPythonFunction(this, 'IngestFpl', {
      name: 'ingest_fpl',
      description:
        'Scheduled ingestion — fetch FPL bootstrap-static + fixtures, archive raw JSON to S3, cache parsed data to DDB.',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
        SNAPSHOTS_BUCKET_NAME: snapshotsBucket.bucketName,
      },
      memorySize: 256,
      timeout: cdk.Duration.seconds(60),
      layers: [fplSchemasLayer],
    });
    cacheTable.grantReadWriteData(ingestFn);
    snapshotsBucket.grantPut(ingestFn);

    const ingestPlayerHistoryFn = new FplPythonFunction(
      this,
      'IngestPlayerHistory',
      {
        name: 'ingest_player_history',
        description:
          'Scheduled daily ingestion — pulls per-player history (xG, xA, xGI, xGC, defcon counts) from /element-summary/{id}/ for ~700 players. Inputs to the v2 xP model.',
        environment: {
          CACHE_TABLE_NAME: cacheTable.tableName,
        },
        // ~700 sequential GETs at 50ms inter-call sleep + per-player
        // batch_writer puts. Headroom: timeout 5min, memory 256MB.
        memorySize: 256,
        timeout: cdk.Duration.minutes(5),
        layers: [fplSchemasLayer],
      },
    );
    cacheTable.grantReadWriteData(ingestPlayerHistoryFn);

    const ingestCupsFn = new FplPythonFunction(this, 'IngestCups', {
      name: 'ingest_cups',
      description:
        'Scheduled daily ingestion — reads cup ties from Wikipedia and stores each club\'s chance of a cup-driven blank gameweek.',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
      },
      timeout: cdk.Duration.seconds(60),
      layers: [fplSchemasLayer],
    });
    cacheTable.grantReadWriteData(ingestCupsFn);

    const gameweekCurrentFn = new FplPythonFunction(this, 'GameweekCurrent', {
      name: 'gameweek_current',
      description: 'Read API — returns current gameweek + its fixtures.',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
      },
      layers: [fplSchemasLayer],
    });
    cacheTable.grantReadData(gameweekCurrentFn);

    const fixturesUpcomingFn = new FplPythonFunction(this, 'FixturesUpcoming', {
      name: 'fixtures_upcoming',
      description:
        'Read API — every club\'s fixtures and FPL difficulty for the next three gameweeks.',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
      },
      layers: [fplSchemasLayer],
    });
    cacheTable.grantReadData(fixturesUpcomingFn);

    const leagueTableFn = new FplPythonFunction(this, 'LeagueTable', {
      name: 'league_table',
      description:
        'Read API — GET /league/table. The Premier League table worked out from cached fixture results, live while matches are on.',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
      },
      layers: [fplSchemasLayer],
    });
    // Writes the live-fixtures overlay it fetches from FPL during matches.
    cacheTable.grantReadWriteData(leagueTableFn);

    const playersFn = new FplPythonFunction(this, 'Players', {
      name: 'players',
      description: 'Read API — returns a summarized player list, filterable by team/position.',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
      },
      layers: [fplSchemasLayer],
    });
    cacheTable.grantReadData(playersFn);

    const playersStatsFn = new FplPythonFunction(this, 'PlayersStats', {
      name: 'players_stats',
      description:
        'Read API — GET /players/stats. The FPL per-player stats beyond /players, one list per stat, for the extra Players-list columns.',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
      },
      layers: [fplSchemasLayer],
    });
    cacheTable.grantReadData(playersStatsFn);

    const entryFn = new FplPythonFunction(this, 'Entry', {
      name: 'entry',
      description: 'Read API — cache-aside GET /entry/{teamId} backed by FPL.',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
        ENTRY_TTL_SECONDS: '1800',
        // While a match is live: GW points and live rank move by the minute.
        ENTRY_LIVE_TTL_SECONDS: '60',
      },
      timeout: cdk.Duration.seconds(15),
      layers: [fplSchemasLayer],
    });
    cacheTable.grantReadWriteData(entryFn);

    const entryChipsFn = new FplPythonFunction(this, 'EntryChips', {
      name: 'entry_chips',
      description:
        'Read API — GET /entry/{teamId}/chips: chip windows from the bootstrap, and which this team has used (cache-aside FPL history).',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
        HISTORY_TTL_SECONDS: '1800',
      },
      timeout: cdk.Duration.seconds(15),
      layers: [fplSchemasLayer],
    });
    cacheTable.grantReadWriteData(entryChipsFn);

    const entryGameweekFn = new FplPythonFunction(this, 'EntryGameweek', {
      name: 'entry_gameweek',
      description:
        'Read API — cache-aside GET /entry/{teamId}/gameweek/{gw} (picks + points).',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
        PICKS_TTL_SECONDS: '1800',
      },
      timeout: cdk.Duration.seconds(15),
      layers: [fplSchemasLayer],
    });
    cacheTable.grantReadWriteData(entryGameweekFn);

    const gameweekLiveFn = new FplPythonFunction(this, 'GameweekLive', {
      name: 'gameweek_live',
      description:
        'Read API — cache-aside GET /gameweek/{gw}/live (per-player points, minutes, match events, provisional bonus).',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
        GAMEWEEK_LIVE_TTL_SECONDS: '1800',
        GAMEWEEK_LIVE_LIVE_TTL_SECONDS: '60',
      },
      timeout: cdk.Duration.seconds(15),
      layers: [fplSchemasLayer],
    });
    cacheTable.grantReadWriteData(gameweekLiveFn);

    const leagueMembersFn = new FplPythonFunction(this, 'LeagueMembers', {
      name: 'league_members',
      description:
        'Read API — cache-aside GET /league/{leagueId}/members for classic-league import.',
      environment: {
        CACHE_TABLE_NAME: cacheTable.tableName,
        LEAGUE_TTL_SECONDS: '1800',
      },
      timeout: cdk.Duration.seconds(15),
      layers: [fplSchemasLayer],
    });
    cacheTable.grantReadWriteData(leagueMembersFn);

    const analyzePlayerFormFn = new FplPythonFunction(
      this,
      'AnalyzePlayerForm',
      {
        name: 'analyze_player_form',
        description:
          'Scheduled analyzer — writes rolling form + upcoming fixture difficulty per player to analytics#player_form.',
        environment: {
          CACHE_TABLE_NAME: cacheTable.tableName,
          RECENT_GW_COUNT: '5',
          UPCOMING_FIXTURES_COUNT: '5',
        },
        memorySize: 256,
        timeout: cdk.Duration.seconds(60),
        layers: [fplSchemasLayer],
      },
    );
    cacheTable.grantReadWriteData(analyzePlayerFormFn);

    const analyzePlayerXpV2Fn = new FplPythonFunction(
      this,
      'AnalyzePlayerXpV2',
      {
        name: 'analyze_player_xp_v2',
        description:
          'Scheduled analyzer (shadow mode) — writes per-component v2 xP for the upcoming gameweek to analytics#player_xp_v2. Runs alongside the v1 analyzer; v1 stays the source of truth for downstream readers until Phase 6 (#117) flips them.',
        environment: {
          CACHE_TABLE_NAME: cacheTable.tableName,
        },
        // Scans every history row (~25k by season end) + computes
        // per-component xP for ~700 players in pure Python (no numpy).
        // 256 MB stopped being enough when stale prior-season rows grew
        // the table to ~32k: runs hit 241 MB and timed out at 60 s every
        // night from late July. 512 MB doubles both memory and vCPU share.
        memorySize: 512,
        timeout: cdk.Duration.seconds(60),
        layers: [fplSchemasLayer],
      },
    );
    cacheTable.grantReadWriteData(analyzePlayerXpV2Fn);

    const analyticsPlayerFormFn = new FplPythonFunction(
      this,
      'AnalyticsPlayerForm',
      {
        name: 'analytics_player_form',
        description:
          'Read API — GET /analytics/player/{id}/form. Returns the player-form analyzer output for a single player.',
        environment: {
          CACHE_TABLE_NAME: cacheTable.tableName,
        },
        layers: [fplSchemasLayer],
      },
    );
    cacheTable.grantReadData(analyticsPlayerFormFn);

    const analyticsPlayersXpFn = new FplPythonFunction(
      this,
      'AnalyticsPlayersXp',
      {
        name: 'analytics_players_xp',
        description:
          'Read API — GET /analytics/players/xp. Returns slim per-player xP rows for the upcoming gameweek.',
        environment: {
          CACHE_TABLE_NAME: cacheTable.tableName,
        },
        layers: [fplSchemasLayer],
      },
    );
    cacheTable.grantReadData(analyticsPlayersXpFn);

    const analyzeTransferSuggestionsFn = new FplPythonFunction(
      this,
      'AnalyzeTransferSuggestions',
      {
        name: 'analyze_transfer_suggestions',
        description:
          'Read API — GET /analytics/squad/{teamId}/transfers. On-demand single-transfer suggestions across the next N gameweeks. Supports ?model=v2 for the per-component model (#117) which scans ~21k history rows + per-player feature pass.',
        environment: {
          CACHE_TABLE_NAME: cacheTable.tableName,
        },
        // 1024 MB picked over 256 MB after #117 (#125) showed the v2 path
        // timing out at 15 s with 256 MB. Lambda CPU scales linearly with
        // memory; 1024 MB gives ~4× the vCPU share of 256 MB, which is
        // what lets the 700-player feature loop finish on time. v1 calls
        // are unaffected by the runtime cost (still finish in <1 s) but
        // do pay 4× per-100ms billing — well within free-tier budget.
        memorySize: 1024,
        // 30 s lets the v2 path absorb a slow DDB Scan (10+ pages over
        // ~21k history rows) plus a cold cache-aside FPL fetch. v1 still
        // completes in ~3 s; v2 typically ~5-8 s.
        timeout: cdk.Duration.seconds(30),
        layers: [fplSchemasLayer],
      },
    );
    // Read-write: reads cached entry/picks/bootstrap/fixtures + analyzer
    // outputs; writes back when entry/picks fall through to FPL (cache-aside).
    cacheTable.grantReadWriteData(analyzeTransferSuggestionsFn);

    new Rule(this, 'IngestSchedule', {
      description: 'Trigger FPL ingestion every 30 minutes.',
      schedule: Schedule.rate(cdk.Duration.minutes(30)),
      targets: [new LambdaTarget(ingestFn)],
    });

    // Daily, so the League tab's xG and the xP model see a match the
    // morning after it's played: weekly runs left Sunday and Monday games
    // out for most of a week. 02:00 UTC sits after the evening's matches and
    // their BPS settling, and before the analyzers (04:00 on). About 13k
    // writes a run midway through the season, 28k by its end: well under $1 a month.
    new Rule(this, 'IngestPlayerHistorySchedule', {
      description:
        'Trigger per-player history ingestion daily at 02:00 UTC.',
      schedule: Schedule.cron({ minute: '0', hour: '2' }),
      targets: [new LambdaTarget(ingestPlayerHistoryFn)],
    });

    // After the evening's cup ties, once editors have filled in the scores.
    new Rule(this, 'IngestCupsSchedule', {
      description: 'Trigger cup-tie ingestion daily at 05:00 UTC.',
      schedule: Schedule.cron({ minute: '0', hour: '5' }),
      targets: [new LambdaTarget(ingestCupsFn)],
    });

    new Rule(this, 'AnalyzePlayerFormSchedule', {
      description:
        'Trigger player-form analyzer daily at 04:00 UTC (post-match quiet window).',
      schedule: Schedule.cron({ minute: '0', hour: '4' }),
      targets: [new LambdaTarget(analyzePlayerFormFn)],
    });

    // The match-window guard skips a run while a match is live; the next
    // scheduled run picks up the work. On Saturdays the afternoon run is
    // usually skipped, which is harmless: that gameweek's deadline has passed.
    new Rule(this, 'AnalyzePlayerXpV2Schedule', {
      description: `Trigger player-xP-v2 analyzer daily at ${formatUtcTime(XP_DAILY_RUN)}.`,
      schedule: Schedule.cron(XP_DAILY_RUN),
      targets: [new LambdaTarget(analyzePlayerXpV2Fn)],
    });

    new Rule(this, 'AnalyzePlayerXpV2PreDeadlineSchedule', {
      description: `Re-run player-xP-v2 analyzer daily at ${formatUtcTime(XP_PRE_DEADLINE_RUN)} so afternoon injury news reaches evening deadlines.`,
      schedule: Schedule.cron(XP_PRE_DEADLINE_RUN),
      targets: [new LambdaTarget(analyzePlayerXpV2Fn)],
    });

    const alertsTopic = new Topic(this, 'IngestionAlertsTopic', {
      displayName: 'FPL Stats ingestion alerts',
    });
    alertsTopic.addSubscription(new EmailSubscription(ALERT_EMAIL));

    // Two evaluation periods on the recurring-trigger alarms below: a
    // single failed invocation (e.g. transient FPL 403) shouldn't page —
    // we want to see the next scheduled run also fail before alerting.
    // Skipped on AnalyzeTransferSuggestions (already threshold 5 over a
    // 30min API window).
    const ingestErrorsAlarm = ingestFn
      .metricErrors({
        period: cdk.Duration.minutes(30),
        statistic: 'Sum',
      })
      .createAlarm(this, 'IngestFplErrorsAlarm', {
        alarmDescription:
          'FPL ingestion Lambda errored across two consecutive 30-minute windows — cached data may be going stale.',
        threshold: 1,
        evaluationPeriods: 2,
        datapointsToAlarm: 2,
        comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: TreatMissingData.NOT_BREACHING,
      });
    ingestErrorsAlarm.addAlarmAction(new SnsAction(alertsTopic));

    const ingestPlayerHistoryErrorsAlarm = ingestPlayerHistoryFn
      .metricErrors({
        // 24h window so the once-a-day trigger has a full cycle to be counted.
        period: cdk.Duration.hours(24),
        statistic: 'Sum',
      })
      .createAlarm(this, 'IngestPlayerHistoryErrorsAlarm', {
        alarmDescription:
          'Player-history ingestion errored on two consecutive daily runs — fpl#player_history and fpl#fixture_xg may be stale, so the v2 xP model and the League tab are missing fresh underlying stats.',
        threshold: 1,
        evaluationPeriods: 2,
        datapointsToAlarm: 2,
        comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: TreatMissingData.NOT_BREACHING,
      });
    ingestPlayerHistoryErrorsAlarm.addAlarmAction(new SnsAction(alertsTopic));

    const ingestCupsErrorsAlarm = ingestCupsFn
      .metricErrors({
        period: cdk.Duration.hours(24),
        statistic: 'Sum',
      })
      .createAlarm(this, 'IngestCupsErrorsAlarm', {
        alarmDescription:
          'Cup ingestion errored on two consecutive daily runs — a cup article may have changed shape, so predicted blank gameweeks are stale.',
        threshold: 1,
        evaluationPeriods: 2,
        datapointsToAlarm: 2,
        comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: TreatMissingData.NOT_BREACHING,
      });
    ingestCupsErrorsAlarm.addAlarmAction(new SnsAction(alertsTopic));

    const analyzePlayerFormErrorsAlarm = analyzePlayerFormFn
      .metricErrors({
        // 24h window so the once-a-day trigger has a full cycle to be counted.
        period: cdk.Duration.hours(24),
        statistic: 'Sum',
      })
      .createAlarm(this, 'AnalyzePlayerFormErrorsAlarm', {
        alarmDescription:
          'Player-form analyzer errored on two consecutive daily runs — analytics#player_form rows may be stale.',
        threshold: 1,
        evaluationPeriods: 2,
        datapointsToAlarm: 2,
        comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: TreatMissingData.NOT_BREACHING,
      });
    analyzePlayerFormErrorsAlarm.addAlarmAction(new SnsAction(alertsTopic));

    const analyzePlayerXpV2ErrorsAlarm = analyzePlayerXpV2Fn
      .metricErrors({
        period: cdk.Duration.hours(24),
        statistic: 'Sum',
      })
      .createAlarm(this, 'AnalyzePlayerXpV2ErrorsAlarm', {
        alarmDescription:
          'Player-xP-v2 analyzer errored on two consecutive days — analytics#player_xp_v2 rows may be stale, which means transfer suggestions and the players-list xP column will degrade until the next successful run.',
        threshold: 1,
        evaluationPeriods: 2,
        datapointsToAlarm: 2,
        comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: TreatMissingData.NOT_BREACHING,
      });
    analyzePlayerXpV2ErrorsAlarm.addAlarmAction(new SnsAction(alertsTopic));

    // Read API rather than scheduled — alarm on any errored request in a
    // 30-min window. Threshold 5 keeps noise low if a single user hits a
    // transient FPL upstream blip; a real algorithm break would error on
    // every request and trip well past 5.
    const analyzeTransferSuggestionsErrorsAlarm = analyzeTransferSuggestionsFn
      .metricErrors({
        period: cdk.Duration.minutes(30),
        statistic: 'Sum',
      })
      .createAlarm(this, 'AnalyzeTransferSuggestionsErrorsAlarm', {
        alarmDescription:
          'Transfer-suggestions endpoint errored 5+ times in 30 min — algorithm bug or DDB issue.',
        threshold: 5,
        evaluationPeriods: 1,
        comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: TreatMissingData.NOT_BREACHING,
      });
    analyzeTransferSuggestionsErrorsAlarm.addAlarmAction(new SnsAction(alertsTopic));

    // FPL blocking AWS egress (#217): the read routes catch the failure and
    // serve a stale copy, so the Lambda Errors metric stays at 0. Count the
    // logged marker instead, across every route that fetches from FPL on
    // demand. Two periods in a row, so one flaky minute doesn't page.
    const upstreamFailureMetric = new Metric({
      namespace: UPSTREAM_FAILURE_METRIC_NAMESPACE,
      metricName: UPSTREAM_FAILURE_MARKER,
      period: UPSTREAM_FAILURE_PERIOD,
      statistic: 'Sum',
    });
    const cacheAsideFunctions = {
      Entry: entryFn,
      EntryChips: entryChipsFn,
      EntryGameweek: entryGameweekFn,
      GameweekLive: gameweekLiveFn,
      LeagueMembers: leagueMembersFn,
      AnalyzeTransferSuggestions: analyzeTransferSuggestionsFn,
    };
    for (const [name, fn] of Object.entries(cacheAsideFunctions)) {
      new MetricFilter(this, `${name}UpstreamFailureFilter`, {
        logGroup: fn.logGroup,
        filterPattern: FilterPattern.literal(UPSTREAM_FAILURE_MARKER),
        metricNamespace: UPSTREAM_FAILURE_METRIC_NAMESPACE,
        metricName: UPSTREAM_FAILURE_MARKER,
        metricValue: '1',
      });
    }
    const upstreamFailureAlarm = upstreamFailureMetric.createAlarm(
      this,
      'FplUpstreamFailuresAlarm',
      {
        alarmDescription:
          `FPL fetches from the read routes failed ${UPSTREAM_FAILURE_THRESHOLD}+ times in each of two ` +
          '30-min windows, likely FPL blocking AWS (#217). Users get stale data or 502s. ' +
          'Check the route logs for "FplUpstreamFailure".',
        threshold: UPSTREAM_FAILURE_THRESHOLD,
        evaluationPeriods: 2,
        datapointsToAlarm: 2,
        comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: TreatMissingData.NOT_BREACHING,
      },
    );
    upstreamFailureAlarm.addAlarmAction(new SnsAction(alertsTopic));

    const httpApi = new HttpApi(this, 'HttpApi', {
      description: 'FPL Stats public HTTP API.',
      corsPreflight: {
        allowOrigins: ['*'],
        allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.OPTIONS],
        allowHeaders: ['*'],
      },
    });

    // HttpApi exposes `throttle` only on stages added via addStage(), not on
    // the auto-created $default stage. Replacing that stage would make
    // CloudFormation create a second `$default` before deleting the first,
    // so set the limits on the underlying CfnStage instead (in-place update).
    const defaultStage = httpApi.defaultStage?.node.defaultChild as CfnStage;
    defaultStage.defaultRouteSettings = {
      throttlingRateLimit: API_THROTTLE_RATE_LIMIT,
      throttlingBurstLimit: API_THROTTLE_BURST_LIMIT,
    };

    httpApi.addRoutes({
      path: '/health',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration('HealthIntegration', healthFn),
    });

    httpApi.addRoutes({
      path: '/gameweek/current',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'GameweekCurrentIntegration',
        gameweekCurrentFn,
      ),
    });

    httpApi.addRoutes({
      path: '/fixtures/upcoming',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'FixturesUpcomingIntegration',
        fixturesUpcomingFn,
      ),
    });

    httpApi.addRoutes({
      path: '/league/table',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'LeagueTableIntegration',
        leagueTableFn,
      ),
    });

    httpApi.addRoutes({
      path: '/players',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'PlayersIntegration',
        playersFn,
      ),
    });

    httpApi.addRoutes({
      path: '/players/stats',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'PlayersStatsIntegration',
        playersStatsFn,
      ),
    });

    httpApi.addRoutes({
      path: '/entry/{teamId}',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration('EntryIntegration', entryFn),
    });

    httpApi.addRoutes({
      path: '/entry/{teamId}/chips',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration('EntryChipsIntegration', entryChipsFn),
    });

    httpApi.addRoutes({
      path: '/entry/{teamId}/gameweek/{gw}',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'EntryGameweekIntegration',
        entryGameweekFn,
      ),
    });

    httpApi.addRoutes({
      path: '/gameweek/{gw}/live',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'GameweekLiveIntegration',
        gameweekLiveFn,
      ),
    });

    httpApi.addRoutes({
      path: '/league/{leagueId}/members',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'LeagueMembersIntegration',
        leagueMembersFn,
      ),
    });

    httpApi.addRoutes({
      path: '/analytics/player/{id}/form',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'AnalyticsPlayerFormIntegration',
        analyticsPlayerFormFn,
      ),
    });

    httpApi.addRoutes({
      path: '/analytics/players/xp',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'AnalyticsPlayersXpIntegration',
        analyticsPlayersXpFn,
      ),
    });

    httpApi.addRoutes({
      path: '/analytics/squad/{teamId}/transfers',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'AnalyzeTransferSuggestionsIntegration',
        analyzeTransferSuggestionsFn,
      ),
    });

    new cdk.CfnOutput(this, 'CacheTableName', {
      value: cacheTable.tableName,
      description: 'DynamoDB cache table name',
      exportName: `${this.stackName}-CacheTableName`,
    });

    new cdk.CfnOutput(this, 'SnapshotsBucketName', {
      value: snapshotsBucket.bucketName,
      description: 'S3 bucket for raw FPL + external data snapshots',
      exportName: `${this.stackName}-SnapshotsBucketName`,
    });

    new cdk.CfnOutput(this, 'IngestFplFunctionName', {
      value: ingestFn.functionName,
      description: 'FPL ingestion Lambda function name',
      exportName: `${this.stackName}-IngestFplFunctionName`,
    });

    new cdk.CfnOutput(this, 'ApiBaseUrl', {
      value: httpApi.apiEndpoint,
      description: 'HTTP API base URL',
      exportName: `${this.stackName}-ApiBaseUrl`,
    });
  }
}
