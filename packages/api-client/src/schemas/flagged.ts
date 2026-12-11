import { z } from 'zod';

export const ResolveOutcomeSchema = z.enum([
  'approved', 'rejected', 'demoted', 'not_found', 'already_resolved',
]);
export type ResolveOutcome = z.infer<typeof ResolveOutcomeSchema>;

export const ResolveResponseSchema = z.object({ outcome: ResolveOutcomeSchema });

export const FlaggedReasonSchema = z.object({ code: z.string(), detail: z.string().optional() });
export type FlaggedReason = z.infer<typeof FlaggedReasonSchema>;

export const FlaggedExerciseSchema = z.object({
  id: z.string(),
  language: z.string().nullable(),
  level: z.string().nullable(),
  type: z.string().nullable(),
  grammarPointKey: z.string().nullable(),
  contentJson: z.unknown(),
  qualityScore: z.number().nullable(),
  flaggedReasons: z.array(FlaggedReasonSchema),
  generatedAt: z.string().nullable(),
});
export type FlaggedExercise = z.infer<typeof FlaggedExerciseSchema>;
export const FlaggedExercisesResponseSchema = z.object({
  items: z.array(FlaggedExerciseSchema),
  total: z.number(),
});

export const FlaggedTheorySchema = z.object({
  id: z.string(),
  language: z.string().nullable(),
  level: z.string().nullable(),
  grammarPointKey: z.string().nullable(),
  topicId: z.string().nullable(),
  contentJson: z.unknown(),
  qualityScore: z.number().nullable(),
  flaggedReasons: z.array(FlaggedReasonSchema),
  generatedAt: z.string().nullable(),
});
export type FlaggedTheory = z.infer<typeof FlaggedTheorySchema>;
export const FlaggedTheoryResponseSchema = z.object({
  items: z.array(FlaggedTheorySchema),
  total: z.number(),
});

export type FlaggedExerciseFilters = {
  language?: string; level?: string; type?: string; grammarPoint?: string;
};
export type FlaggedTheoryFilters = {
  language?: string; level?: string; grammarPoint?: string;
};

export const FlaggedVocabItemSchema = z.object({
  id: z.string(),
  language: z.string(),
  level: z.string(),
  umbrellaKey: z.string(),
  lemma: z.string(),
  displayForm: z.string(),
  gloss: z.string(),
  exampleSentence: z.string(),
  pos: z.string().nullable(),
  variants: z.array(z.string()),
  avoid: z.array(z.string()),
  source: z.string(),
  createdAt: z.string(),
});
export type FlaggedVocabItem = z.infer<typeof FlaggedVocabItemSchema>;
export const FlaggedVocabResponseSchema = z.object({
  items: z.array(FlaggedVocabItemSchema),
  total: z.number(),
});

export const EditFlaggedVocabResponseSchema = z.object({
  outcome: z.enum(['edited', 'approved', 'not_found', 'already_resolved']),
  item: FlaggedVocabItemSchema.optional(),
});
export type EditFlaggedVocabResponse = z.infer<typeof EditFlaggedVocabResponseSchema>;

export const ApproveAllFlaggedVocabResponseSchema = z.object({ approved: z.number() });

export type FlaggedVocabFilters = {
  language?: string; level?: string; umbrella?: string; kind: 'vocab' | 'phrase';
};
/** Editable fields only; lemma/language/umbrella/pos are immutable server-side. */
export type FlaggedVocabEdit = {
  displayForm?: string;
  gloss?: string;
  exampleSentence?: string;
  variants?: string[];
  avoid?: string[];
  /** Approve in the same write. */
  approve?: boolean;
};
