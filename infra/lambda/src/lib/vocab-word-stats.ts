/**
 * Loads a user's per-word exercise stats for a vocab topic. Shared by the vocab
 * hub and topic reading, which both derive coverage from it.
 */
import { and, eq, sql } from 'drizzle-orm';
import { exercises, userExerciseHistory } from '@language-drill/db';

import { db } from '../db';
import { approvedStatusFilter } from './exercise-filters';
import { normalizeWord, type ExerciseWordStat } from './vocab-coverage';

/** Null-safe max: a missing score never wins over a present one. */
function maxNullable(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.max(a, b);
}

/** expectedWord -> {attempts, bestScore} for one (user, language, umbrella). */
export async function loadWordStats(
  userId: string,
  language: string,
  umbrellaKey: string,
): Promise<Map<string, ExerciseWordStat>> {
  const rows = await db
    .select({
      word: sql<string>`(${exercises.contentJson} ->> 'expectedWord')`,
      attempts: sql<number>`count(${userExerciseHistory.id})::int`,
      bestScore: sql<number | null>`max(${userExerciseHistory.score})`,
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
        sql`(${exercises.contentJson} ->> 'expectedWord') IS NOT NULL`,
      ),
    )
    .groupBy(sql`(${exercises.contentJson} ->> 'expectedWord')`);

  const byWord = new Map<string, ExerciseWordStat>();
  for (const r of rows) {
    if (r.word == null) continue;
    const key = normalizeWord(r.word);
    const existing = byWord.get(key);
    byWord.set(
      key,
      existing
        ? {
            attempts: existing.attempts + r.attempts,
            bestScore: maxNullable(existing.bestScore, r.bestScore),
          }
        : { attempts: r.attempts, bestScore: r.bestScore },
    );
  }
  return byWord;
}
