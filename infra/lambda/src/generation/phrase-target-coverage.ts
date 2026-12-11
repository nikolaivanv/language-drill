/**
 * Scheduler-side phrase coverage (Phrases, Task 6 / ruling R7). A phrases
 * umbrella's translation cell is measured in EXERCISE SLOTS: each approved
 * phrase target wants `PHRASE_EXERCISES_PER_TARGET` (2) approved exercises, so
 *   target         = 2 × approvedTargets
 *   approvedInPool = Σ over approved targets of min(approvedExercises, 2)
 * and decideEnqueue's `need = target − approvedInPool` is exactly the number
 * of missing exercises. Capping per target keeps a surplus on one phrase from
 * hiding a gap on another. An umbrella with no approved targets is absent from
 * the loader's map; the scheduler skips it (a phrases cell never
 * free-generates). Exercises are attributed via
 * `content_json.targetPhrase.targetId`.
 */

import { and, eq, inArray, sql } from 'drizzle-orm';
import { exercises, listedPhraseTargetFilter, vocabTarget, type Db } from '@language-drill/db';
import { PHRASE_EXERCISES_PER_TARGET } from '@language-drill/shared';

export type PhraseTargetCoverage = {
  approvedTargets: number;
  /** Targets with at least `perTarget` approved exercises. */
  coveredTargets: number;
  /** Missing exercises: `target − approvedInPool`. */
  need: number;
  /** Exercise-slot target fed to decideEnqueue. */
  target: number;
  /** Capped approved-exercise count fed to decideEnqueue. */
  approvedInPool: number;
};

const APPROVED_STATUSES = ['auto-approved', 'manual-approved'] as const;

const keyOf = (language: string, umbrellaKey: string): string =>
  `${language}|${umbrellaKey}`;

/** Pure: slot-unit coverage of one umbrella. */
export function computePhraseTargetCoverage(
  targetIds: readonly string[],
  approvedCountByTarget: ReadonlyMap<string, number>,
  perTarget: number = PHRASE_EXERCISES_PER_TARGET,
): PhraseTargetCoverage {
  let coveredTargets = 0;
  let approvedInPool = 0;
  for (const id of targetIds) {
    const n = approvedCountByTarget.get(id) ?? 0;
    approvedInPool += Math.min(n, perTarget);
    if (n >= perTarget) coveredTargets += 1;
  }
  const target = perTarget * targetIds.length;
  return {
    approvedTargets: targetIds.length,
    coveredTargets,
    need: target - approvedInPool,
    target,
    approvedInPool,
  };
}

type TargetRow = { id: string; language: string; umbrellaKey: string };
type ExerciseRow = { language: string; umbrellaKey: string; targetId: string };

/** Pure combine across umbrellas; exercises only credit their own umbrella. */
export function computePhraseTargetCoveragePerUmbrella(
  targets: readonly TargetRow[],
  exerciseRows: readonly ExerciseRow[],
): Map<string, PhraseTargetCoverage> {
  const idsByUmbrella = new Map<string, string[]>();
  for (const t of targets) {
    const k = keyOf(t.language, t.umbrellaKey);
    const list = idsByUmbrella.get(k);
    if (list) list.push(t.id);
    else idsByUmbrella.set(k, [t.id]);
  }
  const countsByUmbrella = new Map<string, Map<string, number>>();
  for (const r of exerciseRows) {
    const k = keyOf(r.language, r.umbrellaKey);
    let counts = countsByUmbrella.get(k);
    if (!counts) {
      counts = new Map();
      countsByUmbrella.set(k, counts);
    }
    counts.set(r.targetId, (counts.get(r.targetId) ?? 0) + 1);
  }
  const out = new Map<string, PhraseTargetCoverage>();
  for (const [k, ids] of idsByUmbrella) {
    out.set(k, computePhraseTargetCoverage(ids, countsByUmbrella.get(k) ?? new Map()));
  }
  return out;
}

/**
 * Two reads scoped to the given phrases umbrellas (listed targets — approved AND
 * pos='phrase', `listedPhraseTargetFilter`, the topic page's predicate; approved
 * translation exercises carrying a target id) + combine. No query when there
 * are no phrases umbrellas.
 */
export async function loadPhraseTargetCoveragePerUmbrella(
  db: Db,
  umbrellaKeys: readonly string[],
): Promise<Map<string, PhraseTargetCoverage>> {
  if (umbrellaKeys.length === 0) return new Map();
  const keys = [...umbrellaKeys];

  const targets = await db
    .select({
      id: vocabTarget.id,
      language: vocabTarget.language,
      umbrellaKey: vocabTarget.umbrellaKey,
    })
    .from(vocabTarget)
    .where(and(listedPhraseTargetFilter(), inArray(vocabTarget.umbrellaKey, keys)));

  const exRows = await db
    .select({
      language: exercises.language,
      umbrellaKey: exercises.grammarPointKey,
      targetId: sql<string>`content_json->'targetPhrase'->>'targetId'`,
    })
    .from(exercises)
    .where(
      and(
        eq(exercises.type, 'translation'),
        inArray(exercises.reviewStatus, [...APPROVED_STATUSES]),
        inArray(exercises.grammarPointKey, keys),
        sql`content_json->'targetPhrase'->>'targetId' IS NOT NULL`,
      ),
    );

  const rows: ExerciseRow[] = [];
  for (const r of exRows) {
    if (r.umbrellaKey == null || typeof r.targetId !== 'string' || !r.targetId) continue;
    rows.push({ language: r.language ?? '', umbrellaKey: r.umbrellaKey, targetId: r.targetId });
  }
  return computePhraseTargetCoveragePerUmbrella(targets, rows);
}
