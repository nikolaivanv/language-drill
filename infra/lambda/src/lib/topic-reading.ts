/**
 * Which of a topic's curated items a generated reading text should use.
 *
 * The text exists to make the learner meet items they still need, so items are
 * ranked by need. How often an item was met in a text is tracked separately
 * from practice (`user_vocab_target_reads`) and only drives this rotation:
 * reading never counts towards mastery or coverage.
 */
import { and, eq, sql } from 'drizzle-orm';
import {
  listedPhraseTargetFilter,
  userVocabTargetReads,
  vocabTarget,
  type GrammarPoint,
} from '@language-drill/db';

import { db } from '../db';
import { derivePhraseState, loadPhraseStats } from './phrase-coverage';
import { deriveWordCoverage, pickWordStat, type CoverageState } from './vocab-coverage';
import { loadWordStats } from './vocab-word-stats';

export type TopicCandidate = {
  /** `vocab_target.id`. */
  id: string;
  displayForm: string;
  gloss: string;
  variants: string[];
  avoid: string[];
  exampleSentence: string;
  state: CoverageState;
  timesRead: number;
};

function needGroup(c: TopicCandidate): number {
  if (c.state === 'practiced-strong') return 2;
  return c.timesRead === 0 && c.state !== 'practiced-weak' ? 0 : 1;
}

/**
 * Most needed first: items neither met in a text nor practised; then everything
 * not yet strong, fewest readings first and weak before unpractised; then
 * strong items, fewest readings first. Ties are shuffled.
 */
export function rankTopicCandidates(
  candidates: readonly TopicCandidate[],
  random: () => number = Math.random,
): TopicCandidate[] {
  return candidates
    .map((c) => ({
      c,
      key: [needGroup(c), c.timesRead, c.state === 'practiced-weak' ? 0 : 1, random()],
    }))
    .sort((a, b) => {
      const i = a.key.findIndex((k, n) => k !== b.key[n]);
      return i === -1 ? 0 : a.key[i] - b.key[i];
    })
    .map(({ c }) => c);
}

/** Every approved item of a `vocab` or `phrases` topic, with the learner's state. */
export async function loadTopicCandidates(
  userId: string,
  point: GrammarPoint,
): Promise<TopicCandidate[]> {
  const isPhrases = point.kind === 'phrases';
  const loadRows = () =>
    db
      .select({
        id: vocabTarget.id,
        lemma: vocabTarget.lemma,
        displayForm: vocabTarget.displayForm,
        gloss: vocabTarget.gloss,
        variants: vocabTarget.variants,
        avoid: vocabTarget.avoid,
        exampleSentence: vocabTarget.exampleSentence,
        timesRead: userVocabTargetReads.timesRead,
      })
      .from(vocabTarget)
      .leftJoin(
        userVocabTargetReads,
        and(
          eq(userVocabTargetReads.targetId, vocabTarget.id),
          eq(userVocabTargetReads.userId, userId),
        ),
      )
      .where(
        and(
          eq(vocabTarget.language, point.language),
          eq(vocabTarget.umbrellaKey, point.key),
          isPhrases ? listedPhraseTargetFilter() : eq(vocabTarget.status, 'approved'),
        ),
      );
  type Row = Awaited<ReturnType<typeof loadRows>>[number];
  const toCandidate = ({ lemma: _lemma, timesRead, ...item }: Row, state: CoverageState) => ({
    ...item,
    timesRead: timesRead ?? 0,
    state,
  });

  if (isPhrases) {
    const [rows, stats] = await Promise.all([
      loadRows(),
      loadPhraseStats(userId, point.language, point.key),
    ]);
    return rows.map((r) => toCandidate(r, derivePhraseState(stats.get(r.id))));
  }
  const [rows, byWord] = await Promise.all([
    loadRows(),
    loadWordStats(userId, point.language, point.key),
  ]);
  return rows.map((r) => toCandidate(r, deriveWordCoverage(pickWordStat(r, byWord))));
}

/** Count one more reading of each item. */
export async function recordTopicReads(
  userId: string,
  targetIds: readonly string[],
): Promise<void> {
  if (targetIds.length === 0) return;
  await db
    .insert(userVocabTargetReads)
    .values(targetIds.map((targetId) => ({ userId, targetId, timesRead: 1 })))
    .onConflictDoUpdate({
      target: [userVocabTargetReads.userId, userVocabTargetReads.targetId],
      set: {
        // Qualified literal: a bare interpolated column would be ambiguous with `excluded`.
        timesRead: sql`user_vocab_target_reads.times_read + 1`,
        lastReadAt: sql`now()`,
      },
    });
}
