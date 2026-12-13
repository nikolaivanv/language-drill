import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ---------------------------------------------------------------------------
// Tailored db mock for POST /read/generate.
//
// The route issues, in order:
//   - db.select().from(generatedReadingTexts).where().limit()   (cache lookup)
//   - db.update().set().where()                                 (hit_count bump, HIT only)
//   - db.select({count}).from(usageEvents).where()              (24h usage count, MISS only)
//   - db.insert(generatedReadingTexts).values().onConflictDoUpdate()   (MISS only)
//   - db.insert(usageEvents).values()                           (MISS only)
//
// We distinguish the two SELECT shapes by call order: the FIRST select is the
// cache lookup (resolves via .limit), the SECOND is the count (resolves via the
// awaited .where). `cacheRow` and `usageCount` configure the scenarios.
// ---------------------------------------------------------------------------

let cacheRow: Record<string, unknown> | undefined;
let usageCount = 0;

const mockLimit = vi.fn(() =>
  Promise.resolve(cacheRow ? [cacheRow] : []),
);

const mockWhere = vi.fn(() => {
  // First select() call = cache lookup (chains to .limit()).
  // Second select() call = count query (awaited directly).
  const p = Promise.resolve([{ count: usageCount }]) as Promise<unknown> & {
    limit: typeof mockLimit;
  };
  p.limit = mockLimit;
  return p;
});
const mockFrom = vi.fn(() => ({ where: mockWhere }));
const mockSelect = vi.fn((..._args: unknown[]) => ({ from: mockFrom }));

const mockUpdateWhere = vi.fn(() => Promise.resolve());
const mockSet = vi.fn(() => ({ where: mockUpdateWhere }));
const mockUpdate = vi.fn(() => ({ set: mockSet }));

const mockOnConflictDoNothing = vi.fn(() => Promise.resolve());
// `db.insert(...).values(...)` is awaited directly (usageEvents) AND chained
// into `.onConflictDoNothing()` (generatedReadingTexts). Expose both.
// The noCache path uses `.onConflictDoUpdate()` on the same chain.
const insertValuesCalls: Array<Record<string, unknown>> = [];
const mockValues = vi.fn((row: Record<string, unknown>) => {
  insertValuesCalls.push(row);
  const p = Promise.resolve() as Promise<void> & {
    onConflictDoNothing: typeof mockOnConflictDoNothing;
    onConflictDoUpdate: typeof mockOnConflictDoUpdate;
  };
  p.onConflictDoNothing = mockOnConflictDoNothing;
  p.onConflictDoUpdate = mockOnConflictDoUpdate;
  return p;
});
const mockInsert = vi.fn(() => ({ values: mockValues }));

vi.mock('../db', () => ({
  db: {
    select: (...args: unknown[]) => mockSelect(...args),
    insert: () => mockInsert(),
    update: () => mockUpdate(),
  },
}));

vi.mock('@language-drill/db', () => ({
  // Auth middleware inserts a user row; harmless with the insert mock above.
  users: { id: 'id' },
  generatedReadingTexts: {
    cacheKey: 'cache_key',
    title: 'title',
    text: 'text',
    cefr: 'cefr',
    difficultyScore: 'difficulty_score',
    hitCount: 'hit_count',
  },
  usageEvents: {
    userId: 'user_id',
    eventType: 'event_type',
    createdAt: 'created_at',
    metadata: 'metadata',
  },
  // Other tables imported by read.ts but unused on this route.
  readEntries: {},
  userVocabulary: {},
  vocabularyReviewState: {},
  getGrammarPoint: (key: string) => POINTS[key],
}));

// Curriculum stand-ins for the topic path.
const POINTS: Record<string, unknown> = {
  'es-b1-phrases-restaurant': {
    key: 'es-b1-phrases-restaurant', kind: 'phrases', language: 'ES', cefrLevel: 'B1',
    name: 'At a restaurant', description: 'Booking, ordering and paying.',
  },
  'es-b1-subjunctive': {
    key: 'es-b1-subjunctive', kind: 'grammar', language: 'ES', cefrLevel: 'B1',
    name: 'Subjunctive', description: '',
  },
};

// Loading and recording hit the database; ranking stays real.
const mockLoadTopicCandidates = vi.fn();
const mockRecordTopicReads = vi.fn();
vi.mock('../lib/topic-reading', async (importActual) => ({
  rankTopicCandidates: (await importActual<typeof import('../lib/topic-reading')>())
    .rankTopicCandidates,
  loadTopicCandidates: (...args: unknown[]) => mockLoadTopicCandidates(...args),
  recordTopicReads: (...args: unknown[]) => mockRecordTopicReads(...args),
}));

const mockGenerateReadingText = vi.fn();
const mockGenerateTopicReadingText = vi.fn();
vi.mock('@language-drill/ai', () => ({
  createClaudeClient: vi.fn(() => ({})),
  generateReadingText: (...args: unknown[]) => mockGenerateReadingText(...args),
  generateTopicReadingText: (...args: unknown[]) => mockGenerateTopicReadingText(...args),
}));

// Deterministic plan resolution; the cap logic is exercised via `usageCount`.
vi.mock('../usage/plan', () => ({
  getEffectivePlan: vi.fn(() => Promise.resolve('free')),
  isAdmin: vi.fn(() => false),
}));

// Global cost brake. `capacityVerdict` configures the scenario; beforeEach
// resets it to 'ok' so the existing tests reach the generate/return paths.
let capacityVerdict: 'ok' | 'killed' | 'capped' = 'ok';
const mockCheckGlobalCapacity = vi.fn(
  (_args: { plan: string; admin: boolean }) => Promise.resolve(capacityVerdict),
);
vi.mock('../usage/global-capacity', () => ({
  checkGlobalCapacity: (args: { plan: string; admin: boolean }) =>
    mockCheckGlobalCapacity(args),
}));

// For noCache tests: expose a chained `.onConflictDoUpdate` mock.
const mockOnConflictDoUpdate = vi.fn(() => Promise.resolve());
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyJson = Record<string, any>;

const authEnv = {
  event: {
    requestContext: {
      authorizer: { jwt: { claims: { sub: 'user_123' } } },
    },
  },
};

const validBody = {
  language: 'ES',
  cefr: 'B1',
  length: 'short',
  topic: 'A day at the market',
};

function buildRequest(app: Hono, body: unknown) {
  return app.request(
    '/read/generate',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    authEnv,
  );
}

describe('POST /read/generate', () => {
  let app: Hono;

  beforeEach(async () => {
    vi.clearAllMocks();
    cacheRow = undefined;
    usageCount = 0;
    capacityVerdict = 'ok';
    insertValuesCalls.length = 0;
    // ANTHROPIC_API_KEY is read at module scope from process.env; set it before
    // the dynamic import so the generate path is reachable.
    process.env.ANTHROPIC_API_KEY = 'test-key';
    vi.resetModules();
    const mod = await import('./read');
    app = new Hono();
    app.route('/', mod.default);
  });

  it('cache MISS → generates, 200, fromCache false, meters one text_generation event', async () => {
    cacheRow = undefined;
    usageCount = 0;
    mockGenerateReadingText.mockResolvedValue({
      title: 'Un día en el mercado',
      text: 'El mercado estaba lleno de gente.',
      difficultyScore: 0.08,
      regenerated: false,
      runsHard: false,
    });

    const res = await buildRequest(app, validBody);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AnyJson;
    expect(body).toMatchObject({
      title: 'Un día en el mercado',
      text: 'El mercado estaba lleno de gente.',
      cefr: 'B1',
      difficultyScore: 0.08,
      fromCache: false,
      runsHard: false,
    });

    expect(mockGenerateReadingText).toHaveBeenCalledTimes(1);
    expect(mockGenerateReadingText).toHaveBeenCalledWith(expect.anything(), {
      language: 'ES',
      cefr: 'B1',
      length: 'short',
      topic: 'A day at the market',
    });

    // A usageEvents insert with eventType text_generation occurred.
    const usageInsert = insertValuesCalls.find(
      (r) => r.eventType === 'text_generation',
    );
    expect(usageInsert).toBeDefined();
    expect(usageInsert).toMatchObject({
      userId: 'user_123',
      eventType: 'text_generation',
    });

    // The generated passage was persisted (idempotent on cacheKey).
    const passageInsert = insertValuesCalls.find((r) => 'cacheKey' in r);
    expect(passageInsert).toMatchObject({
      title: 'Un día en el mercado',
      difficultyScore: 0.08,
      prompt: 'A day at the market',
    });
    // Auth middleware still uses onConflictDoNothing for the user upsert;
    // the passage insert now uses onConflictDoUpdate (idempotent on cacheKey).
    expect(mockOnConflictDoNothing).toHaveBeenCalled();
    expect(mockOnConflictDoUpdate).toHaveBeenCalledTimes(1);
  });

  it('cache HIT → 200, fromCache true, no generation, no usage insert', async () => {
    cacheRow = {
      title: 'Cached title',
      text: 'Cached body text.',
      cefr: 'B1',
      difficultyScore: 0.2,
    };

    const res = await buildRequest(app, validBody);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AnyJson;
    expect(body).toEqual({
      title: 'Cached title',
      text: 'Cached body text.',
      cefr: 'B1',
      difficultyScore: 0.2,
      fromCache: true,
      // 0.2 > READING_TOO_HARD_THRESHOLD (0.15)
      runsHard: true,
    });

    expect(mockGenerateReadingText).not.toHaveBeenCalled();
    // hit_count bumped, nothing metered.
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    const usageInsert = insertValuesCalls.find(
      (r) => r.eventType === 'text_generation',
    );
    expect(usageInsert).toBeUndefined();
    // A cache HIT is free — the global brake must never be consulted.
    expect(mockCheckGlobalCapacity).not.toHaveBeenCalled();
  });

  it('global capacity denied on a miss → 503 GLOBAL_CAPACITY, no generation, no usage insert', async () => {
    cacheRow = undefined;
    usageCount = 0;
    // Below the per-user cap (free limit is 20) so the denial is attributable
    // to the global brake, not the per-user cap.
    capacityVerdict = 'killed';

    const res = await buildRequest(app, validBody);
    expect(res.status).toBe(503);
    const body = (await res.json()) as AnyJson;
    expect(body.code).toBe('GLOBAL_CAPACITY');

    // The brake ran before the per-user cap with the resolved plan + admin flag.
    expect(mockCheckGlobalCapacity).toHaveBeenCalledWith({
      plan: 'free',
      admin: false,
    });
    expect(mockGenerateReadingText).not.toHaveBeenCalled();
    const usageInsert = insertValuesCalls.find(
      (r) => r.eventType === 'text_generation',
    );
    expect(usageInsert).toBeUndefined();
  });

  it('daily limit reached on a miss → 429 RATE_LIMIT_EXCEEDED, no generation', async () => {
    cacheRow = undefined;
    // free plan limit for text_generation is 20.
    usageCount = 20;

    const res = await buildRequest(app, validBody);
    expect(res.status).toBe(429);
    const body = (await res.json()) as AnyJson;
    expect(body.code).toBe('RATE_LIMIT_EXCEEDED');

    expect(mockGenerateReadingText).not.toHaveBeenCalled();
    const usageInsert = insertValuesCalls.find(
      (r) => r.eventType === 'text_generation',
    );
    expect(usageInsert).toBeUndefined();
  });

  it('forces a fresh generation when noCache is true (ignores cache)', async () => {
    // Arrange: cache lookup would return a row, but noCache must skip it.
    cacheRow = {
      title: 'Cached title',
      text: 'Cached body text.',
      cefr: 'A2',
      difficultyScore: 0.05,
    };
    usageCount = 0;
    mockGenerateReadingText.mockResolvedValue({
      title: 'Fresh title',
      text: 'Brand new text.',
      difficultyScore: 0.07,
      regenerated: true,
      runsHard: false,
    });

    const res = await buildRequest(app, {
      language: 'TR',
      cefr: 'A2',
      length: 'short',
      topic: 'a cat',
      noCache: true,
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as AnyJson;
    // Must return fresh generation, not cached values.
    expect(body).toMatchObject({
      title: 'Fresh title',
      text: 'Brand new text.',
      fromCache: false,
      difficultyScore: 0.07,
    });

    // Generation ran despite the cache row being present.
    expect(mockGenerateReadingText).toHaveBeenCalledTimes(1);

    // A usageEvents insert with eventType text_generation occurred.
    const usageInsert = insertValuesCalls.find(
      (r) => r.eventType === 'text_generation',
    );
    expect(usageInsert).toBeDefined();
    expect(usageInsert).toMatchObject({
      userId: 'user_123',
      eventType: 'text_generation',
    });

    // The passage was upserted (onConflictDoUpdate called, not onConflictDoNothing only).
    expect(mockOnConflictDoUpdate).toHaveBeenCalledTimes(1);

    // Global-capacity check must run on the noCache path (it's a miss that generates).
    expect(mockCheckGlobalCapacity).toHaveBeenCalled();
  });

  it('over-long topic → 400 VALIDATION_ERROR, no db or AI calls', async () => {
    const res = await buildRequest(app, {
      ...validBody,
      topic: 'x'.repeat(201),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as AnyJson;
    expect(body.code).toBe('VALIDATION_ERROR');

    expect(mockGenerateReadingText).not.toHaveBeenCalled();
    // No cache lookup / count select for the generate route (auth middleware
    // does not select), and no inserts beyond the auth user upsert.
    expect(mockSelect).not.toHaveBeenCalled();
    expect(
      insertValuesCalls.find((r) => r.eventType === 'text_generation'),
    ).toBeUndefined();
  });
});

describe('POST /read/generate — vocabulary or phrase topic', () => {
  let app: Hono;
  const KEY = 'es-b1-phrases-restaurant';
  const topicBody = { language: 'ES', length: 'short', umbrellaKey: KEY };
  const uuid = (i: number) => `00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`;
  const candidates = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: uuid(i + 1),
      displayForm: `form ${i + 1}`,
      gloss: `gloss ${i + 1}`,
      variants: [`variant ${i + 1}`],
      avoid: [`avoid ${i + 1}`],
      exampleSentence: `example ${i + 1}`,
      state: 'untested',
      timesRead: 0,
    }));
  const usageRows = () => insertValuesCalls.filter((r) => r.eventType === 'text_generation');

  beforeEach(async () => {
    vi.clearAllMocks();
    cacheRow = undefined;
    usageCount = 0;
    capacityVerdict = 'ok';
    insertValuesCalls.length = 0;
    process.env.ANTHROPIC_API_KEY = 'test-key';
    mockLoadTopicCandidates.mockResolvedValue(candidates(24));
    mockRecordTopicReads.mockResolvedValue(undefined);
    mockGenerateTopicReadingText.mockResolvedValue({
      title: 'Una cena',
      text: 'Marta pidió la cuenta.',
      category: 'story',
      located: [{ id: uuid(2), ranges: [{ start: 6, end: 21 }] }],
      difficultyScore: 0.05,
      runsHard: false,
      attempts: 1,
    });
    vi.resetModules();
    const mod = await import('./read');
    app = new Hono();
    app.route('/', mod.default);
  });

  it('returns the text at the topic level with the items it contains', async () => {
    const res = await buildRequest(app, topicBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      title: 'Una cena',
      text: 'Marta pidió la cuenta.',
      cefr: 'B1',
      category: 'story',
      difficultyScore: 0.05,
      fromCache: false,
      runsHard: false,
      topic: {
        umbrellaKey: KEY,
        name: 'At a restaurant',
        kind: 'phrases',
        items: [
          {
            targetId: uuid(2),
            displayForm: 'form 2',
            gloss: 'gloss 2',
            variants: ['variant 2'],
            exampleSentence: 'example 2',
            ranges: [{ start: 6, end: 21 }],
          },
        ],
      },
    });
  });

  it('tells the writer how long the request has already taken', async () => {
    mockLoadTopicCandidates.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return candidates(24);
    });
    await buildRequest(app, topicBody);
    const [, , opts] = mockGenerateTopicReadingText.mock.calls[0];
    expect(opts.elapsedMs).toBeGreaterThanOrEqual(35);
  });

  it('offers the number of items the length calls for, and its aim', async () => {
    await buildRequest(app, topicBody);
    const [, input] = mockGenerateTopicReadingText.mock.calls[0];
    expect(input).toMatchObject({
      language: 'ES', cefr: 'B1', length: 'short', aim: 6,
      topicName: 'At a restaurant', topicDescription: 'Booking, ordering and paying.',
    });
    expect(input.items).toHaveLength(10);
    expect(Object.keys(input.items[0]).sort()).toEqual(['avoid', 'displayForm', 'gloss', 'id', 'variants']);
  });

  it('meters one generation, records only the items used, and leaves the shared cache alone', async () => {
    await buildRequest(app, topicBody);
    expect(usageRows()).toEqual([
      {
        userId: 'user_123',
        eventType: 'text_generation',
        metadata: { language: 'ES', cefr: 'B1', length: 'short', umbrellaKey: KEY },
      },
    ]);
    expect(mockRecordTopicReads).toHaveBeenCalledWith('user_123', [uuid(2)]);
    expect(mockLimit).not.toHaveBeenCalled(); // the cache lookup
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(insertValuesCalls.some((r) => 'cacheKey' in r)).toBe(false);
    expect(mockGenerateReadingText).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown topic', { ...topicBody, umbrellaKey: 'nope' }],
    ['a grammar point', { ...topicBody, umbrellaKey: 'es-b1-subjunctive' }],
    ["another language's topic", { ...topicBody, language: 'DE' }],
    ['a missing length', { language: 'ES', umbrellaKey: KEY }],
  ])('rejects %s with 400', async (_name, body) => {
    const res = await buildRequest(app, body);
    expect(res.status).toBe(400);
    expect(((await res.json()) as AnyJson).code).toBe('VALIDATION_ERROR');
    expect(mockGenerateTopicReadingText).not.toHaveBeenCalled();
  });

  it('answers 404 for a topic with no approved items', async () => {
    mockLoadTopicCandidates.mockResolvedValue([]);
    const res = await buildRequest(app, topicBody);
    expect(res.status).toBe(404);
    expect(((await res.json()) as AnyJson).code).toBe('NOT_FOUND');
    expect(mockGenerateTopicReadingText).not.toHaveBeenCalled();
  });

  it('respects the global brake and the daily limit', async () => {
    capacityVerdict = 'killed';
    expect((await buildRequest(app, topicBody)).status).toBe(503);
    capacityVerdict = 'ok';
    usageCount = 20;
    expect((await buildRequest(app, topicBody)).status).toBe(429);
    expect(mockGenerateTopicReadingText).not.toHaveBeenCalled();
  });

  it('answers 502 and charges nothing when no text could be written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGenerateTopicReadingText.mockRejectedValue(new Error('no items used'));
    const res = await buildRequest(app, topicBody);
    expect(res.status).toBe(502);
    expect(((await res.json()) as AnyJson).code).toBe('AI_UNAVAILABLE');
    expect(usageRows()).toHaveLength(0);
    expect(mockRecordTopicReads).not.toHaveBeenCalled();
  });

  it('still returns the text when recording the readings fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockRecordTopicReads.mockRejectedValue(new Error('db down'));
    expect((await buildRequest(app, topicBody)).status).toBe(200);
    expect(log).toHaveBeenCalled();
  });
});
