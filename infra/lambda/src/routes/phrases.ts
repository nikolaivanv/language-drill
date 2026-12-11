/**
 * Read-only Phrases hub API. Phrase topics are curriculum entries of kind
 * 'phrases'; their curated phrases are approved `vocab_target` rows
 * (pos='phrase') under the umbrella key. Per-phrase coverage is derived from
 * history (see ../lib/phrase-coverage). Mirrors routes/vocab.ts.
 */
import { Hono } from 'hono';
import { and, asc, eq } from 'drizzle-orm';
import {
  vocabTarget,
  getGrammarPoint,
  curriculumOrderOf,
  ALL_CURRICULA,
} from '@language-drill/db';
import type { LearningLanguage } from '@language-drill/shared';

import { db } from '../db';
import { authMiddleware } from '../middleware/auth';
import type { Bindings, Variables } from '../middleware/auth';
import { derivePhraseState, loadPhraseStats } from '../lib/phrase-coverage';
import { summarizeCoverage } from '../lib/vocab-coverage';

const phrases = new Hono<{ Bindings: Bindings; Variables: Variables }>();
phrases.use('/phrases/*', authMiddleware);

const phraseWhere = (language: string, umbrellaKey: string) =>
  and(
    eq(vocabTarget.language, language),
    eq(vocabTarget.umbrellaKey, umbrellaKey),
    eq(vocabTarget.pos, 'phrase'),
    eq(vocabTarget.status, 'approved'),
  );

phrases.get('/phrases/topics/:umbrellaKey', async (c) => {
  const umbrellaKey = c.req.param('umbrellaKey');
  const point = getGrammarPoint(umbrellaKey);
  if (!point || point.kind !== 'phrases') {
    return c.json({ error: 'Unknown phrases topic', code: 'NOT_FOUND' }, 404);
  }
  const userId = c.get('userId');

  const [targets, stats] = await Promise.all([
    db
      .select({
        id: vocabTarget.id,
        displayForm: vocabTarget.displayForm,
        gloss: vocabTarget.gloss,
        variants: vocabTarget.variants,
        avoid: vocabTarget.avoid,
        exampleSentence: vocabTarget.exampleSentence,
      })
      .from(vocabTarget)
      .where(phraseWhere(point.language, umbrellaKey))
      .orderBy(asc(vocabTarget.displayForm)),
    loadPhraseStats(userId, point.language, umbrellaKey),
  ]);

  return c.json({
    key: umbrellaKey,
    name: point.name,
    description: point.description,
    cefrLevel: point.cefrLevel,
    scenarioKeys: point.phrases?.scenarioKeys ?? [],
    phrases: targets.map((t) => ({ ...t, state: derivePhraseState(stats.get(t.id)) })),
  });
});

phrases.get('/phrases/topics', async (c) => {
  const language = (c.req.query('language') ?? 'ES') as LearningLanguage;
  const userId = c.get('userId');

  const targets = await db
    .select({ id: vocabTarget.id, umbrellaKey: vocabTarget.umbrellaKey })
    .from(vocabTarget)
    .where(
      and(
        eq(vocabTarget.language, language),
        eq(vocabTarget.pos, 'phrase'),
        eq(vocabTarget.status, 'approved'),
      ),
    );

  const byUmbrella = new Map<string, string[]>();
  for (const t of targets) {
    const arr = byUmbrella.get(t.umbrellaKey) ?? [];
    arr.push(t.id);
    byUmbrella.set(t.umbrellaKey, arr);
  }

  const topics = [];
  for (const point of ALL_CURRICULA) {
    if (point.kind !== 'phrases' || point.language !== language) continue;
    const ids = byUmbrella.get(point.key);
    if (!ids || ids.length === 0) continue;
    const stats = await loadPhraseStats(userId, language, point.key);
    const { total, available, practiced, strong } = summarizeCoverage(
      ids.map((id) => derivePhraseState(stats.get(id))),
    );
    topics.push({
      key: point.key,
      name: point.name,
      cefrLevel: point.cefrLevel,
      skeletonSlug: point.phrases?.skeletonSlug ?? null,
      scenarioKeys: point.phrases?.scenarioKeys ?? [],
      total,
      available,
      practiced,
      strong,
      order: curriculumOrderOf(point.key) ?? Number.MAX_SAFE_INTEGER,
    });
  }

  topics.sort((a, b) => a.order - b.order);
  return c.json({ topics: topics.map(({ order: _o, ...rest }) => rest) });
});

export default phrases;
