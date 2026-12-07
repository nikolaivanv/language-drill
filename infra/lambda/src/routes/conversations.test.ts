import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import type { ConversationScenario } from '@language-drill/shared';
import { getConversationScenario, pickVariant } from '@language-drill/shared/conversation-scenarios';
import type { ConversationTurn } from '@language-drill/db';

// ---------------------------------------------------------------------------
// DB mock: every query chain is a thenable proxy. Any builder method returns the
// same chain; awaiting it resolves to the next queued result for that kind of
// statement (select / insert / update), so the tests only queue results in the
// order the route issues the statements. Inserts and updates are recorded.
// ---------------------------------------------------------------------------

type Call = { method: string; args: unknown[] };
type Recorded = { table: unknown; calls: Call[] };

const selectQueue: unknown[][] = [];
const selects: Recorded[] = [];
const inserts: Recorded[] = [];
const updates: Recorded[] = [];
/** Rows each `update(...).returning()` resolves to, in order; default: one row updated. */
const updateQueue: unknown[][] = [];
let insertError: unknown = null;

function chain(record: Recorded, resolve: () => unknown) {
  const proxy: unknown = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'then') {
          return (onF: (v: unknown) => unknown, onR: (e: unknown) => unknown) =>
            Promise.resolve().then(resolve).then(onF, onR);
        }
        return (...args: unknown[]) => {
          record.calls.push({ method: String(prop), args });
          return proxy;
        };
      },
    },
  );
  return proxy;
}

function valuesOf(r: Recorded): unknown {
  return r.calls.find((c) => c.method === 'values')?.args[0];
}

function setOf(r: Recorded): Record<string, unknown> {
  return r.calls.find((c) => c.method === 'set')?.args[0] as Record<string, unknown>;
}

const dbMock = {
  select: (...args: unknown[]) => {
    const rec: Recorded = { table: null, calls: [{ method: 'select', args }] };
    selects.push(rec);
    return chain(rec, () => selectQueue.shift() ?? []);
  },
  selectDistinctOn: (...args: unknown[]) => {
    const rec: Recorded = { table: null, calls: [{ method: 'selectDistinctOn', args }] };
    selects.push(rec);
    return chain(rec, () => selectQueue.shift() ?? []);
  },
  insert: (table: unknown) => {
    const rec: Recorded = { table, calls: [] };
    // authMiddleware's ensureUserRow upsert is not part of any route's behaviour.
    if (table !== TABLES.users) inserts.push(rec);
    return chain(rec, () => {
      if (insertError && table === TABLES.conversationTurns) throw insertError;
      const v = valuesOf(rec);
      const rows = (Array.isArray(v) ? v : [v]) as Array<Record<string, unknown>>;
      if (table === TABLES.conversationSessions) {
        return rows.map((r) => ({
          id: SESSION_ID,
          status: 'active',
          hintsUsed: 0,
          debrief: null,
          pendingHints: null,
          startedAt: new Date('2026-12-07T10:00:00Z'),
          endedAt: null,
          ...r,
        }));
      }
      return rows;
    });
  },
  update: (table: unknown) => {
    const rec: Recorded = { table, calls: [] };
    updates.push(rec);
    return chain(rec, () => updateQueue.shift() ?? [{ id: SESSION_ID }]);
  },
  transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(dbMock),
};

vi.mock('../db', () => ({ db: dbMock }));

const TABLES = vi.hoisted(() => ({
  users: { __table: 'users', id: 'id' },
  conversationSessions: {
    __table: 'conversation_sessions',
    id: 'id', userId: 'user_id', language: 'language', scenarioKey: 'scenario_key',
    variantId: 'variant_id', status: 'status', goalsState: 'goals_state', endedAt: 'ended_at',
    startedAt: 'started_at', hintsUsed: 'hints_used', pendingHints: 'pending_hints',
  },
  conversationTurns: { __table: 'conversation_turns', sessionId: 'session_id', idx: 'idx' },
  usageEvents: { __table: 'usage_events', userId: 'user_id', eventType: 'event_type', createdAt: 'created_at' },
}));

const { mockHeadObjectExists, mockSynthesize, mockPresign } = vi.hoisted(() => ({
  mockHeadObjectExists: vi.fn(async (_key: string) => false),
  mockSynthesize: vi.fn(async (_args: unknown) => {}),
  mockPresign: vi.fn(async (key: string) => `https://cdn.test/${key}`),
}));
vi.mock('../lib/reading-audio-synth', () => ({
  headObjectExists: (key: string) => mockHeadObjectExists(key),
  synthesizeReadingAudio: (args: unknown) => mockSynthesize(args),
}));
vi.mock('../lib/audio-url', () => ({
  presignAudioUrl: (key: string) => mockPresign(key),
}));

vi.mock('@language-drill/db', async () => {
  // Real curriculum + pure audio helpers; the tables are the stubs above.
  const actual = await vi.importActual<typeof import('@language-drill/db')>('@language-drill/db');
  return { ...actual, ...TABLES };
});

const mockGenerateInterlocutorReply = vi.fn();
const mockGenerateHintLadder = vi.fn();
const mockGenerateDebriefAnalysis = vi.fn();
const mockCreateClient = vi.fn((_key: string, _opts: unknown) => ({}));
const mockWithLlmTrace = vi.fn((_meta: unknown, fn: () => unknown) => fn());
vi.mock('@language-drill/ai', () => ({
  createObservedClaudeClient: (key: string, opts: unknown) => mockCreateClient(key, opts),
  generateInterlocutorReply: (...a: unknown[]) => mockGenerateInterlocutorReply(...a),
  generateHintLadder: (...a: unknown[]) => mockGenerateHintLadder(...a),
  generateDebriefAnalysis: (...a: unknown[]) => mockGenerateDebriefAnalysis(...a),
  withLlmTrace: (meta: unknown, fn: () => unknown) => mockWithLlmTrace(meta, fn),
  CONVERSATION_INTERLOCUTOR_PROMPT_VERSION: 'conversation-interlocutor@test',
  CONVERSATION_HINTS_PROMPT_VERSION: 'conversation-hints@test',
  CONVERSATION_DEBRIEF_PROMPT_VERSION: 'conversation-debrief@test',
}));

vi.mock('../usage/plan', () => ({
  getEffectivePlan: vi.fn(() => Promise.resolve('free')),
  isAdmin: vi.fn(() => false),
}));

let capacityVerdict: 'ok' | 'killed' | 'capped' = 'ok';
const mockCheckGlobalCapacity = vi.fn(() => Promise.resolve(capacityVerdict));
vi.mock('../usage/global-capacity', () => ({
  checkGlobalCapacity: () => mockCheckGlobalCapacity(),
}));

// ---------------------------------------------------------------------------

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const authEnv = { event: { requestContext: { authorizer: { jwt: { claims: { sub: 'user_123' } } } } } };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyJson = Record<string, any>;

const PHARMACY = getConversationScenario('es-b1-pharmacy') as ConversationScenario; // opener: interlocutor
const LANDLORD = getConversationScenario('es-b2-landlord-repair') as ConversationScenario; // opener: learner, 12 turns

function goalsStateFor(s: ConversationScenario, done: Record<string, number> = {}) {
  return Object.fromEntries(
    s.goals.map((g) => [g.id, g.id in done ? { done: true, turnIdx: done[g.id] } : { done: false, turnIdx: null }]),
  );
}

function sessionRow(s: ConversationScenario, over: Record<string, unknown> = {}) {
  return {
    id: SESSION_ID,
    userId: 'user_123',
    language: 'ES',
    scenarioKey: s.key,
    scenarioVersion: s.version,
    variantId: s.variants[0].id,
    status: 'active',
    goalsState: goalsStateFor(s),
    hintsUsed: 0,
    debrief: null,
    pendingHints: null,
    startedAt: new Date('2026-12-07T10:00:00Z'),
    endedAt: null,
    ...over,
  };
}

/** Alternating turns, starting with `first`. */
function turnRows(count: number, first: 'learner' | 'interlocutor' = 'learner') {
  const other = first === 'learner' ? 'interlocutor' : 'learner';
  return Array.from({ length: count }, (_, i) => ({
    id: `t-${i}`,
    sessionId: SESSION_ID,
    idx: i,
    role: i % 2 === 0 ? first : other,
    text: `turn ${i}`,
    inputMode: null,
    hints: null,
    meta: null,
    createdAt: new Date(),
  }));
}

function reply(over: Partial<{ reply: string; goalsCompleted: string[]; clarification: boolean; shouldEnd: boolean }> = {}) {
  return {
    result: { reply: 'Hola, ¿qué le pasa?', goalsCompleted: [], clarification: false, shouldEnd: false, ...over },
    tokenUsage: { inputTokens: 1, cacheCreationInputTokens: 0, cacheReadInputTokens: 0, outputTokens: 1 },
  };
}

function expectNoHiddenFacts(text: string, s: ConversationScenario) {
  for (const v of s.variants) {
    for (const fact of v.interlocutorFacts) expect(text).not.toContain(fact);
  }
  for (const g of s.goals) expect(text).not.toContain(g.doneWhenEn);
  expect(text).not.toContain('doneWhenEn');
  expect(text).not.toContain('interlocutorFacts');
}

/** Every SQL fragment string inside a drizzle expression (walks queryChunks). */
function sqlText(node: unknown, seen = new Set<unknown>()): string {
  if (node === null || typeof node !== 'object' || seen.has(node)) return typeof node === 'string' ? node : '';
  seen.add(node);
  const n = node as { value?: unknown; queryChunks?: unknown[] };
  let out = '';
  if (Array.isArray(n.value)) out += n.value.filter((v) => typeof v === 'string').join(' ');
  if (Array.isArray(n.queryChunks)) for (const c of n.queryChunks) out += ' ' + sqlText(c, seen);
  return out;
}

function req(app: Hono, method: string, path: string, body?: unknown) {
  return app.request(
    path,
    { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) },
    authEnv,
  );
}

const turnInserts = () => inserts.filter((r) => r.table === TABLES.conversationTurns);
const usageInserts = () => inserts.filter((r) => r.table === TABLES.usageEvents);
const sessionInserts = () => inserts.filter((r) => r.table === TABLES.conversationSessions);

let app: Hono;

beforeEach(async () => {
  vi.clearAllMocks();
  selectQueue.length = 0;
  selects.length = 0;
  inserts.length = 0;
  updates.length = 0;
  updateQueue.length = 0;
  insertError = null;
  mockHeadObjectExists.mockImplementation(async () => false);
  capacityVerdict = 'ok';
  process.env.ANTHROPIC_API_KEY = 'test-key';
  vi.resetModules();
  const mod = await import('./conversations');
  app = new Hono();
  app.route('/', mod.default);
});

// ---------------------------------------------------------------------------
// Pure mappers
// ---------------------------------------------------------------------------

describe('conversation-view', () => {
  it('toSessionView exposes the card, the variant facts and the turns', async () => {
    const { toSessionView } = await import('../lib/conversation-view');
    const view = toSessionView(sessionRow(PHARMACY), turnRows(3, 'interlocutor'), PHARMACY);
    expect(view.id).toBe(SESSION_ID);
    expect(view.scenario.key).toBe(PHARMACY.key);
    expect(view.scenario.goals).toEqual(PHARMACY.goals.map((g) => ({ id: g.id, descriptionEn: g.descriptionEn })));
    expect(view.learnerFactsEn).toEqual(PHARMACY.variants[0].learnerFactsEn);
    expect(view.turns).toEqual([
      { idx: 0, role: 'interlocutor', text: 'turn 0' },
      { idx: 1, role: 'learner', text: 'turn 1' },
      { idx: 2, role: 'interlocutor', text: 'turn 2' },
    ]);
    expect(view.learnerTurnsLeft).toBe(PHARMACY.maxLearnerTurns - 1);
    expect(view.debrief).toBeNull();
  });

  it('mergeGoalsCompleted keeps a done goal with its first turnIdx and ignores unknown ids', async () => {
    const { mergeGoalsCompleted } = await import('../lib/conversation-view');
    const start = goalsStateFor(PHARMACY, { remedy: 3 });
    const next = mergeGoalsCompleted(start, ['remedy', 'dosage', 'bogus'], 7);
    expect(next.remedy).toEqual({ done: true, turnIdx: 3 });
    expect(next.dosage).toEqual({ done: true, turnIdx: 7 });
    expect(next.bogus).toBeUndefined();
    expect(start.dosage).toEqual({ done: false, turnIdx: null }); // input not mutated
  });
});

// ---------------------------------------------------------------------------
// GET /conversations/scenarios
// ---------------------------------------------------------------------------

describe('GET /conversations/scenarios', () => {
  it('scenarios list returns ES scenarios with lastResult from the latest completed session', async () => {
    const endedAt = new Date('2026-12-06T09:00:00Z');
    selectQueue.push([
      {
        scenarioKey: PHARMACY.key,
        goalsState: goalsStateFor(PHARMACY, { remedy: 1, dosage: 3 }),
        endedAt,
      },
    ]);
    const res = await req(app, 'GET', '/conversations/scenarios?language=ES');
    expect(res.status).toBe(200);
    const body = (await res.json()) as AnyJson;
    expect(body.scenarios.length).toBeGreaterThan(0);
    for (const s of body.scenarios) {
      expect(Object.keys(s).sort()).toEqual(['cefr', 'goalCount', 'key', 'lastResult', 'settingEn', 'title']);
    }
    const pharmacy = body.scenarios.find((s: AnyJson) => s.key === PHARMACY.key);
    expect(pharmacy).toMatchObject({
      title: PHARMACY.title,
      cefr: PHARMACY.cefr,
      goalCount: PHARMACY.goals.length,
      lastResult: { goalsDone: 2, goalCount: PHARMACY.goals.length, endedAt: endedAt.toISOString() },
    });
    const other = body.scenarios.find((s: AnyJson) => s.key === LANDLORD.key);
    expect(other.lastResult).toBeNull();
  });

  it('scenarios list lastResult query ignores sessions with a null ended_at', async () => {
    await req(app, 'GET', '/conversations/scenarios?language=ES');
    const where = selects[0].calls.find((c) => c.method === 'where');
    expect(sqlText(where?.args[0]).toLowerCase()).toContain('is not null');
  });

  it('scenarios list for TR returns []', async () => {
    const res = await req(app, 'GET', '/conversations/scenarios?language=TR');
    expect(res.status).toBe(200);
    expect((await res.json()) as AnyJson).toEqual({ scenarios: [] });
  });

  it('missing or unknown language → 400 VALIDATION_ERROR', async () => {
    const res = await req(app, 'GET', '/conversations/scenarios?language=XX');
    expect(res.status).toBe(400);
    expect(((await res.json()) as AnyJson).code).toBe('VALIDATION_ERROR');
  });
});

// ---------------------------------------------------------------------------
// POST /conversations
// ---------------------------------------------------------------------------

describe('POST /conversations', () => {
  it('start meters one conversation event, picks a variant via pickVariant from recent sessions, stores the opener when opener=interlocutor', async () => {
    const recent = [PHARMACY.variants[0].id];
    selectQueue.push([{ count: 0 }]); // daily usage
    selectQueue.push(recent.map((variantId) => ({ variantId }))); // recent sessions
    mockGenerateInterlocutorReply.mockResolvedValue(reply({ reply: 'Buenos días, ¿en qué puedo ayudarle?' }));

    const res = await req(app, 'POST', '/conversations', { scenarioKey: PHARMACY.key });
    expect(res.status).toBe(201);
    const body = (await res.json()) as AnyJson;

    const expectedVariant = pickVariant(PHARMACY.variants.map((v) => v.id), recent);
    expect(expectedVariant).not.toBe(PHARMACY.variants[0].id);
    const sessionValues = valuesOf(sessionInserts()[0]) as AnyJson;
    expect(sessionValues).toMatchObject({
      userId: 'user_123',
      language: 'ES',
      scenarioKey: PHARMACY.key,
      scenarioVersion: PHARMACY.version,
      variantId: expectedVariant,
      goalsState: goalsStateFor(PHARMACY),
    });

    // Opener: called with an empty transcript and stored as interlocutor turn 0.
    expect(mockGenerateInterlocutorReply).toHaveBeenCalledTimes(1);
    expect(mockGenerateInterlocutorReply.mock.calls[0][1]).toMatchObject({
      variantId: expectedVariant,
      transcript: [],
      goalsDone: [],
      learnerTurnsLeft: PHARMACY.maxLearnerTurns,
    });
    expect(mockWithLlmTrace.mock.calls[0][0]).toMatchObject({
      feature: 'conversation-interlocutor',
      promptVersion: 'conversation-interlocutor@test',
      userId: 'user_123',
    });
    const opener = valuesOf(turnInserts()[0]) as AnyJson[];
    expect(opener).toEqual([
      expect.objectContaining({ sessionId: SESSION_ID, idx: 0, role: 'interlocutor', text: 'Buenos días, ¿en qué puedo ayudarle?' }),
    ]);

    const usage = usageInserts();
    expect(usage).toHaveLength(1);
    expect(valuesOf(usage[0])).toMatchObject({ userId: 'user_123', eventType: 'conversation' });

    expect(body.turns).toEqual([{ idx: 0, role: 'interlocutor', text: 'Buenos días, ¿en qué puedo ayudarle?' }]);
    expect(body.learnerFactsEn).toEqual(PHARMACY.variants.find((v) => v.id === expectedVariant)!.learnerFactsEn);
    expect(body.status).toBe('active');
  });

  it('start response never contains hidden facts', async () => {
    selectQueue.push([{ count: 0 }], []);
    mockGenerateInterlocutorReply.mockResolvedValue(reply());
    const res = await req(app, 'POST', '/conversations', { scenarioKey: PHARMACY.key });
    expect(res.status).toBe(201);
    expectNoHiddenFacts(JSON.stringify(await res.json()), PHARMACY);
  });

  it('start with opener=learner stores no turns and makes no Claude call', async () => {
    selectQueue.push([{ count: 0 }], []);
    const res = await req(app, 'POST', '/conversations', { scenarioKey: LANDLORD.key });
    expect(res.status).toBe(201);
    expect(mockGenerateInterlocutorReply).not.toHaveBeenCalled();
    expect(turnInserts()).toHaveLength(0);
    expect(usageInserts()).toHaveLength(1);
    const body = (await res.json()) as AnyJson;
    expect(body.turns).toEqual([]);
    expect(body.learnerTurnsLeft).toBe(LANDLORD.maxLearnerTurns);
  });

  it('start over the daily cap → 429, no session row', async () => {
    selectQueue.push([{ count: 5 }]);
    const res = await req(app, 'POST', '/conversations', { scenarioKey: PHARMACY.key });
    expect(res.status).toBe(429);
    expect(((await res.json()) as AnyJson).code).toBe('RATE_LIMIT_EXCEEDED');
    expect(sessionInserts()).toHaveLength(0);
    expect(usageInserts()).toHaveLength(0);
    expect(mockGenerateInterlocutorReply).not.toHaveBeenCalled();
  });

  it('unknown scenario → 404 SCENARIO_NOT_FOUND', async () => {
    const res = await req(app, 'POST', '/conversations', { scenarioKey: 'nope' });
    expect(res.status).toBe(404);
    expect(((await res.json()) as AnyJson).code).toBe('SCENARIO_NOT_FOUND');
  });

  it('global capacity → 503 GLOBAL_CAPACITY, no session row', async () => {
    capacityVerdict = 'capped';
    const res = await req(app, 'POST', '/conversations', { scenarioKey: PHARMACY.key });
    expect(res.status).toBe(503);
    expect(((await res.json()) as AnyJson).code).toBe('GLOBAL_CAPACITY');
    expect(sessionInserts()).toHaveLength(0);
  });

  it('missing ANTHROPIC_API_KEY → 502 AI_UNAVAILABLE, no session row', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    selectQueue.push([{ count: 0 }]);
    const res = await req(app, 'POST', '/conversations', { scenarioKey: PHARMACY.key });
    expect(res.status).toBe(502);
    expect(((await res.json()) as AnyJson).code).toBe('AI_UNAVAILABLE');
    expect(sessionInserts()).toHaveLength(0);
  });

  it('opener Claude failure → 502 AI_UNAVAILABLE, nothing stored or metered', async () => {
    selectQueue.push([{ count: 0 }], []);
    mockGenerateInterlocutorReply.mockRejectedValue(new Error('boom'));
    const res = await req(app, 'POST', '/conversations', { scenarioKey: PHARMACY.key });
    expect(res.status).toBe(502);
    expect(inserts).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// GET /conversations/:id
// ---------------------------------------------------------------------------

describe('GET /conversations/:id', () => {
  it('session view never contains hidden facts', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(2, 'interlocutor'));
    const res = await req(app, 'GET', `/conversations/${SESSION_ID}`);
    expect(res.status).toBe(200);
    const text = JSON.stringify(await res.json());
    for (const v of PHARMACY.variants) {
      for (const fact of v.interlocutorFacts) expect(text).not.toContain(fact);
    }
    for (const g of PHARMACY.goals) expect(text).not.toContain(g.doneWhenEn);
    expect(text).not.toContain('doneWhenEn');
    expect(text).not.toContain('interlocutorFacts');
  });

  it('non-uuid, unknown and foreign ids all → 404 SESSION_NOT_FOUND', async () => {
    const bad = await req(app, 'GET', '/conversations/not-a-uuid');
    expect(bad.status).toBe(404);
    expect(((await bad.json()) as AnyJson).code).toBe('SESSION_NOT_FOUND');
    expect(selects).toHaveLength(0);

    selectQueue.push([]); // unknown or another user's: the owned lookup finds nothing
    const missing = await req(app, 'GET', `/conversations/${SESSION_ID}`);
    expect(missing.status).toBe(404);
    expect(((await missing.json()) as AnyJson).code).toBe('SESSION_NOT_FOUND');
  });
});

// ---------------------------------------------------------------------------
// POST /conversations/:id/turns
// ---------------------------------------------------------------------------

describe('POST /conversations/:id/turns', () => {
  it('turn rejects empty and >500-char text → 400 INVALID_TURN', async () => {
    for (const text of ['   ', 'a'.repeat(501)]) {
      selectQueue.push([sessionRow(PHARMACY)]);
      const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text });
      expect(res.status).toBe(400);
      expect(((await res.json()) as AnyJson).code).toBe('INVALID_TURN');
    }
    expect(mockGenerateInterlocutorReply).not.toHaveBeenCalled();
    expect(inserts).toHaveLength(0);
  });

  it('turn on a completed session → 409 SESSION_CLOSED', async () => {
    selectQueue.push([sessionRow(PHARMACY, { status: 'completed' })]);
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hola' });
    expect(res.status).toBe(409);
    expect(((await res.json()) as AnyJson).code).toBe('SESSION_CLOSED');
    expect(mockGenerateInterlocutorReply).not.toHaveBeenCalled();
  });

  it('turn on an unknown session → 404 SESSION_NOT_FOUND', async () => {
    selectQueue.push([]);
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hola' });
    expect(res.status).toBe(404);
    expect(((await res.json()) as AnyJson).code).toBe('SESSION_NOT_FOUND');
  });

  it('turn stores learner + interlocutor rows in ONE insert, with idx n and n+1', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'));
    mockGenerateInterlocutorReply.mockResolvedValue(reply({ reply: '¿Desde cuándo?', goalsCompleted: ['remedy'] }));
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: '  Me duele la garganta.  ' });
    expect(res.status).toBe(200);

    // The interlocutor saw the new learner turn at the end of the transcript.
    const args = mockGenerateInterlocutorReply.mock.calls[0][1] as AnyJson;
    expect(args.transcript).toEqual([
      { idx: 0, role: 'interlocutor', text: 'turn 0' },
      { idx: 1, role: 'learner', text: 'Me duele la garganta.' },
    ]);
    expect(args.learnerTurnsLeft).toBe(PHARMACY.maxLearnerTurns - 1);

    expect(turnInserts()).toHaveLength(1);
    const rows = valuesOf(turnInserts()[0]) as AnyJson[];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ sessionId: SESSION_ID, idx: 1, role: 'learner', text: 'Me duele la garganta.', inputMode: 'text' });
    expect(rows[1]).toMatchObject({
      sessionId: SESSION_ID,
      idx: 2,
      role: 'interlocutor',
      text: '¿Desde cuándo?',
      meta: { clarification: false, goalsCompleted: ['remedy'] },
    });

    const body = (await res.json()) as AnyJson;
    expect(body.turns).toEqual([
      { idx: 1, role: 'learner', text: 'Me duele la garganta.' },
      { idx: 2, role: 'interlocutor', text: '¿Desde cuándo?' },
    ]);
    expect(body.goalsState.remedy).toEqual({ done: true, turnIdx: 2 });
    expect(body.shouldEnd).toBe(false);
    expect(body.learnerTurnsLeft).toBe(PHARMACY.maxLearnerTurns - 1);
    expect(setOf(updates[0]).goalsState).toEqual(body.goalsState);
    expect(mockCheckGlobalCapacity).toHaveBeenCalledTimes(1);
    expect(usageInserts()).toHaveLength(0); // turns are not metered
  });

  it('concurrent turn insert conflict → 409 TURN_CONFLICT', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'));
    mockGenerateInterlocutorReply.mockResolvedValue(reply());
    insertError = new Error('insert failed', {
      cause: Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' }),
    });
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hola' });
    expect(res.status).toBe(409);
    expect(((await res.json()) as AnyJson).code).toBe('TURN_CONFLICT');
    expect(updates).toHaveLength(0);
  });

  it('goals are monotonic', async () => {
    selectQueue.push(
      [sessionRow(PHARMACY, { goalsState: goalsStateFor(PHARMACY, { remedy: 2 }) })],
      turnRows(3, 'interlocutor'),
    );
    // The later reply omits `remedy` (already done) and completes a new goal.
    mockGenerateInterlocutorReply.mockResolvedValue(reply({ goalsCompleted: ['dosage'] }));
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: '¿Cuántas al día?' });
    const body = (await res.json()) as AnyJson;
    expect(body.goalsState.remedy).toEqual({ done: true, turnIdx: 2 });
    expect(body.goalsState.dosage).toEqual({ done: true, turnIdx: 4 });
    expect((mockGenerateInterlocutorReply.mock.calls[0][1] as AnyJson).goalsDone).toEqual(['remedy']);

    // Re-reporting an already-done goal does not move its turnIdx.
    selectQueue.push([sessionRow(PHARMACY, { goalsState: body.goalsState })], turnRows(5, 'interlocutor'));
    mockGenerateInterlocutorReply.mockResolvedValue(reply({ goalsCompleted: ['remedy'] }));
    const res2 = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Gracias.' });
    const body2 = (await res2.json()) as AnyJson;
    expect(body2.goalsState.remedy).toEqual({ done: true, turnIdx: 2 });
    expect(body2.goalsState.dosage).toEqual({ done: true, turnIdx: 4 });
  });

  it('turn cap forces shouldEnd', async () => {
    expect(LANDLORD.maxLearnerTurns).toBe(12);
    // 11 learner + 11 interlocutor turns so far: this is the 12th learner turn.
    selectQueue.push([sessionRow(LANDLORD)], turnRows(22, 'learner'));
    mockGenerateInterlocutorReply.mockResolvedValue(reply({ shouldEnd: false }));
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hasta luego.' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as AnyJson;
    expect(body.shouldEnd).toBe(true);
    expect(body.learnerTurnsLeft).toBe(0);
    expect((mockGenerateInterlocutorReply.mock.calls[0][1] as AnyJson).learnerTurnsLeft).toBe(0);

    // A 13th learner turn is refused before any Claude call.
    mockGenerateInterlocutorReply.mockClear();
    selectQueue.push([sessionRow(LANDLORD)], turnRows(24, 'learner'));
    const res2 = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Otra cosa.' });
    expect(res2.status).toBe(409);
    expect(((await res2.json()) as AnyJson).code).toBe('TURN_LIMIT');
    expect(mockGenerateInterlocutorReply).not.toHaveBeenCalled();
  });

  it("turn copies pending_hints into the learner turn's hints with the reported level, clears pending_hints, increments hints_used", async () => {
    const ladder = {
      intents: [{ en: 'Say what hurts', vocab: [{ term: 'garganta', glossEn: 'throat' }], frame: 'Me duele ___', model: 'Me duele la garganta.' }],
    };
    selectQueue.push(
      [sessionRow(PHARMACY, { hintsUsed: 2, pendingHints: { turnIdx: 1, ladder } })],
      turnRows(1, 'interlocutor'),
    );
    mockGenerateInterlocutorReply.mockResolvedValue(reply());
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, {
      text: 'Me duele la garganta.',
      hint: { level: 3, intentIndex: 0 },
    });
    expect(res.status).toBe(200);
    const rows = valuesOf(turnInserts()[0]) as AnyJson[];
    expect(rows[0].hints).toEqual({ ladder, level: 3, intentIndex: 0 });
    expect(rows[1].hints ?? null).toBeNull();
    const set = setOf(updates[0]);
    expect(set.pendingHints).toBeNull();
    expect(set.hintsUsed).toBe(3);
  });

  it('a reported hint without a pending ladder stores no hints and does not count', async () => {
    selectQueue.push([sessionRow(PHARMACY, { hintsUsed: 1 })], turnRows(1, 'interlocutor'));
    mockGenerateInterlocutorReply.mockResolvedValue(reply());
    await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hola', hint: { level: 1, intentIndex: null } });
    const rows = valuesOf(turnInserts()[0]) as AnyJson[];
    expect(rows[0].hints ?? null).toBeNull();
    expect(setOf(updates[0]).hintsUsed).toBe(1);
  });

  it('turn racing /end: a session closed before the commit → 409 SESSION_CLOSED, turn rolled back', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'));
    mockGenerateInterlocutorReply.mockResolvedValue(reply());
    updateQueue.push([]); // the conditional status='active' update matches no row
    let rolledBack = false;
    const original = dbMock.transaction;
    dbMock.transaction = async (fn) => {
      try {
        return await fn(dbMock);
      } catch (e) {
        rolledBack = true;
        throw e;
      }
    };
    try {
      const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hola' });
      expect(res.status).toBe(409);
      expect(((await res.json()) as AnyJson).code).toBe('SESSION_CLOSED');
      expect(rolledBack).toBe(true);
      expect(sqlText(updates[0].calls.find((c) => c.method === 'where')?.args[0])).toContain('status');
    } finally {
      dbMock.transaction = original;
    }
  });

  it('turn with a stale expectedIdx → 409 TURN_CONFLICT, no Claude call', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(3, 'interlocutor')); // next learner idx is 3
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hola', expectedIdx: 1 });
    expect(res.status).toBe(409);
    expect(((await res.json()) as AnyJson).code).toBe('TURN_CONFLICT');
    expect(mockGenerateInterlocutorReply).not.toHaveBeenCalled();
    expect(inserts).toHaveLength(0);
  });

  it('turn with the matching expectedIdx goes through', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(3, 'interlocutor'));
    mockGenerateInterlocutorReply.mockResolvedValue(reply());
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hola', expectedIdx: 3 });
    expect(res.status).toBe(200);
    expect(((await res.json()) as AnyJson).turns[0].idx).toBe(3);
  });

  it('an out-of-range hint intentIndex is stored as null; a level outside 1-4 drops the hint', async () => {
    const ladder = {
      intents: [
        { en: 'Say what hurts', vocab: [], frame: 'Me duele ___', model: 'Me duele la garganta.' },
        { en: 'Ask for advice', vocab: [], frame: '¿Qué me ___?', model: '¿Qué me recomienda?' },
      ],
    };
    for (const intentIndex of [2, -1, 0.5]) {
      selectQueue.push([sessionRow(PHARMACY, { pendingHints: { turnIdx: 1, ladder } })], turnRows(1, 'interlocutor'));
      mockGenerateInterlocutorReply.mockResolvedValue(reply());
      inserts.length = 0;
      updates.length = 0;
      const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hola', hint: { level: 2, intentIndex } });
      expect(res.status).toBe(200);
      expect((valuesOf(turnInserts()[0]) as AnyJson[])[0].hints).toEqual({ ladder, level: 2, intentIndex: null });
      expect(setOf(updates[0]).hintsUsed).toBe(1);
    }
    for (const level of [0, 5, 2.5]) {
      selectQueue.push([sessionRow(PHARMACY, { pendingHints: { turnIdx: 1, ladder } })], turnRows(1, 'interlocutor'));
      mockGenerateInterlocutorReply.mockResolvedValue(reply());
      inserts.length = 0;
      updates.length = 0;
      const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hola', hint: { level, intentIndex: 0 } });
      expect(res.status).toBe(200);
      expect((valuesOf(turnInserts()[0]) as AnyJson[])[0].hints ?? null).toBeNull();
      expect(setOf(updates[0]).hintsUsed).toBe(0);
    }
  });

  it('Claude failure → 502 AI_UNAVAILABLE and nothing inserted', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'));
    mockGenerateInterlocutorReply.mockRejectedValue(new Error('claude exploded'));
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hola' });
    expect(res.status).toBe(502);
    expect(((await res.json()) as AnyJson).code).toBe('AI_UNAVAILABLE');
    expect(inserts).toHaveLength(0);
    expect(updates).toHaveLength(0);
  });

  it('global capacity on a turn → 503 GLOBAL_CAPACITY, no Claude call', async () => {
    capacityVerdict = 'killed';
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'));
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hola' });
    expect(res.status).toBe(503);
    expect(((await res.json()) as AnyJson).code).toBe('GLOBAL_CAPACITY');
    expect(mockGenerateInterlocutorReply).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Timeout budget (API Gateway's 30 s cap, ≥5 s left for DB round trips)
// ---------------------------------------------------------------------------

describe('conversation LLM timeout budget', () => {
  it('every route-path Claude call worst case leaves ≥5 s of the 30 s API Gateway budget', async () => {
    const svc = await import('../lib/conversation-service');
    for (const budget of Object.values(svc.CONVERSATION_LLM_BUDGETS)) {
      const worst = budget.attempts * (1 + budget.maxRetries) * budget.timeoutMs;
      expect(worst).toBeLessThanOrEqual(25_000);
    }
  });

  it('gives the Sonnet 5.5 interlocutor 12 s per attempt with no SDK retry', async () => {
    const svc = await import('../lib/conversation-service');
    expect(svc.CONVERSATION_LLM_BUDGETS.interlocutor).toEqual({ timeoutMs: 12_000, maxRetries: 0, attempts: 2 });
  });

  it('gives the Haiku 5.5 hint ladder 10 s per attempt (≥2× the probed 4.1 s p95) with no SDK retry', async () => {
    const svc = await import('../lib/conversation-service');
    expect(svc.CONVERSATION_LLM_BUDGETS.hints).toEqual({ timeoutMs: 10_000, maxRetries: 0, attempts: 2 });
  });

  it('the turn route builds its client with the interlocutor budget', async () => {
    const svc = await import('../lib/conversation-service');
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'));
    mockGenerateInterlocutorReply.mockResolvedValue(reply());
    await req(app, 'POST', `/conversations/${SESSION_ID}/turns`, { text: 'Hola' });
    expect(mockCreateClient.mock.calls[0][1]).toEqual({
      timeout: svc.CONVERSATION_LLM_BUDGETS.interlocutor.timeoutMs,
      maxRetries: svc.CONVERSATION_LLM_BUDGETS.interlocutor.maxRetries,
    });
  });
});

// ---------------------------------------------------------------------------
// POST /conversations/:id/hints
// ---------------------------------------------------------------------------

const LADDER = {
  intents: [
    {
      en: 'Say what hurts',
      vocab: [
        { term: 'la garganta', glossEn: 'the throat' },
        { term: 'la tos', glossEn: 'the cough' },
      ],
      frame: 'Me duele ___.',
      model: 'Me duele la garganta.',
    },
    {
      en: 'Ask what they recommend',
      vocab: [
        { term: 'recomendar', glossEn: 'to recommend' },
        { term: 'la garganta', glossEn: 'throat' },
      ],
      frame: '¿Qué me ___?',
      model: '¿Qué me recomienda?',
    },
  ],
};

function ladderResult(ladder = LADDER) {
  return { result: ladder, tokenUsage: { inputTokens: 1, cacheCreationInputTokens: 0, cacheReadInputTokens: 0, outputTokens: 1 } };
}

const hintsUsage = () => usageInserts().filter((r) => (valuesOf(r) as AnyJson).eventType === 'writing_helper');

describe('POST /conversations/:id/hints', () => {
  it('hints twice for the same turn → one Claude call, one writing_helper event', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'), [{ count: 0 }]);
    mockGenerateHintLadder.mockResolvedValue(ladderResult());
    const first = await req(app, 'POST', `/conversations/${SESSION_ID}/hints`);
    expect(first.status).toBe(200);
    const body1 = (await first.json()) as AnyJson;
    expect(body1).toEqual({ turnIdx: 1, intents: LADDER.intents });

    expect(setOf(updates[0]).pendingHints).toEqual({ turnIdx: 1, ladder: LADDER });
    expect(hintsUsage()).toHaveLength(1);
    expect(valuesOf(hintsUsage()[0])).toMatchObject({
      userId: 'user_123',
      eventType: 'writing_helper',
      metadata: { kind: 'conversation-hints', sessionId: SESSION_ID, turnIdx: 1 },
    });
    expect(mockGenerateHintLadder.mock.calls[0][1]).toMatchObject({
      variantId: PHARMACY.variants[0].id,
      transcript: [{ idx: 0, role: 'interlocutor', text: 'turn 0' }],
      goalsDone: [],
    });
    expect(mockWithLlmTrace.mock.calls[0][0]).toMatchObject({
      feature: 'conversation-hints',
      promptVersion: 'conversation-hints@test',
    });

    // Second press: the stored ladder for the same turn comes back as-is.
    selectQueue.push(
      [sessionRow(PHARMACY, { pendingHints: { turnIdx: 1, ladder: LADDER } })],
      turnRows(1, 'interlocutor'),
    );
    const second = await req(app, 'POST', `/conversations/${SESSION_ID}/hints`);
    expect(second.status).toBe(200);
    expect((await second.json()) as AnyJson).toEqual(body1);
    expect(mockGenerateHintLadder).toHaveBeenCalledTimes(1);
    expect(hintsUsage()).toHaveLength(1);
  });

  it('hints over the writing_helper cap → 429', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'), [{ count: 50 }]);
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/hints`);
    expect(res.status).toBe(429);
    expect(((await res.json()) as AnyJson).code).toBe('RATE_LIMIT_EXCEEDED');
    expect(mockGenerateHintLadder).not.toHaveBeenCalled();
    expect(inserts).toHaveLength(0);
  });

  it('a stale ladder (an earlier turn) is regenerated for the current turn', async () => {
    selectQueue.push(
      [sessionRow(PHARMACY, { pendingHints: { turnIdx: 1, ladder: LADDER } })],
      turnRows(3, 'interlocutor'),
      [{ count: 0 }],
    );
    mockGenerateHintLadder.mockResolvedValue(ladderResult());
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/hints`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as AnyJson).turnIdx).toBe(3);
    expect(mockGenerateHintLadder).toHaveBeenCalledTimes(1);
    expect(hintsUsage()).toHaveLength(1);
  });

  it('a concurrent hints request that stored first wins: its ladder is returned, no second event', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'), [{ count: 0 }]);
    mockGenerateHintLadder.mockResolvedValue(ladderResult());
    updateQueue.push([]); // the conditional update finds the turn's ladder already stored
    const stored = { turnIdx: 1, ladder: { intents: [LADDER.intents[1], LADDER.intents[0]] } };
    selectQueue.push([sessionRow(PHARMACY, { pendingHints: stored })]);
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/hints`);
    expect(res.status).toBe(200);
    expect((await res.json()) as AnyJson).toEqual({ turnIdx: 1, intents: stored.ladder.intents });
    expect(hintsUsage()).toHaveLength(0);
  });

  it('hints on a closed session → 409 SESSION_CLOSED', async () => {
    selectQueue.push([sessionRow(PHARMACY, { status: 'completed' })]);
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/hints`);
    expect(res.status).toBe(409);
    expect(((await res.json()) as AnyJson).code).toBe('SESSION_CLOSED');
  });

  it('hints with no learner turns left → 409 TURN_LIMIT', async () => {
    selectQueue.push([sessionRow(LANDLORD)], turnRows(24, 'learner'));
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/hints`);
    expect(res.status).toBe(409);
    expect(((await res.json()) as AnyJson).code).toBe('TURN_LIMIT');
  });

  it('hints global capacity → 503; Claude failure → 502, nothing stored or metered', async () => {
    capacityVerdict = 'killed';
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'));
    const capped = await req(app, 'POST', `/conversations/${SESSION_ID}/hints`);
    expect(capped.status).toBe(503);

    capacityVerdict = 'ok';
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'), [{ count: 0 }]);
    mockGenerateHintLadder.mockRejectedValue(new Error('boom'));
    const failed = await req(app, 'POST', `/conversations/${SESSION_ID}/hints`);
    expect(failed.status).toBe(502);
    expect(((await failed.json()) as AnyJson).code).toBe('AI_UNAVAILABLE');
    expect(inserts).toHaveLength(0);
    expect(updates).toHaveLength(0);
  });

  it('hints response never contains hidden facts', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'), [{ count: 0 }]);
    mockGenerateHintLadder.mockResolvedValue(ladderResult());
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/hints`);
    expectNoHiddenFacts(JSON.stringify(await res.json()), PHARMACY);
  });
});

// ---------------------------------------------------------------------------
// assembleDebrief (pure)
// ---------------------------------------------------------------------------

function learnerTurnWithHints(idx: number, hints: ConversationTurn['hints']) {
  return { idx, role: 'learner', hints };
}

describe('assembleDebrief', () => {
  it('assembleDebrief nulls an unknown grammarPointKey', async () => {
    const { assembleDebrief } = await import('../lib/conversation-debrief-assembly');
    const issue = (key: string | null) => ({
      kind: 'slip' as const,
      turnIdxs: [1],
      learnerText: 'soy cansado',
      better: 'estoy cansado',
      explanationEn: 'Use estar for states.',
      grammarPointKey: key,
    });
    const debrief = assembleDebrief(
      sessionRow(PHARMACY, { goalsState: goalsStateFor(PHARMACY, { remedy: 2 }), hintsUsed: 2 }),
      [{ idx: 0, role: 'interlocutor', hints: null }, learnerTurnWithHints(1, null)],
      PHARMACY,
      { issues: [issue('es-known'), issue('es-made-up'), issue(null)], naturalTip: null },
      (k) => k === 'es-known',
    );
    expect(debrief.issues.map((i) => i.grammarPointKey)).toEqual(['es-known', null, null]);
    expect(debrief.goals).toEqual(
      PHARMACY.goals.map((g) => ({ id: g.id, descriptionEn: g.descriptionEn, done: g.id === 'remedy' })),
    );
    expect(debrief.learnerTurns).toBe(1);
    expect(debrief.hintsUsed).toBe(2);
    expect(debrief.naturalTip).toBeNull();
  });

  it('lookedUpWords = the vocab of the chosen intent on learner turns with level ≥ 2, deduped by term', async () => {
    const { assembleDebrief } = await import('../lib/conversation-debrief-assembly');
    const turns = [
      learnerTurnWithHints(1, { ladder: LADDER, level: 2, intentIndex: 0 }),
      learnerTurnWithHints(3, { ladder: LADDER, level: 4, intentIndex: 1 }),
      learnerTurnWithHints(5, { ladder: LADDER, level: 1, intentIndex: 1 }), // level 1: intents only
      learnerTurnWithHints(7, { ladder: { intents: [{ ...LADDER.intents[0], vocab: [{ term: 'el jarabe', glossEn: 'syrup' }] }] }, level: 3, intentIndex: null }),
      learnerTurnWithHints(9, null),
    ];
    const debrief = assembleDebrief(sessionRow(PHARMACY), turns, PHARMACY, null, () => true);
    expect(debrief.lookedUpWords).toEqual([
      { term: 'la garganta', glossEn: 'the throat' },
      { term: 'la tos', glossEn: 'the cough' },
      { term: 'recomendar', glossEn: 'to recommend' },
    ]);
    expect(debrief.issues).toEqual([]);
    expect(debrief.naturalTip).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// POST /conversations/:id/end
// ---------------------------------------------------------------------------

const ISSUE = {
  kind: 'breakdown' as const,
  turnIdxs: [1],
  learnerText: 'Me duele el garganta.',
  better: 'Me duele la garganta.',
  explanationEn: 'Garganta is feminine: la garganta.',
  grammarPointKey: 'not-a-real-key',
};
const TIP = { turnIdx: 3, learnerText: 'Quiero comprar una medicina.', better: '¿Me da algo para la tos?' };

function debriefResult(over: AnyJson = {}) {
  return {
    result: { issues: [ISSUE], naturalTip: TIP, ...over },
    tokenUsage: { inputTokens: 1, cacheCreationInputTokens: 0, cacheReadInputTokens: 0, outputTokens: 1 },
  };
}

/** The `FOR UPDATE` read closeSessionIfUnchanged makes before its conditional update. */
const ACTIVE_LOCK = [{ status: 'active' }];

describe('POST /conversations/:id/end', () => {
  it('end sets status completed, ended_at, stores the debrief', async () => {
    const turns = turnRows(4, 'interlocutor');
    (turns[2] as AnyJson).meta = { clarification: true, goalsCompleted: [] };
    selectQueue.push([sessionRow(PHARMACY, { hintsUsed: 1, goalsState: goalsStateFor(PHARMACY, { remedy: 2 }) })], turns, ACTIVE_LOCK);
    mockGenerateDebriefAnalysis.mockResolvedValue(debriefResult());
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/end`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AnyJson;
    expect(body.status).toBe('completed');
    expect(body.debrief).toMatchObject({
      learnerTurns: 2,
      hintsUsed: 1,
      issues: [{ ...ISSUE, grammarPointKey: null }],
      naturalTip: TIP,
      lookedUpWords: [],
    });
    expect(body.debrief.goals.find((g: AnyJson) => g.id === 'remedy').done).toBe(true);

    const set = setOf(updates[0]);
    expect(set.status).toBe('completed');
    expect(set.endedAt).toBeInstanceOf(Date);
    expect(set.debrief).toEqual(body.debrief);
    const where = sqlText(updates[0].calls.find((c) => c.method === 'where')?.args[0]);
    expect(where).toContain('status');
    expect(where).toContain('not exists');
    expect(selects[2].calls.some((c) => c.method === 'for' && c.args[0] === 'update')).toBe(true);

    // The debrief saw clarification flags and a curriculum-scoped hint list.
    const args = mockGenerateDebriefAnalysis.mock.calls[0][1] as AnyJson;
    expect(args.transcript[2]).toEqual({ idx: 2, role: 'interlocutor', text: 'turn 2', clarification: true });
    expect(args.transcript[1]).toEqual({ idx: 1, role: 'learner', text: 'turn 1' });
    const keys = (args.grammarPointHints as AnyJson[]).map((h) => h.key);
    for (const k of PHARMACY.targetGrammarPoints) expect(keys).toContain(k);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.every((k: string) => k.startsWith('es-'))).toBe(true);
    expect(keys.some((k: string) => k.startsWith('es-b2-'))).toBe(false);
    expect(mockWithLlmTrace.mock.calls[0][0]).toMatchObject({
      feature: 'conversation-debrief',
      promptVersion: 'conversation-debrief@test',
    });
    expect(mockCheckGlobalCapacity).toHaveBeenCalledTimes(1);
    expect(usageInserts()).toHaveLength(0); // the debrief is included in the session
    expectNoHiddenFacts(JSON.stringify(body), PHARMACY);
  });

  it('a known grammarPointKey is kept', async () => {
    const known = PHARMACY.targetGrammarPoints[0];
    selectQueue.push([sessionRow(PHARMACY)], turnRows(2, 'interlocutor'), ACTIVE_LOCK);
    mockGenerateDebriefAnalysis.mockResolvedValue(debriefResult({ issues: [{ ...ISSUE, grammarPointKey: known }] }));
    const body = (await (await req(app, 'POST', `/conversations/${SESSION_ID}/end`)).json()) as AnyJson;
    expect(body.debrief.issues[0].grammarPointKey).toBe(known);
  });

  it('end is idempotent', async () => {
    const stored = { goals: [], learnerTurns: 2, hintsUsed: 0, issues: [], naturalTip: null, lookedUpWords: [] };
    selectQueue.push([sessionRow(PHARMACY, { status: 'completed', debrief: stored, endedAt: new Date() })]);
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/end`);
    expect(res.status).toBe(200);
    expect((await res.json()) as AnyJson).toEqual({ debrief: stored, status: 'completed' });
    expect(mockGenerateDebriefAnalysis).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });

  it('end with no learner turns → abandoned', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'), ACTIVE_LOCK);
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/end`);
    expect(res.status).toBe(200);
    expect((await res.json()) as AnyJson).toEqual({ debrief: null, status: 'abandoned' });
    expect(mockGenerateDebriefAnalysis).not.toHaveBeenCalled();
    const set = setOf(updates[0]);
    expect(set.status).toBe('abandoned');
    expect(set.endedAt).toBeInstanceOf(Date);
  });

  it('debrief Claude failure → 502, session stays active, can retry', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(2, 'interlocutor'));
    mockGenerateDebriefAnalysis.mockRejectedValueOnce(new Error('overloaded'));
    const failed = await req(app, 'POST', `/conversations/${SESSION_ID}/end`);
    expect(failed.status).toBe(502);
    expect(((await failed.json()) as AnyJson).code).toBe('AI_UNAVAILABLE');
    expect(updates).toHaveLength(0);

    selectQueue.push([sessionRow(PHARMACY)], turnRows(2, 'interlocutor'), ACTIVE_LOCK);
    mockGenerateDebriefAnalysis.mockResolvedValueOnce(debriefResult());
    const retried = await req(app, 'POST', `/conversations/${SESSION_ID}/end`);
    expect(retried.status).toBe(200);
    expect(((await retried.json()) as AnyJson).status).toBe('completed');
  });

  it('a concurrent /end that committed first: its stored debrief is returned', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(2, 'interlocutor'), [{ status: 'completed' }]);
    mockGenerateDebriefAnalysis.mockResolvedValue(debriefResult());
    const stored = { goals: [], learnerTurns: 1, hintsUsed: 0, issues: [], naturalTip: null, lookedUpWords: [] };
    selectQueue.push([sessionRow(PHARMACY, { status: 'completed', debrief: stored })]);
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/end`);
    expect(res.status).toBe(200);
    expect((await res.json()) as AnyJson).toEqual({ debrief: stored, status: 'completed' });
    expect(updates).toHaveLength(0);
  });

  it('a turn that commits while the debrief runs: re-read and debrief again over the full transcript', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(2, 'interlocutor'), ACTIVE_LOCK);
    updateQueue.push([]); // NOT EXISTS fails: turns 2-3 landed after the snapshot
    selectQueue.push(
      [sessionRow(PHARMACY, { hintsUsed: 1, goalsState: goalsStateFor(PHARMACY, { remedy: 3 }) })],
      turnRows(4, 'interlocutor'),
      ACTIVE_LOCK,
    );
    mockGenerateDebriefAnalysis.mockResolvedValue(debriefResult());
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/end`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AnyJson;
    expect(body.status).toBe('completed');
    expect(body.debrief.learnerTurns).toBe(2);
    expect(body.debrief.hintsUsed).toBe(1);
    expect(body.debrief.goals.find((g: AnyJson) => g.id === 'remedy').done).toBe(true);
    expect(mockGenerateDebriefAnalysis).toHaveBeenCalledTimes(2);
    expect((mockGenerateDebriefAnalysis.mock.calls[1][1] as AnyJson).transcript).toHaveLength(4);
    // Each close is conditional on no turn at/after its own snapshot's next idx.
    const whereOf = (i: number) => updates[i].calls.find((c) => c.method === 'where')?.args[0] as { queryChunks: unknown[] };
    expect(updates).toHaveLength(2);
    expect(sqlText(whereOf(0))).toContain('not exists');
    expect(JSON.stringify(whereOf(0))).toContain('" >= "]},2,');
    expect(JSON.stringify(whereOf(1))).toContain('" >= "]},4,');
    expect(setOf(updates[1]).debrief).toEqual(body.debrief);
  });

  it('a first turn that commits under an /end with no learner turns: completed with a debrief, not abandoned', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(1, 'interlocutor'), ACTIVE_LOCK);
    updateQueue.push([]); // the abandon loses to the learner's first turn
    selectQueue.push([sessionRow(PHARMACY)], turnRows(3, 'interlocutor'), ACTIVE_LOCK);
    mockGenerateDebriefAnalysis.mockResolvedValue(debriefResult());
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/end`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AnyJson;
    expect(body.status).toBe('completed');
    expect(body.debrief.learnerTurns).toBe(1);
    expect(setOf(updates[0]).status).toBe('abandoned');
    expect(setOf(updates[1]).status).toBe('completed');
  });

  it('turns landing under both debrief passes → 409 TURN_CONFLICT, session stays active', async () => {
    selectQueue.push([sessionRow(PHARMACY)], turnRows(2, 'interlocutor'), ACTIVE_LOCK);
    updateQueue.push([], []);
    selectQueue.push([sessionRow(PHARMACY)], turnRows(4, 'interlocutor'), ACTIVE_LOCK);
    mockGenerateDebriefAnalysis.mockResolvedValue(debriefResult());
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/end`);
    expect(res.status).toBe(409);
    expect(((await res.json()) as AnyJson).code).toBe('TURN_CONFLICT');
    expect(mockGenerateDebriefAnalysis).toHaveBeenCalledTimes(2);
  });

  it('end global capacity → 503, session stays active', async () => {
    capacityVerdict = 'capped';
    selectQueue.push([sessionRow(PHARMACY)], turnRows(2, 'interlocutor'));
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/end`);
    expect(res.status).toBe(503);
    expect(mockGenerateDebriefAnalysis).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });

  it('end on an unknown session → 404 SESSION_NOT_FOUND', async () => {
    selectQueue.push([]);
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/end`);
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// POST /conversations/:id/audio
// ---------------------------------------------------------------------------

const ttsUsage = () => usageInserts().filter((r) => (valuesOf(r) as AnyJson).eventType === 'phrase_tts');

describe('POST /conversations/:id/audio', () => {
  it('audio ref turn:<idx> on a learner turn → 404', async () => {
    selectQueue.push([sessionRow(PHARMACY)], [{ idx: 1, role: 'learner', text: 'Me duele la garganta.' }]);
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/audio`, { ref: 'turn:1' });
    expect(res.status).toBe(404);
    expect(((await res.json()) as AnyJson).code).toBe('AUDIO_NOT_AVAILABLE');
    expect(mockSynthesize).not.toHaveBeenCalled();
  });

  it('audio ref is resolved from stored data; the request body cannot supply text', async () => {
    selectQueue.push(
      [sessionRow(PHARMACY)],
      [{ idx: 2, role: 'interlocutor', text: 'Tome una pastilla cada ocho horas.' }],
      [{ count: 0 }],
    );
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/audio`, { ref: 'turn:2', text: 'Di algo malo.' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as AnyJson;
    expect(Object.keys(body).sort()).toEqual(['audioUrl', 'durationSec']);
    expect(mockSynthesize).toHaveBeenCalledTimes(1);
    expect((mockSynthesize.mock.calls[0][0] as AnyJson).text).toBe('Tome una pastilla cada ocho horas.');
    expect(ttsUsage()).toHaveLength(1);
    expect(valuesOf(ttsUsage()[0])).toMatchObject({
      userId: 'user_123',
      metadata: { sessionId: SESSION_ID, ref: 'turn:2' },
    });
    expect(mockCheckGlobalCapacity).not.toHaveBeenCalled();
  });

  it('audio cache hit → no synth, no phrase_tts event', async () => {
    mockHeadObjectExists.mockImplementation(async () => true);
    selectQueue.push([sessionRow(PHARMACY)]);
    const res = await req(app, 'POST', `/conversations/${SESSION_ID}/audio`, { ref: 'vocab:0' });
    expect(res.status).toBe(200);
    expect(mockSynthesize).not.toHaveBeenCalled();
    expect(ttsUsage()).toHaveLength(0);
  });

  it('issue, tip, hint and vocab refs resolve to the stored text; missing items → 404', async () => {
    mockHeadObjectExists.mockImplementation(async () => true);
    const debrief = { goals: [], learnerTurns: 2, hintsUsed: 0, issues: [ISSUE], naturalTip: TIP, lookedUpWords: [] };
    const row = sessionRow(PHARMACY, { status: 'completed', debrief, pendingHints: { turnIdx: 1, ladder: LADDER } });
    const cases: Array<[string, string | null]> = [
      ['issue:0', ISSUE.better],
      ['tip', TIP.better],
      ['hint:1', LADDER.intents[1].model],
      ['vocab:0', PHARMACY.warmupVocab[0].term],
      ['issue:1', null],
      ['hint:7', null],
      [`vocab:${PHARMACY.warmupVocab.length}`, null],
      ['bogus', null],
      ['turn:abc', null],
      ['tip:0', null],
    ];
    for (const [ref, text] of cases) {
      mockHeadObjectExists.mockClear();
      selectQueue.push([row]);
      const res = await req(app, 'POST', `/conversations/${SESSION_ID}/audio`, { ref });
      if (text === null) {
        expect(res.status, ref).toBe(404);
        expect(((await res.json()) as AnyJson).code).toBe('AUDIO_NOT_AVAILABLE');
      } else {
        expect(res.status, ref).toBe(200);
        const { phraseAudioKey, READING_VOICE_BY_LANGUAGE } = await import('@language-drill/db');
        const key = phraseAudioKey('ES', READING_VOICE_BY_LANGUAGE.ES.voiceId, text);
        expect(mockHeadObjectExists).toHaveBeenCalledWith(key);
      }
    }
  });

  it('audio over the phrase_tts cap → 429; unknown session → 404', async () => {
    selectQueue.push([sessionRow(PHARMACY)], [{ count: 100 }]);
    const capped = await req(app, 'POST', `/conversations/${SESSION_ID}/audio`, { ref: 'vocab:0' });
    expect(capped.status).toBe(429);
    expect(((await capped.json()) as AnyJson).code).toBe('RATE_LIMIT_EXCEEDED');
    expect(mockSynthesize).not.toHaveBeenCalled();

    selectQueue.push([]);
    const missing = await req(app, 'POST', `/conversations/${SESSION_ID}/audio`, { ref: 'vocab:0' });
    expect(missing.status).toBe(404);
    expect(((await missing.json()) as AnyJson).code).toBe('AUDIO_NOT_AVAILABLE');
  });
});
