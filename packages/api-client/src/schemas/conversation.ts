import { z } from 'zod';
import { CefrLevel } from '@language-drill/shared';
import { PhraseAudioResponseSchema } from './exercise';

// Mirrors infra/lambda/src/routes/conversations.ts as built. Hint / debrief
// shapes must stay assignable to `HintIntent` / `DebriefIssue` / `Debrief`
// in @language-drill/shared.

const GlossedTermSchema = z.object({ term: z.string(), glossEn: z.string() });

export const HintIntentSchema = z.object({
  en: z.string(),
  vocab: z.array(GlossedTermSchema),
  frame: z.string(),
  model: z.string(),
});

export const DebriefIssueSchema = z.object({
  kind: z.enum(['breakdown', 'recurring', 'slip']),
  turnIdxs: z.array(z.number().int()),
  learnerText: z.string(),
  better: z.string(),
  explanationEn: z.string(),
  grammarPointKey: z.string().nullable(),
});

export const DebriefSchema = z.object({
  goals: z.array(z.object({ id: z.string(), descriptionEn: z.string(), done: z.boolean() })),
  learnerTurns: z.number().int(),
  hintsUsed: z.number().int(),
  issues: z.array(DebriefIssueSchema),
  naturalTip: z
    .object({ turnIdx: z.number().int(), learnerText: z.string(), better: z.string() })
    .nullable(),
  lookedUpWords: z.array(GlossedTermSchema),
});
export type Debrief = z.infer<typeof DebriefSchema>;

// GET /conversations/scenarios
export const ScenarioSummarySchema = z.object({
  key: z.string(),
  title: z.string(),
  settingEn: z.string(),
  cefr: z.nativeEnum(CefrLevel),
  goalCount: z.number().int(),
  lastResult: z
    .object({
      goalsDone: z.number().int(),
      goalCount: z.number().int(),
      endedAt: z.string(),
    })
    .nullable(),
});
export const ScenarioListSchema = z.object({ scenarios: z.array(ScenarioSummarySchema) });
export type ScenarioSummary = z.infer<typeof ScenarioSummarySchema>;
export type ScenarioList = z.infer<typeof ScenarioListSchema>;

export const ConversationStatusSchema = z.enum(['active', 'completed', 'abandoned']);
export type ConversationStatus = z.infer<typeof ConversationStatusSchema>;

export const TurnViewSchema = z.object({
  idx: z.number().int(),
  role: z.enum(['learner', 'interlocutor']),
  text: z.string(),
});
export type TurnView = z.infer<typeof TurnViewSchema>;

export const GoalsStateSchema = z.record(
  z.string(),
  z.object({ done: z.boolean(), turnIdx: z.number().int().nullable() }),
);
export type GoalsState = z.infer<typeof GoalsStateSchema>;

// GET /conversations/:id, POST /conversations (201)
export const SessionViewSchema = z.object({
  id: z.string(),
  status: ConversationStatusSchema,
  scenario: z.object({
    key: z.string(),
    title: z.string(),
    settingEn: z.string(),
    learnerRoleEn: z.string(),
    cefr: z.nativeEnum(CefrLevel),
    interlocutorName: z.string(),
    interlocutorRoleEn: z.string(),
    goals: z.array(z.object({ id: z.string(), descriptionEn: z.string() })),
    warmupVocab: z.array(GlossedTermSchema),
  }),
  learnerFactsEn: z.array(z.string()),
  goalsState: GoalsStateSchema,
  turns: z.array(TurnViewSchema),
  learnerTurnsLeft: z.number().int(),
  debrief: DebriefSchema.nullable(),
});
export type SessionView = z.infer<typeof SessionViewSchema>;

// POST /conversations/:id/turns
export const TurnResponseSchema = z.object({
  turns: z.array(TurnViewSchema),
  goalsState: GoalsStateSchema,
  shouldEnd: z.boolean(),
  learnerTurnsLeft: z.number().int(),
});
export type TurnResponse = z.infer<typeof TurnResponseSchema>;

// POST /conversations/:id/hints
export const HintsResponseSchema = z.object({
  turnIdx: z.number().int(),
  intents: z.array(HintIntentSchema),
});
export type HintsResponse = z.infer<typeof HintsResponseSchema>;

// POST /conversations/:id/end
export const EndResponseSchema = z.object({
  debrief: DebriefSchema.nullable(),
  status: ConversationStatusSchema,
});
export type EndResponse = z.infer<typeof EndResponseSchema>;

// POST /conversations/:id/audio — same shape as the drill phrase audio.
export const ConversationAudioResponseSchema = PhraseAudioResponseSchema;
export type ConversationAudioResponse = z.infer<typeof ConversationAudioResponseSchema>;

export const SendTurnInputSchema = z.object({
  text: z.string(),
  hint: z.object({ level: z.number(), intentIndex: z.number().nullable() }).optional(),
});
export type SendTurnInput = z.infer<typeof SendTurnInputSchema>;
