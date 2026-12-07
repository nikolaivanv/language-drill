import { Hono } from 'hono';
import type { Context } from 'hono';
import { z } from 'zod';
import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { Language, type HintLadder } from '@language-drill/shared';
import { getConversationScenario, pickVariant, scenariosFor } from '@language-drill/shared/conversation-scenarios';
import {
  conversationSessions,
  conversationTurns,
  usageEvents,
  type ConversationGoalsState,
  type NewConversationTurn,
} from '@language-drill/db';
import type { DebriefAnalysis, InterlocutorReply } from '@language-drill/ai';
import { db } from '../db';
import { authMiddleware } from '../middleware/auth';
import type { Bindings, Variables } from '../middleware/auth';
import { limitFor } from '../usage/limits';
import { getEffectivePlan, isAdmin } from '../usage/plan';
import { checkGlobalCapacity } from '../usage/global-capacity';
import { resolvePhraseAudio } from '../lib/phrase-audio-service';
import {
  countLearnerTurns,
  doneGoalIds,
  initialGoalsState,
  mergeGoalsCompleted,
  normalizeGoalsState,
  toSessionView,
  toTurnView,
} from '../lib/conversation-view';
import { assembleDebrief } from '../lib/conversation-debrief-assembly';
import {
  SessionClosedError,
  callDebrief,
  callHints,
  callInterlocutor,
  clampHint,
  closeSessionIfUnchanged,
  conversationAudioDeps,
  debriefTranscript,
  isKnownPointKeyFor,
  isUniqueViolation,
  loadOwnedSession,
  loadTurns,
  nextTurnIdx,
  usedToday,
} from '../lib/conversation-service';

// ---------------------------------------------------------------------------
// Goal-driven conversation practice. See
// docs/superpowers/specs/2026-12-07-conversation-practice-design.md.
// Claude calls, their timeout budgets and other non-route helpers live in
// lib/conversation-service.ts; this file is routing + HTTP mapping.
//
// Metering:
// - one `conversation` event per started session (POST /conversations); turns
//   and the debrief are not metered, `maxLearnerTurns` bounds a session's cost.
// - one `writing_helper` event per learner turn that asks for hints.
// - one `phrase_tts` event per audio cache miss.
// The global brake (`checkGlobalCapacity`) runs before every Claude call on
// start, turn, hints and end; not on audio (Polly has its own bucket).
// ---------------------------------------------------------------------------

export const TURN_TEXT_MAX_CHARS = 500;

/** Debrief passes /end makes when turns keep landing under it, before 409 TURN_CONFLICT. */
const END_SNAPSHOT_ATTEMPTS = 2;

const ScenarioListQuerySchema = z.object({ language: z.nativeEnum(Language) });

const StartBodySchema = z.object({ scenarioKey: z.string().min(1) });

const TurnBodySchema = z.object({
  text: z.string().trim().min(1).max(TURN_TEXT_MAX_CHARS),
  // The learner turn idx the client expects to write; a mismatch means a
  // retried or duplicate send, answered 409 TURN_CONFLICT before any Claude call.
  expectedIdx: z.number().int().nonnegative().optional(),
  // Validated leniently here and clamped by clampHint: a bad hint report never
  // costs the learner their turn.
  hint: z
    .object({ level: z.number(), intentIndex: z.number().nullable().optional() })
    .optional()
    .catch(undefined),
});

const AudioBodySchema = z.object({ ref: z.string().max(32) });

type AppContext = Context<{ Bindings: Bindings; Variables: Variables }>;

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.use('/conversations', authMiddleware);
app.use('/conversations/*', authMiddleware);

const sessionNotFound = (c: AppContext) =>
  c.json({ error: 'Conversation not found', code: 'SESSION_NOT_FOUND' }, 404);
const scenarioNotFound = (c: AppContext) =>
  c.json({ error: 'Scenario not found', code: 'SCENARIO_NOT_FOUND' }, 404);
const sessionClosed = (c: AppContext) =>
  c.json({ error: 'Conversation is closed', code: 'SESSION_CLOSED' }, 409);
const turnConflict = (c: AppContext) =>
  c.json({ error: 'Another turn was sent at the same time', code: 'TURN_CONFLICT' }, 409);
const turnLimit = (c: AppContext) => c.json({ error: 'No learner turns left', code: 'TURN_LIMIT' }, 409);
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
        isNotNull(conversationSessions.endedAt),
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
  if ((await usedToday(userId, 'conversation')) >= limitFor('conversation', plan)) {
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
  if (session.status !== 'active') return sessionClosed(c);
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
  const { text, hint, expectedIdx } = body.data;

  const turns = await loadTurns(session.id);
  const learnerIdx = nextTurnIdx(turns);
  if (expectedIdx !== undefined && expectedIdx !== learnerIdx) return turnConflict(c);
  const learnerTurns = countLearnerTurns(turns);
  if (learnerTurns >= scenario.maxLearnerTurns) return turnLimit(c);

  const plan = await getEffectivePlan(userId);
  const capacity = await checkGlobalCapacity({ plan, admin: isAdmin(userId) });
  if (capacity !== 'ok') return globalCapacity(c);

  const apiKey = process.env.ANTHROPIC_API_KEY ?? '';
  if (!apiKey) return aiUnavailable(c);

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
  const learnerHints = pending && pending.turnIdx === learnerIdx ? clampHint(hint, pending.ladder) : null;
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
      // Conditional on `active`: an /end that committed while Claude was
      // replying closes the session, and this turn must not land after it.
      const updated = await tx
        .update(conversationSessions)
        .set({ goalsState, hintsUsed, pendingHints: null })
        .where(and(eq(conversationSessions.id, session.id), eq(conversationSessions.status, 'active')))
        .returning({ id: conversationSessions.id });
      if (updated.length === 0) throw new SessionClosedError();
    });
  } catch (err) {
    if (err instanceof SessionClosedError) return sessionClosed(c);
    if (isUniqueViolation(err)) return turnConflict(c);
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

// ---------------------------------------------------------------------------
// POST /conversations/:id/hints — the 4-level ladder for the next learner turn
// ---------------------------------------------------------------------------

app.post('/conversations/:id/hints', async (c) => {
  const userId = c.get('userId');
  const session = await loadOwnedSession(userId, c.req.param('id'));
  if (!session) return sessionNotFound(c);
  if (session.status !== 'active') return sessionClosed(c);
  const scenario = getConversationScenario(session.scenarioKey);
  if (!scenario) return scenarioNotFound(c);

  const turns = await loadTurns(session.id);
  if (countLearnerTurns(turns) >= scenario.maxLearnerTurns) return turnLimit(c);
  const turnIdx = nextTurnIdx(turns);

  // Idempotent per turn: the ladder already generated for this turn comes
  // back with no Claude call and no metering.
  if (session.pendingHints?.turnIdx === turnIdx) {
    return c.json({ turnIdx, intents: session.pendingHints.ladder.intents });
  }

  const plan = await getEffectivePlan(userId);
  const capacity = await checkGlobalCapacity({ plan, admin: isAdmin(userId) });
  if (capacity !== 'ok') return globalCapacity(c);
  if ((await usedToday(userId, 'writing_helper')) >= limitFor('writing_helper', plan)) {
    return c.json({ error: 'Daily hint limit exceeded', code: 'RATE_LIMIT_EXCEEDED' }, 429);
  }

  const apiKey = process.env.ANTHROPIC_API_KEY ?? '';
  if (!apiKey) return aiUnavailable(c);

  let ladder: HintLadder;
  try {
    ladder = await callHints(c, apiKey, scenario, {
      variantId: session.variantId,
      transcript: turns.map(toTurnView),
      goalsDone: doneGoalIds(normalizeGoalsState(session.goalsState, scenario)),
    });
  } catch (err) {
    console.error('[POST /conversations/:id/hints] hint ladder failed:', err);
    return aiUnavailable(c);
  }

  // Store + meter only if no other request stored this turn's ladder first
  // (the row lock serializes concurrent presses): at most one event per turn.
  const stored = await db.transaction(async (tx) => {
    const updated = await tx
      .update(conversationSessions)
      .set({ pendingHints: { turnIdx, ladder } })
      .where(
        and(
          eq(conversationSessions.id, session.id),
          eq(conversationSessions.status, 'active'),
          sql`(${conversationSessions.pendingHints} is null or (${conversationSessions.pendingHints}->>'turnIdx')::int <> ${turnIdx})`,
        ),
      )
      .returning({ id: conversationSessions.id });
    if (updated.length === 0) return false;
    await tx.insert(usageEvents).values({
      userId,
      eventType: 'writing_helper',
      metadata: { kind: 'conversation-hints', sessionId: session.id, turnIdx },
    });
    return true;
  });
  if (stored) return c.json({ turnIdx, intents: ladder.intents });

  const current = await loadOwnedSession(userId, session.id);
  if (current?.status === 'active' && current.pendingHints?.turnIdx === turnIdx) {
    return c.json({ turnIdx, intents: current.pendingHints.ladder.intents });
  }
  return sessionClosed(c);
});

// ---------------------------------------------------------------------------
// POST /conversations/:id/end — close the session and run the debrief
// ---------------------------------------------------------------------------

app.post('/conversations/:id/end', async (c) => {
  const userId = c.get('userId');
  let session = await loadOwnedSession(userId, c.req.param('id'));
  if (!session) return sessionNotFound(c);
  // Idempotent: an ended session returns what was stored, no Claude call.
  if (session.status !== 'active') {
    return c.json({ debrief: session.debrief ?? null, status: session.status });
  }
  const scenario = getConversationScenario(session.scenarioKey);
  if (!scenario) return scenarioNotFound(c);

  const sessionId = session.id;
  /** Whatever a concurrent /end stored when this one lost the race. */
  const storedState = async () => {
    const current = await loadOwnedSession(userId, sessionId);
    return c.json({ debrief: current?.debrief ?? null, status: current?.status ?? 'active' });
  };

  // A turn in flight when /end arrives commits while the debrief runs. The
  // close is conditional on no turn having landed since the snapshot; if one
  // did, re-read and debrief again once, then give up with TURN_CONFLICT.
  let turns = await loadTurns(session.id);
  for (let attempt = 0; attempt < END_SNAPSHOT_ATTEMPTS; attempt += 1) {
    if (attempt > 0) {
      const current = await loadOwnedSession(userId, session.id);
      if (!current || current.status !== 'active') return storedState();
      session = current;
      turns = await loadTurns(session.id);
    }
    const snapshotNextIdx = nextTurnIdx(turns);

    if (countLearnerTurns(turns) === 0) {
      const outcome = await closeSessionIfUnchanged(session.id, snapshotNextIdx, {
        status: 'abandoned',
        endedAt: new Date(),
        pendingHints: null,
      });
      if (outcome === 'closed') return c.json({ debrief: null, status: 'abandoned' });
      if (outcome === 'already-closed') return storedState();
      continue;
    }

    const plan = await getEffectivePlan(userId);
    const capacity = await checkGlobalCapacity({ plan, admin: isAdmin(userId) });
    if (capacity !== 'ok') return globalCapacity(c);

    const apiKey = process.env.ANTHROPIC_API_KEY ?? '';
    if (!apiKey) return aiUnavailable(c);

    // On failure the session stays active, so the client can retry /end.
    let analysis: DebriefAnalysis;
    try {
      analysis = await callDebrief(c, apiKey, scenario, debriefTranscript(turns));
    } catch (err) {
      console.error('[POST /conversations/:id/end] debrief failed:', err);
      return aiUnavailable(c);
    }

    const debrief = assembleDebrief(session, turns, scenario, analysis, isKnownPointKeyFor(scenario));
    const outcome = await closeSessionIfUnchanged(session.id, snapshotNextIdx, {
      status: 'completed',
      endedAt: new Date(),
      debrief,
      pendingHints: null,
    });
    if (outcome === 'closed') return c.json({ debrief, status: 'completed' });
    if (outcome === 'already-closed') return storedState();
  }
  return turnConflict(c);
});

// ---------------------------------------------------------------------------
// POST /conversations/:id/audio { ref } — Polly audio for a stored line
//
// The text is resolved from the stored session, turns or scenario by `ref`
// (see resolveAudioRef); the body never supplies text, so this cannot voice
// arbitrary strings. Wiring and response shape mirror
// POST /exercises/:id/submissions/:submissionId/audio. Not behind
// checkGlobalCapacity: Polly cost is metered by its own `phrase_tts` bucket.
// ---------------------------------------------------------------------------

app.post('/conversations/:id/audio', async (c) => {
  const userId = c.get('userId');
  const notAvailable = () => {
    c.header('Cache-Control', 'no-store');
    return c.json({ error: 'No audio for this item', code: 'AUDIO_NOT_AVAILABLE' }, 404);
  };

  const body = AudioBodySchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return notAvailable();
  const { ref } = body.data;
  const sessionId = c.req.param('id');

  const deps = conversationAudioDeps(userId, sessionId, ref, await getEffectivePlan(userId));

  const result = await resolvePhraseAudio(`${sessionId}:${ref}`, userId, deps);
  switch (result.kind) {
    case 'not_found':
      return notAvailable();
    case 'rate_limited':
      return c.json({ error: 'Daily audio limit reached', code: 'RATE_LIMIT_EXCEEDED' }, 429);
    case 'ok':
      return c.json({ audioUrl: result.audioUrl, durationSec: result.durationSec }, 200);
  }
});

export default app;
