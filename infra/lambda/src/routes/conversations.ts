import { Hono } from 'hono';
import type { Context } from 'hono';
import { z } from 'zod';
import { and, asc, count, desc, eq, gte } from 'drizzle-orm';
import {
  Language,
  getConversationScenario,
  pickVariant,
  scenariosFor,
  type ConversationScenario,
} from '@language-drill/shared';
import type { CefrLevel } from '@language-drill/shared';
import {
  conversationSessions,
  conversationTurns,
  usageEvents,
  type ConversationGoalsState,
  type ConversationSession,
  type NewConversationTurn,
} from '@language-drill/db';
import {
  CONVERSATION_INTERLOCUTOR_PROMPT_VERSION,
  createObservedClaudeClient,
  generateInterlocutorReply,
  withLlmTrace,
  type InterlocutorReply,
  type TranscriptTurn,
} from '@language-drill/ai';
import { db } from '../db';
import { authMiddleware } from '../middleware/auth';
import type { Bindings, Variables } from '../middleware/auth';
import { limitFor } from '../usage/limits';
import { getEffectivePlan, isAdmin } from '../usage/plan';
import { checkGlobalCapacity } from '../usage/global-capacity';
import {
  countLearnerTurns,
  doneGoalIds,
  initialGoalsState,
  mergeGoalsCompleted,
  normalizeGoalsState,
  toSessionView,
  toTurnView,
} from '../lib/conversation-view';

// ---------------------------------------------------------------------------
// Goal-driven conversation practice. See
// docs/superpowers/specs/2026-12-07-conversation-practice-design.md.
//
// Metering: one `conversation` event per started session (POST /conversations);
// turns are not metered, `maxLearnerTurns` bounds a session's cost. The global
// brake (`checkGlobalCapacity`) runs on start and on every turn.
// ---------------------------------------------------------------------------

/**
 * The learner waits on every interlocutor call, and the route sits behind API
 * Gateway's 30 s cap. `generateInterlocutorReply` makes up to two calls (one
 * retry on an unusable reply), each with up to MAX_RETRIES SDK retries, so the
 * worst case is 2 × (1 + 1) × 7 s = 28 s. A normal Haiku reply takes ~1–2 s.
 */
const INTERLOCUTOR_REQUEST_TIMEOUT_MS = 7_000;
const INTERLOCUTOR_MAX_RETRIES = 1;

export const TURN_TEXT_MAX_CHARS = 500;

const ScenarioListQuerySchema = z.object({ language: z.nativeEnum(Language) });

const StartBodySchema = z.object({ scenarioKey: z.string().min(1) });

const TurnBodySchema = z.object({
  text: z.string().trim().min(1).max(TURN_TEXT_MAX_CHARS),
  hint: z
    .object({
      level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
      intentIndex: z.number().int().nonnegative().nullable(),
    })
    .optional(),
});

type AppContext = Context<{ Bindings: Bindings; Variables: Variables }>;

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.use('/conversations', authMiddleware);
app.use('/conversations/*', authMiddleware);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function requestIdOf(c: AppContext): string {
  return (
    (c.env?.event as { requestContext?: { requestId?: string } } | undefined)?.requestContext
      ?.requestId ?? 'local'
  );
}

function isUniqueViolation(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 8; depth++) {
    if (current instanceof Error && 'code' in current && (current as { code: unknown }).code === '23505') return true;
    if (current instanceof Error && current.cause !== undefined) {
      current = current.cause;
      continue;
    }
    return false;
  }
  return false;
}

async function callInterlocutor(
  c: AppContext,
  apiKey: string,
  scenario: ConversationScenario,
  args: { variantId: string; transcript: TranscriptTurn[]; goalsDone: string[]; learnerTurnsLeft: number },
): Promise<InterlocutorReply> {
  const client = createObservedClaudeClient(apiKey, {
    timeout: INTERLOCUTOR_REQUEST_TIMEOUT_MS,
    maxRetries: INTERLOCUTOR_MAX_RETRIES,
  });
  const { result } = await withLlmTrace(
    {
      env: (process.env.LANGFUSE_ENV ?? 'dev') as 'prod' | 'dev',
      requestId: requestIdOf(c),
      userId: c.get('userId'),
      language: scenario.language,
      cefrLevel: scenario.cefr as CefrLevel,
      exerciseType: null,
      feature: 'conversation-interlocutor',
      promptVersion: CONVERSATION_INTERLOCUTOR_PROMPT_VERSION,
    },
    () => generateInterlocutorReply(client, { scenario, ...args }),
  );
  return result;
}

/** The caller's session, or null for a non-uuid, unknown or foreign id. */
async function loadOwnedSession(userId: string, id: string): Promise<ConversationSession | null> {
  if (!z.string().uuid().safeParse(id).success) return null;
  const rows = await db
    .select()
    .from(conversationSessions)
    .where(and(eq(conversationSessions.id, id), eq(conversationSessions.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

async function loadTurns(sessionId: string) {
  return db
    .select()
    .from(conversationTurns)
    .where(eq(conversationTurns.sessionId, sessionId))
    .orderBy(asc(conversationTurns.idx));
}

const sessionNotFound = (c: AppContext) =>
  c.json({ error: 'Conversation not found', code: 'SESSION_NOT_FOUND' }, 404);
const scenarioNotFound = (c: AppContext) =>
  c.json({ error: 'Scenario not found', code: 'SCENARIO_NOT_FOUND' }, 404);
const aiUnavailable = (c: AppContext) =>
  c.json({ error: 'Conversation temporarily unavailable', code: 'AI_UNAVAILABLE' }, 502);
const globalCapacity = (c: AppContext) =>
  c.json({ error: 'AI temporarily at capacity', code: 'GLOBAL_CAPACITY' }, 503);

// ---------------------------------------------------------------------------
// GET /conversations/scenarios?language=ES
// ---------------------------------------------------------------------------

app.get('/conversations/scenarios', async (c) => {
  const parsed = ScenarioListQuerySchema.safeParse(c.req.query());
  if (!parsed.success) {
    return c.json(
      { error: 'Invalid query', code: 'VALIDATION_ERROR', details: parsed.error.flatten() },
      400,
    );
  }
  const scenarios = scenariosFor(parsed.data.language);
  if (scenarios.length === 0) return c.json({ scenarios: [] });

  // Latest completed session per scenario.
  const userId = c.get('userId');
  const latest = await db
    .selectDistinctOn([conversationSessions.scenarioKey], {
      scenarioKey: conversationSessions.scenarioKey,
      goalsState: conversationSessions.goalsState,
      endedAt: conversationSessions.endedAt,
    })
    .from(conversationSessions)
    .where(
      and(
        eq(conversationSessions.userId, userId),
        eq(conversationSessions.language, parsed.data.language),
        eq(conversationSessions.status, 'completed'),
      ),
    )
    .orderBy(conversationSessions.scenarioKey, desc(conversationSessions.endedAt));
  const byKey = new Map(latest.map((r) => [r.scenarioKey, r]));

  return c.json({
    scenarios: scenarios.map((s) => {
      const last = byKey.get(s.key);
      return {
        key: s.key,
        title: s.title,
        settingEn: s.settingEn,
        cefr: s.cefr,
        goalCount: s.goals.length,
        lastResult:
          last && last.endedAt
            ? {
                goalsDone: doneGoalIds(normalizeGoalsState(last.goalsState, s)).length,
                goalCount: s.goals.length,
                endedAt: new Date(last.endedAt).toISOString(),
              }
            : null,
      };
    }),
  });
});

// ---------------------------------------------------------------------------
// POST /conversations — meter, pick a variant, create the session
// ---------------------------------------------------------------------------

app.post('/conversations', async (c) => {
  const body = StartBodySchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) {
    return c.json(
      { error: 'Invalid request body', code: 'VALIDATION_ERROR', details: body.error.flatten() },
      400,
    );
  }
  const scenario = getConversationScenario(body.data.scenarioKey);
  if (!scenario) return scenarioNotFound(c);

  const userId = c.get('userId');
  const plan = await getEffectivePlan(userId);
  const capacity = await checkGlobalCapacity({ plan, admin: isAdmin(userId) });
  if (capacity !== 'ok') return globalCapacity(c);

  // Check-then-insert daily cap: the same accepted boundary-overshoot race as
  // the other metered routes; the cap is a cost guardrail, not billing.
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [{ count: todayCount }] = await db
    .select({ count: count() })
    .from(usageEvents)
    .where(
      and(
        eq(usageEvents.userId, userId),
        eq(usageEvents.eventType, 'conversation'),
        gte(usageEvents.createdAt, oneDayAgo),
      ),
    );
  if (Number(todayCount) >= limitFor('conversation', plan)) {
    return c.json({ error: 'Daily conversation limit exceeded', code: 'RATE_LIMIT_EXCEEDED' }, 429);
  }

  const apiKey = process.env.ANTHROPIC_API_KEY ?? '';
  if (!apiKey) return aiUnavailable(c);

  const variantIds = scenario.variants.map((v) => v.id);
  const recent = await db
    .select({ variantId: conversationSessions.variantId })
    .from(conversationSessions)
    .where(and(eq(conversationSessions.userId, userId), eq(conversationSessions.scenarioKey, scenario.key)))
    .orderBy(desc(conversationSessions.startedAt))
    .limit(variantIds.length * 2);
  const variantId = pickVariant(variantIds, recent.map((r) => r.variantId));

  let goalsState = initialGoalsState(scenario);
  let opener: InterlocutorReply | null = null;
  if (scenario.opener === 'interlocutor') {
    try {
      opener = await callInterlocutor(c, apiKey, scenario, {
        variantId,
        transcript: [],
        goalsDone: [],
        learnerTurnsLeft: scenario.maxLearnerTurns,
      });
    } catch (err) {
      console.error('[POST /conversations] opener failed:', err);
      return aiUnavailable(c);
    }
    goalsState = mergeGoalsCompleted(goalsState, opener.goalsCompleted, 0);
  }

  const { session, turns } = await db.transaction(async (tx) => {
    const [session] = await tx
      .insert(conversationSessions)
      .values({
        userId,
        language: scenario.language,
        scenarioKey: scenario.key,
        scenarioVersion: scenario.version,
        variantId,
        goalsState,
      })
      .returning();
    const turns = opener
      ? await tx
          .insert(conversationTurns)
          .values([
            {
              sessionId: session.id,
              idx: 0,
              role: 'interlocutor',
              text: opener.reply,
              meta: { clarification: opener.clarification, goalsCompleted: opener.goalsCompleted },
            },
          ])
          .returning()
      : [];
    await tx.insert(usageEvents).values({
      userId,
      eventType: 'conversation',
      metadata: { sessionId: session.id, scenarioKey: scenario.key, language: scenario.language, cefr: scenario.cefr },
    });
    return { session, turns };
  });

  return c.json(toSessionView(session, turns, scenario), 201);
});

// ---------------------------------------------------------------------------
// GET /conversations/:id — resume / view
// ---------------------------------------------------------------------------

app.get('/conversations/:id', async (c) => {
  const session = await loadOwnedSession(c.get('userId'), c.req.param('id'));
  if (!session) return sessionNotFound(c);
  const scenario = getConversationScenario(session.scenarioKey);
  if (!scenario) return scenarioNotFound(c);
  const turns = await loadTurns(session.id);
  return c.json(toSessionView(session, turns, scenario));
});

// ---------------------------------------------------------------------------
// POST /conversations/:id/turns — one learner turn + the interlocutor's reply
// ---------------------------------------------------------------------------

app.post('/conversations/:id/turns', async (c) => {
  const userId = c.get('userId');
  const session = await loadOwnedSession(userId, c.req.param('id'));
  if (!session) return sessionNotFound(c);
  if (session.status !== 'active') {
    return c.json({ error: 'Conversation is closed', code: 'SESSION_CLOSED' }, 409);
  }
  const scenario = getConversationScenario(session.scenarioKey);
  if (!scenario) return scenarioNotFound(c);

  const body = TurnBodySchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) {
    return c.json(
      {
        error: `Turn text must be 1-${TURN_TEXT_MAX_CHARS} characters`,
        code: 'INVALID_TURN',
        details: body.error.flatten(),
      },
      400,
    );
  }
  const { text, hint } = body.data;

  const turns = await loadTurns(session.id);
  const learnerTurns = countLearnerTurns(turns);
  if (learnerTurns >= scenario.maxLearnerTurns) {
    return c.json({ error: 'No learner turns left', code: 'TURN_LIMIT' }, 409);
  }

  const plan = await getEffectivePlan(userId);
  const capacity = await checkGlobalCapacity({ plan, admin: isAdmin(userId) });
  if (capacity !== 'ok') return globalCapacity(c);

  const apiKey = process.env.ANTHROPIC_API_KEY ?? '';
  if (!apiKey) return aiUnavailable(c);

  const learnerIdx = turns.reduce((max, t) => Math.max(max, t.idx), -1) + 1;
  const replyIdx = learnerIdx + 1;
  const learnerTurnsLeft = scenario.maxLearnerTurns - (learnerTurns + 1);
  const goalsBefore = normalizeGoalsState(session.goalsState, scenario);

  let reply: InterlocutorReply;
  try {
    reply = await callInterlocutor(c, apiKey, scenario, {
      variantId: session.variantId,
      transcript: [
        ...turns.map(toTurnView),
        { idx: learnerIdx, role: 'learner', text },
      ],
      goalsDone: doneGoalIds(goalsBefore),
      learnerTurnsLeft,
    });
  } catch (err) {
    console.error('[POST /conversations/:id/turns] interlocutor failed:', err);
    return aiUnavailable(c);
  }

  // The ladder generated for this turn (POST /hints) moves onto the learner
  // turn with the highest level the client reports revealing. A stale ladder
  // (another turn's) or no report means no hint was used on this turn.
  const pending = session.pendingHints;
  const learnerHints =
    hint && pending && pending.turnIdx === learnerIdx
      ? { ladder: pending.ladder, level: hint.level, intentIndex: hint.intentIndex }
      : null;
  const hintsUsed = session.hintsUsed + (learnerHints ? 1 : 0);
  const goalsState: ConversationGoalsState = mergeGoalsCompleted(goalsBefore, reply.goalsCompleted, replyIdx);

  const rows: NewConversationTurn[] = [
    { sessionId: session.id, idx: learnerIdx, role: 'learner', text, inputMode: 'text', hints: learnerHints },
    {
      sessionId: session.id,
      idx: replyIdx,
      role: 'interlocutor',
      text: reply.reply,
      meta: { clarification: reply.clarification, goalsCompleted: reply.goalsCompleted },
    },
  ];
  try {
    await db.transaction(async (tx) => {
      await tx.insert(conversationTurns).values(rows);
      await tx
        .update(conversationSessions)
        .set({ goalsState, hintsUsed, pendingHints: null })
        .where(eq(conversationSessions.id, session.id));
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return c.json({ error: 'Another turn was sent at the same time', code: 'TURN_CONFLICT' }, 409);
    }
    throw err;
  }

  return c.json({
    turns: rows.map((r) => toTurnView({ idx: r.idx, role: r.role, text: r.text })),
    goalsState,
    // The model's shouldEnd is advisory; the server ends at the turn cap.
    shouldEnd: reply.shouldEnd || learnerTurnsLeft <= 0,
    learnerTurnsLeft,
  });
});

export default app;
