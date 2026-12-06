import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import {
  getConversationScenario,
  pickVariant,
  type ConversationScenario,
} from '@language-drill/shared';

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
    inserts.push(rec);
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
    return chain(rec, () => []);
  },
  transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(dbMock),
};

vi.mock('../db', () => ({ db: dbMock }));

const TABLES = vi.hoisted(() => ({
  conversationSessions: {
    __table: 'conversation_sessions',
    id: 'id', userId: 'user_id', language: 'language', scenarioKey: 'scenario_key',
    variantId: 'variant_id', status: 'status', goalsState: 'goals_state', endedAt: 'ended_at',
    startedAt: 'started_at', hintsUsed: 'hints_used', pendingHints: 'pending_hints',
  },
  conversationTurns: { __table: 'conversation_turns', sessionId: 'session_id', idx: 'idx' },
  usageEvents: { __table: 'usage_events', userId: 'user_id', eventType: 'event_type', createdAt: 'created_at' },
}));

vi.mock('@language-drill/db', () => TABLES);

const mockGenerateInterlocutorReply = vi.fn();
const mockWithLlmTrace = vi.fn((_meta: unknown, fn: () => unknown) => fn());
vi.mock('@language-drill/ai', () => ({
  createObservedClaudeClient: vi.fn(() => ({})),
  generateInterlocutorReply: (...a: unknown[]) => mockGenerateInterlocutorReply(...a),
  withLlmTrace: (meta: unknown, fn: () => unknown) => mockWithLlmTrace(meta, fn),
  CONVERSATION_INTERLOCUTOR_PROMPT_VERSION: 'conversation-interlocutor@test',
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
  insertError = null;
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
