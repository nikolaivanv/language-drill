import { z } from "zod";
import { ReadingTextLength } from "./read";

// ---------------------------------------------------------------------------
// Topic reading — texts generated around a vocabulary or phrase topic
// ---------------------------------------------------------------------------
// `ReadingTopic` is the snapshot a generated topic text carries: which curated
// items it really contains and where. It travels on the generate response, is
// saved on `read_entries.topic`, and drives the reader's marks — a snapshot, so
// a reopened text keeps its marks even after the topic's list is edited.
// ---------------------------------------------------------------------------

export const ReadingTopicRangeSchema = z
  .object({
    start: z.number().int().nonnegative(),
    end: z.number().int().positive(),
  })
  .refine((r) => r.end > r.start, { message: "range must not be empty" });

export const ReadingTopicItemSchema = z.object({
  /** `vocab_target.id`. */
  targetId: z.string().uuid(),
  displayForm: z.string().min(1),
  gloss: z.string().min(1),
  variants: z.array(z.string()),
  exampleSentence: z.string(),
  /**
   * Character offsets of the item in the text, in order. More than one when
   * other words come between its parts ("ruft … an").
   */
  ranges: z.array(ReadingTopicRangeSchema).min(1),
});

export type ReadingTopicItem = z.infer<typeof ReadingTopicItemSchema>;

export const ReadingTopicSchema = z.object({
  umbrellaKey: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(["vocab", "phrases"]),
  items: z.array(ReadingTopicItemSchema).min(1).max(20),
});

export type ReadingTopic = z.infer<typeof ReadingTopicSchema>;

/**
 * Items per length tier: how many a text aims to use, and how many the writer
 * is offered so it can choose a set that fits one coherent situation.
 */
export const READING_TOPIC_ITEM_COUNTS: Record<
  ReadingTextLength,
  { aim: number; offered: number }
> = {
  [ReadingTextLength.SHORT]: { aim: 6, offered: 10 },
  [ReadingTextLength.MEDIUM]: { aim: 9, offered: 15 },
  [ReadingTextLength.LONG]: { aim: 12, offered: 20 },
};

/** True when every range of every item lies inside `text`. */
export function readingTopicFitsText(topic: ReadingTopic, text: string): boolean {
  return topic.items.every((item) => item.ranges.every((r) => r.end <= text.length));
}
