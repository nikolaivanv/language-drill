/**
 * Integration tests for the shared `runOneCell` orchestration core.
 *
 * Moved from `packages/db/scripts/generate-exercises.test.ts`'s
 * `Phase 3: validator + dedup` describe block — Phase 4 extracted the
 * orchestration to `packages/db/src/generation/run-one-cell.ts`, so its
 * tests live here next to it. Each test calls `runOneCell` directly
 * (rather than driving the CLI's `main`) so the package surface is
 * exercised independently of the CLI script.
 *
 * Gated on `TEST_DATABASE_URL`; the mock Claude client (loaded from the
 * scripts directory because the fixtures live next to it) is selected
 * by `MOCK_CLAUDE=1`.
 */

import { randomUUID } from 'node:crypto';
import { GENERATION_MODEL, generationModelFor } from '@language-drill/ai';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type Anthropic from '@anthropic-ai/sdk';
import {
  VALIDATION_TOOL_NAME,
  ZERO_USAGE,
  canonicalSurface,
  exerciseDraftId,
  type ExerciseDraft,
  type GenerationSpec,
} from '@language-drill/ai';
import {
  CefrLevel,
  ExerciseType,
  GenerationReasonCode,
  Language,
  REJECTED_BRANCH_CODES,
  type LearningLanguage,
} from '@language-drill/shared';
import { and, eq, type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { createDb, type Db } from '../client';
import { ALL_CURRICULA } from '../curriculum';
import type { CurriculumCefrLevel, GrammarPoint } from '../curriculum';
import { exerciseTags, exercises, generationJobs, vocabLemma, vocabTarget } from '../schema/index';
// The mock client lives in scripts/ because its fixtures do; cross-boundary
// import is acceptable for test infrastructure.
import { createMockAnthropicClient } from '../../scripts/generate-exercises-mock-client';

import type { Cell } from './cells';
import {
  buildCellSeedWords,
  buildPhraseTargetSeeds,
  buildSeedWords,
  fetchPriorStems,
  fetchPriorVocabRecallSurfaces,
  MAX_PRIOR_STEMS,
  loadVariantCoverage,
  runOneCell,
  seedKindFor,
  loadCarriedVariantOutcome,
  tallyCoverageOutcome,
  tallyVariantOutcome,
} from './run-one-cell';
import type { CoverageSpec, CoverageTarget, CoverageTags } from '@language-drill/shared';
import {
  deterministicUuid,
  mergeVariantOutcomes,
  variantsGivenUp,
  grammarPointFingerprint,
  SUPPRESSION_LAPSE_DAYS,
  VARIANT_GIVE_UP_MIN_ATTEMPTS,
} from '@language-drill/shared';
import { runGeneratorPool } from './generator-pool';
import { runValidatorPool } from './validator-pool';
import { runOutcomePool } from './outcome-pool';
import { VOCAB_MAX_PER_WORD, type DraftOutcome } from './validate-and-insert';

// Partial mocks for the `approvedDictationIds` collection suite below. The
// factories spread the REAL module and wrap each pool entry-point in a spy
// that calls through by default — so the `TEST_DATABASE_URL`-gated integration
// suite (which needs the real pools) is unaffected; only the pool-mocked suite
// overrides them per-test via `mockResolvedValue`.
vi.mock('./generator-pool', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./generator-pool')>();
  return { ...actual, runGeneratorPool: vi.fn(actual.runGeneratorPool) };
});
vi.mock('./validator-pool', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./validator-pool')>();
  return { ...actual, runValidatorPool: vi.fn(actual.runValidatorPool) };
});
vi.mock('./outcome-pool', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./outcome-pool')>();
  return { ...actual, runOutcomePool: vi.fn(actual.runOutcomePool) };
});

// ---------------------------------------------------------------------------
// Fixtures and helpers
// ---------------------------------------------------------------------------

const TEST_GRAMMAR_POINT_KEY = 'es-b1-present-subjunctive';
const TEST_CELL_KEY = `es:b1:cloze:${TEST_GRAMMAR_POINT_KEY}`;

const TEST_TIMEOUT_MS = 60_000;

/** Mirrors `packages/db/scripts/__fixtures__/claude-generation/cloze.json` */
const CLOZE_FIXTURES: ReadonlyArray<Record<string, unknown>> = [
  {
    type: ExerciseType.CLOZE,
    instructions: 'Fill in the blank with the correct present subjunctive form.',
    sentence: 'Espero que tú ___ pronto a la fiesta.',
    correctAnswer: 'vengas',
    context: 'Present subjunctive after expressions of hope (esperar que).',
    topicHint: 'social',
  },
  {
    type: ExerciseType.CLOZE,
    instructions: 'Complete the sentence with the appropriate verb form.',
    sentence: 'Cuando ___ tiempo, te llamaré por teléfono.',
    correctAnswer: 'tenga',
    context: 'Subjunctive in adverbial clauses with cuando referring to the future.',
    topicHint: 'everyday',
  },
  {
    type: ExerciseType.CLOZE,
    instructions: 'Fill in the blank using the present subjunctive.',
    sentence: 'Es importante que nosotros ___ a la reunión a tiempo.',
    correctAnswer: 'asistamos',
    options: ['asistimos', 'asistamos', 'asistiremos', 'asistíamos'],
    topicHint: 'work',
  },
];

function buildTestCell(): Cell {
  const grammarPoint = ALL_CURRICULA.find(
    (g) => g.key === TEST_GRAMMAR_POINT_KEY,
  );
  if (!grammarPoint) {
    throw new Error(
      `Test fixture missing: grammar point '${TEST_GRAMMAR_POINT_KEY}' not in ALL_CURRICULA`,
    );
  }
  return {
    language: Language.ES as LearningLanguage,
    cefrLevel: CefrLevel.B1 as CurriculumCefrLevel,
    exerciseType: ExerciseType.CLOZE,
    grammarPoint,
    cellKey: TEST_CELL_KEY,
  };
}

function buildTestSpec(batchSeed: string, count: number): GenerationSpec {
  return {
    language: Language.ES as LearningLanguage,
    cefrLevel: CefrLevel.B1 as CurriculumCefrLevel,
    exerciseType: ExerciseType.CLOZE,
    grammarPoint: ALL_CURRICULA.find((g) => g.key === TEST_GRAMMAR_POINT_KEY)!,
    topicDomain: null,
    count,
    batchSeed,
  };
}

async function cleanCellRows(db: Db): Promise<void> {
  await db.delete(generationJobs).where(eq(generationJobs.cellKey, TEST_CELL_KEY));
  const generated = await db
    .select({ id: exercises.id })
    .from(exercises)
    .where(
      and(
        eq(exercises.generationSource, 'claude-realtime'),
        eq(exercises.grammarPointKey, TEST_GRAMMAR_POINT_KEY),
      ),
    );
  for (const row of generated) {
    await db.delete(exerciseTags).where(eq(exerciseTags.exerciseId, row.id));
    await db.delete(exercises).where(eq(exercises.id, row.id));
  }
}

async function seedAutoApprovedRow(
  db: Db,
  content: Record<string, unknown>,
): Promise<void> {
  const dedupKey = canonicalSurface(
    content as Parameters<typeof canonicalSurface>[0],
  );
  await db.insert(exercises).values({
    id: randomUUID(),
    type: ExerciseType.CLOZE,
    language: Language.ES,
    difficulty: 'B1',
    contentJson: { ...content, _dedupKey: dedupKey },
    grammarPointKey: TEST_GRAMMAR_POINT_KEY,
    generationSource: 'claude-realtime',
    modelId: 'claude-sonnet-4-5',
    reviewStatus: 'auto-approved',
    generatedAt: new Date('2026-04-01T00:00:00Z'),
  });
}

async function invokeRunOneCell(
  db: Db,
  count: number,
  batchSeed: string,
): Promise<ReturnType<typeof runOneCell>> {
  const client = createMockAnthropicClient();
  return runOneCell({
    db,
    client,
    cell: buildTestCell(),
    args: {
      count,
      batchSeed,
      topicDomain: null,
      maxCostUsd: 5,
    },
    jobId: randomUUID(),
    trigger: 'cli',
  });
}

/**
 * Bounded-cardinality guard for `rejection_reason_counts` (Req 5.1, 3.3, 3.4):
 * every key must be a canonical reject-branch reason *code*, never free-form
 * prose or a value-interpolated string.
 *
 * - Primary: set-membership in `REJECTED_BRANCH_CODES` — the only codes that
 *   can ever terminate an ordinal `rejected` and thus key this map.
 * - Secondary shape guard: a code never carries a `:` separator (those mark
 *   `formatReason` detail joins, e.g. `cultural issue: <prose>`) and is never
 *   sentence-length, so a regression that leaked `detail` into the key would
 *   trip even if the leaked string happened to collide with a code name.
 */
const REJECTED_CODES = new Set<string>(REJECTED_BRANCH_CODES);
function assertBoundedReasonKeys(counts: Record<string, number>): void {
  for (const key of Object.keys(counts)) {
    expect(REJECTED_CODES.has(key)).toBe(true);
    expect(key).not.toContain(':');
    expect(key.length).toBeLessThan(40);
  }
}

/**
 * Wraps `createMockAnthropicClient` so the test can count generator vs.
 * validator calls by inspecting `args.tool_choice.name`. Used by the Phase A
 * (validator-parallelization) assertions to prove (a) no double-validation
 * on attempt 0, (b) dedup retries still issue live validateDraft calls, and
 * (d) the all-malformed-batch path fail-closes before the worker pool runs.
 */
function createCountingMockClient(): {
  client: Anthropic;
  counts: { validator: number; generator: number };
} {
  const inner = createMockAnthropicClient();
  const counts = { validator: 0, generator: 0 };
  const innerCreate = inner.messages.create.bind(inner.messages);
  const wrappedCreate = (
    args: Anthropic.Messages.MessageCreateParamsNonStreaming,
  ): ReturnType<typeof innerCreate> => {
    const tc = args.tool_choice;
    if (tc && tc.type === 'tool' && tc.name === VALIDATION_TOOL_NAME) {
      counts.validator += 1;
    } else {
      counts.generator += 1;
    }
    return innerCreate(args);
  };
  const client = {
    messages: { create: wrappedCreate },
  } as unknown as Anthropic;
  return { client, counts };
}

async function invokeRunOneCellWithClient(
  db: Db,
  client: Anthropic,
  count: number,
  batchSeed: string,
): Promise<ReturnType<typeof runOneCell>> {
  return runOneCell({
    db,
    client,
    cell: buildTestCell(),
    args: {
      count,
      batchSeed,
      topicDomain: null,
      maxCostUsd: 5,
    },
    jobId: randomUUID(),
    trigger: 'cli',
  });
}

// ---------------------------------------------------------------------------
// seedKindFor — pure type gate (R5.1). Runs without a database.
// ---------------------------------------------------------------------------

describe('seedKindFor', () => {
  // `seedKindFor` is a pure function of the point's own flags, so these cases
  // use a SYNTHETIC point rather than a real curriculum entry. They used to
  // read `es-b1-present-subjunctive` as a stand-in for "a point with no
  // seeding flags"; when that point gained `constructionVariants` on
  // 2026-08-19 the frequency cases started returning 'construction-variants',
  // and flipping the assertions would have silently stopped testing the
  // default path. Any real entry is one curriculum edit away from the same
  // problem — the fixture should carry only the flags under test.
  const BARE_POINT: GrammarPoint = {
    ...ALL_CURRICULA.find((g) => g.key === TEST_GRAMMAR_POINT_KEY)!,
    constructionVariants: undefined,
    selfRevealingElicitation: undefined,
    conjugationSeedKind: undefined,
    conjugationSeedWords: undefined,
  };

  const cellOf = (exerciseType: ExerciseType): Cell => ({
    language: Language.ES as LearningLanguage,
    cefrLevel: CefrLevel.B1 as CurriculumCefrLevel,
    exerciseType,
    grammarPoint: BARE_POINT,
    cellKey: 'es:b1:x:es-test',
  });

  it('returns frequency for cloze and translation', () => {
    expect(seedKindFor(cellOf(ExerciseType.CLOZE))).toBe('frequency');
    expect(seedKindFor(cellOf(ExerciseType.TRANSLATION))).toBe('frequency');
  });

  it('returns frequency for dictation (loose lexical anchor for diversity)', () => {
    expect(seedKindFor(cellOf(ExerciseType.DICTATION))).toBe('frequency');
  });

  it('returns verb for conjugation (default — no conjugationSeedKind flag)', () => {
    expect(seedKindFor(cellOf(ExerciseType.CONJUGATION))).toBe('verb');
  });

  it('returns noun for a conjugation cell of a nominal point (conjugationSeedKind: noun)', () => {
    // Nominal-inflection points (possessive/case/copula) decline a noun, not a
    // verb, so their conjugation cell seeds from the NOUN band — varying the
    // declined head keeps the pool's distinct-identity space from exhausting.
    const base = BARE_POINT;
    const nominalCell: Cell = {
      language: Language.ES as LearningLanguage,
      cefrLevel: CefrLevel.B1 as CurriculumCefrLevel,
      exerciseType: ExerciseType.CONJUGATION,
      grammarPoint: { ...base, conjugationSeedKind: 'noun' },
      cellKey: 'es:b1:conjugation:es-test',
    };
    expect(seedKindFor(nominalCell)).toBe('noun');
  });

  it('returns predicate-nominal for a copular conjugation cell (conjugationSeedKind: predicate-nominal)', () => {
    // The copula makes a "subject IS <predicate>" sentence, so it seeds from the
    // curated predicate pool — distinct from the generic noun band.
    const base = BARE_POINT;
    const copularCell: Cell = {
      language: Language.ES as LearningLanguage,
      cefrLevel: CefrLevel.B1 as CurriculumCefrLevel,
      exerciseType: ExerciseType.CONJUGATION,
      grammarPoint: {
        ...base,
        conjugationSeedKind: 'predicate-nominal',
        conjugationSeedWords: ['doctor', 'cansado'],
      },
      cellKey: 'es:b1:conjugation:es-test',
    };
    expect(seedKindFor(copularCell)).toBe('predicate-nominal');
  });

  it('returns null for a conjugation cell that opts out of seeding (legacy conjugationSeedKind: none)', () => {
    const base = BARE_POINT;
    const unseededCell: Cell = {
      language: Language.ES as LearningLanguage,
      cefrLevel: CefrLevel.B1 as CurriculumCefrLevel,
      exerciseType: ExerciseType.CONJUGATION,
      grammarPoint: { ...base, conjugationSeedKind: 'none' },
      cellKey: 'es:b1:conjugation:es-test',
    };
    expect(seedKindFor(unseededCell)).toBeNull();
  });

  it('returns vocab-target for vocab_recall', () => {
    expect(seedKindFor(cellOf(ExerciseType.VOCAB_RECALL))).toBe('vocab-target');
  });

  it('returns phrase-target for a phrases translation cell, before every other branch', () => {
    const cell = cellOf(ExerciseType.TRANSLATION);
    const phrasesCell: Cell = {
      ...cell,
      grammarPoint: {
        ...cell.grammarPoint,
        kind: 'phrases',
        // Flags that would otherwise win must not: kind is checked first.
        selfRevealingElicitation: true,
        elicitationSeedValues: ['uno'],
      },
    };
    expect(seedKindFor(phrasesCell)).toBe('phrase-target');
  });

  it('returns elicitation-values for a flagged cloze cell', () => {
    const cell = cellOf(ExerciseType.CLOZE);
    const flagged: Cell = {
      ...cell,
      grammarPoint: {
        ...cell.grammarPoint,
        selfRevealingElicitation: 'digit-form' as const,
        elicitationSeedValues: ['birinci', 'ikinci', 'üçüncü'],
      },
    };
    expect(seedKindFor(flagged)).toBe('elicitation-values');
  });

  it('returns elicitation-values for a flagged translation cell', () => {
    const cell = cellOf(ExerciseType.TRANSLATION);
    const flagged: Cell = {
      ...cell,
      grammarPoint: {
        ...cell.grammarPoint,
        selfRevealingElicitation: 'digit-form' as const,
        elicitationSeedValues: ['birinci'],
      },
    };
    expect(seedKindFor(flagged)).toBe('elicitation-values');
  });

  it('still returns frequency for unflagged cloze', () => {
    expect(seedKindFor(cellOf(ExerciseType.CLOZE))).toBe('frequency');
  });

  it('returns elicitation-values for a base-word-cue cloze cell (variant-agnostic gate)', () => {
    // The gate keys on the flag's truthiness, not its value — every
    // selfRevealingElicitation variant seeds from the curated pool.
    const cell = cellOf(ExerciseType.CLOZE);
    const flagged: Cell = {
      ...cell,
      grammarPoint: {
        ...cell.grammarPoint,
        selfRevealingElicitation: 'base-word-cue' as const,
        elicitationSeedValues: ['sillita', 'hotelucho'],
      },
    };
    expect(seedKindFor(flagged)).toBe('elicitation-values');
  });

  it("returns 'elicitation-values' for a paraphrase cell (scenario-seed rotation)", () => {
    const cell = {
      exerciseType: ExerciseType.CONTEXTUAL_PARAPHRASE,
      grammarPoint: { kind: 'paraphrase', paraphrase: { seeds: ['s1', 's2'] } },
    } as never;
    expect(seedKindFor(cell)).toBe('elicitation-values');
  });
});

describe('seedKindFor — construction variants', () => {
  const variants = [
    { id: 'hearsay', directive: 'hearsay' },
    { id: 'adversity', directive: 'adversity' },
  ];

  it('routes a cloze cell with variants to construction-variants', () => {
    expect(
      seedKindFor({
        language: 'ES',
        cefrLevel: 'B1',
        exerciseType: ExerciseType.CLOZE,
        grammarPoint: { kind: 'grammar', constructionVariants: variants },
      } as never),
    ).toBe('construction-variants');
  });

  it('routes a translation cell with variants to construction-variants', () => {
    expect(
      seedKindFor({
        language: 'ES',
        cefrLevel: 'B1',
        exerciseType: ExerciseType.TRANSLATION,
        grammarPoint: { kind: 'grammar', constructionVariants: variants },
      } as never),
    ).toBe('construction-variants');
  });

  // `appliesTo` (prod 2026-08-25). A point can declare variants while none of
  // them is realizable in this type; the cell then has no variant pool and must
  // fall through to the frequency band, not route to a seeder with an empty list.
  it('leaves a cloze cell on the frequency band when every variant is scoped out', () => {
    expect(
      seedKindFor({
        language: 'ES',
        cefrLevel: 'B1',
        exerciseType: ExerciseType.CLOZE,
        grammarPoint: {
          kind: 'grammar',
          constructionVariants: variants.map((v) => ({
            ...v,
            appliesTo: [ExerciseType.TRANSLATION],
          })),
        },
      } as never),
    ).toBe('frequency');
  });

  it('still routes to construction-variants when at least one variant applies', () => {
    expect(
      seedKindFor({
        language: 'ES',
        cefrLevel: 'B1',
        exerciseType: ExerciseType.CLOZE,
        grammarPoint: {
          kind: 'grammar',
          constructionVariants: [
            variants[0],
            { ...variants[1], appliesTo: [ExerciseType.TRANSLATION] },
          ],
        },
      } as never),
    ).toBe('construction-variants');
  });

  it('leaves a cloze cell without variants on the frequency band', () => {
    expect(
      seedKindFor({
        language: 'ES',
        cefrLevel: 'B1',
        exerciseType: ExerciseType.CLOZE,
        grammarPoint: { kind: 'grammar' },
      } as never),
    ).toBe('frequency');
  });

  it('does not divert a conjugation cell that happens to declare variants', () => {
    expect(
      seedKindFor({
        language: 'ES',
        cefrLevel: 'B1',
        exerciseType: ExerciseType.CONJUGATION,
        grammarPoint: { kind: 'grammar', constructionVariants: variants },
      } as never),
    ).toBe('verb');
  });

  it('ignores an empty variants array', () => {
    expect(
      seedKindFor({
        language: 'ES',
        cefrLevel: 'B1',
        exerciseType: ExerciseType.CLOZE,
        grammarPoint: { kind: 'grammar', constructionVariants: [] },
      } as never),
    ).toBe('frequency');
  });
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.skipIf(!process.env['TEST_DATABASE_URL'])(
  'runOneCell — validator + dedup integration',
  () => {
    let db: Db;
    const originalNodeEnv = process.env['NODE_ENV'];
    const originalMockClaude = process.env['MOCK_CLAUDE'];

    beforeAll(() => {
      db = createDb(process.env['TEST_DATABASE_URL']!);
      process.env['MOCK_CLAUDE'] = '1';
      delete process.env['NODE_ENV'];
    });

    afterAll(() => {
      if (originalNodeEnv === undefined) delete process.env['NODE_ENV'];
      else process.env['NODE_ENV'] = originalNodeEnv;
      if (originalMockClaude === undefined) delete process.env['MOCK_CLAUDE'];
      else process.env['MOCK_CLAUDE'] = originalMockClaude;
    });

    beforeEach(async () => {
      await cleanCellRows(db);
    });

    afterEach(async () => {
      await cleanCellRows(db);
      delete process.env['MOCK_VALIDATION_OUTCOMES'];
      delete process.env['MOCK_VALIDATION_PERSONS'];
      delete process.env['MOCK_VALIDATION_THROW_ORDINAL'];
      delete process.env['MOCK_VALIDATION_MALFORM_ORDINAL'];
      delete process.env['MOCK_CLAUDE_FIXTURES_DIR'];
      delete process.env['MOCK_CLAUDE_VALIDATION_FIXTURES_DIR'];
      process.exitCode = 0;
    });

    it(
      'mixed-outcome batch: routes approved/flagged/rejected and pins token totals',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        process.env['MOCK_VALIDATION_OUTCOMES'] = JSON.stringify({
          '0': 'approved',
          '1': 'flagged',
          '2': 'rejected',
        });

        const batchSeed = 'phase-4-test-mixed';
        const result = await invokeRunOneCell(db, 3, batchSeed);

        const spec = buildTestSpec(batchSeed, 3);
        const id0 = exerciseDraftId(spec, 0);
        const id1 = exerciseDraftId(spec, 1);
        const id2 = exerciseDraftId(spec, 2);

        const row0 = await db.select().from(exercises).where(eq(exercises.id, id0));
        expect(row0).toHaveLength(1);
        expect(row0[0].reviewStatus).toBe('auto-approved');
        expect(row0[0].qualityScore ?? 0).toBeCloseTo(0.85, 2);
        expect(row0[0].flaggedReasons).toBeNull();
        expect(
          (row0[0].contentJson as Record<string, unknown>)['_dedupKey'],
        ).toEqual(expect.any(String));

        const row1 = await db.select().from(exercises).where(eq(exercises.id, id1));
        expect(row1).toHaveLength(1);
        expect(row1[0].reviewStatus).toBe('flagged');
        expect(row1[0].qualityScore ?? 0).toBeCloseTo(0.6, 2);
        expect(Array.isArray(row1[0].flaggedReasons)).toBe(true);
        expect((row1[0].flaggedReasons as unknown[]).length).toBeGreaterThan(0);

        const row2 = await db
          .select({ id: exercises.id })
          .from(exercises)
          .where(eq(exercises.id, id2));
        expect(row2).toHaveLength(0);

        const jobs = await db
          .select()
          .from(generationJobs)
          .where(eq(generationJobs.cellKey, TEST_CELL_KEY));
        expect(jobs).toHaveLength(1);
        const job = jobs[0];
        expect(job.status).toBe('succeeded');
        expect(job.producedCount).toBe(3);
        expect(job.approvedCount).toBe(1);
        expect(job.flaggedCount).toBe(1);
        expect(job.rejectedCount).toBe(1);
        expect(Number(job.costUsdEstimate ?? 0)).toBeGreaterThan(0);

        // Rejection-reason distribution: ordinal 2's fixture is sub-0.5
        // quality, so the routed reason is captured (keyed on the canonical
        // `code`) both on the CellResult and persisted to the audit row.
        expect(result.rejectionReasonCounts).toEqual({
          [GenerationReasonCode.LowQualityReject]: 1,
        });
        expect(job.rejectionReasonCounts).toEqual({
          [GenerationReasonCode.LowQualityReject]: 1,
        });
        // Every key is a bounded reject-branch code (Req 5.1).
        assertBoundedReasonKeys(result.rejectionReasonCounts);
        assertBoundedReasonKeys(
          job.rejectionReasonCounts as Record<string, number>,
        );

        // Token regression guard. Mock token shape:
        //   1 generator call (cache-write):   input=1500 cacheRead=0    output=400
        //   1 validator call (cache-write):   input=1500 cacheRead=0    output=400
        //   2 validator calls (cache-read):   input=100  cacheRead=1400 output=400 each
        // Totals → input=1500+1500+100+100=3200, cacheRead=2800, output=4*400=1600.
        expect(job.outputTokensUsed).toBe(1600);
        expect(job.inputTokensUsed).toBe(3200 + 0 + 2800);
      },
    );

    it(
      'parity: 5-ordinal mixed batch counters land in the right buckets under the parallel outcome pool',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        // Regression guard for the parallel outcome pool (PR #124). Five
        // ordinals span every non-dedup terminalStatus the post-walk
        // accumulator handles:
        //   - 0 → auto-approved (insert path)
        //   - 1 → flagged       (insert path)
        //   - 2 → rejected      (no insert)
        //   - 3 → flagged       (insert path)
        //   - 4 → auto-approved (insert path)
        // The pool can complete these in any order, but the post-walk in
        // run-one-cell.ts iterates by ordinal so the final counters must
        // be deterministic. (Dedup-given-up is covered separately by the
        // count=1 test below.)
        process.env['MOCK_VALIDATION_OUTCOMES'] = JSON.stringify({
          '0': 'approved',
          '1': 'flagged',
          '2': 'rejected',
          '3': 'flagged',
          '4': 'approved',
        });

        const batchSeed = 'phase-parity-test-pool';
        const result = await invokeRunOneCell(db, 5, batchSeed);

        expect(result.status).toBe('succeeded');
        expect(result.insertedCount).toBe(4);
        expect(result.skippedCount).toBe(0);
        expect(result.dedupGivenUpCount).toBe(0);

        const jobs = await db
          .select()
          .from(generationJobs)
          .where(eq(generationJobs.cellKey, TEST_CELL_KEY));
        expect(jobs).toHaveLength(1);
        const job = jobs[0];
        expect(job.status).toBe('succeeded');
        expect(job.producedCount).toBe(5);
        expect(job.approvedCount).toBe(2);
        expect(job.flaggedCount).toBe(2);
        expect(job.rejectedCount).toBe(1);
        expect(job.dedupGivenUpCount).toBe(0);

        // Per-ordinal exercise-row spot check — confirms the precomputed
        // first-validation was forwarded by ordinal (not shuffled by the
        // pool's worker dispatch).
        const spec = buildTestSpec(batchSeed, 5);
        const rowByOrd = await Promise.all(
          [0, 1, 2, 3, 4].map((ord) =>
            db
              .select()
              .from(exercises)
              .where(eq(exercises.id, exerciseDraftId(spec, ord))),
          ),
        );
        expect(rowByOrd[0][0]?.reviewStatus).toBe('auto-approved');
        expect(rowByOrd[1][0]?.reviewStatus).toBe('flagged');
        expect(rowByOrd[2]).toHaveLength(0); // rejected → no row
        expect(rowByOrd[3][0]?.reviewStatus).toBe('flagged');
        expect(rowByOrd[4][0]?.reviewStatus).toBe('auto-approved');
      },
    );

    it(
      'dedup-retry happy path: ordinal-0 collides, retry-1 inserts',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        // Seed an auto-approved row whose _dedupKey matches the canonical
        // surface of cloze.json[0] (the first generator response). The writer's
        // first INSERT will collide on the dedup index → the retry loop fires.
        await seedAutoApprovedRow(db, CLOZE_FIXTURES[0]);

        const batchSeed = 'phase-4-test-retry';
        await invokeRunOneCell(db, 1, batchSeed);

        const baseSpec = buildTestSpec(batchSeed, 1);
        const originalId = exerciseDraftId(baseSpec, 0);
        const retryId = exerciseDraftId(
          { ...baseSpec, batchSeed: `${batchSeed}::retry-1` },
          0,
        );

        // Original draft id should NOT have a row — the writer's INSERT was
        // a no-op against the seeded row's _dedupKey.
        const originalRow = await db
          .select({ id: exercises.id })
          .from(exercises)
          .where(eq(exercises.id, originalId));
        expect(originalRow).toHaveLength(0);

        // Retry-1 draft id should have an inserted auto-approved row.
        const retryRow = await db
          .select()
          .from(exercises)
          .where(eq(exercises.id, retryId));
        expect(retryRow).toHaveLength(1);
        expect(retryRow[0].reviewStatus).toBe('auto-approved');

        const jobs = await db
          .select()
          .from(generationJobs)
          .where(eq(generationJobs.cellKey, TEST_CELL_KEY));
        expect(jobs).toHaveLength(1);
        const job = jobs[0];
        expect(job.status).toBe('succeeded');
        expect(job.producedCount).toBe(2); // 1 original + 1 retry
        expect(job.approvedCount).toBe(1);
        expect(job.flaggedCount).toBe(0);
        expect(job.rejectedCount).toBe(0);
      },
    );

    it(
      'dedup-given-up: all 3 retries collide, audit row marks rejected',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        // Seed auto-approved rows whose _dedupKeys match the canonical surface
        // of every cloze fixture (3 entries). The mock cycles fixtures
        // mod-length, so generator calls 1..4 yield surfaces (0,1,2,0) — every
        // attempt collides, ordinal 0 routes to dedup-given-up.
        for (const fixture of CLOZE_FIXTURES) {
          await seedAutoApprovedRow(db, fixture);
        }

        const result = await invokeRunOneCell(db, 1, 'phase-4-test-given-up');

        // The CellResult should report dedup-given-up via dedupGivenUpCount.
        expect(result.dedupGivenUpCount).toBe(1);
        expect(result.rejectedCount).toBe(1);
        expect(result.insertedCount).toBe(0);
        // dedup-given-up is search-space exhaustion, NOT a validator veto, so
        // it must not contribute to the rejection-reason distribution.
        expect(result.rejectionReasonCounts).toEqual({});

        // No new rows inserted by the writer (every attempt collided).
        const inserted = await db
          .select({ id: exercises.id })
          .from(exercises)
          .where(
            and(
              eq(exercises.generationSource, 'claude-realtime'),
              eq(exercises.grammarPointKey, TEST_GRAMMAR_POINT_KEY),
            ),
          );
        // Three seeded rows + zero writer inserts.
        expect(inserted).toHaveLength(CLOZE_FIXTURES.length);

        const jobs = await db
          .select()
          .from(generationJobs)
          .where(eq(generationJobs.cellKey, TEST_CELL_KEY));
        expect(jobs).toHaveLength(1);
        const job = jobs[0];
        expect(job.status).toBe('succeeded');
        // 1 original generator call + 3 retries = 4 drafts produced.
        expect(job.producedCount).toBe(4);
        expect(job.approvedCount).toBe(0);
        expect(job.flaggedCount).toBe(0);
        // dedup-given-up rolls into rejectedCount per the writer.
        expect(job.rejectedCount).toBe(1);
        // …and is also persisted separately so the admin approval-rate
        // metric can back it out (search-space exhaustion, not a quality
        // signal).
        expect(job.dedupGivenUpCount).toBe(1);
        // No genuine validator rejection → the column is NULL, not `{}`.
        expect(job.rejectionReasonCounts).toBeNull();
      },
    );

    it(
      'validator failure marks the cell as failed with no inserts',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        process.env['MOCK_VALIDATION_THROW_ORDINAL'] = '0';

        const result = await invokeRunOneCell(
          db,
          3,
          'phase-4-test-validator-fail',
        );

        expect(result.status).toBe('failed');
        expect(result.errorMessage ?? '').toMatch(
          /Mock validator: synthetic failure/,
        );

        // No rows inserted into exercises for this cell.
        const inserted = await db
          .select({ id: exercises.id })
          .from(exercises)
          .where(
            and(
              eq(exercises.generationSource, 'claude-realtime'),
              eq(exercises.grammarPointKey, TEST_GRAMMAR_POINT_KEY),
            ),
          );
        expect(inserted).toHaveLength(0);

        const jobs = await db
          .select()
          .from(generationJobs)
          .where(eq(generationJobs.cellKey, TEST_CELL_KEY));
        expect(jobs).toHaveLength(1);
        const job = jobs[0];
        expect(job.status).toBe('failed');
        expect(job.errorMessage).not.toBeNull();
        expect(job.errorMessage ?? '').toMatch(
          /Mock validator: synthetic failure/,
        );
      },
    );

    it(
      'R8.3: a malformed validator response isolates to one ordinal — cell still succeeds',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        // Unlike a transport throw (which fails the cell closed, above), a
        // malformed validator RESPONSE on ordinal 1 must cost only that
        // ordinal: the cell still succeeds, ordinal 1 is rejected + counted as
        // a validator-parse failure, and the other two ordinals insert.
        process.env['MOCK_VALIDATION_MALFORM_ORDINAL'] = '1';

        const result = await invokeRunOneCell(
          db,
          3,
          'phase-4-test-validator-malform',
        );

        expect(result.status).toBe('succeeded');
        expect(result.validatorParseFailedCount).toBe(1);
        // The malformed ordinal terminates `rejected` (folded into the count).
        expect(result.rejectedCount).toBeGreaterThanOrEqual(1);
        // The other two ordinals survived validation and were inserted.
        expect(result.insertedCount).toBe(2);

        // The synthetic reason is folded into the rejection distribution,
        // keyed on its canonical code.
        expect(
          result.rejectionReasonCounts[
            GenerationReasonCode.ValidatorParseFailure
          ],
        ).toBe(1);
        // Bounded-cardinality guard: the synthetic code is a reject-branch code.
        assertBoundedReasonKeys(result.rejectionReasonCounts);

        const jobs = await db
          .select()
          .from(generationJobs)
          .where(eq(generationJobs.cellKey, TEST_CELL_KEY));
        expect(jobs).toHaveLength(1);
        expect(jobs[0].status).toBe('succeeded');
        expect(jobs[0].rejectedCount).toBeGreaterThanOrEqual(1);
      },
    );

    it(
      'collapses same-code-different-detail reasons into one summed bucket',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        // A single rejected ordinal whose validation surfaces TWO distinct
        // cultural issues. Routing emits two `{ code: cultural-issue, detail }`
        // reasons with different prose; because the frequency map keys on
        // `code` only, both must collapse into a single `cultural-issue: 2`
        // bucket rather than two free-form buckets (the unbounded-cardinality
        // bug this feature fixes — Req 3.3, 3.4, 5.1).
        const tmpValidationDir = mkdtempSync(
          join(tmpdir(), 'reason-collapse-validation-'),
        );
        try {
          writeFileSync(
            join(tmpValidationDir, 'cloze-rejected.json'),
            JSON.stringify({
              qualityScore: 0.8, // >= floor: NOT a low-quality reject…
              ambiguous: false,
              contextSpoilsAnswer: false,
              levelMatch: true,
              grammarPointMatch: true,
              // …two distinct cultural issues are the sole veto, so both
              // reasons share the `cultural-issue` code with different detail.
              culturalIssues: [
                'Assumes familiarity with a regional festival not taught at B1.',
                'References a dated brand name unfamiliar to many learners.',
              ],
              flaggedReasons: [],
            }),
          );
          process.env['MOCK_CLAUDE_VALIDATION_FIXTURES_DIR'] = tmpValidationDir;
          process.env['MOCK_VALIDATION_OUTCOMES'] = JSON.stringify({
            '0': 'rejected',
          });

          const result = await invokeRunOneCell(
            db,
            1,
            'phase-4-test-reason-collapse',
          );

          expect(result.rejectedCount).toBe(1);
          // Two different details, ONE summed bucket keyed on the code.
          expect(result.rejectionReasonCounts).toEqual({
            [GenerationReasonCode.CulturalIssue]: 2,
          });
          assertBoundedReasonKeys(result.rejectionReasonCounts);
        } finally {
          rmSync(tmpValidationDir, { recursive: true, force: true });
        }
      },
    );

    // -----------------------------------------------------------------------
    // Phase A — validator-parallelization invariants.
    //
    // Each `validateAndInsertWithRetry` attempt still increments
    // `validatedCount`, but attempt 0 now consumes Phase A's pre-computed
    // result instead of calling `validateDraft` live. Therefore: total live
    // validator calls (counted by the wrapping client) should equal
    // `result.validatedCount`. Under the pre-spec serial loop the live count
    // would be `drafts.length + result.validatedCount` (Phase A's calls + a
    // second wave from attempt 0). The four cases below pin the new
    // contract end-to-end through Neon + the mock client.
    // -----------------------------------------------------------------------

    it(
      'Phase A: no double-validation — precomputed result is consumed at attempt 0',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        const { client, counts } = createCountingMockClient();
        const result = await invokeRunOneCellWithClient(
          db,
          client,
          10,
          'phase-A-test-no-double-validation',
        );

        // With the pre-computed value consumed, every counter++ inside
        // validateAndInsertWithRetry maps 1:1 to either a Phase A live call
        // (attempt 0) or a dedup-retry live call (attempts 1+). Total live
        // validator calls therefore equals validatedCount.
        expect(counts.validator).toBe(result.validatedCount);
        // Sanity floor: Phase A alone must issue one call per surviving draft.
        expect(counts.validator).toBeGreaterThanOrEqual(10);
      },
    );

    it(
      'Phase A: dedup retry still issues a live validateDraft (pre-existing row collision)',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        // Seed an auto-approved row whose _dedupKey matches CLOZE_FIXTURES[0].
        // Drafts at ordinals 0, 3, 6, 9 share that canonical surface (3-fixture
        // mod-cycle) — each will collide on first INSERT and enter the
        // retry-generate path, which must call validateDraft live.
        await seedAutoApprovedRow(db, CLOZE_FIXTURES[0]);

        const { client, counts } = createCountingMockClient();
        const result = await invokeRunOneCellWithClient(
          db,
          client,
          10,
          'phase-A-test-retry-live',
        );

        // 10 Phase A live calls + at least one live retry call.
        expect(counts.validator).toBeGreaterThan(10);
        expect(result.skippedCount).toBeGreaterThanOrEqual(1);
        // Same no-double-validation invariant as the previous test, under
        // retries this time.
        expect(counts.validator).toBe(result.validatedCount);
      },
    );

    it(
      'Phase A: parallel-draft canonical-surface collision resolves to exactly one INSERT',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        // Two fixtures with the same `sentence` produce the same canonical
        // surface. Both validate in parallel under Phase A; Phase B must
        // serialize the INSERTs via `onConflictDoNothing` so exactly one row
        // lands, and the second draft enters the retry-generate path.
        const tmpFixturesDir = mkdtempSync(
          join(tmpdir(), 'phase-A-canonical-collision-'),
        );
        try {
          writeFileSync(
            join(tmpFixturesDir, 'cloze.json'),
            JSON.stringify([
              {
                type: ExerciseType.CLOZE,
                instructions:
                  'Fill in the blank with the correct present subjunctive form.',
                sentence: 'Espero que tú ___ pronto a la fiesta.',
                correctAnswer: 'vengas',
                context: 'first context',
                topicHint: 'social',
              },
              {
                type: ExerciseType.CLOZE,
                instructions:
                  'Complete the sentence with the appropriate verb form.',
                sentence: 'Espero que tú ___ pronto a la fiesta.',
                correctAnswer: 'vengas',
                context: 'second context',
                topicHint: 'everyday',
              },
            ]),
          );
          process.env['MOCK_CLAUDE_FIXTURES_DIR'] = tmpFixturesDir;

          const result = await invokeRunOneCell(
            db,
            2,
            'phase-A-test-canonical-collision',
          );

          // Exactly one row survives for the shared canonical surface.
          const inserted = await db
            .select({ id: exercises.id })
            .from(exercises)
            .where(
              and(
                eq(exercises.generationSource, 'claude-realtime'),
                eq(exercises.grammarPointKey, TEST_GRAMMAR_POINT_KEY),
              ),
            );
          expect(inserted).toHaveLength(1);

          // The second draft must have collided on first INSERT and entered
          // the retry path — fingerprinted by firstAttemptSkippedCount (==
          // result.skippedCount via the CellResult shape).
          expect(result.skippedCount).toBe(1);
        } finally {
          rmSync(tmpFixturesDir, { recursive: true, force: true });
        }
      },
    );

    it(
      'pre-aborted signal: audit row finalizes as failed with the soft-deadline error message',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        const controller = new AbortController();
        controller.abort();

        const client = createMockAnthropicClient();
        const result = await runOneCell({
          db,
          client,
          cell: buildTestCell(),
          args: {
            count: 3,
            batchSeed: 'phase-soft-deadline-pre-abort',
            topicDomain: null,
            maxCostUsd: 5,
          },
          jobId: randomUUID(),
          trigger: 'scheduled',
          signal: controller.signal,
        });

        expect(result.status).toBe('failed');

        const jobs = await db
          .select()
          .from(generationJobs)
          .where(eq(generationJobs.cellKey, TEST_CELL_KEY));
        expect(jobs).toHaveLength(1);
        expect(jobs[0].status).toBe('failed');
        expect(jobs[0].finishedAt).not.toBeNull();
        // No exercises should have been inserted before the abort fired at
        // the top of the try block (line 469 in run-one-cell.ts).
        const inserted = await db
          .select({ id: exercises.id })
          .from(exercises)
          .where(eq(exercises.grammarPointKey, TEST_GRAMMAR_POINT_KEY));
        expect(inserted).toHaveLength(0);
      },
    );

    it(
      'Phase A: all-malformed batch fail-closes before the worker pool runs',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        // Fixtures that fail the cloze parser (missing `correctAnswer`, no
        // `___` blank). `generateBatch` returns `drafts: []` +
        // `malformedDrafts: [...]`; `runOneCell` throws "All N drafts
        // malformed" BEFORE Phase A is reached — so the wrapped client's
        // validator counter stays at 0.
        const tmpFixturesDir = mkdtempSync(
          join(tmpdir(), 'phase-A-all-malformed-'),
        );
        try {
          writeFileSync(
            join(tmpFixturesDir, 'cloze.json'),
            JSON.stringify([
              { instructions: 'broken fixture', sentence: 'no blank' },
            ]),
          );
          process.env['MOCK_CLAUDE_FIXTURES_DIR'] = tmpFixturesDir;

          const { client, counts } = createCountingMockClient();
          const result = await invokeRunOneCellWithClient(
            db,
            client,
            1,
            'phase-A-test-all-malformed',
          );

          expect(result.status).toBe('failed');
          expect(result.errorMessage ?? '').toMatch(/All 1 drafts malformed/);
          // Phase A short-circuits: no validator calls were issued.
          expect(counts.validator).toBe(0);

          const jobs = await db
            .select()
            .from(generationJobs)
            .where(eq(generationJobs.cellKey, TEST_CELL_KEY));
          expect(jobs).toHaveLength(1);
          expect(jobs[0].status).toBe('failed');
        } finally {
          rmSync(tmpFixturesDir, { recursive: true, force: true });
        }
      },
    );

    // -----------------------------------------------------------------------
    // Phase 2 coverage controller — per-axis coverage_outcome tally.
    //
    // `args.coverageTargets` carries the scheduler's per-ordinal axis targets.
    // `runOneCell` tallies `{requested, approved}` per axis value: `requested`
    // counts every targeted slot (incl. rejected drafts); `approved` counts
    // auto-approved inserts by their REALIZED coverage tags (the validator's
    // `coverage`, surfaced as `DraftOutcome.realizedCoverage`). The realized
    // person per draft is driven by the mock's `MOCK_VALIDATION_PERSONS` env
    // var, which is keyed on a substring of the draft's `correctAnswer` (see
    // parseValidationPersons) — not on validator-call ordinal.
    // -----------------------------------------------------------------------

    it(
      'tallies coverage_outcome by requested target vs. realized coverage tags',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        // Self-contained validation fixtures (the shared __fixtures__ approved
        // fixture omits the now-required `contextSpoilsAnswer`). `coverage` is
        // injected per-draft below via MOCK_VALIDATION_PERSONS.
        const tmpValidationDir = mkdtempSync(
          join(tmpdir(), 'coverage-tally-validation-'),
        );
        try {
          writeFileSync(
            join(tmpValidationDir, 'cloze-approved.json'),
            JSON.stringify({
              qualityScore: 0.85,
              ambiguous: false,
              contextSpoilsAnswer: false,
              levelMatch: true,
              grammarPointMatch: true,
              culturalIssues: [],
              flaggedReasons: [],
            }),
          );
          writeFileSync(
            join(tmpValidationDir, 'cloze-rejected.json'),
            JSON.stringify({
              qualityScore: 0.3,
              ambiguous: false,
              contextSpoilsAnswer: false,
              levelMatch: false,
              grammarPointMatch: false,
              culturalIssues: [],
              flaggedReasons: [],
            }),
          );
          process.env['MOCK_CLAUDE_VALIDATION_FIXTURES_DIR'] = tmpValidationDir;

          // ordinal 0 → approved, realized '2pl'; ordinal 1 → rejected (no
          // realized person); ordinal 2 → approved, realized '1pl'.
          process.env['MOCK_VALIDATION_OUTCOMES'] = JSON.stringify({
            '0': 'approved',
            '1': 'rejected',
            '2': 'approved',
          });
          // Person is keyed on each draft's `correctAnswer` (content-stable),
          // so it tracks the draft regardless of the validator pool's dispatch
          // order: CLOZE_FIXTURES[0] (`vengas`) → '2pl', [2] (`asistamos`) →
          // '1pl'. [1] (`tenga`) is the rejected ordinal (no person key).
          process.env['MOCK_VALIDATION_PERSONS'] = JSON.stringify({
            vengas: '2pl',
            asistamos: '1pl',
          });

          const result = await runOneCell({
            db,
            client: createMockAnthropicClient(),
            cell: buildTestCell(),
            args: {
              count: 3,
              batchSeed: 'phase-2-coverage-tally',
              topicDomain: null,
              maxCostUsd: 5,
              // requested: 2pl twice, 1pl once (Phase 2 multi-axis targets).
              coverageTargets: [
                { person: '2pl' },
                { person: '2pl' },
                { person: '1pl' },
              ],
            },
            jobId: randomUUID(),
            trigger: 'scheduled',
          });

          expect(result.coverageOutcome).toEqual({
            person: {
              '2pl': { requested: 2, approved: 1 },
              '1pl': { requested: 1, approved: 1 },
            },
          });

          // …and the same value is persisted to the audit row.
          const jobs = await db
            .select()
            .from(generationJobs)
            .where(eq(generationJobs.cellKey, TEST_CELL_KEY));
          expect(jobs).toHaveLength(1);
          expect(jobs[0].coverageOutcome).toEqual({
            person: {
              '2pl': { requested: 2, approved: 1 },
              '1pl': { requested: 1, approved: 1 },
            },
          });
        } finally {
          rmSync(tmpValidationDir, { recursive: true, force: true });
        }
      },
    );

    it(
      'leaves coverage_outcome null when the batch is not coverage-targeted',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        // No `args.coverageTargets` → blind rotation, no tally.
        const result = await invokeRunOneCell(db, 3, 'phase-2-coverage-untargeted');

        expect(result.status).toBe('succeeded');
        expect(result.coverageOutcome).toBeNull();

        const jobs = await db
          .select()
          .from(generationJobs)
          .where(eq(generationJobs.cellKey, TEST_CELL_KEY));
        expect(jobs).toHaveLength(1);
        expect(jobs[0].coverageOutcome).toBeNull();
      },
    );

  },
);

// ---------------------------------------------------------------------------
// buildSeedWords — DB-backed band selection (R5.1). Separate suite (no
// beforeEach/afterEach exercises cleanup) so it's isolated from the FK
// constraint failures in the main integration suite when running against a
// production-forked test DB. Seeds vocab_lemma with ES B1 lemmas.
// ---------------------------------------------------------------------------

describe.skipIf(!process.env['TEST_DATABASE_URL'])(
  'buildSeedWords — DB-backed band selection',
  () => {
    let seedDb: Db;

    beforeAll(async () => {
      seedDb = createDb(process.env['TEST_DATABASE_URL']!);
      await seedDb.delete(vocabLemma);
      await seedDb.insert(vocabLemma).values([
        { language: 'ES', lemma: 'hablar', rank: 2600, posAll: ['VERB'], source: 'wiktextract' },
        { language: 'ES', lemma: 'comer', rank: 2700, posAll: ['VERB'], source: 'wiktextract' },
        { language: 'ES', lemma: 'vivir', rank: 2800, posAll: ['VERB'], source: 'wiktextract' },
        { language: 'ES', lemma: 'beber', rank: 2900, posAll: ['VERB'], source: 'wiktextract' },
        { language: 'ES', lemma: 'libro', rank: 2650, posAll: ['NOUN'], source: 'wiktextract' },
        { language: 'ES', lemma: 'mesa', rank: 2750, posAll: ['NOUN'], source: 'wiktextract' },
      ]);
      await seedDb.delete(vocabTarget);
      await seedDb.insert(vocabTarget).values([
        { language: 'ES', umbrellaKey: 'es-vt-test', cefrLevel: 'A1', lemma: 'manzana', displayForm: 'la manzana', gloss: 'apple', exampleSentence: 'Como una manzana.', freqRank: 800, tier: 'core', status: 'approved', source: 'llm' },
        { language: 'ES', umbrellaKey: 'es-vt-test', cefrLevel: 'A1', lemma: 'pan', displayForm: 'el pan', gloss: 'bread', exampleSentence: 'Compro pan.', freqRank: 300, tier: 'core', status: 'approved', source: 'llm' },
      ]);
    });

    afterAll(async () => {
      if (seedDb) {
        await seedDb.delete(vocabLemma);
        await seedDb.delete(vocabTarget);
      }
    });

    it('seeds a cloze cell with one slot per ordinal from DB band', async () => {
      const clozeCell = buildTestCell(); // ES B1 cloze
      const seeds = await buildSeedWords(seedDb, clozeCell, 5, 'seed-batch', new Set());
      expect(seeds).toBeDefined();
      expect(seeds).toHaveLength(5);
      // The seeded band is non-empty, so at least some ordinals get a real seed.
      expect(seeds!.some((s) => s !== null)).toBe(true);
    });

    it('seeds a translation cell from DB band', async () => {
      const clozeCell = buildTestCell();
      const translationCell: Cell = {
        ...clozeCell,
        exerciseType: ExerciseType.TRANSLATION,
      };
      const seeds = await buildSeedWords(seedDb, translationCell, 3, 'seed-batch', new Set());
      expect(seeds).toHaveLength(3);
    });

    it('does NOT seed a vocab_recall cell whose umbrella has no approved targets', async () => {
      const clozeCell = buildTestCell(); // its grammarPoint is not a vocab umbrella
      const vocabCell: Cell = { ...clozeCell, exerciseType: ExerciseType.VOCAB_RECALL };
      expect(await buildSeedWords(seedDb, vocabCell, 5, 'seed-batch', new Set())).toBeUndefined();
    });

    it('seeds a vocab_recall cell from approved vocab_target rows, uncovered first', async () => {
      const clozeCell = buildTestCell();
      const vocabCell: Cell = {
        ...clozeCell,
        exerciseType: ExerciseType.VOCAB_RECALL,
        grammarPoint: { ...clozeCell.grammarPoint, key: 'es-vt-test' },
        cellKey: 'es:a1:vocab_recall:es-vt-test',
      };
      const seeds = await buildSeedWords(seedDb, vocabCell, 2, 'seed-batch', new Set());
      expect(seeds).toBeDefined();
      const chosen = seeds!.filter((s): s is string => typeof s === 'string');
      // Both approved targets are uncovered (no exercises seeded yet); priority
      // order is by tier then freqRank, so 'pan' (rank 300) precedes 'manzana' (800).
      expect(chosen).toEqual(['pan', 'manzana']);
    });

    it('excludes prior seeds (cross-run dedup, R5.3)', async () => {
      const clozeCell = buildTestCell();
      const all = (await buildSeedWords(seedDb, clozeCell, 10, 'seed-batch', new Set()))!;
      const firstNonNull = all.find((s): s is string => s !== null)!;
      const reseeded = (await buildSeedWords(seedDb, clozeCell, 10, 'seed-batch', new Set([firstNonNull])))!;
      expect(reseeded).not.toContain(firstNonNull);
    });

    it('seeds conjugation cells (any language) with verbs from DB band', async () => {
      const clozeCell = buildTestCell();
      const conjCell: Cell = {
        ...clozeCell,
        exerciseType: ExerciseType.CONJUGATION,
        cellKey: 'es:b1:conjugation:es-b1-present-subjunctive',
      };
      const targets = [{ person: '1sg' }, { person: '2sg' }, { person: '3sg' }];
      const seeds = await buildSeedWords(seedDb, conjCell, 3, 'seed-b', new Set(), targets);
      expect(seeds).toBeDefined();
      expect(seeds!.filter((s) => typeof s === 'string').length).toBeGreaterThan(0);
    });

    it('seeds a nominal-inflection conjugation cell (conjugationSeedKind: noun) with NOUNS, keyed on lemma alone', async () => {
      const clozeCell = buildTestCell();
      const nounConjCell: Cell = {
        ...clozeCell,
        exerciseType: ExerciseType.CONJUGATION,
        grammarPoint: { ...clozeCell.grammarPoint, conjugationSeedKind: 'noun' },
        cellKey: 'es:b1:conjugation:es-nominal-test',
      };
      // No `person` axis (case/number nominal) — the verb picker would emit no seed
      // here, but the noun picker keys on the lemma alone and still fills every slot.
      const seeds = await buildSeedWords(seedDb, nounConjCell, 2, 'seed-n', new Set());
      expect(seeds).toBeDefined();
      const chosen = seeds!.filter((s): s is string => typeof s === 'string');
      expect(chosen.length).toBe(2);
      // Only nouns from the band — never the verbs.
      for (const s of chosen) expect(['libro', 'mesa']).toContain(s);
    });

    it('excludes prior NOUN seeds for a noun-seeded conjugation cell', async () => {
      const clozeCell = buildTestCell();
      const nounConjCell: Cell = {
        ...clozeCell,
        exerciseType: ExerciseType.CONJUGATION,
        grammarPoint: { ...clozeCell.grammarPoint, conjugationSeedKind: 'noun' },
        cellKey: 'es:b1:conjugation:es-nominal-test',
      };
      const reseeded = (await buildSeedWords(seedDb, nounConjCell, 2, 'seed-n', new Set(['libro'])))!;
      expect(reseeded).not.toContain('libro');
    });
  },
);

// ---------------------------------------------------------------------------
// loadVariantCoverage / buildSeedWords — construction-variants path (DB-backed
// deficit ranking). Own describe block (not folded into the band-selection
// suite above) so its fixture rows — real `exercises` inserts scoped to a
// synthetic grammar-point key, not the DB-lemma bands the other suite seeds —
// get their own isolated setup/teardown against the shared `exercises` table.
// ---------------------------------------------------------------------------

describe.skipIf(!process.env['TEST_DATABASE_URL'])(
  'loadVariantCoverage / buildSeedWords — construction variants',
  () => {
    let seedDb: Db;
    const CV_GRAMMAR_POINT_KEY = 'es-test-construction-variants';
    const CV_VARIANTS = [
      { id: 'hearsay', directive: 'hearsay' },
      { id: 'adversity', directive: 'adversity' },
      { id: 'presentational', directive: 'presentational' },
    ];

    function constructionVariantCell(): Cell {
      const base = buildTestCell();
      return {
        ...base,
        grammarPoint: {
          ...base.grammarPoint,
          key: CV_GRAMMAR_POINT_KEY,
          constructionVariants: CV_VARIANTS,
        },
        cellKey: `es:b1:cloze:${CV_GRAMMAR_POINT_KEY}`,
      };
    }

    async function insertVariantRow(
      seedWord: string,
      reviewStatus: 'auto-approved' | 'manual-approved' | 'flagged',
    ): Promise<void> {
      // No `_dedupKey` on this content, so `exercises_dedup_idx` (partial,
      // gated on `content_json ? '_dedupKey'`) never applies — rows sharing a
      // seedWord (deliberately, to exercise count aggregation) insert freely.
      await seedDb.insert(exercises).values({
        id: randomUUID(),
        type: ExerciseType.CLOZE,
        language: Language.ES,
        difficulty: 'B1',
        contentJson: { seedWord },
        grammarPointKey: CV_GRAMMAR_POINT_KEY,
        generationSource: 'claude-realtime',
        modelId: 'claude-sonnet-4-5',
        reviewStatus,
        generatedAt: new Date('2026-04-01T00:00:00Z'),
      });
    }

    beforeAll(async () => {
      seedDb = createDb(process.env['TEST_DATABASE_URL']!);
      await seedDb.delete(exercises).where(eq(exercises.grammarPointKey, CV_GRAMMAR_POINT_KEY));
      // Deliberately lopsided, mirroring the real es-b1-impersonal-plural
      // collapse (49/50 approved rows on one construction):
      //   hearsay:       5 approved  → saturated, well above its fair share.
      //   adversity:     1 approved  → under-covered.
      //   presentational: 0 approved, but 1 FLAGGED — must still read as
      //     uncovered, since a flagged draft is not pool coverage (the same
      //     APPROVED_STATUSES contract `loadCoveredVocabWords` uses).
      // Plus one legacy row whose seedWord is a frequency word, not a
      // declared variant id — must not corrupt the variant counts above.
      for (let i = 0; i < 5; i++) await insertVariantRow('hearsay', 'auto-approved');
      await insertVariantRow('adversity', 'auto-approved');
      await insertVariantRow('presentational', 'flagged');
      await insertVariantRow('perro', 'auto-approved');
    });

    afterAll(async () => {
      if (seedDb) {
        await seedDb.delete(exercises).where(eq(exercises.grammarPointKey, CV_GRAMMAR_POINT_KEY));
      }
    });

    it('counts only APPROVED rows per variant id, and does not let a legacy seedWord corrupt the tally', async () => {
      const coverage = await loadVariantCoverage(seedDb, constructionVariantCell());
      // Aggregation distinguishes 5 rows from 1 row rather than collapsing to
      // "seen/not seen" — this is what deficit ranking needs to work at all.
      expect(coverage.get('hearsay')).toBe(5);
      expect(coverage.get('adversity')).toBe(1);
      // The flagged row for 'presentational' must NOT be counted: the status
      // filter is the same APPROVED-only contract as loadCoveredVocabWords.
      expect(coverage.get('presentational')).toBeUndefined();
      // The legacy frequency-word row is counted under its own key (the
      // loader doesn't know which keys are declared variant ids — that
      // filtering is `pickVariantSeeds`'s job per its doc comment), but it
      // must not have been folded into any real variant's count.
      expect(coverage.get('perro')).toBe(1);
      expect(coverage.get('hearsay')).not.toBe(6);
    });

    it('deficit-ranks seeds so the saturated variant does not dominate and the uncovered one is favored', async () => {
      const seeds = await buildSeedWords(seedDb, constructionVariantCell(), 3, 'seed-cv', new Set());
      expect(seeds).toBeDefined();
      expect(seeds).toHaveLength(3);
      const chosen = seeds!.filter((s): s is string => typeof s === 'string');
      expect(chosen).toHaveLength(3); // never null (pickVariantSeeds' non-null guarantee)
      // 'hearsay' (5 approved, already saturated) gets none of this batch.
      expect(chosen).not.toContain('hearsay');
      // 'presentational' (0 approved — the flagged row doesn't count) is the
      // most starved and so gets strictly more slots than 'adversity' (1
      // approved) — "uncovered first".
      const presentationalCount = chosen.filter((s) => s === 'presentational').length;
      const adversityCount = chosen.filter((s) => s === 'adversity').length;
      expect(presentationalCount).toBeGreaterThan(adversityCount);
      expect(presentationalCount + adversityCount).toBe(3);
    });

    // `appliesTo` (prod 2026-08-25). The seeder must never request a variant
    // the cell's type is scoped out of, however starved that variant looks:
    // 'presentational' has 0 approved rows here and would otherwise win every
    // slot, which is exactly how an unrealizable variant burned 27 of 29
    // es-b2-complex-conditionals cloze drafts.
    // End-to-end proof of the give-up gate: a job row is what carries the
    // evidence, so this exercises the real query, the fingerprint check and the
    // lapse window rather than the pure picker.
    async function withRecentJob(
      variantOutcome: Record<string, { requested: number; approved: number }> | null,
      overrides: { fingerprint?: string | null; finishedAt?: Date } = {},
    ): Promise<void> {
      const cell = constructionVariantCell();
      await seedDb.delete(generationJobs).where(eq(generationJobs.cellKey, cell.cellKey));
      await seedDb.insert(generationJobs).values({
        id: deterministicUuid(`giveup|${cell.cellKey}`),
        cellKey: cell.cellKey,
        requestedCount: 10,
        status: 'succeeded',
        trigger: 'cli',
        finishedAt: overrides.finishedAt ?? new Date(),
        grammarPointFingerprint:
          overrides.fingerprint === undefined
            ? grammarPointFingerprint(cell.grammarPoint)
            : overrides.fingerprint,
        variantOutcome,
      });
    }

    afterEach(async () => {
      if (seedDb) {
        await seedDb
          .delete(generationJobs)
          .where(eq(generationJobs.cellKey, constructionVariantCell().cellKey));
      }
    });

    it('stops seeding a variant the previous batch proved unproductive', async () => {
      await withRecentJob({
        presentational: { requested: VARIANT_GIVE_UP_MIN_ATTEMPTS, approved: 0 },
      });
      const seeds = await buildSeedWords(seedDb, constructionVariantCell(), 4, 'seed-cv', new Set());
      // 'presentational' has 0 approved rows so deficit ranking would hand it
      // every slot — that is exactly the adverse selection give-up removes.
      expect(seeds).not.toContain('presentational');
      expect(seeds).toHaveLength(4);
    });

    // Accumulation is what makes the rated rule usable: a variant seldom draws
    // 12 ordinals in one night, so per-batch evidence never reaches the bar.
    it('carries evidence forward across batches so a poor rate can accumulate', async () => {
      const cell = constructionVariantCell();
      // Two nights that individually clear no threshold: 6 attempts, 1 approval.
      await withRecentJob({ presentational: { requested: 6, approved: 1 } });
      const carried = await loadCarriedVariantOutcome(seedDb, cell);
      expect(carried).toEqual({ presentational: { requested: 6, approved: 1 } });

      const merged = mergeVariantOutcomes(carried, {
        presentational: { requested: 6, approved: 0 },
      });
      // 12 attempts at 1/12 = 8% clears the rated bar that 6 attempts could not.
      expect(merged).toEqual({ presentational: { requested: 12, approved: 1 } });
      expect([...variantsGivenUp(merged)]).toContain('presentational');
    });

    it('discards carried evidence when the point changed', async () => {
      await withRecentJob(
        { presentational: { requested: 20, approved: 1 } },
        { fingerprint: 'ffffffffffffffffffffffffffffffff' },
      );
      expect(await loadCarriedVariantOutcome(seedDb, constructionVariantCell())).toBeNull();
    });

    it('ignores give-up evidence recorded against a different version of the point', async () => {
      await withRecentJob(
        { presentational: { requested: VARIANT_GIVE_UP_MIN_ATTEMPTS, approved: 0 } },
        { fingerprint: 'ffffffffffffffffffffffffffffffff' },
      );
      const seeds = await buildSeedWords(seedDb, constructionVariantCell(), 4, 'seed-cv', new Set());
      expect(seeds).toContain('presentational');
    });

    it('lets give-up lapse once the evidence is older than the window', async () => {
      await withRecentJob(
        { presentational: { requested: VARIANT_GIVE_UP_MIN_ATTEMPTS, approved: 0 } },
        { finishedAt: new Date(Date.now() - (SUPPRESSION_LAPSE_DAYS + 1) * 86_400_000) },
      );
      const seeds = await buildSeedWords(seedDb, constructionVariantCell(), 4, 'seed-cv', new Set());
      expect(seeds).toContain('presentational');
    });

    it('never seeds a variant scoped out of the cell exercise type', async () => {
      const base = constructionVariantCell();
      const scoped: Cell = {
        ...base,
        grammarPoint: {
          ...base.grammarPoint,
          constructionVariants: CV_VARIANTS.map((v) =>
            v.id === 'presentational'
              ? { ...v, appliesTo: [ExerciseType.TRANSLATION] }
              : v,
          ),
        },
      };
      const seeds = await buildSeedWords(seedDb, scoped, 4, 'seed-cv', new Set());
      const chosen = (seeds ?? []).filter((s): s is string => typeof s === 'string');
      expect(chosen).toHaveLength(4);
      // The scoped-out variant is skipped despite being the most starved (0
      // approved) — it would otherwise have won every slot.
      expect(chosen).not.toContain('presentational');
      // Every slot goes to an applicable variant, still deficit-ranked among
      // them: 'adversity' (1 approved) is starved against 'hearsay' (5), so it
      // takes the batch. The point is the exclusion, not the split.
      expect(chosen.every((s) => s === 'adversity' || s === 'hearsay')).toBe(true);
      expect(chosen).toContain('adversity');
    });

    it('never joins the priorSeeds exclude set — a construction-variants cell ignores its exclude arg entirely', async () => {
      // Excluding 'presentational' (the most-starved id) must NOT remove it
      // from the output: coverage, not a one-shot exclude set, drives this
      // picker. This is the behavioral proof of the brief's Note on
      // priorSeeds — the routing itself is unit-tested in seedKindFor and the
      // ternary is read-verified, but this confirms buildSeedWords actually
      // ignores the argument for this kind rather than merely happening to
      // receive an empty set at the runOneCell call site.
      const seeds = await buildSeedWords(
        seedDb,
        constructionVariantCell(),
        3,
        'seed-cv',
        new Set(['presentational']),
      );
      const chosen = seeds!.filter((s): s is string => typeof s === 'string');
      expect(chosen).toContain('presentational');
    });
  },
);

// ---------------------------------------------------------------------------
// buildSeedWords — predicate-nominal path. UNGATED (no DB): the copular cell
// seeds from the curated `conjugationSeedWords` pool on the grammar point, so
// this branch never queries the DB. The stub db throws if touched, which both
// lets the test run without TEST_DATABASE_URL AND asserts the no-DB-query
// contract.
// ---------------------------------------------------------------------------

describe('buildSeedWords — predicate-nominal (curated pool, no DB)', () => {
  // A Proxy that throws on any access — proves the predicate-nominal path takes
  // no DB query (it would explode if buildSeedWords tried to `select` from it).
  const throwingDb = new Proxy(
    {},
    {
      get() {
        throw new Error('buildSeedWords queried the DB on the predicate-nominal path');
      },
    },
  ) as unknown as Db;

  const copularCell = (): Cell => {
    const clozeCell = buildTestCell();
    return {
      ...clozeCell,
      exerciseType: ExerciseType.CONJUGATION,
      grammarPoint: {
        ...clozeCell.grammarPoint,
        conjugationSeedKind: 'predicate-nominal',
        conjugationSeedWords: ['doctor', 'cansado', 'profesor'],
      },
      cellKey: 'es:b1:conjugation:es-copular-test',
    };
  };

  it('seeds from the curated pool without touching the DB', async () => {
    const seeds = await buildSeedWords(throwingDb, copularCell(), 3, 'seed-p', new Set());
    expect(seeds).toBeDefined();
    const chosen = seeds!.filter((s): s is string => typeof s === 'string');
    expect(chosen.length).toBe(3);
    for (const s of chosen) expect(['doctor', 'cansado', 'profesor']).toContain(s);
  });

  it('excludes prior predicate seeds (lemma-keyed exclude)', async () => {
    const reseeded = (await buildSeedWords(throwingDb, copularCell(), 3, 'seed-p', new Set(['doctor'])))!;
    expect(reseeded).not.toContain('doctor');
  });
});

// ---------------------------------------------------------------------------
// buildSeedWords — curated NOUN pool. UNGATED (no DB): a nominal point whose
// valid nouns form a small CLOSED class (de-b1-n-declension: weak masculines)
// supplies `conjugationSeedWords`, which REPLACES the DB noun band — a band
// noun is off-target by definition. Lemma-keyed like the band noun path. The
// stub db throws if touched, asserting the no-DB-query contract.
// ---------------------------------------------------------------------------

describe('buildSeedWords — curated noun pool (no DB)', () => {
  const throwingDb = new Proxy(
    {},
    {
      get() {
        throw new Error('buildSeedWords queried the DB on the curated-noun path');
      },
    },
  ) as unknown as Db;

  const nDeclensionCell = (): Cell => {
    const clozeCell = buildTestCell();
    return {
      ...clozeCell,
      exerciseType: ExerciseType.CONJUGATION,
      grammarPoint: {
        ...clozeCell.grammarPoint,
        conjugationSeedKind: 'noun',
        conjugationSeedWords: ['Student', 'Kollege', 'Junge'],
      },
      cellKey: 'de:b1:conjugation:de-n-declension-test',
    };
  };

  it('the curated pool replaces the noun band without touching the DB', async () => {
    const seeds = await buildSeedWords(throwingDb, nDeclensionCell(), 3, 'seed-nn', new Set());
    expect(seeds).toBeDefined();
    const chosen = seeds!.filter((s): s is string => typeof s === 'string');
    expect(chosen.length).toBe(3);
    for (const s of chosen) expect(['Student', 'Kollege', 'Junge']).toContain(s);
  });

  it('excludes prior noun seeds (lemma-keyed exclude)', async () => {
    const reseeded = (await buildSeedWords(throwingDb, nDeclensionCell(), 3, 'seed-nn', new Set(['student'])))!;
    expect(reseeded).not.toContain('Student');
  });
});

// ---------------------------------------------------------------------------
// buildSeedWords — curated VERB pool. UNGATED (no DB): a verb-morphology point
// with a closed target-verb set (e.g. es-a1-present-yo-go) supplies
// `conjugationSeedWords`, which REPLACES the DB frequency band so the generator
// can't wander onto off-target verbs. Keyed on (lemma, person) like the DB verb
// path. The stub db throws if touched, asserting the no-DB-query contract.
// ---------------------------------------------------------------------------

describe('buildSeedWords — curated verb pool (no DB)', () => {
  const throwingDb = new Proxy(
    {},
    {
      get() {
        throw new Error('buildSeedWords queried the DB on the curated-verb path');
      },
    },
  ) as unknown as Db;

  const curatedVerbCell = (): Cell => {
    const clozeCell = buildTestCell();
    return {
      ...clozeCell,
      exerciseType: ExerciseType.CONJUGATION,
      grammarPoint: {
        ...clozeCell.grammarPoint,
        // conjugationSeedKind omitted → verb path; curated list constrains it.
        conjugationSeedWords: ['hacer', 'poner', 'tener'],
      },
      cellKey: 'es:a1:conjugation:es-a1-present-yo-go',
    };
  };

  it('seeds from the curated verb pool without touching the DB', async () => {
    const targets = [{ person: '1sg' }, { person: '1sg' }, { person: '1sg' }];
    const seeds = await buildSeedWords(throwingDb, curatedVerbCell(), 3, 'seed-v', new Set(), targets);
    expect(seeds).toBeDefined();
    const chosen = seeds!.filter((s): s is string => typeof s === 'string');
    expect(chosen.length).toBe(3);
    for (const s of chosen) expect(['hacer', 'poner', 'tener']).toContain(s);
  });

  it('excludes prior (lemma|person) seeds', async () => {
    const targets = [{ person: '1sg' }, { person: '1sg' }, { person: '1sg' }];
    const reseeded = (await buildSeedWords(
      throwingDb,
      curatedVerbCell(),
      3,
      'seed-v',
      new Set(['hacer|1sg']),
      targets,
    ))!;
    expect(reseeded).not.toContain('hacer');
  });
});

// ---------------------------------------------------------------------------
// buildSeedWords — elicitation-values path. UNGATED (no DB): a self-revealing
// flagged cell (e.g. numbers/ordinals) seeds from the curated
// `elicitationSeedValues` pool on the grammar point, so this branch never
// queries the DB either — reuses the same throwing-db proof as the
// predicate-nominal suite above.
// ---------------------------------------------------------------------------

describe('buildSeedWords — elicitation-values (curated pool, no DB)', () => {
  const throwingDb = new Proxy(
    {},
    {
      get() {
        throw new Error('buildSeedWords queried the DB on the elicitation-values path');
      },
    },
  ) as unknown as Db;

  it('seeds a flagged cell from elicitationSeedValues without touching the db', async () => {
    const cell = buildTestCell();
    const flagged: Cell = {
      ...cell,
      grammarPoint: {
        ...cell.grammarPoint,
        selfRevealingElicitation: 'digit-form' as const,
        elicitationSeedValues: ['birinci', 'ikinci', 'üçüncü', 'dördüncü'],
      },
    };
    const seeds = await buildSeedWords(throwingDb, flagged, 3, 'seed-a', new Set());
    expect(seeds).toHaveLength(3);
    for (const s of seeds ?? []) {
      expect(['birinci', 'ikinci', 'üçüncü', 'dördüncü']).toContain(s);
    }
    expect(new Set(seeds).size).toBe(3); // distinct values — the rotation axis
  });
});

// ---------------------------------------------------------------------------
// buildSeedWords — contextual_paraphrase path. UNGATED (no DB): the paraphrase
// umbrella seeds from the curated `paraphrase.seeds` scenario pool via the
// same `elicitation-values` kind, so this branch never queries the DB either
// — reuses the same throwing-db proof as the suites above.
// ---------------------------------------------------------------------------

describe('buildSeedWords — contextual_paraphrase (curated pool, no DB)', () => {
  it('draws paraphrase seeds from paraphrase.seeds without touching the db', async () => {
    const throwingDb = new Proxy(
      {},
      {
        get() {
          throw new Error('buildSeedWords queried the DB on the contextual_paraphrase path');
        },
      },
    ) as unknown as Db;
    const cell = {
      language: 'es',
      cefrLevel: 'B1',
      exerciseType: ExerciseType.CONTEXTUAL_PARAPHRASE,
      grammarPoint: { kind: 'paraphrase', paraphrase: { seeds: ['scenario-a', 'scenario-b', 'scenario-c'] } },
    } as never;
    const seeds = await buildSeedWords(throwingDb, cell, 2, 'batch-1', new Set());
    expect(seeds).toHaveLength(2);
    const pool = ['scenario-a', 'scenario-b', 'scenario-c'];
    const nonNull = seeds!.filter((s) => s !== null);
    // At least one non-null seed proves this drew from the umbrella's
    // paraphrase.seeds pool rather than silently falling back to an empty
    // band (which would make pickSeeds return all-null and this assertion
    // would go dark).
    expect(nonNull.length).toBeGreaterThan(0);
    expect(nonNull.every((s) => pool.includes(s as string))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Phrase-target seeding (no DB): a queued stub Db answers each `select` chain
// in call order, so the target load and the per-target coverage load are
// driven without a live database.
// ---------------------------------------------------------------------------

function queuedSelectDb(queue: ReadonlyArray<ReadonlyArray<Record<string, unknown>>>): {
  db: Db;
  updates: Array<Record<string, unknown>>;
  /** The `where` argument of each select, in call order. */
  wheres: unknown[];
} {
  let i = 0;
  const updates: Array<Record<string, unknown>> = [];
  const wheres: unknown[] = [];
  const db = {
    select: () => {
      const result = Promise.resolve(queue[i++] ?? []);
      const chain = {
        from: () => chain,
        where: (w: unknown) => {
          wheres.push(w);
          return chain;
        },
        groupBy: () => chain,
        having: () => chain,
        orderBy: () => chain,
        limit: () => result,
        then: (...a: Parameters<Promise<unknown[]>['then']>) => result.then(...a),
      };
      return chain;
    },
    insert: () => ({ values: () => Promise.resolve() }),
    update: () => ({
      set: (values: Record<string, unknown>) => {
        updates.push(values);
        return { where: () => Promise.resolve() };
      },
    }),
  } as unknown as Db;
  return { db, updates, wheres };
}

function phrasesTranslationCell(): Cell {
  const base = buildTestCell();
  return {
    ...base,
    exerciseType: ExerciseType.TRANSLATION,
    grammarPoint: {
      ...base.grammarPoint,
      key: 'es-b1-phrases-restaurant-cafe',
      kind: 'phrases',
      constructionVariants: undefined,
      selfRevealingElicitation: undefined,
    },
    cellKey: 'es:b1:translation:es-b1-phrases-restaurant-cafe',
  };
}

const phraseRow = (id: string, lemma: string) => ({
  id,
  lemma,
  displayForm: lemma,
  gloss: `gloss of ${lemma}`,
  variants: [`${lemma} (var)`],
  avoid: [],
});

describe('buildSeedWords — phrase-target (no DB)', () => {
  it('returns [] (never undefined) when the umbrella has zero approved targets', async () => {
    const { db } = queuedSelectDb([[]]);
    const seeds = await buildSeedWords(db, phrasesTranslationCell(), 4, 'seed-ph', new Set());
    expect(seeds).toEqual([]);
  });

  it('seeds target ids deficit-first, two exercises per phrase', async () => {
    const { db } = queuedSelectDb([
      [phraseRow('t-b', 'pedir la cuenta'), phraseRow('t-a', 'para llevar'), phraseRow('t-c', 'reservar mesa')],
      // One row per approved exercise (targetId + sourceText).
      [
        { targetId: 't-b', sourceText: 'Can we   get the bill?' },
        { targetId: 't-c', sourceText: 'c one' },
        { targetId: 't-c', sourceText: 'c two' },
      ],
    ]);
    const targets = await buildPhraseTargetSeeds(db, phrasesTranslationCell(), 5);
    expect(targets.map((t) => t.targetId)).toEqual(['t-a', 't-a', 't-b']);
    expect(targets[0]).toEqual({
      targetId: 't-a',
      phrase: 'para llevar',
      displayForm: 'para llevar',
      gloss: 'gloss of para llevar',
      variants: ['para llevar (var)'],
      avoid: [],
      occurrence: 0,
    });
    expect(targets.map((t) => t.occurrence)).toEqual([0, 1, 1]);
    // The phrase's existing approved sentence is carried so the prompt can ask
    // for a different situation (whitespace collapsed).
    expect(targets[2]!.existingSourceTexts).toEqual(['Can we get the bill?']);
  });

  it('loads only LISTED targets (approved AND pos=phrase), the same predicate as the topic page', async () => {
    const { db, wheres } = queuedSelectDb([[phraseRow('t-a', 'para llevar')], []]);
    await buildPhraseTargetSeeds(db, phrasesTranslationCell(), 2);
    const { sql, params } = new PgDialect().sqlToQuery(wheres[0] as SQL);
    expect(sql).toContain('"vocab_target"."pos" = $');
    expect(params).toEqual(expect.arrayContaining(['approved', 'phrase', 'es-b1-phrases-restaurant-cafe']));
  });
});

describe('runOneCell — phrases cell with zero approved targets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(runGeneratorPool).mockResolvedValue({
      drafts: [],
      malformedDrafts: [],
      tokenUsage: ZERO_USAGE,
    });
    vi.mocked(runValidatorPool).mockResolvedValue(new Map());
    vi.mocked(runOutcomePool).mockResolvedValue({ results: new Map(), earlyBailed: false });
  });

  it('requests 0 drafts and makes no Claude call', async () => {
    // select #1: skill-topic precheck; #2: prior stems; #3: approved targets (none).
    const { db, updates } = queuedSelectDb([[{ id: 'skill-topic-row' }], [], []]);
    const throwingClient = new Proxy(
      {},
      {
        get() {
          throw new Error('runOneCell touched the Claude client for a zero-target phrases cell');
        },
      },
    ) as never;
    const result = await runOneCell({
      db,
      client: throwingClient,
      cell: phrasesTranslationCell(),
      args: { count: 6, batchSeed: 'phrases-zero', topicDomain: null, maxCostUsd: 5 },
      jobId: randomUUID(),
      trigger: 'scheduled',
    });
    expect(result.status).toBe('succeeded');
    expect(updates[0]).toEqual({ requestedCount: 0 });
    expect(vi.mocked(runGeneratorPool)).toHaveBeenCalledTimes(1);
    const call = vi.mocked(runGeneratorPool).mock.calls[0]![0];
    expect(call.count).toBe(0);
    expect(call.spec.count).toBe(0);
    expect(call.spec.seedWords).toEqual([]);
    expect(call.spec.phraseTargets).toEqual([]);
  });

  it('runs an ES B1 phrases translation cell on GENERATION_MODEL, not the fast model', async () => {
    const { db } = queuedSelectDb([[{ id: 'skill-topic-row' }], [], []]);
    const cell = phrasesTranslationCell();
    await runOneCell({
      db,
      client: {} as never,
      cell,
      args: { count: 2, batchSeed: 'phrases-model', topicDomain: null, maxCostUsd: 5 },
      jobId: randomUUID(),
      trigger: 'scheduled',
    });
    // Without the kind, this cell would route to the fast model.
    expect(generationModelFor(cell)).not.toBe(GENERATION_MODEL);
    expect(vi.mocked(runGeneratorPool).mock.calls[0]![0].spec.modelOverride).toBe(GENERATION_MODEL);
  });
});

describe('buildCellSeedWords — unseeded kind (no DB)', () => {
  const throwingDb = new Proxy(
    {},
    {
      get() {
        throw new Error('buildCellSeedWords queried the DB for an unseeded cell');
      },
    },
  ) as unknown as Db;

  it('returns undefined without touching the DB when the cell has no seed kind', async () => {
    const clozeCell = buildTestCell();
    const cell: Cell = {
      ...clozeCell,
      exerciseType: ExerciseType.CONJUGATION,
      grammarPoint: { ...clozeCell.grammarPoint, conjugationSeedKind: 'none' },
      cellKey: 'es:b1:conjugation:es-unseeded-test',
    };
    expect(seedKindFor(cell)).toBeNull();
    await expect(buildCellSeedWords(throwingDb, cell, 3, 'seed-none')).resolves.toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// fetchPriorVocabRecallSurfaces — R6.5 at-cap avoid-set. Under the `word::cue`
// dedup key a word may carry up to VOCAB_MAX_PER_WORD exercises, so the
// generator's avoid-set must contain ONLY words that have reached the cap;
// under-cap words are intentionally omitted so they can be re-proposed with a
// new cue. The grouping/HAVING is SQL-side, so this is a DB-gated integration
// test like its siblings above.
// ---------------------------------------------------------------------------

const VOCAB_CAP_GP_KEY = 'es-a1-vocab-cap-test';

const vocabCapCell: Cell = {
  language: Language.ES as LearningLanguage,
  cefrLevel: CefrLevel.A1 as CurriculumCefrLevel,
  exerciseType: ExerciseType.VOCAB_RECALL,
  grammarPoint: { key: VOCAB_CAP_GP_KEY } as unknown as Cell['grammarPoint'],
  cellKey: `es:a1:vocab_recall:${VOCAB_CAP_GP_KEY}`,
};

async function seedVocabRow(
  db: Db,
  expectedWord: string,
  prompt: string,
): Promise<void> {
  const content = {
    type: ExerciseType.VOCAB_RECALL,
    instructions: 'Recall the word.',
    prompt,
    expectedWord,
    hints: [],
    exampleSentence: 'x',
  };
  const dedupKey = canonicalSurface(
    content as Parameters<typeof canonicalSurface>[0],
  );
  await db.insert(exercises).values({
    id: randomUUID(),
    type: ExerciseType.VOCAB_RECALL,
    language: Language.ES,
    difficulty: 'A1',
    contentJson: { ...content, _dedupKey: dedupKey },
    grammarPointKey: VOCAB_CAP_GP_KEY,
    generationSource: 'claude-realtime',
    modelId: 'claude-sonnet-4-5',
    reviewStatus: 'auto-approved',
    generatedAt: new Date('2026-04-01T00:00:00Z'),
  });
}

async function cleanVocabCapRows(db: Db): Promise<void> {
  const rows = await db
    .select({ id: exercises.id })
    .from(exercises)
    .where(eq(exercises.grammarPointKey, VOCAB_CAP_GP_KEY));
  for (const row of rows) {
    await db.delete(exerciseTags).where(eq(exerciseTags.exerciseId, row.id));
    await db.delete(exercises).where(eq(exercises.id, row.id));
  }
}

describe.skipIf(!process.env['TEST_DATABASE_URL'])(
  'fetchPriorVocabRecallSurfaces — R6.5 at-cap avoid-set',
  () => {
    let db: Db;

    beforeAll(() => {
      db = createDb(process.env['TEST_DATABASE_URL']!);
    });

    beforeEach(async () => {
      await cleanVocabCapRows(db);
    });

    afterEach(async () => {
      await cleanVocabCapRows(db);
    });

    it('returns only words that have reached the per-word cap', async () => {
      // "casa": VOCAB_MAX_PER_WORD distinct (word, cue) rows → at cap.
      for (let i = 0; i < VOCAB_MAX_PER_WORD; i++) {
        await seedVocabRow(db, 'casa', `cue número ${i}`);
      }
      // "perro": one short of the cap → still re-proposable with a new cue.
      for (let i = 0; i < VOCAB_MAX_PER_WORD - 1; i++) {
        await seedVocabRow(db, 'perro', `cue número ${i}`);
      }

      const surfaces = await fetchPriorVocabRecallSurfaces(db, vocabCapCell);

      expect(surfaces).toContain('casa');
      expect(surfaces).not.toContain('perro');
    });

    it('returns an empty avoid-set when no word has reached the cap', async () => {
      await seedVocabRow(db, 'gato', 'sólo una pista');

      const surfaces = await fetchPriorVocabRecallSurfaces(db, vocabCapCell);

      expect(surfaces).toEqual([]);
    });
  },
);

const STEMS_GP_KEY = 'es-b1-prior-stems-test';

const stemsCell: Cell = {
  language: Language.ES as LearningLanguage,
  cefrLevel: CefrLevel.B1 as CurriculumCefrLevel,
  exerciseType: ExerciseType.CLOZE,
  grammarPoint: { key: STEMS_GP_KEY } as unknown as Cell['grammarPoint'],
  cellKey: `es:b1:cloze:${STEMS_GP_KEY}`,
};

async function seedClozeRow(
  db: Db,
  sentence: string,
  reviewStatus: 'auto-approved' | 'manual-approved' | 'flagged',
): Promise<void> {
  const content = { type: ExerciseType.CLOZE, instructions: 'x', sentence, correctAnswer: 'está' };
  await db.insert(exercises).values({
    id: randomUUID(),
    type: ExerciseType.CLOZE,
    language: Language.ES,
    difficulty: 'B1',
    contentJson: { ...content, _dedupKey: canonicalSurface(content as Parameters<typeof canonicalSurface>[0]) },
    grammarPointKey: STEMS_GP_KEY,
    generationSource: 'claude-realtime',
    modelId: 'claude-sonnet-4-5',
    reviewStatus,
    generatedAt: new Date('2026-04-01T00:00:00Z'),
  });
}

async function cleanStemRows(db: Db): Promise<void> {
  const rows = await db.select({ id: exercises.id }).from(exercises).where(eq(exercises.grammarPointKey, STEMS_GP_KEY));
  for (const row of rows) {
    await db.delete(exerciseTags).where(eq(exerciseTags.exerciseId, row.id));
    await db.delete(exercises).where(eq(exercises.id, row.id));
  }
}

describe.skipIf(!process.env['TEST_DATABASE_URL'])('fetchPriorStems — approved cell history', () => {
  let db: Db;
  beforeAll(() => {
    db = createDb(process.env['TEST_DATABASE_URL']!);
  });
  beforeEach(async () => {
    await cleanStemRows(db);
  });
  afterEach(async () => {
    await cleanStemRows(db);
  });

  it('returns approved stems and excludes flagged rows', async () => {
    await seedClozeRow(db, 'Mi hermana ___ en casa.', 'auto-approved');
    await seedClozeRow(db, 'El café ___ cerrado.', 'manual-approved');
    await seedClozeRow(db, 'El perro ___ fuera.', 'flagged');
    const stems = await fetchPriorStems(db, stemsCell);
    expect([...stems].sort()).toEqual(['El café ___ cerrado.', 'Mi hermana ___ en casa.']);
  });

  it('caps at MAX_PRIOR_STEMS and is deterministic', async () => {
    for (let i = 0; i < MAX_PRIOR_STEMS + 3; i++) {
      await seedClozeRow(db, `Frase número ${i} ___ aquí.`, 'auto-approved');
    }
    const a = await fetchPriorStems(db, stemsCell);
    const b = await fetchPriorStems(db, stemsCell);
    expect(a).toHaveLength(MAX_PRIOR_STEMS);
    expect(a).toEqual(b);
  });

  it('returns [] for an empty cell', async () => {
    await expect(fetchPriorStems(db, stemsCell)).resolves.toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// approvedDictationIds — pure (pool-mocked) coverage of the PR 2 collection
// logic. The three Claude pools are spied with a call-through default (so the
// integration suite above, gated on TEST_DATABASE_URL and run first in file
// order, sees the real pools); a hand-rolled mock `Db` satisfies the
// skill-topic precheck + audit-row insert/update, so this suite runs WITHOUT a
// live database (dictation generation isn't wired into the fixture mock client
// yet, so a real-DB integration path for it doesn't exist).
//
// Asserts: a DICTATION cell where N drafts terminate on an inserting status
// surfaces those inserted ids on `CellResult.approvedDictationIds` (length N,
// covering approved + flagged + dedup-then-success); a CLOZE cell with the
// same outcomes surfaces `[]`.
// ---------------------------------------------------------------------------

describe('runOneCell — approvedDictationIds collection (pool-mocked)', () => {
  /** Minimal chainable `Db` stub: skill-topic precheck returns one row; all
   *  other selects resolve to that same single-row array (harmless for the
   *  seed/prior-pool queries, which only run on seedable/vocab cells anyway);
   *  insert/update are no-op spies. */
  function makeMockDb(
    rows: ReadonlyArray<Record<string, unknown>> = [{ id: 'skill-topic-row' }],
  ): { db: Db } {
    const selectResult = Promise.resolve(rows);
    const selectChain = {
      from: () => selectChain,
      where: () => selectChain,
      groupBy: () => selectChain,
      having: () => selectChain,
      orderBy: () => selectChain,
      limit: () => selectResult,
      then: (...a: Parameters<Promise<unknown[]>['then']>) =>
        selectResult.then(...a),
    };
    const db = {
      select: () => selectChain,
      insert: () => ({ values: () => Promise.resolve() }),
      update: () => ({
        set: () => ({ where: () => Promise.resolve() }),
      }),
    } as unknown as Db;
    return { db };
  }

  function buildCell(exerciseType: ExerciseType): Cell {
    return {
      language: Language.ES as LearningLanguage,
      cefrLevel: CefrLevel.B1 as CurriculumCefrLevel,
      exerciseType,
      // A bare grammar point — `coverageSpec` is read on the success path and
      // tolerated as undefined; the cell key just has to pass the regex.
      grammarPoint: { key: 'es-b1-dictation' } as unknown as Cell['grammarPoint'],
      cellKey: `es:b1:${exerciseType}:es-b1-dictation`,
    };
  }

  function makeDraft(ordinal: number): ExerciseDraft {
    return {
      id: `draft-${ordinal}`,
      contentJson: {} as ExerciseDraft['contentJson'],
      metadata: {
        grammarPointKey: 'es-b1-dictation',
        topicDomain: null,
        modelId: 'claude-sonnet-4-5',
        inputTokens: 0,
        outputTokens: 0,
        cacheCreationInputTokens: 0,
        cacheReadInputTokens: 0,
        inBatchDuplicate: false,
      },
    };
  }

  /** Outcomes spanning all three inserting terminal statuses. */
  function insertingOutcomes(): Map<number, DraftOutcome> {
    return new Map<number, DraftOutcome>([
      [
        0,
        {
          terminalStatus: 'inserted-approved',
          terminalReviewStatus: 'auto-approved',
          insertedExerciseId: 'draft-0',
          extraUsage: ZERO_USAGE,
          extraCostUsd: 0,
          extraProduced: 0,
          validatedCount: 1,
        },
      ],
      [
        1,
        {
          terminalStatus: 'inserted-flagged',
          terminalReviewStatus: 'flagged',
          insertedExerciseId: 'draft-1',
          extraUsage: ZERO_USAGE,
          extraCostUsd: 0,
          extraProduced: 0,
          validatedCount: 1,
        },
      ],
      [
        2,
        {
          terminalStatus: 'first-attempt-dedup-then-success',
          terminalReviewStatus: 'auto-approved',
          insertedExerciseId: 'draft-2-retry',
          extraUsage: ZERO_USAGE,
          extraCostUsd: 0,
          extraProduced: 1,
          validatedCount: 2,
        },
      ],
    ]);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    const drafts = [makeDraft(0), makeDraft(1), makeDraft(2)];
    vi.mocked(runGeneratorPool).mockResolvedValue({
      drafts,
      malformedDrafts: [],
      tokenUsage: ZERO_USAGE,
    });
    vi.mocked(runValidatorPool).mockResolvedValue(new Map());
    vi.mocked(runOutcomePool).mockResolvedValue({
      results: insertingOutcomes(),
      earlyBailed: false,
    });
  });

  it('surfaces every inserted dictation id (approved + flagged + dedup-then-success)', async () => {
    const { db } = makeMockDb();
    const result = await runOneCell({
      db,
      client: {} as never,
      cell: buildCell(ExerciseType.DICTATION),
      args: { count: 3, batchSeed: 'dictation-ids', topicDomain: null, maxCostUsd: 5 },
      jobId: randomUUID(),
      trigger: 'scheduled',
    });

    expect(result.status).toBe('succeeded');
    expect(result.insertedCount).toBe(3);
    expect(result.approvedDictationIds).toEqual([
      'draft-0',
      'draft-1',
      'draft-2-retry',
    ]);
  });

  it('surfaces [] for a non-dictation (cloze) cell with the same inserting outcomes', async () => {
    const { db } = makeMockDb();
    const result = await runOneCell({
      db,
      client: {} as never,
      cell: buildCell(ExerciseType.CLOZE),
      args: { count: 3, batchSeed: 'cloze-ids', topicDomain: null, maxCostUsd: 5 },
      jobId: randomUUID(),
      trigger: 'scheduled',
    });

    expect(result.status).toBe('succeeded');
    expect(result.insertedCount).toBe(3);
    expect(result.approvedDictationIds).toEqual([]);
  });
  it.each([
    [
      ExerciseType.CLOZE,
      { type: ExerciseType.CLOZE, instructions: 'x', sentence: 'Mi hermana ___ en casa.', correctAnswer: 'está' },
      'Mi hermana ___ en casa.',
    ],
    [
      ExerciseType.SENTENCE_CONSTRUCTION,
      { type: ExerciseType.SENTENCE_CONSTRUCTION, instructions: 'x', promptMode: 'situation', prompt: 'Describe a café.', modelAnswers: ['El café es pequeño.'] },
      'Describe a café. → El café es pequeño.',
    ],
  ])('passes the cell history to the generator for a %s cell', async (exerciseType, contentJson, stem) => {
    const { db } = makeMockDb([{ id: 'skill-topic-row', contentJson }]);
    await runOneCell({
      db,
      client: {} as never,
      cell: buildCell(exerciseType),
      args: { count: 3, batchSeed: `history-${exerciseType}`, topicDomain: null, maxCostUsd: 5 },
      jobId: randomUUID(),
      trigger: 'scheduled',
    });
    const spec = vi.mocked(runGeneratorPool).mock.calls[0][0].spec;
    expect(spec.priorPoolSurfaces).toEqual([stem]);
  });

  it('sets the generator model per cell from generationModelFor', async () => {
    const { db } = makeMockDb();
    const cell = buildCell(ExerciseType.CLOZE);
    await runOneCell({
      db,
      client: {} as never,
      cell,
      args: { count: 3, batchSeed: 'model-policy', topicDomain: null, maxCostUsd: 5 },
      jobId: randomUUID(),
      trigger: 'scheduled',
    });
    expect(vi.mocked(runGeneratorPool).mock.calls[0][0].spec.modelOverride).toBe(generationModelFor(cell));
  });

  it('passes no cell history for a dictation cell', async () => {
    const { db } = makeMockDb();
    await runOneCell({
      db,
      client: {} as never,
      cell: buildCell(ExerciseType.DICTATION),
      args: { count: 3, batchSeed: 'history-dictation', topicDomain: null, maxCostUsd: 5 },
      jobId: randomUUID(),
      trigger: 'scheduled',
    });
    expect(vi.mocked(runGeneratorPool).mock.calls[0][0].spec.priorPoolSurfaces).toBeUndefined();
  });

  it('runs free-writing outcomes serially and other types at full concurrency', async () => {
    const { db } = makeMockDb();
    await runOneCell({
      db, client: {} as never, cell: buildCell(ExerciseType.FREE_WRITING),
      args: { count: 3, batchSeed: 'fw-serial', topicDomain: null, maxCostUsd: 5 },
      jobId: randomUUID(), trigger: 'scheduled',
    });
    expect(vi.mocked(runOutcomePool).mock.calls[0][0].concurrency).toBe(1);

    vi.mocked(runOutcomePool).mockClear();
    await runOneCell({
      db, client: {} as never, cell: buildCell(ExerciseType.CLOZE),
      args: { count: 3, batchSeed: 'cloze-par', topicDomain: null, maxCostUsd: 5 },
      jobId: randomUUID(), trigger: 'scheduled',
    });
    expect(vi.mocked(runOutcomePool).mock.calls[0][0].concurrency).toBeGreaterThan(1);
  });

  it('skips the parallel first-validation pool for free-writing cells only', async () => {
    const { db } = makeMockDb();
    await runOneCell({
      db, client: {} as never, cell: buildCell(ExerciseType.FREE_WRITING),
      args: { count: 3, batchSeed: 'fw-no-phase-a', topicDomain: null, maxCostUsd: 5 },
      jobId: randomUUID(), trigger: 'scheduled',
    });
    // The duplicate judge runs before the validator, so no draft is validated up front.
    expect(runValidatorPool).not.toHaveBeenCalled();
    expect(vi.mocked(runOutcomePool).mock.calls[0][0].firstValidations.size).toBe(0);

    await runOneCell({
      db, client: {} as never, cell: buildCell(ExerciseType.CLOZE),
      args: { count: 3, batchSeed: 'cloze-phase-a', topicDomain: null, maxCostUsd: 5 },
      jobId: randomUUID(), trigger: 'scheduled',
    });
    expect(runValidatorPool).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// tallyCoverageOutcome — pure per-axis tally helper (Phase 2).
// ---------------------------------------------------------------------------

describe('tallyCoverageOutcome', () => {
  const spec: CoverageSpec = {
    axes: [
      { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '1pl': 5, '2pl': 5, '3pl': 5 } },
      { name: 'polarity', floors: { affirmative: 5, negative: 5 } },
    ],
  };
  it('counts requested by target and approved by realized value, per axis', () => {
    const targets: CoverageTarget[] = [
      { person: '2pl', polarity: 'negative' },
      { person: '1sg', polarity: 'affirmative' },
    ];
    const realized: (CoverageTags | undefined)[] = [
      { person: '3sg', polarity: 'negative' },
      { person: '1sg', polarity: 'affirmative' },
    ];
    const out = tallyCoverageOutcome(spec, targets, realized);
    expect(out).toEqual({
      person: {
        '2pl': { requested: 1, approved: 0 },
        '1sg': { requested: 1, approved: 1 },
        '3sg': { requested: 0, approved: 1 },
      },
      polarity: {
        negative: { requested: 1, approved: 1 },
        affirmative: { requested: 1, approved: 1 },
      },
    });
  });
  it('returns null when there were no targets', () => {
    expect(tallyCoverageOutcome(spec, undefined, [])).toBeNull();
  });
});


// ---------------------------------------------------------------------------
// sentence_construction under construction-variant rotation.
//
// SC was gated out of variant seeding, which left the one point that declares
// both (`de-b1-um-zu-damit`) with a collapsed SC cell no repass could fix:
// demoting SC rows there frees slots the rotation cannot refill. Rotation is
// also the documented remedy for the "multi-construction points are a poor fit
// for SC" failure — it forces ONE construction per exercise instead of letting
// the prompt offer an either/or the validator then flags as ambiguous.
// ---------------------------------------------------------------------------

describe('seedKindFor — construction variants on sentence_construction', () => {
  const variants = [
    { id: 'um-zu-same-subject', directive: 'um … zu' },
    { id: 'damit-different-subject', directive: 'damit' },
  ];

  it('routes a sentence_construction cell with variants to construction-variants', () => {
    expect(
      seedKindFor({
        language: 'DE',
        cefrLevel: 'B1',
        exerciseType: ExerciseType.SENTENCE_CONSTRUCTION,
        grammarPoint: { kind: 'grammar', constructionVariants: variants },
      } as never),
    ).toBe('construction-variants');
  });

  it('frequency-seeds a sentence_construction cell WITHOUT variants', () => {
    // Was `null` when variant seeding shipped (#648). Changed 2026-08-14:
    // unseeded meant NO diversity mechanism at all for SC — `priorPoolSurfaces`
    // is supplied only for vocab_recall / free_writing / contextual_paraphrase,
    // so the prompt was identical every batch. `es-b1-relative-clauses` SC ran
    // to 46/46 rows containing `donde` and 41/46 mentioning a café, while the
    // same point's frequency-seeded cloze cell had 1 café in 50.
    expect(
      seedKindFor({
        language: 'DE',
        cefrLevel: 'B1',
        exerciseType: ExerciseType.SENTENCE_CONSTRUCTION,
        grammarPoint: { kind: 'grammar' },
      } as never),
    ).toBe('frequency');
  });

  it('still prefers construction-variants over frequency when both could apply', () => {
    // Order matters: for a multi-construction point the SUB-CONSTRUCTION is the
    // diversity axis, and a frequency seed would be absorbed into the
    // complement while the frame collapses onto the prototype.
    expect(
      seedKindFor({
        language: 'DE',
        cefrLevel: 'B1',
        exerciseType: ExerciseType.SENTENCE_CONSTRUCTION,
        grammarPoint: { kind: 'grammar', constructionVariants: variants },
      } as never),
    ).toBe('construction-variants');
  });
});

// ---------------------------------------------------------------------------
// tallyVariantOutcome — the constructionVariants twin of tallyCoverageOutcome
// ---------------------------------------------------------------------------

describe('tallyVariantOutcome', () => {
  it('counts requested per seeded ordinal and approved among them', () => {
    const out = tallyVariantOutcome(
      'construction-variants',
      ['a', 'a', 'b', 'b', 'b'],
      new Set([0, 3]),
    );
    expect(out).toEqual({
      a: { requested: 2, approved: 1 },
      b: { requested: 3, approved: 1 },
    });
  });

  it('records a variant that produced nothing — the whole point of the tally', () => {
    const out = tallyVariantOutcome('construction-variants', ['a', 'a', 'a'], new Set());
    expect(out).toEqual({ a: { requested: 3, approved: 0 } });
  });

  // On any other seed kind `seedWords` holds frequency lemmas / verb lemmas,
  // so tallying them would invent variant ids that match nothing.
  it('returns null for a non-variant seed kind', () => {
    expect(tallyVariantOutcome('frequency', ['perro', 'gato'], new Set([0]))).toBeNull();
  });

  it('returns null when there are no seed words', () => {
    expect(tallyVariantOutcome('construction-variants', undefined, new Set())).toBeNull();
    expect(tallyVariantOutcome('construction-variants', [], new Set())).toBeNull();
  });

  it('ignores null seed slots', () => {
    const out = tallyVariantOutcome('construction-variants', ['a', null, 'a'], new Set([2]));
    expect(out).toEqual({ a: { requested: 2, approved: 1 } });
  });
});
