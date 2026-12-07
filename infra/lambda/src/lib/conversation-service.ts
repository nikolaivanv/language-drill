// Non-route helpers for the conversation routes (routes/conversations.ts):
// session/turn loading, usage counting, hint clamping, the three traced Claude
// calls with their timeout budgets, the debrief's inputs, and resolving an
// audio ref to stored text.

import type { Context } from 'hono';
import { z } from 'zod';
import { and, asc, count, eq, gte, sql } from 'drizzle-orm';
import { getConversationScenario } from '@language-drill/shared/conversation-scenarios';
import type { CefrLevel, ConversationScenario, HintLadder, DebriefAnalysis } from '@language-drill/shared';
import {
  POLLY_NEURAL_MAX_CHARS,
  READING_VOICE_BY_LANGUAGE,
  conversationSessions,
  conversationTurns,
  getGrammarPoint,
  grammarPointsAtOrBelow,
  normalizePassageText,
  usageEvents,
  type ConversationSession,
  type ConversationTurn,
  type ReadingAudioLanguage,
} from '@language-drill/db';
import {
  CONVERSATION_DEBRIEF_PROMPT_VERSION,
  CONVERSATION_HINTS_PROMPT_VERSION,
  CONVERSATION_INTERLOCUTOR_PROMPT_VERSION,
  createObservedClaudeClient,
  generateDebriefAnalysis,
  generateHintLadder,
  generateInterlocutorReply,
  withLlmTrace,
  type DebriefTranscriptTurn,
  type InterlocutorReply,
  type TranscriptTurn,
} from '@language-drill/ai';
import { db } from '../db';
import type { Bindings, Variables } from '../middleware/auth';
import { limitFor, type MeteredEventType, type Plan } from '../usage/limits';
import { presignAudioUrl } from './audio-url';
import type { PhraseAudioDeps } from './phrase-audio-service';
import { headObjectExists, synthesizeReadingAudio } from './reading-audio-synth';
import type { SpokenText } from './spoken-text';

type AppContext = Context<{ Bindings: Bindings; Variables: Variables }>;

// ---------------------------------------------------------------------------
// Timeout budgets
//
// Every conversation route sits behind API Gateway's 30 s integration cap and
// needs ≥5 s of it for DB round trips, so each Claude call's worst case,
// `attempts × (1 + maxRetries) × timeoutMs`, stays ≤ 25 s. `attempts` is the
// surface's own retry on an unusable reply (generateInterlocutorReply,
// generateHintLadder and generateDebriefAnalysis each try twice at most); each
// attempt also gets `maxRetries` SDK retries.
//
// - interlocutor (Sonnet 5.5 since the 2026-12-07 naturalness eval: p50 3.3 s,
//   p95 3.7 s, max 7.6 s): no SDK retry, so 2 × 1 × 12 s = 24 s. Like the
//   debrief, a transient 429/529 answers 502 and the client retries the turn.
// - hints (Haiku 5.5; 2026-12-07 probe of 15 real ladders, 8 openers + 7
//   mid-conversation, 505-880 output tokens: p50 3.1 s, p95 4.1 s, max 4.1 s):
//   10 s per attempt (≥2× p95) with no SDK retry, so 2 × 1 × 10 s = 20 s. The
//   old 6 s × (1 + 1 SDK retry) left under 1.5× p95 per attempt once ladders
//   grew to 700-900 tokens. A transient 429/529 answers 502; Stuck can retry.
// - debrief (Sonnet 5.5, one call over ≤12 short turns, ~5-10 s typical): no
//   SDK retry, so 2 × 1 × 12 s = 24 s. A transient 429/529 is not retried
//   server-side; the route answers 502, the session stays active and the
//   client can retry /end. If the debrief eval shows calls near 12 s, move
//   /end onto a Function URL (spec: "Latency").
// ---------------------------------------------------------------------------

export const CONVERSATION_LLM_BUDGETS = {
  interlocutor: { timeoutMs: 12_000, maxRetries: 0, attempts: 2 },
  hints: { timeoutMs: 10_000, maxRetries: 0, attempts: 2 },
  debrief: { timeoutMs: 12_000, maxRetries: 0, attempts: 2 },
} as const;

type Budget = (typeof CONVERSATION_LLM_BUDGETS)[keyof typeof CONVERSATION_LLM_BUDGETS];

function clientFor(apiKey: string, budget: Budget) {
  return createObservedClaudeClient(apiKey, { timeout: budget.timeoutMs, maxRetries: budget.maxRetries });
}

// ---------------------------------------------------------------------------
// Request / DB helpers
// ---------------------------------------------------------------------------

export function requestIdOf(c: AppContext): string {
  return (
    (c.env?.event as { requestContext?: { requestId?: string } } | undefined)?.requestContext
      ?.requestId ?? 'local'
  );
}

export function isUniqueViolation(err: unknown): boolean {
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

/** Thrown inside a transaction to roll it back when the session left `active` meanwhile. */
export class SessionClosedError extends Error {
  constructor() {
    super('conversation session is no longer active');
    this.name = 'SessionClosedError';
  }
}

/** The caller's session, or null for a non-uuid, unknown or foreign id. */
export async function loadOwnedSession(userId: string, id: string): Promise<ConversationSession | null> {
  if (!z.string().uuid().safeParse(id).success) return null;
  const rows = await db
    .select()
    .from(conversationSessions)
    .where(and(eq(conversationSessions.id, id), eq(conversationSessions.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function loadTurns(sessionId: string): Promise<ConversationTurn[]> {
  return db
    .select()
    .from(conversationTurns)
    .where(eq(conversationTurns.sessionId, sessionId))
    .orderBy(asc(conversationTurns.idx));
}

/** The idx the next learner turn will take (turns are stored in learner/interlocutor pairs). */
export function nextTurnIdx(turns: Array<Pick<ConversationTurn, 'idx'>>): number {
  return turns.reduce((max, t) => Math.max(max, t.idx), -1) + 1;
}

export type CloseOutcome = 'closed' | 'already-closed' | 'turns-changed';

/**
 * Close an active session with `set`, but only if no turn at or after
 * `snapshotNextIdx` exists: /end builds its debrief from a turn snapshot over
 * several seconds, and a turn that committed meanwhile must not be silently
 * left out of it (`turns-changed` → the caller re-reads and re-runs).
 *
 * The `FOR UPDATE` row lock comes first on purpose. A turn's transaction holds
 * a lock on the session row (FK key-share from its insert, then its own
 * UPDATE) until it commits; waiting for it here means the NOT EXISTS below,
 * a new statement under READ COMMITTED, takes a snapshot that already includes
 * that turn. A single conditional UPDATE would re-check only the locked row
 * after the wait and evaluate the subquery against its stale snapshot.
 */
export async function closeSessionIfUnchanged(
  sessionId: string,
  snapshotNextIdx: number,
  set: Partial<Pick<ConversationSession, 'status' | 'endedAt' | 'debrief' | 'pendingHints'>>,
): Promise<CloseOutcome> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ status: conversationSessions.status })
      .from(conversationSessions)
      .where(eq(conversationSessions.id, sessionId))
      .for('update');
    if (!row || row.status !== 'active') return 'already-closed';
    const updated = await tx
      .update(conversationSessions)
      .set(set)
      .where(
        and(
          eq(conversationSessions.id, sessionId),
          eq(conversationSessions.status, 'active'),
          sql`not exists (select 1 from ${conversationTurns} where ${conversationTurns.sessionId} = ${sessionId} and ${conversationTurns.idx} >= ${snapshotNextIdx})`,
        ),
      )
      .returning({ id: conversationSessions.id });
    return updated.length > 0 ? 'closed' : 'turns-changed';
  });
}

export async function usedToday(userId: string, eventType: MeteredEventType): Promise<number> {
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [{ count: n }] = await db
    .select({ count: count() })
    .from(usageEvents)
    .where(
      and(eq(usageEvents.userId, userId), eq(usageEvents.eventType, eventType), gte(usageEvents.createdAt, oneDayAgo)),
    );
  return Number(n);
}

/**
 * The hint the client reports for this turn, against the pending ladder: a
 * level outside 1-4 drops it; an intentIndex outside the ladder reads as "no
 * intent chosen".
 */
export function clampHint(
  hint: { level: number; intentIndex?: number | null } | undefined,
  ladder: HintLadder,
): NonNullable<ConversationTurn['hints']> | null {
  if (!hint || !Number.isInteger(hint.level) || hint.level < 1 || hint.level > 4) return null;
  const i = hint.intentIndex;
  const intentIndex = typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < ladder.intents.length ? i : null;
  return { ladder, level: hint.level as 1 | 2 | 3 | 4, intentIndex };
}

// ---------------------------------------------------------------------------
// Claude calls
// ---------------------------------------------------------------------------

function traceContext(
  c: AppContext,
  scenario: ConversationScenario,
  feature: 'conversation-interlocutor' | 'conversation-hints' | 'conversation-debrief',
  promptVersion: string,
) {
  return {
    env: (process.env.LANGFUSE_ENV ?? 'dev') as 'prod' | 'dev',
    requestId: requestIdOf(c),
    userId: c.get('userId'),
    language: scenario.language,
    cefrLevel: scenario.cefr as CefrLevel,
    exerciseType: null,
    feature,
    promptVersion,
  };
}

export async function callInterlocutor(
  c: AppContext,
  apiKey: string,
  scenario: ConversationScenario,
  args: { variantId: string; transcript: TranscriptTurn[]; goalsDone: string[]; learnerTurnsLeft: number },
): Promise<InterlocutorReply> {
  const client = clientFor(apiKey, CONVERSATION_LLM_BUDGETS.interlocutor);
  const { result } = await withLlmTrace(
    traceContext(c, scenario, 'conversation-interlocutor', CONVERSATION_INTERLOCUTOR_PROMPT_VERSION),
    () => generateInterlocutorReply(client, { scenario, ...args }),
  );
  return result;
}

export async function callHints(
  c: AppContext,
  apiKey: string,
  scenario: ConversationScenario,
  args: { variantId: string; transcript: TranscriptTurn[]; goalsDone: string[] },
): Promise<HintLadder> {
  const client = clientFor(apiKey, CONVERSATION_LLM_BUDGETS.hints);
  const { result } = await withLlmTrace(
    traceContext(c, scenario, 'conversation-hints', CONVERSATION_HINTS_PROMPT_VERSION),
    () => generateHintLadder(client, { scenario, ...args }),
  );
  return result;
}

export async function callDebrief(
  c: AppContext,
  apiKey: string,
  scenario: ConversationScenario,
  transcript: DebriefTranscriptTurn[],
): Promise<DebriefAnalysis> {
  const client = clientFor(apiKey, CONVERSATION_LLM_BUDGETS.debrief);
  const { result } = await withLlmTrace(
    traceContext(c, scenario, 'conversation-debrief', CONVERSATION_DEBRIEF_PROMPT_VERSION),
    () => generateDebriefAnalysis(client, { scenario, transcript, grammarPointHints: grammarPointHintsFor(scenario) }),
  );
  return result;
}

// ---------------------------------------------------------------------------
// Debrief inputs
// ---------------------------------------------------------------------------

/**
 * Candidate grammar points for the debrief: the scenario's own target points
 * first, then every grammar point of its language at or below its CEFR level.
 * Keys and names only, deduped.
 */
export function grammarPointHintsFor(scenario: ConversationScenario): Array<{ key: string; name: string }> {
  const out: Array<{ key: string; name: string }> = [];
  const seen = new Set<string>();
  const add = (key: string, name: string) => {
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ key, name });
  };
  for (const key of scenario.targetGrammarPoints) {
    const point = getGrammarPoint(key);
    if (point) add(point.key, point.name);
  }
  for (const point of grammarPointsAtOrBelow(scenario.language as Parameters<typeof grammarPointsAtOrBelow>[0], scenario.cefr)) {
    add(point.key, point.name);
  }
  return out;
}

/** A key the curriculum knows, in the scenario's language. */
export function isKnownPointKeyFor(scenario: ConversationScenario): (key: string) => boolean {
  return (key) => getGrammarPoint(key)?.language === scenario.language;
}

/** The stored turns as the debrief's transcript; interlocutor turns carry their clarification flag. */
export function debriefTranscript(
  turns: Array<Pick<ConversationTurn, 'idx' | 'role' | 'text' | 'meta'>>,
): DebriefTranscriptTurn[] {
  return [...turns]
    .sort((a, b) => a.idx - b.idx)
    .map((t) =>
      t.role === 'learner'
        ? { idx: t.idx, role: 'learner' as const, text: t.text }
        : { idx: t.idx, role: 'interlocutor' as const, text: t.text, clarification: t.meta?.clarification === true },
    );
}

// ---------------------------------------------------------------------------
// Audio refs
// ---------------------------------------------------------------------------

const AUDIO_REF = /^(turn|issue|hint|vocab):(\d{1,4})$/;

function hasVoice(language: string): language is ReadingAudioLanguage {
  return Object.prototype.hasOwnProperty.call(READING_VOICE_BY_LANGUAGE, language);
}

/**
 * The text an audio ref points at, read only from stored data (the client
 * names an item, never supplies text). Null for an unknown ref, a missing
 * item, a learner turn, or text Polly cannot voice.
 *
 * - `turn:<idx>` — an interlocutor turn
 * - `issue:<n>` — the debrief's `issues[n].better`
 * - `tip` — the debrief's `naturalTip.better`
 * - `hint:<intentIndex>` — the pending hint ladder's model sentence
 * - `vocab:<i>` — the scenario's `warmupVocab[i].term`
 */
export async function resolveAudioRef(
  session: Pick<ConversationSession, 'id' | 'language' | 'debrief' | 'pendingHints'>,
  scenario: ConversationScenario,
  ref: string,
): Promise<SpokenText | null> {
  let raw: string | undefined;
  if (ref === 'tip') {
    raw = session.debrief?.naturalTip?.better;
  } else {
    const m = AUDIO_REF.exec(ref);
    if (!m) return null;
    const n = Number(m[2]);
    switch (m[1]) {
      case 'turn': {
        const [turn] = await db
          .select()
          .from(conversationTurns)
          .where(and(eq(conversationTurns.sessionId, session.id), eq(conversationTurns.idx, n)))
          .limit(1);
        raw = turn?.role === 'interlocutor' ? turn.text : undefined;
        break;
      }
      case 'issue':
        raw = session.debrief?.issues?.[n]?.better;
        break;
      case 'hint':
        raw = session.pendingHints?.ladder?.intents?.[n]?.model;
        break;
      case 'vocab':
        raw = scenario.warmupVocab[n]?.term;
        break;
    }
  }
  if (typeof raw !== 'string' || !hasVoice(session.language)) return null;
  const text = normalizePassageText(raw);
  if (text.length === 0 || text.length > POLLY_NEURAL_MAX_CHARS) return null;
  return { text, language: session.language };
}

/**
 * `resolvePhraseAudio` deps for a conversation audio ref: the same S3/Polly
 * wiring and `phrase_tts` metering as the drill result-card audio, with the
 * spoken text resolved from the caller's own session by `ref`.
 */
export function conversationAudioDeps(userId: string, sessionId: string, ref: string, plan: Plan): PhraseAudioDeps {
  return {
    loadSpoken: async (_id, uid) => {
      const session = await loadOwnedSession(uid, sessionId);
      if (!session) return null;
      const scenario = getConversationScenario(session.scenarioKey);
      if (!scenario) return null;
      return resolveAudioRef(session, scenario, ref);
    },
    countRecentTts: (uid) => usedToday(uid, 'phrase_tts'),
    limit: () => limitFor('phrase_tts', plan),
    headObjectExists,
    synthesize: synthesizeReadingAudio,
    recordTtsUsage: async (uid) => {
      await db.insert(usageEvents).values({
        userId: uid,
        eventType: 'phrase_tts',
        metadata: { sessionId, ref },
      });
    },
    presign: presignAudioUrl,
  };
}
