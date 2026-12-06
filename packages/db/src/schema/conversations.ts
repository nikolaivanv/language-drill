import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

import { users } from './users';

/**
 * A hint ladder as stored on a row. Structural placeholder: the canonical
 * `HintLadder` type lands in `@language-drill/shared` with the hints task.
 */
type StoredHintLadder = unknown;

export type ConversationGoalsState = Record<string, { done: boolean; turnIdx: number | null }>;

export const conversationSessions = pgTable(
  'conversation_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    language: text('language').notNull(), // uppercase (TR/ES/DE)
    scenarioKey: text('scenario_key').notNull(),
    scenarioVersion: integer('scenario_version').notNull(),
    variantId: text('variant_id').notNull(),
    status: text('status').notNull().default('active'), // active | completed | abandoned
    goalsState: jsonb('goals_state').$type<ConversationGoalsState>().notNull().default({}),
    hintsUsed: integer('hints_used').notNull().default(0),
    // The debrief tool output, verbatim.
    debrief: jsonb('debrief').$type<unknown>(),
    // Hint ladder for the learner turn not yet sent (keeps /hints idempotent per turn).
    pendingHints: jsonb('pending_hints').$type<{ turnIdx: number; ladder: StoredHintLadder }>(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => ({
    userLanguageStartedAtIdx: index('conversation_sessions_user_language_started_at_idx').on(
      table.userId,
      table.language,
      table.startedAt,
    ),
  }),
);

export const conversationTurns = pgTable(
  'conversation_turns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => conversationSessions.id, { onDelete: 'cascade' }),
    idx: integer('idx').notNull(), // 0-based
    role: text('role').notNull(), // learner | interlocutor
    text: text('text').notNull(),
    inputMode: text('input_mode'), // text | voice (learner only)
    // Learner turns: the generated ladder + highest level revealed.
    hints: jsonb('hints').$type<{
      ladder: StoredHintLadder;
      level: 1 | 2 | 3 | 4;
      intentIndex: number | null;
    }>(),
    // Interlocutor turns: tool output used by the debrief.
    meta: jsonb('meta').$type<{ clarification: boolean; goalsCompleted: string[] }>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    sessionIdxUnique: unique('conversation_turns_session_idx_unique').on(
      table.sessionId,
      table.idx,
    ),
  }),
);

export type ConversationSession = typeof conversationSessions.$inferSelect;
export type NewConversationSession = typeof conversationSessions.$inferInsert;
export type ConversationTurn = typeof conversationTurns.$inferSelect;
export type NewConversationTurn = typeof conversationTurns.$inferInsert;
