/**
 * EventBridge-invoked scheduler Lambda for the generation pipeline. AWS fires
 * this on a cron schedule (default 04:00 UTC) with no useful event payload.
 * The handler enumerates every curriculum cell in-memory, runs a single SQL
 * aggregate over `exercises` (filtered to the same predicate as the partial
 * `exercises_pool_lookup_idx` so the scan is index-only), and computes the
 * under-target diff in JS — no SQL JOIN, because the curriculum lives in TS
 * modules, not in a DB table. For every cell whose approved count is below
 * `MIN_PER_CELL`, the handler builds a `GenerationJobMessage` with
 * `trigger='scheduled'` and posts it to the `GenerationQueue` via
 * `SendMessageBatchCommand` (≤ 10 messages per batch — SQS's hard limit).
 *
 * Idempotency across same-day re-fires: `jobId = deterministicUuid(cellKey |
 * batchSeed)` and `batchSeed = scheduled-${YYYY-MM-DD-UTC}`, so two scheduler
 * runs on the same UTC day produce identical jobIds. Phase 3's audit-row
 * `INSERT … ON CONFLICT DO NOTHING` plus the consumer Lambda's idempotency
 * guard (Req 2.9) make a redelivered message a silent no-op.
 *
 * Module-level db + SQS client are constructed at cold-start and reused across
 * invocations — same pattern as `handler.ts`.
 */

import {
  ALL_CURRICULA,
  CURRICULUM_VERSION_BY_LANGUAGE,
  buildCellKeyFromRow,
  chunk,
  createDb,
  deterministicUuid,
  enumerateCurriculumCells,
  exercises,
  requireEnv,
  type Cell,
  type Db,
} from '@language-drill/db';
import {
  COVERAGE_AXIS_VALUES,
  ExerciseType,
  grammarPointFingerprint,
  isTopicDomain,
  TOPIC_DOMAINS,
  type CoverageAxis,
  type LearningLanguage,
} from '@language-drill/shared';
import {
  GENERATION_PROMPT_VERSION,
  VALIDATION_PROMPT_VERSION,
} from '@language-drill/ai';
import { SendMessageBatchCommand, SQSClient } from '@aws-sdk/client-sqs';
import { inArray, sql } from 'drizzle-orm';

import type { GenerationJobMessage } from './job-message';
import { selectCellsWithinCaps } from './cell-selection';
import {
  computeApprovalPriors,
  expectedYield,
  promptEvidenceCutoff,
  selectStarvedCells,
  shrunkApprovalRate,
} from './cell-score';
import {
  evidenceKey,
  loadScopedApprovalEvidence,
} from './approval-evidence';
import { resolveCellTarget } from './cell-targets';
import { decideCoverageTargets } from './coverage-decision';
import { loadMostRecentSucceededJobPerCell } from './recent-jobs';
import {
  curriculumUnchangedForCell,
  decideEnqueue,
  SUPPRESSION_LAPSE_DAYS,
} from './scheduler-decision';
import { decideTopicTargets } from './topic-decision';
import { loadPhraseTargetCoveragePerUmbrella } from './phrase-target-coverage';
import { loadVocabTargetCoveragePerUmbrella } from './vocab-target-coverage';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SCHEDULER_PER_CELL_COST_CAP_USD = 0.5;
const SLOW_QUERY_WARNING_MS = 30_000;
/** SQS `SendMessageBatch` hard limit. */
const MAX_BATCH_SIZE = 10;

/**
 * Run-level ceiling: the maximum number of under-target cells one scheduler
 * tick enqueues. Overridable via `SCHEDULER_MAX_CELLS_PER_RUN` (positive int).
 *
 * This is the brake the 2026-07-07 incident lacked — a curriculum bump fanned
 * out 187 cells in one run and spent ~$117 with no runtime stop. Capping the
 * fan-out bounds a single night's Anthropic spend (~cap × recent avg cost/cell);
 * deferred cells are still under-target next night, so they re-enqueue with no
 * persistence needed — an initial fill self-spreads over ceil(total / cap)
 * nights. See docs/tech-debt.md "No brake or alert on Anthropic API spend".
 *
 * Raised 60 → 120 (2026-07-18) alongside the per-language cap below, to clear
 * the German book-coverage backlog without parking every ES/TR top-up for a
 * week — see docs/analysis/generation-run-2026-07-18.md.
 */
const DEFAULT_MAX_CELLS_PER_RUN = 120;

/**
 * Per-language fair-share ceiling: the maximum number of cells any single
 * language contributes to one run, before redistribution. Overridable via
 * `SCHEDULER_MAX_CELLS_PER_LANGUAGE` (positive int).
 *
 * The global cap alone lets one language's expansion monopolize the whole run
 * (the 2026-07-18 run went 100% German, parking every ES/TR top-up). This
 * ceiling guarantees the other languages at least `globalCap − perLangCap`
 * slots under contention; unused slots still redistribute to a language with a
 * bigger backlog, so no capacity is wasted. See `selectCellsWithinCaps`.
 */
const DEFAULT_MAX_CELLS_PER_LANGUAGE = 50;

/**
 * Finishing reserve (2026-07-24): a cell with `need ≤` this threshold is
 * "near-complete" and eligible for the closest-first reserve carved before the
 * fair-share pass. Overridable via `SCHEDULER_FINISHING_NEED_THRESHOLD`.
 * See docs/analysis/generation-run-2026-07-24.md and `selectCellsWithinCaps`.
 */
const DEFAULT_FINISHING_NEED_THRESHOLD = 5;

/**
 * Up to this many global slots per run are reserved for finishers, closest-to-
 * done first, so near-complete cells close instead of being perpetually
 * outranked by the chronic high-need tail. Overridable via
 * `SCHEDULER_FINISHING_RESERVE_SLOTS`.
 */
const DEFAULT_FINISHING_RESERVE_SLOTS = 8;

/**
 * How many of the worst-scoring deferred cells the summary names. Expected-
 * yield ranking sinks chronically unproductive cells by design, so this is
 * the visibility that keeps that from being silent starvation.
 */
const STARVED_CELLS_LOGGED = 10;

/**
 * Resolve the run-level cell cap from the environment, falling back to
 * `DEFAULT_MAX_CELLS_PER_RUN`. A non-numeric, zero, or negative value is ignored
 * (uses the default) so a fat-fingered env var can never *disable* the brake.
 */
function resolveMaxCellsPerRun(): number {
  const raw = process.env['SCHEDULER_MAX_CELLS_PER_RUN'];
  if (raw === undefined) return DEFAULT_MAX_CELLS_PER_RUN;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0
    ? parsed
    : DEFAULT_MAX_CELLS_PER_RUN;
}

/**
 * Resolve the per-language cap from the environment, falling back to
 * `DEFAULT_MAX_CELLS_PER_LANGUAGE`. Same fat-finger guard as
 * `resolveMaxCellsPerRun` — a bad value can never disable the fairness cap.
 */
function resolveMaxCellsPerLanguage(): number {
  const raw = process.env['SCHEDULER_MAX_CELLS_PER_LANGUAGE'];
  if (raw === undefined) return DEFAULT_MAX_CELLS_PER_LANGUAGE;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0
    ? parsed
    : DEFAULT_MAX_CELLS_PER_LANGUAGE;
}

/**
 * Resolve the finishing-reserve need threshold from the environment. Same
 * fat-finger guard as the cap resolvers — a non-positive / non-numeric value
 * falls back to the default so the reserve can never be silently disabled.
 * Note: the guard only bounds the lower side. An over-large configured value
 * would sweep most cells into the finisher bucket (which is exempt from the
 * per-language cap) — acceptable given there is no console tuning today, but
 * worth knowing if a very large value is ever configured via CDK.
 */
function resolveFinishingThreshold(): number {
  const raw = process.env['SCHEDULER_FINISHING_NEED_THRESHOLD'];
  if (raw === undefined) return DEFAULT_FINISHING_NEED_THRESHOLD;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0
    ? parsed
    : DEFAULT_FINISHING_NEED_THRESHOLD;
}

/** Resolve the finishing-reserve slot count from the environment (same guard). */
/**
 * Days before a cell's low-yield / saturated-dedup suppression lapses and it
 * gets one fresh attempt. Overridable via `SCHEDULER_SUPPRESSION_LAPSE_DAYS`
 * (positive int); same fat-finger guard as the other knobs.
 */
function resolveSuppressionLapseDays(): number {
  const raw = process.env['SCHEDULER_SUPPRESSION_LAPSE_DAYS'];
  if (raw === undefined) return SUPPRESSION_LAPSE_DAYS;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : SUPPRESSION_LAPSE_DAYS;
}

/**
 * Which cells a tick may refill, from `SCHEDULER_SCOPE`: `all` (the default) or
 * `phrases` (only `kind: 'phrases'` cells). Unlike the numeric knobs, an
 * unknown value throws: falling back to `all` would turn a typo into a full
 * refill, the spend this setting exists to hold back.
 */
function resolveScope(): 'all' | 'phrases' {
  const raw = process.env['SCHEDULER_SCOPE'] ?? 'all';
  if (raw !== 'all' && raw !== 'phrases') {
    throw new Error(`SCHEDULER_SCOPE must be 'all' or 'phrases', got '${raw}'`);
  }
  return raw;
}

function resolveFinishingReserveSlots(): number {
  const raw = process.env['SCHEDULER_FINISHING_RESERVE_SLOTS'];
  if (raw === undefined) return DEFAULT_FINISHING_RESERVE_SLOTS;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0
    ? parsed
    : DEFAULT_FINISHING_RESERVE_SLOTS;
}

// ---------------------------------------------------------------------------
// Cold-start singletons
// ---------------------------------------------------------------------------

const db = createDb(requireEnv('DATABASE_URL'));
const sqs = new SQSClient({ region: requireEnv('AWS_REGION') });

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------

function log(payload: Record<string, unknown>): void {
  console.log(JSON.stringify(payload));
}


// ---------------------------------------------------------------------------
// loadApprovedCoverageCountsPerCell
// ---------------------------------------------------------------------------

/**
 * Phase 2: approved-pool coverage distribution per cell, for the coverage
 * controller. Unnests ALL axes via LATERAL so a single query feeds every
 * axis in any cell's coverageSpec. Keyed by `cell_key` →
 * { axis → { value: count } }.
 */
async function loadApprovedCoverageCountsPerCell(
  db: Db,
): Promise<Map<string, Partial<Record<CoverageAxis, Partial<Record<string, number>>>>>> {
  const result = await db.execute(sql`
    SELECT language, difficulty, type, grammar_point_key AS grammar_point_key,
           tag.key   AS axis,
           tag.value AS value,
           COUNT(*)::int AS n
    FROM exercises
    CROSS JOIN LATERAL jsonb_each_text(coverage_tags) AS tag
    WHERE review_status IN ('auto-approved', 'manual-approved')
      AND coverage_tags IS NOT NULL
    GROUP BY language, difficulty, type, grammar_point_key, tag.key, tag.value
  `);

  type Row = {
    language: string;
    difficulty: string;
    type: string;
    grammar_point_key: string;
    axis: string;
    value: string;
    n: number;
  };
  const rows = result.rows as unknown as Row[];
  const validAxes = new Set(Object.keys(COVERAGE_AXIS_VALUES));
  const map = new Map<string, Partial<Record<CoverageAxis, Partial<Record<string, number>>>>>();
  for (const row of rows) {
    if (!validAxes.has(row.axis)) continue;
    const key = buildCellKeyFromRow({
      language: row.language,
      difficulty: row.difficulty,
      type: row.type,
      grammarPointKey: row.grammar_point_key,
    });
    const cellAxes = map.get(key) ?? {};
    const axisMap = cellAxes[row.axis as CoverageAxis] ?? {};
    axisMap[row.value] = row.n;
    cellAxes[row.axis as CoverageAxis] = axisMap;
    map.set(key, cellAxes);
  }
  return map;
}

// ---------------------------------------------------------------------------
// loadApprovedTopicCountsPerCell
// ---------------------------------------------------------------------------

/**
 * Component A2: approved-pool topic-domain distribution per cell, for
 * `decideTopicTargets`. Keyed by `cell_key` → { domain → count }. Applies to
 * ALL cells (not gated on `coverageSpec`) — legacy/unknown `topicHint` values
 * bucket as `'other'` via `isTopicDomain`.
 */
async function loadApprovedTopicCountsPerCell(
  db: Db,
): Promise<Map<string, Record<string, number>>> {
  const result = await db.execute(sql`
    SELECT language, difficulty, type, grammar_point_key AS grammar_point_key,
           COALESCE(content_json->>'topicHint', 'other') AS topic_hint,
           COUNT(*)::int AS n
    FROM exercises
    WHERE review_status IN ('auto-approved', 'manual-approved')
    GROUP BY language, difficulty, type, grammar_point_key, topic_hint
  `);

  type Row = {
    language: string;
    difficulty: string;
    type: string;
    grammar_point_key: string;
    topic_hint: string;
    n: number;
  };
  const rows = result.rows as unknown as Row[];
  const map = new Map<string, Record<string, number>>();
  for (const row of rows) {
    const key = buildCellKeyFromRow({
      language: row.language,
      difficulty: row.difficulty,
      type: row.type,
      grammarPointKey: row.grammar_point_key,
    });
    const domain = isTopicDomain(row.topic_hint) ? row.topic_hint : 'other';
    const bucket = map.get(key) ?? {};
    bucket[domain] = (bucket[domain] ?? 0) + row.n;
    map.set(key, bucket);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function handler(): Promise<void> {
  const startedAt = Date.now();
  // One clock for the whole tick, so every cell's suppression age is measured
  // against the same instant rather than drifting across a long run.
  const tickStartedAt = new Date(startedAt);
  const suppressionLapseDays = resolveSuppressionLapseDays();
  const scope = resolveScope();
  const queueUrl = requireEnv('GENERATION_QUEUE_URL');
  // UTC ISO-8601 YYYY-MM-DD (Req 4.4) — drives the deterministic jobId so
  // same-day re-fires collapse on the audit-row idempotency check.
  const todayUtc = new Date().toISOString().slice(0, 10);
  const batchSeed = `scheduled-${todayUtc}`;

  log({ level: 'info', batchSeed, scope, message: 'scheduler started' });

  // 1. Enumerate every curriculum cell (vocab umbrellas × vocab_recall;
  //    grammar points × cloze | translation). Pure, in-memory.
  //    Narrowed to phrases cells when the run is scoped to them.
  const allCells: Cell[] = enumerateCurriculumCells(ALL_CURRICULA).filter(
    (cell) => scope === 'all' || cell.grammarPoint.kind === 'phrases',
  );

  // 2. Single SQL aggregate over `exercises`. The WHERE predicate matches
  //    `exercises_pool_lookup_idx`'s partial-index predicate (Req 4.6) so the
  //    scan is index-only.
  const queryStartedAt = Date.now();
  const counts = await db
    .select({
      language: exercises.language,
      difficulty: exercises.difficulty,
      type: exercises.type,
      grammarPointKey: exercises.grammarPointKey,
      approved: sql<number>`COUNT(*)::int`,
    })
    .from(exercises)
    .where(inArray(exercises.reviewStatus, ['auto-approved', 'manual-approved']))
    .groupBy(
      exercises.language,
      exercises.difficulty,
      exercises.type,
      exercises.grammarPointKey,
    );
  const queryDurationMs = Date.now() - queryStartedAt;
  if (queryDurationMs > SLOW_QUERY_WARNING_MS) {
    log({
      level: 'warn',
      durationMs: queryDurationMs,
      message: `enumeration query exceeded ${SLOW_QUERY_WARNING_MS}ms warning threshold`,
    });
  }

  // 3. Build approved-by-cell map for O(1) lookup during the in-memory diff.
  //    `buildCellKeyFromRow` coerces NULL columns to '?' which intentionally
  //    fails CELL_KEY_REGEX, so any malformed seed row simply misses the
  //    lookup (and the canonical cell still gets enqueued).
  const approvedByCell = new Map<string, number>();
  for (const row of counts) {
    approvedByCell.set(buildCellKeyFromRow(row), row.approved);
  }

  // 4. Second SQL aggregate: most recent succeeded job per cell. Drives the
  //    R6 suppression checks (saturated-dedup + low-yield + curriculum-
  //    version-mismatch-clears-suppression). Uses `generation_jobs_cell_idx`.
  const recentJobByCell = await loadMostRecentSucceededJobPerCell(db);

  // 4a. Approval evidence for expected-yield ranking, scoped two ways so a
  //     fix is never buried by the evidence it invalidated: to runs at or
  //     after the current prompt versions' date, and (via the map key) to the
  //     point fingerprint they ran under. See `approval-evidence.ts`.
  const evidenceCutoff = promptEvidenceCutoff([
    GENERATION_PROMPT_VERSION,
    VALIDATION_PROMPT_VERSION,
  ]);
  const approvalEvidence = await loadScopedApprovalEvidence(db, evidenceCutoff);
  const approvalPriors = computeApprovalPriors(
    [...approvalEvidence.entries()].map(([key, row]) => ({
      cellKey: key.slice(0, key.lastIndexOf('|')),
      approved: row.approved,
      produced: row.produced,
    })),
  );

  // 4b. Phase 2 coverage controller: approved-pool coverage distribution per
  //     cell (all axes via LATERAL unnest). Feeds `decideCoverageTargets` for
  //     cells that have a `coverageSpec`.
  const approvedCoverageByCell = await loadApprovedCoverageCountsPerCell(db);

  // 4b-2. Component A2: approved-pool topic-domain distribution per cell —
  //       applies to ALL cells (no coverageSpec gate), unlike 4b above.
  const approvedTopicByCell = await loadApprovedTopicCountsPerCell(db);

  // 4c. Spec 2: per-umbrella vocab_target coverage (approved-target count +
  //     distinct-covered count). Drives coverage-aware need for vocab_recall
  //     cells whose umbrella has approved targets, so curated-word coverage
  //     converges to 100% then the cell stops.
  const vocabCoverageByUmbrella = await loadVocabTargetCoveragePerUmbrella(db);

  // 4d. Phrases (R7): per-umbrella phrase-target coverage in exercise slots
  //     (2 approved exercises per approved phrase). A phrases cell with no
  //     approved targets is skipped below — it must never free-generate.
  const phraseUmbrellaKeys = [
    ...new Set(
      allCells.filter((c) => c.grammarPoint.kind === 'phrases').map((c) => c.grammarPoint.key),
    ),
  ];
  const phraseCoverageByUmbrella = await loadPhraseTargetCoveragePerUmbrella(
    db,
    phraseUmbrellaKeys,
  );

  // 5. Decide per cell. `decideEnqueue` is pure — see scheduler-decision.ts
  //    for the precedence rules. Aggregate counters per skip reason so the
  //    final summary log surfaces the imbalance.
  const undersized: Array<{
    cell: Cell;
    need: number;
    score: number;
    pHat: number;
    /** Drafts behind `pHat`; 0 means it is a bare prior, not a measurement. */
    scopedDrafts: number;
  }> = [];
  const suppressed = {
    targetReached: 0,
    lowYield: 0,
    saturatedDedup: 0,
    c2: 0,
    noPhraseTargets: 0,
  };
  for (const cell of allCells) {
    const phraseCoverage =
      cell.grammarPoint.kind === 'phrases'
        ? phraseCoverageByUmbrella.get(`${cell.language}|${cell.grammarPoint.key}`)
        : undefined;
    if (cell.grammarPoint.kind === 'phrases' && !phraseCoverage?.approvedTargets) {
      // Un-authored phrases umbrella: nothing to seed, so nothing to generate.
      // Silent like skip-target-reached (one per un-authored umbrella).
      suppressed.noPhraseTargets += 1;
      continue;
    }
    const vocabCoverage =
      cell.exerciseType === ExerciseType.VOCAB_RECALL
        ? vocabCoverageByUmbrella.get(`${cell.language}|${cell.grammarPoint.key}`)
        : undefined;
    // Coverage-aware for seeded vocab umbrellas: measure progress as distinct
    // covered targets vs total approved targets, so decideEnqueue yields
    // need = |uncovered targets| and skip-target-reached fires when all
    // covered. Narrowed together in one branch (rather than re-testing
    // `usingTargets` as a boolean later) so `vocabCoverage` stays typed as
    // defined without a non-null assertion.
    let usingTargets: boolean;
    let approvedInPool: number;
    let target: number;
    if (phraseCoverage !== undefined) {
      // Phrases (R7): exercise-slot units — target = 2 × approved targets,
      // approvedInPool = Σ min(approved per target, 2) — so need is exactly
      // the missing exercises. Target-seeded like vocab: the converging tail
      // must not trip low-yield.
      usingTargets = true;
      approvedInPool = phraseCoverage.approvedInPool;
      target = phraseCoverage.target;
    } else if (vocabCoverage !== undefined && vocabCoverage.approvedTargets > 0) {
      usingTargets = true;
      approvedInPool = vocabCoverage.coveredTargets;
      // R3: per-cell target — for a target-seeded umbrella, the target IS
      // the umbrella's approved-target count.
      target = vocabCoverage.approvedTargets;
    } else {
      usingTargets = false;
      approvedInPool = approvedByCell.get(cell.cellKey) ?? 0;
      // R3: per-cell target (override → table → TARGET_PER_CELL) instead of
      // the flat global, so narrow A1/A2 cells stop grinding an unreachable 50.
      target = resolveCellTarget(cell);
    }
    const recentJob = recentJobByCell.get(cell.cellKey) ?? null;
    const curriculumVersionOnDisk =
      CURRICULUM_VERSION_BY_LANGUAGE[cell.language as LearningLanguage];
    // Scored BEFORE the decision, not after: `decideEnqueue` gates its
    // low-yield branch on this rate (a poor run at requested<=3 is not
    // evidence on its own), and the enqueue branch reuses it for ranking.
    // Evidence recorded under a different point fingerprint does not match
    // this key, so an edited point falls back to its prior — that IS the
    // reset.
    const evidence = approvalEvidence.get(
      evidenceKey(cell.cellKey, grammarPointFingerprint(cell.grammarPoint)),
    );
    const pHat = shrunkApprovalRate({
      approved: evidence?.approved ?? 0,
      produced: evidence?.produced ?? 0,
      prior: approvalPriors.forCell(cell.cellKey),
    });
    const decision = decideEnqueue(
      cell,
      approvedInPool,
      target,
      recentJob,
      curriculumVersionOnDisk,
      usingTargets,
      {
        now: tickStartedAt,
        suppressionLapseDays,
        shrunkApprovalRate: pHat,
      },
    );
    switch (decision.kind) {
      case 'enqueue': {
        // Rank on expected rows, not raw deficit — `pHat` computed above.
        undersized.push({
          cell,
          need: decision.need,
          pHat,
          score: expectedYield(decision.need, pHat),
          scopedDrafts: evidence?.produced ?? 0,
        });
        break;
      }
      case 'skip-c2':
        suppressed.c2 += 1;
        // C2/C1 cells are filtered silently — no per-cell log line (would
        // flood CloudWatch with hundreds of identical entries every tick).
        break;
      case 'skip-target-reached':
        suppressed.targetReached += 1;
        // Same rationale as skip-c2: the common-case skip stays silent.
        break;
      case 'skip-low-yield':
        suppressed.lowYield += 1;
        log({
          level: 'info',
          cellKey: cell.cellKey,
          reason: 'saturated-low-yield',
          message: 'cell suppressed: low-yield',
        });
        break;
      case 'skip-saturated-dedup':
        suppressed.saturatedDedup += 1;
        log({
          level: 'info',
          cellKey: cell.cellKey,
          reason: 'saturated-dedup',
          message: 'cell suppressed: saturated-dedup',
        });
        break;
    }
  }

  // 5b. Run-level ceiling + per-language fair-share cap: bound one night's
  //     Anthropic spend AND stop a single language's expansion from starving
  //     the others. `selectCellsWithinCaps` reserves each language its share
  //     (need-descending, cellKey tie-break), trims by need under contention,
  //     and redistributes any unused global slots — see cell-selection.ts.
  //     Deferred cells stay under-target and re-enqueue on a later run.
  //     Applied BEFORE the coverage-targets map below so it composes with the
  //     Phase-2 coverage controller.
  const cap = resolveMaxCellsPerRun();
  const perLanguageCap = resolveMaxCellsPerLanguage();
  const finishingThreshold = resolveFinishingThreshold();
  const finishingReserveSlots = resolveFinishingReserveSlots();
  const {
    selected: selectedCells,
    deferredCount,
    enqueuedByLanguage,
  } = selectCellsWithinCaps(
    undersized,
    cap,
    perLanguageCap,
    finishingThreshold,
    finishingReserveSlots,
  );
  if (deferredCount > 0) {
    log({
      level: 'info',
      cap,
      perLanguageCap,
      finishingThreshold,
      finishingReserveSlots,
      enqueuedThisRun: selectedCells.length,
      enqueuedByLanguage,
      deferredCount,
      evidenceCutoff: evidenceCutoff.toISOString().slice(0, 10),
      message:
        'run-level + per-language cap applied — deferring cells to a later run',
    });

    // Expected-yield ranking deliberately sinks chronically unproductive
    // cells rather than aging them back in — the 30-day suppression lapse
    // already re-admits them. Surfacing the worst-prospect deferred cells
    // turns that from silent starvation into a triage worklist: a cell that
    // appears here night after night wants a curriculum or prompt fix, not
    // another batch of drafts.
    //
    // Ranked by approval RATE above the finishing-need floor — see
    // `selectStarvedCells` for why sorting this report by `score` named
    // near-complete cells instead.
    const selectedKeys = new Set(selectedCells.map((c) => c.cell.cellKey));
    const starved = selectStarvedCells(
      undersized.filter((c) => !selectedKeys.has(c.cell.cellKey)),
      { needFloor: finishingThreshold, limit: STARVED_CELLS_LOGGED },
    );
    if (starved.length > 0) {
      log({
        level: 'info',
        starved,
        message:
          'lowest expected-yield deferred cells — recurring entries need a fix, not more drafts',
      });
    }
  }

  // 6. Empty-curriculum-slice fast path (Req 4.9): nothing to enqueue →
  //    don't even open an SQS connection. Suppression summary still emitted
  //    so the operator can see *why* nothing was enqueued.
  if (selectedCells.length === 0) {
    log({
      level: 'info',
      enqueued: 0,
      suppressed,
      durationMs: Date.now() - startedAt,
      message: 'Pool at target or fully suppressed — no jobs enqueued',
    });
    return;
  }

  // 6. Build messages. `jobId = deterministicUuid(cellKey | batchSeed)` makes
  //    same-day re-fires produce identical IDs (Req 4.4 + Req 4.3.4).
  const messages: GenerationJobMessage[] = selectedCells.map(({ cell, need }) => {
    // Component A2: per-draft topic-domain assignment — applies to every
    // cell, independent of `coverageSpec`, so it must be folded into `base`
    // before the coverage guard below (which early-returns `base` for
    // no-coverageSpec cells).
    const topicTargets = decideTopicTargets({
      domains: TOPIC_DOMAINS,
      need,
      approvedByDomain: approvedTopicByCell.get(cell.cellKey) ?? {},
    });
    const base = {
      jobId: deterministicUuid([cell.cellKey, batchSeed].join('|')),
      trigger: 'scheduled' as const,
      spec: {
        language: cell.language,
        cefrLevel: cell.cefrLevel,
        exerciseType: cell.exerciseType,
        grammarPointKey: cell.grammarPoint.key,
        topicDomain: null,
        count: need,
        batchSeed,
        ...(topicTargets.length > 0 ? { topicTargets } : {}),
      },
      maxCostUsd: SCHEDULER_PER_CELL_COST_CAP_USD,
    };

    // Phase 2 coverage controller — any axis the cell's coverageSpec controls.
    const spec = cell.grammarPoint.coverageSpec;
    if (!spec) return base;
    // A spec may be scoped to particular exercise types. Without this the
    // controller attaches coverage targets to EVERY cell of a spec'd point,
    // including cells whose diversity is owned by `constructionVariants` — and
    // the two directives then reach one draft prompt with no arbitration
    // between them. See the `appliesTo` doc on CoverageSpec.
    if (spec.appliesTo !== undefined && !spec.appliesTo.includes(cell.exerciseType)) {
      return base;
    }

    const recentJob = recentJobByCell.get(cell.cellKey) ?? null;
    const curriculumVersionOnDisk =
      CURRICULUM_VERSION_BY_LANGUAGE[cell.language as LearningLanguage];
    // Give-up clears when THIS cell's point changes — the same predicate
    // decideEnqueue's suppression uses, shared so the two gates cannot drift.
    // Previously this compared the per-LANGUAGE version constant, so editing
    // any other point in the language silently re-opened every given-up
    // (axis, value) bucket in it.
    const recentOutcome =
      recentJob &&
      curriculumUnchangedForCell(recentJob, cell, curriculumVersionOnDisk)
        ? (recentJob.coverageOutcome ?? null)
        : null;

    const { coverageTargets, suppressed } = decideCoverageTargets({
      spec,
      need,
      approvedByAxis: approvedCoverageByCell.get(cell.cellKey) ?? {},
      recentOutcome,
    });

    if (Object.keys(suppressed).length > 0) {
      log({
        level: 'info',
        cellKey: cell.cellKey,
        suppressed,
        message: 'coverage controller: buckets given up',
      });
    }

    if (coverageTargets.length === 0) return base; // nothing targetable

    return { ...base, spec: { ...base.spec, coverageTargets } };
  });

  // 7. Post in batches of ≤ 10 (SQS hard limit). Aggregated jobIds per batch
  //    in the structured log line per Req 4.3.5.
  for (const batch of chunk(messages, MAX_BATCH_SIZE)) {
    await sqs.send(
      new SendMessageBatchCommand({
        QueueUrl: queueUrl,
        Entries: batch.map((msg, i) => ({
          Id: String(i),
          MessageBody: JSON.stringify(msg),
        })),
      }),
    );
    log({
      level: 'info',
      batchSize: batch.length,
      jobIds: batch.map((m) => m.jobId),
      message: 'SendMessageBatch sent',
    });
  }

  log({
    level: 'info',
    enqueued: messages.length,
    suppressed,
    durationMs: Date.now() - startedAt,
    message: 'scheduler complete',
  });
}
