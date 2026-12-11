import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const targetQueue: unknown[][] = [];
const mockLoadStats = vi.fn();
const mockListedPhraseTargetFilter = vi.fn(() => ({ __mockToken: 'listed-phrase-target-filter' }));

function builder(queue: unknown[][]): unknown {
  const b: Record<string, unknown> = {
    from: () => b,
    where: () => b,
    orderBy: () => b,
    then: (f: (v: unknown[]) => unknown, r?: (e: unknown) => unknown) =>
      Promise.resolve(queue.shift() ?? []).then(f, r),
  };
  return b;
}

vi.mock('../db', () => ({ db: { select: () => builder(targetQueue) } }));
vi.mock('../lib/phrase-coverage', async (orig) => ({
  ...(await orig<typeof import('../lib/phrase-coverage')>()),
  loadPhraseStats: (...a: unknown[]) => mockLoadStats(...a),
}));

const POINTS = [
  {
    key: 'es-b1-phrases-restaurant-cafe',
    name: 'Restaurant',
    description: 'Ordering.',
    cefrLevel: 'B1',
    language: 'ES',
    kind: 'phrases',
    phrases: { skeletonSlug: 'restaurant-cafe', scenarioKeys: ['s1'] },
  },
  { key: 'es-b1-phrases-empty', name: 'Empty', description: '', cefrLevel: 'B1', language: 'ES', kind: 'phrases', phrases: { skeletonSlug: 'x' } },
  { key: 'es-a1-vocab-family', name: 'Family', description: '', cefrLevel: 'A1', language: 'ES', kind: 'vocab' },
];

vi.mock('@language-drill/db', () => ({
  vocabTarget: { language: 'l', umbrellaKey: 'u', pos: 'p', status: 's', id: 'id', displayForm: 'd' },
  exercises: {},
  userExerciseHistory: {},
  listedPhraseTargetFilter: () => mockListedPhraseTargetFilter(),
  ALL_CURRICULA: POINTS,
  getGrammarPoint: (k: string) => POINTS.find((p) => p.key === k),
  curriculumOrderOf: (k: string) => POINTS.findIndex((p) => p.key === k),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyJson = Record<string, any>;
const authEnv = { event: { requestContext: { authorizer: { jwt: { claims: { sub: 'user_123' } } } } } };

describe('phrases routes', () => {
  let app: Hono;
  beforeEach(async () => {
    vi.clearAllMocks();
    targetQueue.length = 0;
    const mod = await import('./phrases');
    app = new Hono();
    app.route('/', mod.default);
  });

  it('topic list: only topics with approved phrases, with per-phrase coverage', async () => {
    targetQueue.push([
      { id: 't1', umbrellaKey: 'es-b1-phrases-restaurant-cafe' },
      { id: 't2', umbrellaKey: 'es-b1-phrases-restaurant-cafe' },
      { id: 't3', umbrellaKey: 'es-b1-phrases-restaurant-cafe' },
    ]);
    mockLoadStats.mockResolvedValue(
      new Map([
        ['t1', { exercises: 1, attempts: 1, bestUsedScore: 0.9 }],
        ['t2', { exercises: 1, attempts: 1, bestUsedScore: null }],
      ]),
    );
    const res = await app.request('/phrases/topics?language=ES', undefined, authEnv);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AnyJson;
    expect(body.topics).toEqual([
      {
        key: 'es-b1-phrases-restaurant-cafe',
        name: 'Restaurant',
        cefrLevel: 'B1',
        skeletonSlug: 'restaurant-cafe',
        scenarioKeys: ['s1'],
        total: 3,
        available: 2,
        practiced: 2,
        strong: 1,
      },
    ]);
    // Listed = the shared approved + pos='phrase' predicate (generation uses it too).
    expect(mockListedPhraseTargetFilter).toHaveBeenCalledTimes(1);
  });

  it('topic detail: phrases with derived state', async () => {
    targetQueue.push([
      { id: 't1', displayForm: 'la cuenta', gloss: 'the bill', variants: [], avoid: ['el bill'], exampleSentence: 'La cuenta, por favor.' },
      { id: 't2', displayForm: 'una mesa', gloss: 'a table', variants: [], avoid: [], exampleSentence: 'x' },
    ]);
    mockLoadStats.mockResolvedValue(new Map([['t1', { exercises: 1, attempts: 1, bestUsedScore: 0.8 }]]));
    const res = await app.request('/phrases/topics/es-b1-phrases-restaurant-cafe', undefined, authEnv);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AnyJson;
    expect(body.key).toBe('es-b1-phrases-restaurant-cafe');
    expect(body.scenarioKeys).toEqual(['s1']);
    expect(body.phrases.map((p: AnyJson) => p.state)).toEqual(['practiced-strong', 'not-yet']);
    expect(mockListedPhraseTargetFilter).toHaveBeenCalledTimes(1);
  });

  it('404 for unknown and non-phrases keys', async () => {
    expect((await app.request('/phrases/topics/nope', undefined, authEnv)).status).toBe(404);
    expect((await app.request('/phrases/topics/es-a1-vocab-family', undefined, authEnv)).status).toBe(404);
  });
});
