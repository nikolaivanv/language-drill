/**
 * Per-phrase coverage for the Phrases topics. A curated phrase (an approved
 * `vocab_target` row, pos='phrase') is tested by approved translation exercises
 * carrying `content_json.targetPhrase.targetId`. Unlike words, "strong" needs
 * the learner to have actually USED the phrase: only attempts graded
 * `phraseUse: 'used'` count towards `bestUsedScore` (an avoided or
 * mis-collocated answer can score high without producing the phrase).
 */
import { and, eq, sql } from 'drizzle-orm';
import { exercises, userExerciseHistory } from '@language-drill/db';

import { db } from '../db';
import { approvedStatusFilter } from './exercise-filters';
import type { CoverageState } from './vocab-coverage';

export type PhraseStat = {
  /** Approved exercises testing this phrase. */
  exercises: number;
  /** The user's attempts across those exercises. */
  attempts: number;
  /** Best score among attempts graded `phraseUse: 'used'`; null if none. */
  bestUsedScore: number | null;
};

const STRONG_SCORE = 0.7;

export function derivePhraseState(stat: PhraseStat | undefined): CoverageState {
  if (stat === undefined || stat.exercises === 0) return 'not-yet';
  if (stat.attempts === 0) return 'untested';
  if (stat.bestUsedScore !== null && stat.bestUsedScore >= STRONG_SCORE) return 'practiced-strong';
  return 'practiced-weak';
}

/**
 * Attempts that earn phrase credit: graded `phraseUse: 'used'` AND carrying
 * evidence (weight > 0; NULL is legacy weight 1). A full-answer-revealed
 * attempt is stored with weight 0 and must not make a phrase strong.
 */
export function creditedUsedPredicate() {
  return sql`(${userExerciseHistory.responseJson} -> 'evaluation' ->> 'phraseUse') = 'used' and (${userExerciseHistory.evidenceWeight} is null or ${userExerciseHistory.evidenceWeight} > 0)`;
}

/** targetId (vocab_target.id) -> stat, for one (user, language, umbrella). */
export async function loadPhraseStats(
  userId: string,
  language: string,
  umbrellaKey: string,
): Promise<Map<string, PhraseStat>> {
  const targetId = sql<string>`(${exercises.contentJson} -> 'targetPhrase' ->> 'targetId')`;
  const rows = await db
    .select({
      targetId,
      exercises: sql<number>`count(distinct ${exercises.id})::int`,
      attempts: sql<number>`count(${userExerciseHistory.id})::int`,
      bestUsedScore: sql<
        number | null
      >`max(case when ${creditedUsedPredicate()} then ${userExerciseHistory.score} end)::float8`,
    })
    .from(exercises)
    .leftJoin(
      userExerciseHistory,
      and(
        eq(userExerciseHistory.exerciseId, exercises.id),
        eq(userExerciseHistory.userId, userId),
      ),
    )
    .where(
      and(
        eq(exercises.language, language),
        eq(exercises.grammarPointKey, umbrellaKey),
        approvedStatusFilter(exercises),
        sql`(${exercises.contentJson} -> 'targetPhrase' ->> 'targetId') IS NOT NULL`,
      ),
    )
    .groupBy(targetId);

  const byTarget = new Map<string, PhraseStat>();
  for (const r of rows) {
    if (r.targetId == null) continue;
    byTarget.set(r.targetId, {
      exercises: r.exercises,
      attempts: r.attempts,
      bestUsedScore: r.bestUsedScore === null ? null : Number(r.bestUsedScore),
    });
  }
  return byTarget;
}

const SESSION_PRIORITY: Record<CoverageState, number> = {
  'not-yet': 3,
  untested: 0,
  'practiced-weak': 1,
  'practiced-strong': 2,
};

/**
 * Stable reorder for a phrases topic session: exercises of phrases the learner
 * has not yet mastered come first (untested, then weak, then strong). Rows
 * keep their incoming (fresh-first) order within a group.
 */
export function orderRowsByPhraseNeed<T extends { contentJson: unknown }>(
  rows: readonly T[],
  stats: ReadonlyMap<string, PhraseStat>,
): T[] {
  const rank = (r: T): number => {
    const id = (r.contentJson as { targetPhrase?: { targetId?: string } } | null)?.targetPhrase
      ?.targetId;
    return SESSION_PRIORITY[derivePhraseState(id ? stats.get(id) : undefined)];
  };
  return rows
    .map((r, i) => ({ r, i, k: rank(r) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.r);
}
