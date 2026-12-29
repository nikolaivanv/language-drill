/**
 * Tests for the EventBridge-invoked scheduler Lambda. Pins the curriculum
 * enumeration → in-memory diff → SendMessageBatch invariants documented in
 * design Component 4 / Req 4.7 without hitting Postgres or SQS.
 *
 * Mock layout (vitest hoists `vi.mock` above imports automatically):
 *   - `@aws-sdk/client-sqs` is fully stubbed: `SQSClient` returns an object whose
 *     `send` is the captured `mockSqsSend`, and `SendMessageBatchCommand` is a
 *     constructor that records its `input` so the test can decode it.
 *   - `@language-drill/db` is partially stubbed: only `createDb` and `requireEnv`
 *     are replaced (the cold-start singletons + per-invocation env reads).
 *     Everything else — `enumerateCurriculumCells`, `chunk`, `deterministicUuid`,
 *     `buildCellKey`, `buildCellKeyFromRow`, `ROUND_1_CEFR_LEVELS`, `ALL_CURRICULA`,
 *     `exercises` — is the real implementation via `importOriginal`.
 *   - The Drizzle chain `db.select(...).from(...).where(...).groupBy(...)` is
 *     terminated by `mockGroupBy`, which the per-test setup configures.
 *
 * Slow-query test: see Test 6 — uses a `Date.now` spy with an offset bump
 * inside the mocked `groupBy` to simulate elapsed-time without flaky timers.
 */

import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  type MockInstance,
} from 'vitest';

// ---------------------------------------------------------------------------
// Hoisted mocks. The scheduler module instantiates `new SQSClient(...)` and
// calls `createDb(...)` at top-level (cold-start singletons). vitest hoists
// `vi.mock` factories above all imports, but ordinary `const` declarations in
// this test file run *after* the imported module. `vi.hoisted` lets us share
// state between the mock factories and the test code.
// ---------------------------------------------------------------------------

type ApprovedRow = {
  language: string | null;
  difficulty: string | null;
  type: string | null;
  grammarPointKey: string | null;
  approved: number;
};

const hoisted = vi.hoisted(() => {
  // Typed to accept the SendMessageBatchCommand stub (or any command instance);
  // tests cast `call[0]` to the captured-batch shape produced by the SQS mock.
  const mockSqsSend = vi.fn<(command: unknown) => Promise<unknown>>(() =>
    Promise.resolve({}),
  );
  const mockGroupBy = vi.fn<() => Promise<ApprovedRow[]>>();
  // `loadVocabTargetCoveragePerUmbrella`'s two reads terminate at `.where(...)`
  // (no `.groupBy()`) and are awaited directly, unlike the approved-counts
  // aggregate above which chains `.groupBy()`. `mockWhere` returns an object
  // that is BOTH chainable (`.groupBy`, for the approved-counts query) AND
  // thenable — the `then` defers to `mockWhereResult`, which is only invoked
  // when the caller awaits the where-result directly, so the two query shapes
  // share one mocked chain without one consuming the other's queued values.
  const mockWhereResult = vi.fn<() => Promise<unknown[]>>(() =>
    Promise.resolve([]),
  );
  const mockWhere = vi.fn(() => ({
    groupBy: mockGroupBy,
    then: (
      resolve: (value: unknown[]) => void,
      reject?: (reason: unknown) => void,
    ) => mockWhereResult().then(resolve, reject),
  }));
  const mockFrom = vi.fn(() => ({ where: mockWhere }));
  const mockSelect = vi.fn(() => ({ from: mockFrom }));
  // R6.2 / R1.4 — the `loadMostRecentSucceededJobPerCell` query goes through
  // `db.execute(sql\`...\`)`. The handler narrows `result.rows` to a typed
  // row shape, so the mock must return that shape (or [] by default).
  const mockExecute = vi.fn<
    () => Promise<{ rows: ReadonlyArray<unknown> }>
  >(() => Promise.resolve({ rows: [] }));
  return {
    mockSqsSend,
    mockGroupBy,
    mockWhere,
    mockWhereResult,
    mockFrom,
    mockSelect,
    mockExecute,
  };
});

const { mockSqsSend, mockGroupBy, mockExecute, mockWhereResult } = hoisted;

// `SQSClient` and `SendMessageBatchCommand` are invoked with `new`, so they
// must be real constructor functions.
vi.mock('@aws-sdk/client-sqs', () => ({
  SQSClient: function MockSQSClient(this: { send: typeof hoisted.mockSqsSend }) {
    this.send = hoisted.mockSqsSend;
  },
  SendMessageBatchCommand: function MockSendMessageBatchCommand(
    this: { __type: string; input: unknown },
    input: unknown,
  ) {
    this.__type = 'SendMessageBatch';
    this.input = input;
  },
}));

vi.mock('@language-drill/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@language-drill/db')>();
  return {
    ...actual,
    createDb: vi.fn(
      () =>
        ({
          select: hoisted.mockSelect,
          execute: hoisted.mockExecute,
        }) as never,
    ),
    requireEnv: vi.fn((name: string) => {
      if (name === 'GENERATION_QUEUE_URL') {
        return 'https://sqs.eu-central-1.amazonaws.com/000000000000/LanguageDrillStack-dev-GenerationQueue';
      }
      if (name === 'AWS_REGION') return 'eu-central-1';
      if (name === 'DATABASE_URL') return 'postgres://fake';
      return `fake-${name}`;
    }),
  };
});

// Real exports we need for assertions. These come from the same `importOriginal`
// path as the in-mock spreads, so they are the actual implementations.
import {
  ALL_CURRICULA,
  CURRICULUM_VERSION_BY_LANGUAGE,
  ROUND_1_CEFR_LEVELS,
  deterministicUuid,
  enumerateCurriculumCells,
  type Cell,
} from '@language-drill/db';
import { TOPIC_DOMAINS, grammarPointFingerprint, type LearningLanguage } from '@language-drill/shared';
import { handler } from './scheduler';
import { parseGenerationJobMessage } from './job-message';
import { resolveCellTarget } from './cell-targets';
import { TARGET_PER_CELL } from './scheduler-decision';

// A job that finished RECENTLY. Relative, not a fixed date: since the
// 2026-08-26 staleness lapse a job pinned to an absolute day eventually ages
// past the lapse window, at which point every suppression scenario below
// silently starts asserting against `enqueue`. Cases that care about age
// inject their own clock.
const recentlyFinished = () => new Date(Date.now() - 86_400_000);

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

let consoleLogSpy: MockInstance<typeof console.log>;

beforeEach(() => {
  vi.clearAllMocks();
  // Default: empty result set → every cell gets count = 0 → all are under-target.
  // Tests override per scenario.
  mockGroupBy.mockResolvedValue([]);
  // Default: no recent succeeded jobs → no R6 suppression possible → every
  // cell schedulable subject only to the approvedInPool check.
  mockExecute.mockResolvedValue({ rows: [] });
  // Default: no approved vocab targets for any umbrella → every vocab_recall
  // cell falls through to the pre-existing resolveCellTarget(10) + raw
  // approved-pool count path (Spec 2 coverage-aware path is opt-in per
  // umbrella). Tests exercising the coverage-aware path override with
  // `.mockResolvedValueOnce` (targets first, then vocab_recall exercise rows).
  mockWhereResult.mockResolvedValue([]);
  consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  consoleLogSpy.mockRestore();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const QUEUE_URL =
  'https://sqs.eu-central-1.amazonaws.com/000000000000/LanguageDrillStack-dev-GenerationQueue';

/** Pull every JSON-decoded log line that matches `predicate`. */
function findLogLine(
  predicate: (entry: Record<string, unknown>) => boolean,
): Record<string, unknown> | undefined {
  for (const call of consoleLogSpy.mock.calls) {
    const arg = call[0];
    if (typeof arg !== 'string') continue;
    let entry: Record<string, unknown>;
    try {
      entry = JSON.parse(arg) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (predicate(entry)) return entry;
  }
  return undefined;
}

type CapturedBatch = {
  QueueUrl: string;
  Entries: Array<{ Id: string; MessageBody: string }>;
};

/** Each captured `sqs.send` call's first arg is the SendMessageBatchCommand
 * stub our mock builds with shape `{ __type, input }`. Pull the `input`. */
function capturedBatches(): CapturedBatch[] {
  return mockSqsSend.mock.calls.map((call) => {
    const cmd = call[0] as { input: CapturedBatch };
    return cmd.input;
  });
}

function decodeBatch(batch: CapturedBatch): unknown[] {
  return batch.Entries.map((e) => JSON.parse(e.MessageBody) as unknown);
}

/** All round-1 cells from the live curriculum. The scheduler iterates this set
 *  and skips C1/C2 silently — but the curriculum is A1-B2 today, so this is
 *  identical to `enumerateCurriculumCells(ALL_CURRICULA)`. */
function allRoundOneCells(): Cell[] {
  return enumerateCurriculumCells(ALL_CURRICULA).filter((c) =>
    (ROUND_1_CEFR_LEVELS as readonly string[]).includes(c.cefrLevel),
  );
}

/**
 * Round-1 cells whose resolved per-cell target (R3) equals the global
 * `TARGET_PER_CELL` (B1/B2 cloze/translation, which fall through the
 * `CELL_TARGET_DEFAULTS` table to the global fallback). Tests that assert a
 * specific `need`/`count` value pick their subject from here so the arithmetic
 * stays `TARGET_PER_CELL - approved` — narrow A1/A2 and vocab cells resolve to
 * other targets.
 */
function cellsWithGlobalTarget(): Cell[] {
  return allRoundOneCells().filter(
    (c) => resolveCellTarget(c) === TARGET_PER_CELL,
  );
}

/**
 * Build a row set that puts every round-1 cell at its **resolved per-cell
 * target** (R3 — so each is `skip-target-reached`), EXCEPT the cells whose
 * `cellKey` is in `undertargetKeys`, which get `approved=currentForUndertarget`.
 * Filling to `resolveCellTarget(cell)` (not a flat 50) is required now that
 * targets vary by `(exerciseType, cefrLevel)` — a flat 50 would leave some
 * cells off their resolved target and spuriously enqueue them (or, for
 * vocab_recall at target 10, fill them past it).
 *
 * Row shape MUST match `buildCellKeyFromRow` byte-for-byte: that helper feeds
 * `language` / `difficulty` / `type` / `grammarPointKey` straight through
 * `buildCellKey`, which lowercases them. The `Cell` we read from the curriculum
 * has the *uppercase* enum values for `language` (e.g. `"ES"`) and `cefrLevel`
 * (e.g. `"B1"`), and the lowercase exerciseType (e.g. `"cloze"`). So setting
 * `difficulty: cell.cefrLevel` works — `buildCellKey` lowercases `"B1"` → `"b1"`,
 * which matches what `enumerateCurriculumCells` produced for the same cell.
 */
function rowsToFillAllCellsExcept(
  undertargetKeys: Set<string>,
  currentForUndertarget = 0,
): ApprovedRow[] {
  const rows: ApprovedRow[] = [];
  for (const cell of allRoundOneCells()) {
    rows.push({
      language: cell.language,
      difficulty: cell.cefrLevel,
      type: cell.exerciseType,
      grammarPointKey: cell.grammarPoint.key,
      approved: undertargetKeys.has(cell.cellKey)
        ? currentForUndertarget
        : resolveCellTarget(cell),
    });
  }
  return rows;
}

/** First Round-1 `vocab_recall` cell for `es-a1-vocab-food-drink` — a stable,
 *  real curriculum umbrella used by the Spec 2 coverage-aware `need` tests. */
function esRestaurantPhrasesCell(): Cell {
  const cell = allRoundOneCells().find(
    (c) =>
      c.exerciseType === 'translation' &&
      c.grammarPoint.key === 'es-b1-phrases-restaurant-cafe',
  );
  if (cell === undefined) {
    throw new Error('es-b1-phrases-restaurant-cafe translation cell not in curriculum');
  }
  return cell;
}

function esFoodDrinkVocabCell(): Cell {
  const cell = allRoundOneCells().find(
    (c) =>
      c.exerciseType === 'vocab_recall' &&
      c.grammarPoint.key === 'es-a1-vocab-food-drink',
  );
  if (cell === undefined) {
    throw new Error('es-a1-vocab-food-drink vocab_recall cell not in curriculum');
  }
  return cell;
}

/**
 * First Round-1 cloze cell whose grammar point has a `coverageSpec` with a
 * person axis that includes `2pl` (six-person paradigm). TR cells satisfy this;
 * ES coverageSpec cells only have five persons (no `2pl`). Picking a six-person
 * language lets the coverage assertions reference `2pl` directly.
 */
function firstCoverageSpecClozeCell(): Cell {
  const cell = allRoundOneCells().find(
    (c) =>
      c.exerciseType === 'cloze' &&
      c.grammarPoint.coverageSpec !== undefined &&
      c.grammarPoint.coverageSpec.axes.some(
        (ax) => ax.name === 'person' && '2pl' in ax.floors,
      ),
  );
  if (cell === undefined) {
    throw new Error('no six-person coverageSpec cloze cell in curriculum');
  }
  return cell;
}

/** First Round-1 cloze cell whose grammar point has NO `coverageSpec`. */
function firstNoCoverageSpecClozeCell(): Cell {
  const cell = allRoundOneCells().find(
    (c) => c.exerciseType === 'cloze' && c.grammarPoint.coverageSpec === undefined,
  );
  if (cell === undefined) {
    throw new Error('no no-coverageSpec cloze cell in curriculum');
  }
  return cell;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('scheduler handler', () => {
  it('two under-target cells → one batch with two messages, all parsing cleanly', async () => {
    // Subjects resolve to TARGET_PER_CELL so `count === 40` (= 50 − 10) holds.
    const undertargetCells = cellsWithGlobalTarget().slice(0, 2);
    const undertargetKeys = new Set(undertargetCells.map((c) => c.cellKey));
    mockGroupBy.mockResolvedValueOnce(
      rowsToFillAllCellsExcept(undertargetKeys, 10),
    );

    await handler();

    const batches = capturedBatches();
    expect(batches).toHaveLength(1);
    expect(batches[0].QueueUrl).toBe(QUEUE_URL);
    expect(batches[0].Entries).toHaveLength(2);

    const messages = decodeBatch(batches[0]).map((m) =>
      parseGenerationJobMessage(m),
    );
    const today = new Date().toISOString().slice(0, 10);
    const expectedSeed = `scheduled-${today}`;

    for (const m of messages) {
      expect(m.trigger).toBe('scheduled');
      expect(m.spec.count).toBe(40); // TARGET_PER_CELL(50) - currentForUndertarget(10)
      expect(m.spec.batchSeed).toBe(expectedSeed);
      expect(m.maxCostUsd).toBe(0.5);
    }

    // jobId === deterministicUuid([cellKey, batchSeed].join('|'))
    for (const m of messages) {
      const cell = undertargetCells.find(
        (c) =>
          c.grammarPoint.key === m.spec.grammarPointKey &&
          c.exerciseType === m.spec.exerciseType &&
          c.cefrLevel === m.spec.cefrLevel &&
          c.language === m.spec.language,
      );
      expect(cell).toBeDefined();
      expect(m.jobId).toBe(
        deterministicUuid([cell!.cellKey, expectedSeed].join('|')),
      );
    }

    // Aggregated jobIds log line per Req 4.3.5.
    const batchSentLog = findLogLine(
      (e) => e['message'] === 'SendMessageBatch sent',
    );
    expect(batchSentLog).toBeDefined();
    expect(batchSentLog!['batchSize']).toBe(2);
    expect(Array.isArray(batchSentLog!['jobIds'])).toBe(true);
  });

  it('empty under-target list → no SQS calls, "Pool at target" log emitted', async () => {
    // Every round-1 cell at TARGET_PER_CELL=50; nothing is under target.
    // (Phase 4: MIN_PER_CELL hysteresis was removed — see scheduler-decision.ts.)
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(new Set()));

    await handler();

    expect(mockSqsSend).not.toHaveBeenCalled();
    expect(capturedBatches()).toEqual([]);

    const log = findLogLine(
      (e) =>
        typeof e['message'] === 'string' &&
        (e['message'] as string).includes('Pool at target'),
    );
    expect(log).toBeDefined();
    expect(log!['level']).toBe('info');
  });

  it('25 under-target cells → three batches sized 10/10/5', async () => {
    const undertargetCells = allRoundOneCells().slice(0, 25);
    expect(undertargetCells).toHaveLength(25);
    const undertargetKeys = new Set(undertargetCells.map((c) => c.cellKey));
    mockGroupBy.mockResolvedValueOnce(
      rowsToFillAllCellsExcept(undertargetKeys, 10),
    );

    await handler();

    const batches = capturedBatches();
    expect(batches).toHaveLength(3);
    expect(batches[0].Entries).toHaveLength(10);
    expect(batches[1].Entries).toHaveLength(10);
    expect(batches[2].Entries).toHaveLength(5);

    // Every batch addressed to the same queue.
    for (const batch of batches) {
      expect(batch.QueueUrl).toBe(QUEUE_URL);
    }

    // Total messages: exactly 25, each parsing cleanly.
    const allMessages = batches.flatMap(decodeBatch).map((m) =>
      parseGenerationJobMessage(m),
    );
    expect(allMessages).toHaveLength(25);
    for (const m of allMessages) {
      expect(m.trigger).toBe('scheduled');
    }
  });

  it('same-day idempotency: two invocations produce identical jobIds', async () => {
    const undertargetCells = allRoundOneCells().slice(0, 2);
    const undertargetKeys = new Set(undertargetCells.map((c) => c.cellKey));
    // Both invocations see the same DB state (same row set both times).
    mockGroupBy.mockResolvedValueOnce(
      rowsToFillAllCellsExcept(undertargetKeys, 10),
    );
    mockGroupBy.mockResolvedValueOnce(
      rowsToFillAllCellsExcept(undertargetKeys, 10),
    );

    await handler();
    const messagesRun1 = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m));

    // Reset SQS captures between invocations so the second handler() doesn't
    // see the first run's batches in `capturedBatches()`.
    mockSqsSend.mockClear();

    await handler();
    const messagesRun2 = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m));

    expect(messagesRun1).toHaveLength(2);
    expect(messagesRun2).toHaveLength(2);

    // Req 4.4: same UTC day → same `batchSeed` → identical deterministic jobIds.
    expect(messagesRun1.map((m) => m.jobId).sort()).toEqual(
      messagesRun2.map((m) => m.jobId).sort(),
    );
    // The full message bodies should also be byte-identical (same seed, same
    // cells, same need values).
    expect(messagesRun1.map((m) => m.spec.batchSeed)).toEqual(
      messagesRun2.map((m) => m.spec.batchSeed),
    );
  });

  it('out-of-scope CEFR levels (C1/C2) are silently skipped from produced messages', async () => {
    // Every cell has count 0 → every round-1 cell becomes under-target. If the
    // curriculum ever introduces C1/C2 entries (Phase 6), this guard pins that
    // the scheduler MUST skip them — the consumer's per-message guard is
    // defense-in-depth on top.
    //
    // Today the curriculum is A1-B2 only (verified in
    // packages/db/src/curriculum/{es,de,tr}.ts), so this test is a forward-
    // compat invariant rather than an active guard. Still pinned because the
    // scheduler's filter is the load-bearing one for round-1 narrowing.
    mockGroupBy.mockResolvedValueOnce([]);

    await handler();

    const allMessages = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m));
    expect(allMessages.length).toBeGreaterThan(0);
    for (const m of allMessages) {
      expect(['A1', 'A2', 'B1', 'B2']).toContain(m.spec.cefrLevel);
    }
  });

  it('logs a slow-query warning when the enumeration query exceeds 30s', async () => {
    // Approach: spy on `Date.now` and bump an offset *inside* the mocked
    // groupBy implementation. The scheduler reads `Date.now()` before and
    // after the awaited query — bumping the offset between those two reads
    // makes the second read appear 31s after the first without depending on
    // fake-timer / microtask ordering, which has been flaky historically.
    const realDateNow = Date.now;
    let offset = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => realDateNow() + offset);

    mockGroupBy.mockImplementationOnce(async () => {
      offset = 31_000;
      return [];
    });

    await handler();

    const log = findLogLine((e) => {
      const msg = e['message'];
      return typeof msg === 'string' && /exceeded/.test(msg);
    });
    expect(log).toBeDefined();
    expect(log!['level']).toBe('warn');
    expect(log!['durationMs']).toBeGreaterThanOrEqual(31_000);
  });

  // -------------------------------------------------------------------------
  // R6 — top-up-to-target + suppression scenarios
  //
  // Scenarios A, B, C from tasks.md task 21. Each picks ONE specific Round-1
  // cell to manipulate; every other cell is at TARGET so it lands as
  // skip-target-reached and contributes only to the suppressed counter.
  // -------------------------------------------------------------------------

  it('R6 scenario A: 30 approved + saturated-dedup job + curriculum match → 0 enqueued, suppressed.saturatedDedup === 1', async () => {
    // Pick the first Round-1 cell as the test subject. The rest are at TARGET.
    const subject = cellsWithGlobalTarget()[0];
    const subjectKeys = new Set([subject.cellKey]);
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(subjectKeys, 30));

    // R6.1 saturation thresholds at requestedCount=50:
    //   ceil(0.5 * 50) = 25 (dedup-given-up threshold, inclusive)
    //   ceil(0.3 * 50) = 15 (approved threshold, strict upper bound)
    // So `dedupGivenUpCount=25 AND approvedCount=14` saturates. Curriculum
    // version matches the on-disk constant for the subject's language → R6.4
    // mismatch does NOT clear suppression.
    const currentVersion =
      CURRICULUM_VERSION_BY_LANGUAGE[subject.language as LearningLanguage];
    mockExecute.mockResolvedValueOnce({
      rows: [
        {
          cell_key: subject.cellKey,
          approved_count: 14,
          requested_count: 50,
          dedup_given_up_count: 25,
          curriculum_version: currentVersion,
          finished_at: recentlyFinished(),
        },
      ],
    });

    await handler();

    // No SQS calls — saturated-dedup suppresses the only under-target cell.
    expect(mockSqsSend).not.toHaveBeenCalled();
    expect(capturedBatches()).toEqual([]);

    // Per-skip log line for the subject cell (grep target).
    const skipLog = findLogLine(
      (e) =>
        e['cellKey'] === subject.cellKey &&
        e['reason'] === 'saturated-dedup',
    );
    expect(skipLog).toBeDefined();

    // Completion log includes the suppressed summary with saturatedDedup === 1.
    const completionLog = findLogLine(
      (e) =>
        typeof e['message'] === 'string' &&
        ((e['message'] as string).includes('Pool at target') ||
          (e['message'] as string).includes('scheduler complete')),
    );
    expect(completionLog).toBeDefined();
    const suppressed = completionLog!['suppressed'] as Record<string, number>;
    expect(suppressed['saturatedDedup']).toBe(1);
  });

  it('R6 scenario B: same setup with bumped curriculum version → 1 message with need = 20', async () => {
    // Same approved + saturated-dedup as scenario A, but the recent job's
    // recorded curriculumVersion is STALE (older than the on-disk constant),
    // so R6.4 fires and suppression clears → the cell is enqueued.
    const subject = cellsWithGlobalTarget()[0];
    const subjectKeys = new Set([subject.cellKey]);
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(subjectKeys, 30));

    mockExecute.mockResolvedValueOnce({
      rows: [
        {
          cell_key: subject.cellKey,
          approved_count: 14,
          requested_count: 50,
          dedup_given_up_count: 25,
          // Any value different from `CURRICULUM_VERSION_BY_LANGUAGE[...]`
          // triggers the R6.4 suppression-cleared branch in decideEnqueue.
          curriculum_version: '2026-04-01',
          finished_at: recentlyFinished(),
        },
      ],
    });

    await handler();

    const batches = capturedBatches();
    expect(batches).toHaveLength(1);
    expect(batches[0].Entries).toHaveLength(1);

    const [msg] = decodeBatch(batches[0]).map((m) =>
      parseGenerationJobMessage(m),
    );
    expect(msg.spec.grammarPointKey).toBe(subject.grammarPoint.key);
    expect(msg.spec.cefrLevel).toBe(subject.cefrLevel);
    expect(msg.spec.language).toBe(subject.language);
    // TARGET_PER_CELL=50 minus approvedInPool=30 = 20.
    expect(msg.spec.count).toBe(20);

    // Completion log shows zero suppressions (suppression cleared).
    const completionLog = findLogLine(
      (e) =>
        typeof e['message'] === 'string' &&
        (e['message'] as string).includes('scheduler complete'),
    );
    expect(completionLog).toBeDefined();
    const suppressed = completionLog!['suppressed'] as Record<string, number>;
    expect(suppressed['saturatedDedup']).toBe(0);
    expect(suppressed['lowYield']).toBe(0);
  });

  it('R6 scenario C: 48 approved + no recent job → 1 message with need = 2 (top-up-to-target, previously skipped under MIN_PER_CELL hysteresis)', async () => {
    // Under the old MIN_PER_CELL=25 hysteresis, a cell at 48 approved
    // wouldn't qualify (48 >= 25 → skipped). Under the new TARGET-only
    // policy, anything < 50 is topped up. This test pins the new behavior.
    const subject = cellsWithGlobalTarget()[0];
    const subjectKeys = new Set([subject.cellKey]);
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(subjectKeys, 48));

    // No recent job for the subject → no suppression possible → enqueue.
    // The default `mockExecute.mockResolvedValue({ rows: [] })` from
    // beforeEach already provides this; the explicit assertion below
    // documents the dependency for future readers.
    expect(mockExecute).toBeDefined();

    await handler();

    const batches = capturedBatches();
    expect(batches).toHaveLength(1);
    expect(batches[0].Entries).toHaveLength(1);

    const [msg] = decodeBatch(batches[0]).map((m) =>
      parseGenerationJobMessage(m),
    );
    expect(msg.spec.grammarPointKey).toBe(subject.grammarPoint.key);
    // TARGET_PER_CELL=50 minus approvedInPool=48 = 2.
    expect(msg.spec.count).toBe(2);
  });

  // -------------------------------------------------------------------------
  // Phase 2 — coverage controller (any axis via coverageSpec)
  // -------------------------------------------------------------------------

  it('Phase 2: coverageSpec cell under target gets weighted coverageTargets favoring starved persons', async () => {
    const subject = firstCoverageSpecClozeCell();
    const subjectKeys = new Set([subject.cellKey]);
    // Subject under target; everything else at its resolved target.
    mockGroupBy.mockResolvedValueOnce(
      rowsToFillAllCellsExcept(subjectKeys, 0),
    );

    // NOTE: `mockExecute` results are consumed POSITIONALLY in handler order.
    // The handler's execute sequence is:
    //   1. recent succeeded jobs per cell
    //   2. scoped approval evidence (expected-yield ranking)
    //   3. approved-pool coverage distribution
    // Adding a query to the handler shifts every later result — that is how
    // this fixture broke when ranking was added. Keep the empty rows below
    // aligned with that list.
    // 1st = recent succeeded jobs (none → no coverage_outcome, no suppression).
    // 2nd = approval evidence (none → every cell ranks on its prior).
    // 3rd = approved-pool coverage distribution (unnested axis rows): the pool
    // is heavily skewed toward 3sg, with 2pl starved (absent).
    mockExecute.mockResolvedValueOnce({ rows: [] });
    mockExecute.mockResolvedValueOnce({ rows: [] });
    mockExecute.mockResolvedValueOnce({
      rows: [
        {
          language: subject.language,
          difficulty: subject.cefrLevel,
          type: subject.exerciseType,
          grammar_point_key: subject.grammarPoint.key,
          axis: 'person',
          value: '3sg',
          n: 40,
        },
        {
          language: subject.language,
          difficulty: subject.cefrLevel,
          type: subject.exerciseType,
          grammar_point_key: subject.grammarPoint.key,
          axis: 'person',
          value: '1sg',
          n: 5,
        },
      ],
    });

    await handler();

    const messages = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m));
    const subjectMsg = messages.find(
      (m) =>
        m.spec.grammarPointKey === subject.grammarPoint.key &&
        m.spec.cefrLevel === subject.cefrLevel &&
        m.spec.language === subject.language &&
        m.spec.exerciseType === subject.exerciseType,
    );
    expect(subjectMsg).toBeDefined();

    // coverageTargets present and length-matched to count (validated by parse too).
    expect(subjectMsg!.spec.coverageTargets).toBeDefined();
    expect(subjectMsg!.spec.coverageTargets).toHaveLength(subjectMsg!.spec.count);

    // The starved 2pl bucket (absent from the pool) is targeted; the heavily
    // over-represented 3sg bucket is not, given the strong skew.
    const personValues = subjectMsg!.spec.coverageTargets!.map((t) => t.person);
    expect(personValues).toContain('2pl');
    expect(personValues).not.toContain('3sg');
  });

  it('Phase 2: no-coverageSpec cell gets no coverageTargets', async () => {
    const subject = firstNoCoverageSpecClozeCell();
    const subjectKeys = new Set([subject.cellKey]);
    mockGroupBy.mockResolvedValueOnce(
      rowsToFillAllCellsExcept(subjectKeys, 0),
    );
    // Recent jobs + coverage distribution both empty (the beforeEach default
    // `mockResolvedValue({ rows: [] })` covers both execute calls) — irrelevant
    // for a no-coverageSpec cell, which never reaches the controller.

    await handler();

    const messages = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m));
    const subjectMsg = messages.find(
      (m) =>
        m.spec.grammarPointKey === subject.grammarPoint.key &&
        m.spec.cefrLevel === subject.cefrLevel &&
        m.spec.language === subject.language &&
        m.spec.exerciseType === subject.exerciseType,
    );
    expect(subjectMsg).toBeDefined();
    expect(subjectMsg!.spec.coverageTargets).toBeUndefined();
  });

  // -------------------------------------------------------------------------
  // Component A2 — topic diversity: every enqueued cell gets topicTargets
  // -------------------------------------------------------------------------

  it('attaches per-draft topicTargets to every enqueued cell, with and without a coverageSpec', async () => {
    const withSpec = firstCoverageSpecClozeCell();
    const withoutSpec = firstNoCoverageSpecClozeCell();
    const subjectKeys = new Set([withSpec.cellKey, withoutSpec.cellKey]);
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(subjectKeys, 0));
    // Default mockExecute ({ rows: [] }) covers recent-jobs, coverage, and the
    // new topic-counts load — an empty approved-pool topic distribution.

    await handler();

    const messages = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m));
    expect(messages.length).toBeGreaterThan(0);

    for (const m of messages) {
      expect(m.spec.topicTargets).toHaveLength(m.spec.count);
      for (const d of m.spec.topicTargets ?? []) {
        expect(TOPIC_DOMAINS).toContain(d);
      }
    }

    const withSpecMsg = messages.find(
      (m) =>
        m.spec.grammarPointKey === withSpec.grammarPoint.key &&
        m.spec.cefrLevel === withSpec.cefrLevel &&
        m.spec.language === withSpec.language &&
        m.spec.exerciseType === withSpec.exerciseType,
    );
    const withoutSpecMsg = messages.find(
      (m) =>
        m.spec.grammarPointKey === withoutSpec.grammarPoint.key &&
        m.spec.cefrLevel === withoutSpec.cefrLevel &&
        m.spec.language === withoutSpec.language &&
        m.spec.exerciseType === withoutSpec.exerciseType,
    );
    expect(withSpecMsg).toBeDefined();
    expect(withoutSpecMsg).toBeDefined();
    // withSpecMsg also carries coverageTargets; withoutSpecMsg never does —
    // topicTargets is independent of that and present on both.
    expect(withSpecMsg!.spec.topicTargets).toBeDefined();
    expect(withoutSpecMsg!.spec.topicTargets).toBeDefined();
  });

  it('Phase 2: version-matched give-up suppresses a zero-yield person bucket', async () => {
    // A person bucket that the most-recent succeeded job targeted with
    // requested >= GIVE_UP_MIN_ATTEMPTS and approved === 0 is given up — but
    // ONLY while that job's curriculum_version still matches the on-disk
    // CURRICULUM_VERSION_<LANG> constant.
    const subject = firstCoverageSpecClozeCell();
    const subjectKeys = new Set([subject.cellKey]);
    // Subject under target (approved=0 → need === resolveCellTarget(cell));
    // everything else at its resolved target so only the subject enqueues.
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(subjectKeys, 0));

    // The recent-jobs row's curriculum_version EQUALS the on-disk constant for
    // the subject's language → the give-up gate holds and the coverage_outcome
    // is fed to decideCoverageTargets.
    const onDiskVersion =
      CURRICULUM_VERSION_BY_LANGUAGE[subject.language as LearningLanguage];
    mockExecute.mockResolvedValueOnce({
      rows: [
        {
          cell_key: subject.cellKey,
          // approved_count >= LOW_YIELD_THRESHOLD and dedup_given_up_count low
          // so decideEnqueue clears the *cell*-level suppression and the cell
          // enqueues — isolating the *person*-level give-up under test.
          approved_count: 20,
          requested_count: 30,
          dedup_given_up_count: 0,
          curriculum_version: onDiskVersion,
          // 2pl asked 5× (>= GIVE_UP_MIN_ATTEMPTS=2), 0 approved → give-up.
          coverage_outcome: { person: { '2pl': { requested: 5, approved: 0 } } },
          finished_at: recentlyFinished(),
        },
      ],
    });
    // 2nd execute = approval evidence (none → ranking falls back to priors).
    mockExecute.mockResolvedValueOnce({ rows: [] });
    // 3rd execute = approved-pool coverage distribution (unnested axis rows).
    // 2pl is the most-starved (absent ⇒ 0), so absent suppression water-fill
    // WOULD pick it; the others sit above it. This makes suppression the *only*
    // reason 2pl is missing.
    mockExecute.mockResolvedValueOnce({
      rows: ['1sg', '2sg', '3sg', '1pl', '3pl'].map((value) => ({
        language: subject.language,
        difficulty: subject.cefrLevel,
        type: subject.exerciseType,
        grammar_point_key: subject.grammarPoint.key,
        axis: 'person',
        value,
        n: 10,
      })),
    });

    await handler();

    const messages = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m));
    const subjectMsg = messages.find(
      (m) =>
        m.spec.grammarPointKey === subject.grammarPoint.key &&
        m.spec.cefrLevel === subject.cefrLevel &&
        m.spec.language === subject.language &&
        m.spec.exerciseType === subject.exerciseType,
    );
    expect(subjectMsg).toBeDefined();

    // coverageTargets present, length-matched to count, and 2pl is GIVEN UP.
    expect(subjectMsg!.spec.coverageTargets).toBeDefined();
    expect(subjectMsg!.spec.coverageTargets).toHaveLength(subjectMsg!.spec.count);
    const personValues = subjectMsg!.spec.coverageTargets!.map((t) => t.person);
    expect(personValues).not.toContain('2pl');

    // The give-up is surfaced in the structured log line with axis-keyed suppressed map.
    const giveUpLog = findLogLine(
      (e) =>
        e['cellKey'] === subject.cellKey &&
        typeof e['message'] === 'string' &&
        (e['message'] as string).includes('buckets given up'),
    );
    expect(giveUpLog).toBeDefined();
    expect(giveUpLog!['suppressed']).toEqual({ person: ['2pl'] });
  });

  it('Phase 2: a curriculum-version mismatch clears the person-bucket give-up', async () => {
    // Identical to the version-matched case EXCEPT the recent job's
    // curriculum_version is stale. The handler zeroes `recentOutcome`, so the
    // previously-given-up 2pl bucket is eligible again and the still-starved
    // 2pl is water-filled back in.
    const subject = firstCoverageSpecClozeCell();
    const subjectKeys = new Set([subject.cellKey]);
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(subjectKeys, 0));

    mockExecute.mockResolvedValueOnce({
      rows: [
        {
          cell_key: subject.cellKey,
          approved_count: 0,
          requested_count: 30,
          dedup_given_up_count: 0,
          // A real curriculum edit moves BOTH the language constant and the
          // point's own content. Since 2026-08-26 it is the POINT that clears
          // give-up — the language-bump-alone case is the test below.
          curriculum_version: '1999-01-01',
          grammar_point_fingerprint: 'aaaaaaaabbbbbbbbccccccccdddddddd',
          coverage_outcome: { person: { '2pl': { requested: 5, approved: 0 } } },
          finished_at: recentlyFinished(),
        },
      ],
    });
    // Same skewed distribution (unnested axis rows): 2pl absent (most starved)
    // so once eligible it is clearly among the water-fill picks.
    mockExecute.mockResolvedValueOnce({
      rows: ['1sg', '2sg', '3sg', '1pl', '3pl'].map((value) => ({
        language: subject.language,
        difficulty: subject.cefrLevel,
        type: subject.exerciseType,
        grammar_point_key: subject.grammarPoint.key,
        axis: 'person',
        value,
        n: 10,
      })),
    });

    await handler();

    const messages = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m));
    const subjectMsg = messages.find(
      (m) =>
        m.spec.grammarPointKey === subject.grammarPoint.key &&
        m.spec.cefrLevel === subject.cefrLevel &&
        m.spec.language === subject.language &&
        m.spec.exerciseType === subject.exerciseType,
    );
    expect(subjectMsg).toBeDefined();

    // Suppression cleared → 2pl targeted again.
    expect(subjectMsg!.spec.coverageTargets).toBeDefined();
    expect(subjectMsg!.spec.coverageTargets).toHaveLength(subjectMsg!.spec.count);
    const personValues = subjectMsg!.spec.coverageTargets!.map((t) => t.person);
    expect(personValues).toContain('2pl');
  });

  // 2026-08-26: the give-up gate used the per-LANGUAGE version constant, so an
  // edit to any other point in the language silently re-opened every
  // given-up bucket. Gate on the point's own fingerprint instead.
  it('Phase 2: a language-version bump alone does NOT clear the person-bucket give-up', async () => {
    const subject = firstCoverageSpecClozeCell();
    const subjectKeys = new Set([subject.cellKey]);
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(subjectKeys, 0));

    mockExecute.mockResolvedValueOnce({
      rows: [
        {
          cell_key: subject.cellKey,
          // >= LOW_YIELD_THRESHOLD so the cell is NOT also suppressed as
          // low-yield — this test is about the coverage give-up gate alone,
          // and a suppressed cell would emit no message to inspect.
          approved_count: 10,
          requested_count: 30,
          dedup_given_up_count: 0,
          // Stale language constant, but the POINT is byte-identical to disk.
          curriculum_version: '1999-01-01',
          grammar_point_fingerprint: grammarPointFingerprint(subject.grammarPoint),
          coverage_outcome: { person: { '2pl': { requested: 5, approved: 0 } } },
          finished_at: recentlyFinished(),
        },
      ],
    });
    mockExecute.mockResolvedValueOnce({
      rows: ['1sg', '2sg', '3sg', '1pl', '3pl'].map((value) => ({
        language: subject.language,
        difficulty: subject.cefrLevel,
        type: subject.exerciseType,
        grammar_point_key: subject.grammarPoint.key,
        axis: 'person',
        value,
        n: 10,
      })),
    });

    await handler();

    const messages = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m));
    const subjectMsg = messages.find(
      (m) =>
        m.spec.grammarPointKey === subject.grammarPoint.key &&
        m.spec.cefrLevel === subject.cefrLevel &&
        m.spec.language === subject.language &&
        m.spec.exerciseType === subject.exerciseType,
    );
    expect(subjectMsg).toBeDefined();

    // Give-up survives → the zero-yield 2pl bucket is NOT targeted again.
    const personValues = (subjectMsg!.spec.coverageTargets ?? []).map((t) => t.person);
    expect(personValues).not.toContain('2pl');
  });
});

// ---------------------------------------------------------------------------
// Run-level cell cap (spend brake). The scheduler caps how many under-target
// cells one tick enqueues so a single nightly fan-out can't spend unbounded
// against the Anthropic account (docs/tech-debt.md spend-brake entry).
// ---------------------------------------------------------------------------

describe('scheduler run-level cell cap', () => {
  afterEach(() => {
    delete process.env['SCHEDULER_MAX_CELLS_PER_RUN'];
    delete process.env['SCHEDULER_MAX_CELLS_PER_LANGUAGE'];
    delete process.env['SCHEDULER_FINISHING_NEED_THRESHOLD'];
    delete process.env['SCHEDULER_FINISHING_RESERVE_SLOTS'];
  });

  /** All jobIds enqueued across every batch, in order. */
  function enqueuedJobIds(): string[] {
    return capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m).jobId);
  }

  function capLogLine(): Record<string, unknown> | undefined {
    return findLogLine(
      (e) =>
        typeof e['message'] === 'string' &&
        (e['message'] as string).includes('cap applied'),
    );
  }

  it('caps enqueued cells at SCHEDULER_MAX_CELLS_PER_RUN and logs the deferred count', async () => {
    process.env['SCHEDULER_MAX_CELLS_PER_RUN'] = '3';
    // Empty rows → every round-1 cell is under target; there are far more than 3.
    // Phrases cells are excluded: with no approved phrase targets they are
    // skipped outright, never enqueued or deferred.
    const total = allRoundOneCells().filter((c) => c.grammarPoint.kind !== 'phrases').length;
    expect(total).toBeGreaterThan(3);
    mockGroupBy.mockResolvedValueOnce([]);

    await handler();

    expect(enqueuedJobIds()).toHaveLength(3);
    const log = capLogLine();
    expect(log).toBeDefined();
    expect(log!['cap']).toBe(3);
    expect(log!['enqueuedThisRun']).toBe(3);
    expect(log!['deferredCount']).toBe(total - 3);
  });

  it('enqueues the most under-target cells first (need desc, cellKey tie-break)', async () => {
    // Five subjects with distinct `need` values; everything else at target.
    const subjects = cellsWithGlobalTarget().slice(0, 5);
    expect(subjects).toHaveLength(5);
    // approved → need (= TARGET_PER_CELL − approved): s1 has the largest need,
    // s3 the second largest. cap = 2 must pick exactly those two, in that order.
    const approvedByKey = new Map<string, number>([
      [subjects[0].cellKey, 43], // need 7  (was 45 / need 5 — keep it a MAIN cell
                                 //          so this test still checks need-desc)
      [subjects[1].cellKey, 10], // need 40  ← 1st
      [subjects[2].cellKey, 30], // need 20
      [subjects[3].cellKey, 20], // need 30  ← 2nd
      [subjects[4].cellKey, 40], // need 10
    ]);
    const rows = allRoundOneCells().map((cell) => ({
      language: cell.language,
      difficulty: cell.cefrLevel,
      type: cell.exerciseType,
      grammarPointKey: cell.grammarPoint.key,
      approved: approvedByKey.get(cell.cellKey) ?? resolveCellTarget(cell),
    }));
    mockGroupBy.mockResolvedValueOnce(rows);
    process.env['SCHEDULER_MAX_CELLS_PER_RUN'] = '2';

    await handler();

    const today = new Date().toISOString().slice(0, 10);
    const batchSeed = `scheduled-${today}`;
    const jobIdFor = (cell: Cell) =>
      deterministicUuid([cell.cellKey, batchSeed].join('|'));

    // Highest need first, then second-highest — the other three deferred.
    expect(enqueuedJobIds()).toEqual([
      jobIdFor(subjects[1]),
      jobIdFor(subjects[3]),
    ]);
    expect(capLogLine()!['deferredCount']).toBe(3);
  });

  it('reserves a slot for a near-complete finisher under contention', async () => {
    // Global cap 3, default perLang 50 / T=5 / R=8. Three DE cells at need 50
    // plus one DE finisher at need 3. A pure need-desc cap 3 would take the
    // three need-50 cells and defer the finisher; the reserve keeps it.
    process.env['SCHEDULER_MAX_CELLS_PER_RUN'] = '3';
    const de = cellsWithGlobalTarget()
      .filter((c) => c.language === 'DE')
      .slice(0, 4);
    expect(de).toHaveLength(4);
    const approvedByKey = new Map<string, number>([
      [de[0].cellKey, 0], // need 50
      [de[1].cellKey, 0], // need 50
      [de[2].cellKey, 0], // need 50
      [de[3].cellKey, 47], // need 3 — finisher
    ]);
    const rows = allRoundOneCells().map((cell) => ({
      language: cell.language,
      difficulty: cell.cefrLevel,
      type: cell.exerciseType,
      grammarPointKey: cell.grammarPoint.key,
      approved: approvedByKey.get(cell.cellKey) ?? resolveCellTarget(cell),
    }));
    mockGroupBy.mockResolvedValueOnce(rows);

    await handler();

    const today = new Date().toISOString().slice(0, 10);
    const jobIdFor = (cell: Cell) =>
      deterministicUuid([cell.cellKey, `scheduled-${today}`].join('|'));
    const ids = enqueuedJobIds();
    expect(ids).toHaveLength(3);
    expect(ids).toContain(jobIdFor(de[3])); // finisher reserved, not deferred
    const log = capLogLine();
    expect(log!['finishingThreshold']).toBe(5);
    expect(log!['finishingReserveSlots']).toBe(8);
    expect(log!['deferredCount']).toBe(1);
  });

  it('ignores a non-numeric finishing override and falls back to the defaults', async () => {
    process.env['SCHEDULER_FINISHING_NEED_THRESHOLD'] = 'nope';
    process.env['SCHEDULER_FINISHING_RESERVE_SLOTS'] = '-4';
    process.env['SCHEDULER_MAX_CELLS_PER_RUN'] = '3';
    const de = cellsWithGlobalTarget()
      .filter((c) => c.language === 'DE')
      .slice(0, 4);
    const approvedByKey = new Map<string, number>([
      [de[0].cellKey, 0],
      [de[1].cellKey, 0],
      [de[2].cellKey, 0],
      [de[3].cellKey, 47], // need 3 — still a finisher under the DEFAULT T=5
    ]);
    const rows = allRoundOneCells().map((cell) => ({
      language: cell.language,
      difficulty: cell.cefrLevel,
      type: cell.exerciseType,
      grammarPointKey: cell.grammarPoint.key,
      approved: approvedByKey.get(cell.cellKey) ?? resolveCellTarget(cell),
    }));
    mockGroupBy.mockResolvedValueOnce(rows);

    await handler();

    const log = capLogLine();
    expect(log!['finishingThreshold']).toBe(5); // fell back to default
    expect(log!['finishingReserveSlots']).toBe(8); // fell back to default
  });

  it('does not cap or log when under-target cells are at or below the cap', async () => {
    process.env['SCHEDULER_MAX_CELLS_PER_RUN'] = '100';
    const undertargetKeys = new Set(
      allRoundOneCells()
        .slice(0, 25)
        .map((c) => c.cellKey),
    );
    mockGroupBy.mockResolvedValueOnce(
      rowsToFillAllCellsExcept(undertargetKeys, 10),
    );

    await handler();

    expect(enqueuedJobIds()).toHaveLength(25);
    expect(capLogLine()).toBeUndefined();
  });

  it('ignores a non-positive / non-numeric override and falls back to the default (120)', async () => {
    process.env['SCHEDULER_MAX_CELLS_PER_RUN'] = 'not-a-number';
    // 25 under target < default 120 → no cap, no deferred log, all enqueued.
    const undertargetKeys = new Set(
      allRoundOneCells()
        .slice(0, 25)
        .map((c) => c.cellKey),
    );
    mockGroupBy.mockResolvedValueOnce(
      rowsToFillAllCellsExcept(undertargetKeys, 10),
    );

    await handler();

    expect(enqueuedJobIds()).toHaveLength(25);
    expect(capLogLine()).toBeUndefined();
  });

  it('caps a flooding language and reserves a slot for another (per-language fair-share)', async () => {
    // Global cap 3, per-language cap 2. DE floods with 3 max-need cells; ES has
    // 3 slightly-lower-need cells. A global-only cap would take all 3 DE cells;
    // the per-language cap forces DE down to 2 and hands the 3rd slot to ES.
    process.env['SCHEDULER_MAX_CELLS_PER_RUN'] = '3';
    process.env['SCHEDULER_MAX_CELLS_PER_LANGUAGE'] = '2';
    const globalTarget = cellsWithGlobalTarget();
    const de = globalTarget.filter((c) => c.language === 'DE').slice(0, 3);
    const es = globalTarget.filter((c) => c.language === 'ES').slice(0, 3);
    expect(de).toHaveLength(3);
    expect(es).toHaveLength(3);
    const approvedByKey = new Map<string, number>();
    for (const c of de) approvedByKey.set(c.cellKey, 0); // need 50 (highest)
    for (const c of es) approvedByKey.set(c.cellKey, 10); // need 40
    const rows = allRoundOneCells().map((cell) => ({
      language: cell.language,
      difficulty: cell.cefrLevel,
      type: cell.exerciseType,
      grammarPointKey: cell.grammarPoint.key,
      approved: approvedByKey.get(cell.cellKey) ?? resolveCellTarget(cell),
    }));
    mockGroupBy.mockResolvedValueOnce(rows);

    await handler();

    const byLang = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m))
      .reduce<Record<string, number>>((acc, m) => {
        acc[m.spec.language] = (acc[m.spec.language] ?? 0) + 1;
        return acc;
      }, {});
    expect(byLang).toEqual({ DE: 2, ES: 1 });
    const log = capLogLine();
    expect(log!['perLanguageCap']).toBe(2);
    expect(log!['enqueuedByLanguage']).toEqual({ DE: 2, ES: 1 });
    expect(log!['deferredCount']).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// Spec 2 — coverage-aware `need` for seeded vocab_recall umbrellas. When an
// umbrella has approved `vocab_target` rows, the handler overrides
// `(approvedInPool, target)` fed into the unchanged `decideEnqueue` with
// `(distinctCoveredCount, approvedTargetCount)` instead of the raw
// approved-pool count + the flat `resolveCellTarget` (10) cap.
// ---------------------------------------------------------------------------

describe('scheduler Spec 2: vocab-target coverage-aware need', () => {
  it('a vocab_recall cell with approved targets uses coverage-based need, not the raw approved count or the flat resolveCellTarget cap', async () => {
    const subject = esFoodDrinkVocabCell();
    const subjectKeys = new Set([subject.cellKey]);
    // Raw approved-pool count for the subject is 0 (irrelevant once targets
    // exist) — every other cell sits at its resolved target.
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(subjectKeys, 0));

    // 1st bare-where read: 3 approved vocab_target rows for the umbrella.
    mockWhereResult.mockResolvedValueOnce([
      { language: subject.language, umbrellaKey: subject.grammarPoint.key, lemma: 'manzana', displayForm: 'la manzana' },
      { language: subject.language, umbrellaKey: subject.grammarPoint.key, lemma: 'pan', displayForm: 'el pan' },
      { language: subject.language, umbrellaKey: subject.grammarPoint.key, lemma: 'agua', displayForm: 'el agua' },
    ]);
    // 2nd bare-where read: approved vocab_recall exercises covering 2 of the
    // 3 targets ('manzana' directly, 'el pan' normalizes to 'pan').
    mockWhereResult.mockResolvedValueOnce([
      { language: subject.language, umbrellaKey: subject.grammarPoint.key, word: 'manzana' },
      { language: subject.language, umbrellaKey: subject.grammarPoint.key, word: 'el pan' },
    ]);

    await handler();

    const messages = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m));
    const subjectMsg = messages.find(
      (m) =>
        m.spec.grammarPointKey === subject.grammarPoint.key &&
        m.spec.cefrLevel === subject.cefrLevel &&
        m.spec.language === subject.language &&
        m.spec.exerciseType === subject.exerciseType,
    );
    expect(subjectMsg).toBeDefined();
    // target=3 (approvedTargets), approvedInPool=2 (coveredTargets) → need=1.
    // The flat resolveCellTarget(10) − 0 raw-approved would have yielded 10.
    expect(subjectMsg!.spec.count).toBe(1);
  });

  it('stops enqueuing once every approved target is covered, even though the raw approved-pool count is below the flat cap', async () => {
    const subject = esFoodDrinkVocabCell();
    const subjectKeys = new Set([subject.cellKey]);
    // Raw approved-pool count is 2 — well below the flat vocab_recall
    // target (10) — but every one of the umbrella's 2 approved targets is
    // covered, so the coverage-aware target (2) is already reached.
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(subjectKeys, 2));

    mockWhereResult.mockResolvedValueOnce([
      { language: subject.language, umbrellaKey: subject.grammarPoint.key, lemma: 'manzana', displayForm: 'la manzana' },
      { language: subject.language, umbrellaKey: subject.grammarPoint.key, lemma: 'pan', displayForm: 'el pan' },
    ]);
    mockWhereResult.mockResolvedValueOnce([
      { language: subject.language, umbrellaKey: subject.grammarPoint.key, word: 'manzana' },
      { language: subject.language, umbrellaKey: subject.grammarPoint.key, word: 'el pan' },
    ]);

    await handler();

    const messages = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m));
    const subjectMsg = messages.find(
      (m) =>
        m.spec.grammarPointKey === subject.grammarPoint.key &&
        m.spec.cefrLevel === subject.cefrLevel &&
        m.spec.language === subject.language &&
        m.spec.exerciseType === subject.exerciseType,
    );
    expect(subjectMsg).toBeUndefined();
  });

  it('a vocab_recall cell whose umbrella has zero approved targets falls through unchanged to resolveCellTarget + the raw approved-pool count', async () => {
    const subject = esFoodDrinkVocabCell();
    const subjectKeys = new Set([subject.cellKey]);
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(subjectKeys, 4));
    // Default beforeEach `mockWhereResult.mockResolvedValue([])` already gives
    // zero approved targets for every umbrella; explicit here for clarity.
    mockWhereResult.mockResolvedValueOnce([]);
    mockWhereResult.mockResolvedValueOnce([]);

    await handler();

    const messages = capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m));
    const subjectMsg = messages.find(
      (m) =>
        m.spec.grammarPointKey === subject.grammarPoint.key &&
        m.spec.cefrLevel === subject.cefrLevel &&
        m.spec.language === subject.language &&
        m.spec.exerciseType === subject.exerciseType,
    );
    expect(subjectMsg).toBeDefined();
    // resolveCellTarget(subject) is the flat vocab_recall cap (10); raw
    // approved-pool count is 4 → need = 6.
    expect(subjectMsg!.spec.count).toBe(resolveCellTarget(subject) - 4);
  });
});

// ---------------------------------------------------------------------------
// Phrases (Task 6 / R7) — a phrases translation cell is measured in exercise
// slots: target = 2 × approved targets, approvedInPool = Σ min(approved, 2).
// Reads 3 and 4 of the bare-where chain (after the two vocab-target reads) are
// the approved phrase targets and the approved phrase exercises.
// ---------------------------------------------------------------------------

describe('scheduler: phrase-target coverage', () => {
  function subjectMessage(subject: Cell) {
    return capturedBatches()
      .flatMap(decodeBatch)
      .map((m) => parseGenerationJobMessage(m))
      .find(
        (m) =>
          m.spec.grammarPointKey === subject.grammarPoint.key &&
          m.spec.cefrLevel === subject.cefrLevel &&
          m.spec.language === subject.language &&
          m.spec.exerciseType === subject.exerciseType,
      );
  }

  it('3 approved targets at {2,1,0} approved exercises → enqueues the 3 missing exercises', async () => {
    const subject = esRestaurantPhrasesCell();
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(new Set([subject.cellKey]), 0));
    mockWhereResult.mockResolvedValueOnce([]); // vocab targets
    mockWhereResult.mockResolvedValueOnce([]); // vocab exercises
    const umbrella = { language: subject.language, umbrellaKey: subject.grammarPoint.key };
    mockWhereResult.mockResolvedValueOnce([
      { id: 't1', ...umbrella },
      { id: 't2', ...umbrella },
      { id: 't3', ...umbrella },
    ]);
    mockWhereResult.mockResolvedValueOnce([
      { ...umbrella, targetId: 't1' },
      { ...umbrella, targetId: 't1' },
      { ...umbrella, targetId: 't2' },
    ]);

    await handler();

    const msg = subjectMessage(subject);
    expect(msg).toBeDefined();
    // target 6 (2 × 3 targets) − approvedInPool 3 (2 + 1 + 0) = 3 missing.
    expect(msg!.spec.count).toBe(3);
  });

  it('skips a phrases umbrella with zero approved targets, even with an empty pool', async () => {
    const subject = esRestaurantPhrasesCell();
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(new Set([subject.cellKey]), 0));

    await handler();

    expect(subjectMessage(subject)).toBeUndefined();
  });

  it('stops once every approved target has two approved exercises', async () => {
    const subject = esRestaurantPhrasesCell();
    mockGroupBy.mockResolvedValueOnce(rowsToFillAllCellsExcept(new Set([subject.cellKey]), 0));
    mockWhereResult.mockResolvedValueOnce([]);
    mockWhereResult.mockResolvedValueOnce([]);
    const umbrella = { language: subject.language, umbrellaKey: subject.grammarPoint.key };
    mockWhereResult.mockResolvedValueOnce([{ id: 't1', ...umbrella }]);
    mockWhereResult.mockResolvedValueOnce([
      { ...umbrella, targetId: 't1' },
      { ...umbrella, targetId: 't1' },
    ]);

    await handler();

    expect(subjectMessage(subject)).toBeUndefined();
  });

  describe('SCHEDULER_SCOPE', () => {
    afterEach(() => {
      delete process.env['SCHEDULER_SCOPE'];
    });

    it("'phrases' enqueues the phrase cell and nothing else from an empty pool", async () => {
      process.env['SCHEDULER_SCOPE'] = 'phrases';
      const subject = esRestaurantPhrasesCell();
      const umbrella = { language: subject.language, umbrellaKey: subject.grammarPoint.key };
      mockGroupBy.mockResolvedValueOnce([]);
      mockWhereResult.mockResolvedValueOnce([]);
      mockWhereResult.mockResolvedValueOnce([]);
      mockWhereResult.mockResolvedValueOnce([{ id: 't1', ...umbrella }]);
      mockWhereResult.mockResolvedValueOnce([]);

      await handler();

      const keys = capturedBatches()
        .flatMap(decodeBatch)
        .map((m) => parseGenerationJobMessage(m).spec.grammarPointKey);
      expect(keys).toEqual([subject.grammarPoint.key]);
    });

    it('an unknown value throws instead of refilling the whole pool', async () => {
      process.env['SCHEDULER_SCOPE'] = 'phrase';

      await expect(handler()).rejects.toThrow(/SCHEDULER_SCOPE/);
      expect(capturedBatches()).toEqual([]);
    });
  });
});
