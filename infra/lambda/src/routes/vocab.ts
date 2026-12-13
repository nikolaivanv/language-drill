/**
 * Read-only vocab browse hub API. Surfaces curated ES A1 vocab_target rows as
 * topics -> words with derived per-word coverage state (see ../lib/vocab-coverage).
 * Coverage joins vocab_target -> exercises (on expectedWord) -> user_exercise_history.
 */

import { Hono } from 'hono';
import { and, asc, eq } from 'drizzle-orm';
import {
  vocabTarget,
  getGrammarPoint,
  curriculumOrderOf,
} from '@language-drill/db';
import type { LearningLanguage } from '@language-drill/shared';

import { db } from '../db';
import { authMiddleware } from '../middleware/auth';
import type { Bindings, Variables } from '../middleware/auth';
import {
  deriveWordCoverage,
  pickWordStat,
  summarizeCoverage,
  type CoverageState,
} from '../lib/vocab-coverage';
import { loadWordStats } from '../lib/vocab-word-stats';

const vocab = new Hono<{ Bindings: Bindings; Variables: Variables }>();
vocab.use('/vocab/*', authMiddleware);

vocab.get('/vocab/topics/:umbrellaKey', async (c) => {
  const umbrellaKey = c.req.param('umbrellaKey');
  const point = getGrammarPoint(umbrellaKey);
  if (!point || point.kind !== 'vocab') {
    return c.json({ error: 'Unknown vocab topic', code: 'NOT_FOUND' }, 404);
  }
  const userId = c.get('userId');

  const [targets, byWord] = await Promise.all([
    db
      .select({
        lemma: vocabTarget.lemma,
        displayForm: vocabTarget.displayForm,
        gloss: vocabTarget.gloss,
        exampleSentence: vocabTarget.exampleSentence,
        freqRank: vocabTarget.freqRank,
        tier: vocabTarget.tier,
      })
      .from(vocabTarget)
      .where(
        and(
          eq(vocabTarget.language, point.language),
          eq(vocabTarget.umbrellaKey, umbrellaKey),
          eq(vocabTarget.status, 'approved'),
        ),
      )
      .orderBy(asc(vocabTarget.freqRank)),
    loadWordStats(userId, point.language, umbrellaKey),
  ]);

  const words = targets.map((t) => ({
    ...t,
    state: deriveWordCoverage(pickWordStat(t, byWord)) satisfies CoverageState,
  }));

  return c.json({
    umbrellaKey,
    name: point.name,
    cefrLevel: point.cefrLevel,
    words,
  });
});

vocab.get('/vocab/topics', async (c) => {
  const language = (c.req.query('language') ?? 'ES') as LearningLanguage;
  const userId = c.get('userId');

  // Approved targets grouped by umbrella (one query), then per-topic coverage.
  const targets = await db
    .select({
      umbrellaKey: vocabTarget.umbrellaKey,
      lemma: vocabTarget.lemma,
      displayForm: vocabTarget.displayForm,
    })
    .from(vocabTarget)
    .where(and(eq(vocabTarget.language, language), eq(vocabTarget.status, 'approved')));

  const byUmbrella = new Map<string, Array<{ lemma: string; displayForm: string }>>();
  for (const t of targets) {
    const arr = byUmbrella.get(t.umbrellaKey) ?? [];
    arr.push({ lemma: t.lemma, displayForm: t.displayForm });
    byUmbrella.set(t.umbrellaKey, arr);
  }

  const topics = [];
  for (const [umbrellaKey, rows] of byUmbrella) {
    const point = getGrammarPoint(umbrellaKey);
    if (!point || point.kind !== 'vocab') continue;
    const byWord = await loadWordStats(userId, language, umbrellaKey);
    const states = rows.map((r) => deriveWordCoverage(pickWordStat(r, byWord)));
    const { total, available, practiced, strong } = summarizeCoverage(states);
    topics.push({
      umbrellaKey,
      name: point.name,
      cefrLevel: point.cefrLevel,
      order: curriculumOrderOf(umbrellaKey) ?? Number.MAX_SAFE_INTEGER,
      wordCount: total,
      available,
      practiced,
      strong,
      group: point.vocabGroup?.label ?? null,
    });
  }

  topics.sort((a, b) => a.order - b.order);
  return c.json({ topics: topics.map(({ order: _o, ...rest }) => rest) });
});

export default vocab;
