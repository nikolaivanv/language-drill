import { describe, expect, it } from "vitest";

import {
  READING_TOPIC_ITEM_COUNTS,
  ReadingTextLength,
  ReadingTopicSchema,
  readingTopicFitsText,
  type ReadingTopic,
} from "./index";

const topic = (ranges: Array<{ start: number; end: number }>): ReadingTopic => ({
  umbrellaKey: "es-b1-phrases-restaurant-cafe",
  name: "At a restaurant",
  kind: "phrases",
  items: [
    {
      targetId: "11111111-1111-4111-8111-111111111111",
      displayForm: "pedir la cuenta",
      gloss: "to ask for the bill",
      variants: [],
      exampleSentence: "Pedimos la cuenta.",
      ranges,
    },
  ],
});

describe("READING_TOPIC_ITEM_COUNTS", () => {
  it("pins how many items each length aims for and offers", () => {
    expect(READING_TOPIC_ITEM_COUNTS).toEqual({
      [ReadingTextLength.SHORT]: { aim: 6, offered: 10 },
      [ReadingTextLength.MEDIUM]: { aim: 9, offered: 15 },
      [ReadingTextLength.LONG]: { aim: 12, offered: 20 },
    });
  });
});

describe("ReadingTopicSchema", () => {
  it("accepts a topic whose items carry character ranges", () => {
    expect(ReadingTopicSchema.parse(topic([{ start: 0, end: 5 }]))).toEqual(
      topic([{ start: 0, end: 5 }]),
    );
  });

  it("rejects an empty or backwards range", () => {
    expect(ReadingTopicSchema.safeParse(topic([{ start: 5, end: 5 }])).success).toBe(false);
    expect(ReadingTopicSchema.safeParse(topic([{ start: 6, end: 5 }])).success).toBe(false);
  });

  it("rejects an item with no ranges and a topic with no items", () => {
    expect(ReadingTopicSchema.safeParse(topic([])).success).toBe(false);
    expect(
      ReadingTopicSchema.safeParse({ ...topic([{ start: 0, end: 1 }]), items: [] }).success,
    ).toBe(false);
  });
});

describe("readingTopicFitsText", () => {
  it("is true when every range lies inside the text", () => {
    expect(readingTopicFitsText(topic([{ start: 0, end: 5 }]), "hola!")).toBe(true);
  });

  it("is false when any range ends past the text", () => {
    expect(
      readingTopicFitsText(topic([{ start: 0, end: 2 }, { start: 3, end: 6 }]), "hola!"),
    ).toBe(false);
  });
});
