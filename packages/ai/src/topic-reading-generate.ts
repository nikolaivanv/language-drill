import type Anthropic from "@anthropic-ai/sdk";
import {
  CefrLevel,
  LANGUAGE_NATIVE_NAME,
  READ_TEXT_MAX_CHARS,
  READING_LENGTH_WORD_TARGETS,
  ReadingCategory,
  ReadingTextLength,
} from "@language-drill/shared";
import type { LearningLanguage } from "@language-drill/shared";

import { applyShaped, extractToolUse, shapeToolRequest } from "./model-request.js";
import { READING_GENERATION_MODEL, READING_GENERATION_TEMPERATURE } from "./reading-generate.js";
import { buildReadingGenerationSystemPrompt } from "./reading-generation-prompts.js";
import { scoreTextLevel } from "./reading-level-check.js";
import { findEveryOccurrence, locateUsedItems, type LocatedItem } from "./topic-reading-ranges.js";

/** Room for a long text plus the list of used items. */
export const TOPIC_READING_MAX_TOKENS = 3000;
/** Total time for both attempts; the API Lambda is killed at 29s. */
export const TOPIC_READING_BUDGET_MS = 24_000;

/**
 * Same tool name as the free-prompt generator, because both share a system
 * prompt that names it.
 */
export const TOPIC_READING_TOOL: Anthropic.Tool = {
  name: "submit_reading_text",
  description: "Submit the generated reading text and the list items it uses.",
  input_schema: {
    type: "object" as const,
    properties: {
      title: { type: "string", description: "A short, natural title in the target language." },
      text: { type: "string", description: "The reading text, entirely in the target language." },
      category: {
        type: "string",
        enum: Object.values(ReadingCategory),
        description: "The form of the text.",
      },
      used: {
        type: "array",
        description: "Every list item the text uses, once each.",
        items: {
          type: "object",
          properties: {
            item: {
              type: "string",
              description: "The item exactly as it stands in the list, without its meaning.",
            },
            pieces: {
              type: "array",
              items: { type: "string" },
              description:
                "The item's words copied exactly as they appear in the text, inflection included. " +
                "One piece when they stand together; several, in order, when other words come between them.",
            },
          },
          required: ["item", "pieces"],
        },
      },
      names: {
        type: "array",
        items: { type: "string" },
        description: "Every name of a person or place in the text, once each, without endings.",
      },
    },
    required: ["title", "text", "category", "used", "names"],
  },
};

export type TopicReadingItem = {
  id: string;
  displayForm: string;
  gloss: string;
  variants: string[];
  avoid: string[];
};

export type GenerateTopicReadingInput = {
  language: LearningLanguage;
  cefr: CefrLevel;
  length: ReadingTextLength;
  topicName: string;
  topicDescription: string;
  /** In priority order, already cut to the number to offer. */
  items: TopicReadingItem[];
  /** How many items the text should use. */
  aim: number;
};

export type GenerateTopicReadingResult = {
  title: string;
  text: string;
  category: ReadingCategory;
  /** Items confirmed in `text`, under the caller's ids. Never empty. */
  located: LocatedItem[];
  difficultyScore: number;
  runsHard: boolean;
  attempts: 1 | 2;
};

/** Every usable draft came back without a single confirmed item. */
export class NoTopicItemsUsedError extends Error {
  constructor() {
    super("topic reading text uses none of the topic's items");
    this.name = "NoTopicItemsUsedError";
  }
}

type RetryReasons = { tooHard: boolean; tooFewItems: boolean; tooLong: boolean };

/**
 * The model names an item by its words, not by a number: with numbers it was
 * seen to slip by one and attach another item's meaning to a word.
 */
const itemKey = (displayForm: string) => displayForm.normalize("NFC").trim().toLowerCase();

export function buildTopicReadingUserPrompt(
  input: GenerateTopicReadingInput,
  retry?: RetryReasons,
): string {
  const { language, cefr, length, topicName, topicDescription, items } = input;
  const words = READING_LENGTH_WORD_TARGETS[length];
  const langName = LANGUAGE_NATIVE_NAME[language];
  const aim = Math.min(input.aim, items.length);

  const list = items.map((item) => {
    const notes = [
      item.variants.length > 0 ? `also counts: ${item.variants.join("; ")}` : null,
      item.avoid.length > 0 ? `never write: ${item.avoid.join("; ")}` : null,
    ].filter((n) => n !== null);
    const suffix = notes.length > 0 ? ` [${notes.join(" | ")}]` : "";
    return `- ${item.displayForm} — ${item.gloss}${suffix}`;
  });

  const corrections = [
    retry?.tooHard
      ? `it was too difficult. Apart from the list items, use only the most common words for ${cefr} and shorter sentences.`
      : null,
    retry?.tooFewItems ? "it used too few list items. Choose a situation where more of them fit naturally." : null,
    retry?.tooLong ? "it was too long." : null,
  ].filter((c) => c !== null);

  return [
    `Write a reading text in ${langName} at CEFR ${cefr}.`,
    `Topic: ${topicName} — ${topicDescription}`,
    `Length: between ${words.min} and ${words.max} words, and under 1900 characters.`,
    "",
    "The learner is studying the items below and should meet them in a natural context.",
    ...list,
    "",
    `Use about ${aim} of them, preferring those earlier in the list.`,
    "- First choose one concrete situation where many of them belong, and the form that suits it " +
      "(story, dialogue, email, news, how-to or a description of daily life). Then write that text.",
    "- The text must read as if written for its own sake. Leave an item out rather than force it in.",
    "- Inflect the items freely. Text in round brackets in an item is a slot or a note: fill it or drop it, never copy it.",
    "- Use an item only with the meaning given here.",
    "- Do not translate, explain, list or highlight the items.",
    "",
    "In `used`, report each list item the text contains, copying its words exactly as they stand in the text. " +
      "Copy only the item's own words, not the words that fill its slots. " +
      "An inflected form counts; a different word of the same family does not " +
      "(a verb is not its noun, an adjective is not its adverb).",
    ...corrections.map((c) => `IMPORTANT: this replaces an earlier version; ${c}`),
  ].join("\n");
}

type Draft = Omit<GenerateTopicReadingResult, "attempts">;

class UnusableDraftError extends Error {
  constructor(message: string, readonly tooLong = false) {
    super(message);
    this.name = "UnusableDraftError";
  }
}

type ReportedItem = { item: string; pieces: string[] };

/**
 * Strict mode should guarantee an array, but models have sent nested lists as a
 * JSON string before; a bad list costs marks, never the text.
 */
function parseUsed(raw: unknown): ReportedItem[] {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  return value.filter(
    (u): u is ReportedItem =>
      typeof u === "object" &&
      u !== null &&
      typeof u.item === "string" &&
      Array.isArray(u.pieces) &&
      u.pieces.every((p: unknown) => typeof p === "string"),
  );
}

async function writeDraft(
  client: Anthropic,
  input: GenerateTopicReadingInput,
  retry: RetryReasons | undefined,
  signal: AbortSignal,
): Promise<Draft> {
  const shaped = shapeToolRequest(READING_GENERATION_MODEL, {
    tool: TOPIC_READING_TOOL,
    thinking: "off",
    temperature: READING_GENERATION_TEMPERATURE,
    strict: true,
  });
  const response = await client.messages.create(
    applyShaped(
      {
        model: READING_GENERATION_MODEL,
        max_tokens: TOPIC_READING_MAX_TOKENS,
        system: [
          {
            type: "text",
            text: await buildReadingGenerationSystemPrompt(),
            cache_control: { type: "ephemeral" },
          },
        ],
        messages: [{ role: "user", content: buildTopicReadingUserPrompt(input, retry) }],
      },
      shaped,
    ),
    { signal },
  );
  if (response.stop_reason === "max_tokens") {
    throw new UnusableDraftError("topic reading text was cut off");
  }

  const raw = extractToolUse(response, TOPIC_READING_TOOL.name, {
    label: "Topic reading generation",
  }) as { title?: unknown; text?: unknown; category?: unknown; used?: unknown; names?: unknown };

  const text = typeof raw.text === "string" ? raw.text.normalize("NFC").trim() : "";
  if (text === "") throw new UnusableDraftError("topic reading text is empty");
  if (text.length > READ_TEXT_MAX_CHARS) {
    throw new UnusableDraftError(`topic reading text has ${text.length} characters`, true);
  }

  const idByForm = new Map(input.items.map((item) => [itemKey(item.displayForm), item.id]));
  const used = parseUsed(raw.used).flatMap(({ item, pieces }) => {
    const id = idByForm.get(itemKey(item));
    return id === undefined ? [] : [{ id, pieces: pieces.map((p) => p.normalize("NFC")) }];
  });
  const located = locateUsedItems(text, used, input.language);
  // A name says nothing about difficulty, and a topic word is marked once but
  // often repeated. Both are rare by frequency, so neither may count.
  const names = Array.isArray(raw.names)
    ? raw.names
        .filter((n): n is string => typeof n === "string")
        .map((n) => n.normalize("NFC").trim())
        .filter((n) => /^\p{Lu}/u.test(n))
    : [];
  const marked = located.flatMap((l) => l.ranges);
  const level = scoreTextLevel({
    language: input.language,
    cefr: input.cefr,
    text,
    excludeRanges: [
      ...marked,
      ...findEveryOccurrence(
        text,
        [...marked.map((r) => text.slice(r.start, r.end)), ...names],
        input.language,
      ),
    ],
  });

  const categories: readonly unknown[] = Object.values(ReadingCategory);
  return {
    title: typeof raw.title === "string" ? raw.title.normalize("NFC").trim() : "",
    text,
    category: categories.includes(raw.category)
      ? (raw.category as ReadingCategory)
      : ReadingCategory.STORY,
    located,
    difficultyScore: level.aboveLevelFraction,
    runsHard: level.tooHard,
  };
}

/** More items wins, but being at the right level matters more than the count. */
function better(first: Draft, second: Draft): Draft {
  if (first.located.length === 0) return second;
  if (second.located.length === 0) return first;
  if (first.runsHard !== second.runsHard) return first.runsHard ? second : first;
  return first.located.length > second.located.length ? first : second;
}

/**
 * Write a reading text around a topic's items and confirm which ones it really
 * contains. Makes at most one further attempt — when the first draft is
 * unusable, too hard, or uses fewer than half of the items aimed for — and only
 * if the time left is at least what the first one took. `elapsedMs` is how long
 * the request had been running already; it comes out of the same budget.
 */
export async function generateTopicReadingText(
  client: Anthropic,
  input: GenerateTopicReadingInput,
  opts: { elapsedMs?: number; now?: () => number } = {},
): Promise<GenerateTopicReadingResult> {
  const { elapsedMs = 0, now = Date.now } = opts;
  const startedAt = now();
  const timeLeft = () => TOPIC_READING_BUDGET_MS - elapsedMs - (now() - startedAt);
  const write = (retry?: RetryReasons) =>
    writeDraft(client, input, retry, AbortSignal.timeout(Math.max(1, timeLeft())));

  let first: Draft | null = null;
  let firstError: unknown;
  try {
    first = await write();
  } catch (err) {
    firstError = err;
  }

  const enough = Math.min(input.aim, input.items.length) / 2;
  const retry: RetryReasons = {
    tooHard: first?.runsHard ?? false,
    tooFewItems: first !== null && first.located.length < enough,
    tooLong: firstError instanceof UnusableDraftError && firstError.tooLong,
  };
  const wantsRetry = first === null || retry.tooHard || retry.tooFewItems;

  let chosen = first;
  let attempts: 1 | 2 = 1;
  if (wantsRetry && timeLeft() >= now() - startedAt) {
    attempts = 2;
    try {
      const second = await write(retry);
      chosen = first === null ? second : better(first, second);
    } catch (err) {
      if (first === null) throw err;
    }
  }

  if (chosen === null) throw firstError;
  if (chosen.located.length === 0) throw new NoTopicItemsUsedError();
  return { ...chosen, attempts };
}
