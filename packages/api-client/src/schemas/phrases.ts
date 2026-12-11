import { z } from 'zod';
import { CoverageStateSchema } from './vocab';

// Mirrors infra/lambda/src/routes/phrases.ts. A phrase topic is a curriculum
// entry of kind 'phrases'; its phrases are approved vocab_target rows.

export const PhraseTopicSummarySchema = z.object({
  key: z.string(),
  name: z.string(),
  cefrLevel: z.string(),
  skeletonSlug: z.string().nullable(),
  scenarioKeys: z.array(z.string()),
  total: z.number().int().min(0),
  available: z.number().int().min(0),
  practiced: z.number().int().min(0),
  strong: z.number().int().min(0),
});
export type PhraseTopicSummary = z.infer<typeof PhraseTopicSummarySchema>;

export const PhraseTopicsResponseSchema = z.object({
  topics: z.array(PhraseTopicSummarySchema),
});
export type PhraseTopicsResponse = z.infer<typeof PhraseTopicsResponseSchema>;

export const PhraseSchema = z.object({
  id: z.string(),
  displayForm: z.string(),
  gloss: z.string(),
  variants: z.array(z.string()),
  avoid: z.array(z.string()),
  exampleSentence: z.string(),
  state: CoverageStateSchema,
});
export type Phrase = z.infer<typeof PhraseSchema>;

export const PhraseTopicDetailSchema = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string(),
  cefrLevel: z.string(),
  scenarioKeys: z.array(z.string()),
  phrases: z.array(PhraseSchema),
});
export type PhraseTopicDetail = z.infer<typeof PhraseTopicDetailSchema>;
