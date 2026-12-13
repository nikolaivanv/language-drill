import { describe, expect, it, vi } from "vitest";
import {
  CefrLevel,
  Language,
  ReadingCategory,
  ReadingTextLength,
  READ_TEXT_MAX_CHARS,
} from "@language-drill/shared";

// Keep the generator away from Langfuse (mirrors reading-generate.test.ts).
vi.mock("./reading-generation-prompts.js", async (importActual) => {
  const actual = await importActual<typeof import("./reading-generation-prompts.js")>();
  return { ...actual, buildReadingGenerationSystemPrompt: vi.fn(async () => "SYSTEM PROMPT") };
});

import {
  NoTopicItemsUsedError,
  TOPIC_READING_TOOL,
  buildTopicReadingUserPrompt,
  generateTopicReadingText,
  type GenerateTopicReadingInput,
} from "./topic-reading-generate.js";

// Six everyday items, so a text holding them is well within A2.
const WORDS = ["casa", "perro", "agua", "mujer", "libro", "noche"];
const uuid = (i: number) => `00000000-0000-4000-8000-00000000000${i}`;

const input = (over: Partial<GenerateTopicReadingInput> = {}): GenerateTopicReadingInput => ({
  language: Language.ES,
  cefr: CefrLevel.A2,
  length: ReadingTextLength.SHORT,
  topicName: "At home",
  topicDescription: "Rooms and daily life at home.",
  items: WORDS.map((w, i) => ({
    id: uuid(i + 1),
    displayForm: w,
    gloss: `gloss of ${w}`,
    variants: [],
    avoid: [],
  })),
  aim: 6,
  ...over,
});

type Reply = {
  text?: string;
  used?: unknown;
  names?: unknown;
  stop?: string;
  noTool?: boolean;
  error?: Error;
  /** Advance the fake clock by this much before replying. */
  takesMs?: number;
};

/** The first `n` words used in one easy sentence each. */
const easy = (n: number, tail = ""): Reply => ({
  text: WORDS.slice(0, n).map((w) => `Es la ${w}.`).join(" ") + ` Todo es bueno.${tail}`,
  used: WORDS.slice(0, n).map((w) => ({ item: w, pieces: [w] })),
});

const HARD = " Idiosincrasia epistemológica hermenéutica contemporánea subvierte paradigma ontológico.";

function setup(replies: Reply[]) {
  let clock = 0;
  const create = vi.fn(async (_body: unknown, _opts?: { signal?: AbortSignal }) => {
    const r = replies[create.mock.calls.length - 1];
    if (!r) throw new Error("unexpected extra call");
    clock += r.takesMs ?? 1000;
    if (r.error) throw r.error;
    return {
      stop_reason: r.stop ?? "tool_use",
      content: r.noTool
        ? [{ type: "text", text: "sorry" }]
        : [
            {
              type: "tool_use",
              name: TOPIC_READING_TOOL.name,
              input: {
                title: "Título",
                text: r.text,
                category: ReadingCategory.STORY,
                used: r.used ?? [],
                names: r.names ?? [],
              },
            },
          ],
    };
  });
  const run = (over: Partial<GenerateTopicReadingInput> = {}, elapsedMs?: number) =>
    generateTopicReadingText({ messages: { create } } as never, input(over), {
      now: () => clock,
      elapsedMs,
    });
  return { create, run };
}

const promptOf = (create: ReturnType<typeof setup>["create"], call: number) =>
  (create.mock.calls[call][0] as { messages: Array<{ content: string }> }).messages[0].content;

describe("generateTopicReadingText", () => {
  it("returns the text with its items located under the caller's ids", async () => {
    const { create, run } = setup([easy(6)]);
    const result = await run();
    expect(create).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ title: "Título", category: "story", attempts: 1, runsHard: false });
    expect(result.located.map((l) => l.id)).toEqual([1, 2, 3, 4, 5, 6].map(uuid));
    const [first] = result.located;
    expect(result.text.slice(first.ranges[0].start, first.ranges[0].end)).toBe("casa");
  });

  it("ignores items that were not offered or are not in the text", async () => {
    const reply = easy(4);
    const { run } = setup([
      {
        ...reply,
        used: [
          ...(reply.used as unknown[]),
          { item: "bueno", pieces: ["bueno"] },
          { item: "libro", pieces: ["libro"] },
        ],
      },
    ]);
    expect((await run()).located.map((l) => l.id)).toEqual([1, 2, 3, 4].map(uuid));
  });

  it("reads `used` sent as a JSON string, and survives malformed entries", async () => {
    const reply = easy(4);
    const { run } = setup([{ ...reply, used: JSON.stringify(reply.used) }]);
    expect((await run()).located).toHaveLength(4);

    const { run: runMalformed } = setup([
      { ...reply, used: [...(reply.used as unknown[]), null, { item: 5 }, { item: "libro", pieces: "libro" }] },
    ]);
    expect((await runMalformed()).located).toHaveLength(4);
  });

  it("returns the text in composed Unicode so offsets match what is displayed", async () => {
    const { run } = setup([
      {
        text: "Es la casa. Es el más bueno.",
        used: [
          { item: "casa", pieces: ["casa"] },
          { item: "perro", pieces: ["más"] },
        ],
      },
    ]);
    const result = await run({ aim: 2 });
    expect(result.text).toBe("Es la casa. Es el más bueno.");
    const [, second] = result.located;
    expect(result.text.slice(second.ranges[0].start, second.ranges[0].end)).toBe("más");
  });

  it("tries again when fewer than half of the aimed items are kept", async () => {
    const { create, run } = setup([easy(2), easy(4)]);
    const result = await run();
    expect(create).toHaveBeenCalledTimes(2);
    expect(result.located).toHaveLength(4);
    expect(result.attempts).toBe(2);
  });

  it("keeps the first draft when the second has fewer items", async () => {
    const { run } = setup([easy(2), easy(1)]);
    expect((await run()).located).toHaveLength(2);
  });

  it("accepts exactly half", async () => {
    const { create, run } = setup([easy(3)]);
    expect((await run()).located).toHaveLength(3);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("measures half against a small topic's own size", async () => {
    const { create, run } = setup([easy(2)]);
    await run({ items: input().items.slice(0, 4) });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("does not count rare topic items as difficulty", async () => {
    const rare = ["idiosincrasia", "hermenéutica", "epistemología"];
    const { create, run } = setup([
      {
        text: `Es la ${rare[0]}. Es la ${rare[1]}. Es la ${rare[2]}. La casa es grande.`,
        used: rare.map((w) => ({ item: w, pieces: [w] })),
      },
    ]);
    const result = await run({
      aim: 3,
      items: rare.map((w, i) => ({ id: uuid(i + 1), displayForm: w, gloss: w, variants: [], avoid: [] })),
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(result.runsHard).toBe(false);
  });

  it("does not count repeated topic items or names as difficulty", async () => {
    const reply = {
      text: "Es la hermenéutica. La hermenéutica de Wenceslao es buena. Wenceslao va a Villarriba.",
      used: [{ item: "hermenéutica", pieces: ["hermenéutica"] }],
      names: ["Wenceslao", "Villarriba"],
    };
    const items = [
      { id: uuid(1), displayForm: "hermenéutica", gloss: "hermeneutics", variants: [], avoid: [] },
    ];
    const { create, run } = setup([reply]);
    const result = await run({ items });
    expect(create).toHaveBeenCalledTimes(1);
    expect(result.difficultyScore).toBe(0);
    // Only the first place is marked for the reader.
    expect(result.located).toEqual([{ id: uuid(1), ranges: [{ start: 6, end: 18 }] }]);
  });

  it("still counts a rare ordinary word reported as a name", async () => {
    const text = "Es la casa. La hermenéutica es buena.";
    const { run } = setup([
      { text, used: [{ item: "casa", pieces: ["casa"] }], names: ["hermenéutica"] },
      { text, used: [{ item: "casa", pieces: ["casa"] }], names: ["hermenéutica"] },
    ]);
    expect((await run({ aim: 1 })).difficultyScore).toBeGreaterThan(0);
  });

  it("matches a reported item whatever its case", async () => {
    const { run } = setup([{ text: "Es la casa.", used: [{ item: " Casa ", pieces: ["casa"] }] }]);
    expect((await run({ aim: 1 })).located.map((l) => l.id)).toEqual([uuid(1)]);
  });

  it("prefers a draft at level over a harder one with more items", async () => {
    const { run } = setup([easy(5, HARD), easy(3)]);
    const result = await run();
    expect(result.runsHard).toBe(false);
    expect(result.located).toHaveLength(3);
  });

  it("prefers a hard draft with items over an easy one with none", async () => {
    const { run } = setup([easy(5, HARD), { ...easy(5), used: [] }]);
    expect((await run()).located).toHaveLength(5);
  });

  it("flags the text when both drafts run hard", async () => {
    const { run } = setup([easy(5, HARD), easy(5, HARD)]);
    expect((await run()).runsHard).toBe(true);
  });

  it("skips the second attempt when there is no time for it", async () => {
    const { create, run } = setup([{ ...easy(2), takesMs: 13_000 }]);
    expect((await run()).located).toHaveLength(2);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("counts the time the request had already taken", async () => {
    const reply = { ...easy(2), takesMs: 10_000 };
    const fresh = setup([reply, easy(4)]);
    await fresh.run();
    expect(fresh.create).toHaveBeenCalledTimes(2);
    const late = setup([reply]);
    await late.run({}, 5_000);
    expect(late.create).toHaveBeenCalledTimes(1);
  });

  it("gives every call an abort signal", async () => {
    const { create, run } = setup([easy(2), easy(4)]);
    await run();
    for (const [, opts] of create.mock.calls) expect(opts?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each<[string, Reply]>([
    ["is cut off", { ...easy(6), stop: "max_tokens" }],
    ["is too long to open in the reader", { ...easy(6), text: "a".repeat(READ_TEXT_MAX_CHARS + 1) }],
    ["is empty", { ...easy(6), text: "  " }],
    ["has no tool call", { noTool: true, stop: "end_turn" }],
    ["fails outright", { error: new Error("529") }],
  ])("replaces a draft that %s", async (_name, bad) => {
    const { create, run } = setup([bad, easy(4)]);
    expect((await run()).located).toHaveLength(4);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("falls back to the first draft when the second attempt fails", async () => {
    const { run } = setup([easy(2), { error: new Error("529") }]);
    expect((await run()).located).toHaveLength(2);
  });

  it("rejects when both attempts fail", async () => {
    const { run } = setup([{ error: new Error("first") }, { error: new Error("second") }]);
    await expect(run()).rejects.toThrow("second");
  });

  it("rejects when no draft uses any item", async () => {
    const none = { ...easy(6), used: [] };
    const { run } = setup([none, none]);
    await expect(run()).rejects.toBeInstanceOf(NoTopicItemsUsedError);
  });

  it("tells the second attempt what was wrong with the first", async () => {
    const { create, run } = setup([easy(2), easy(4)]);
    await run();
    expect(promptOf(create, 0)).not.toContain("IMPORTANT");
    expect(promptOf(create, 1)).toContain("IMPORTANT");
  });
});

describe("buildTopicReadingUserPrompt", () => {
  it("gives the topic, the length window and every item, without database ids", () => {
    const items = input().items;
    items[0] = { ...items[0], variants: ["el hogar"], avoid: ["la domus"] };
    const prompt = buildTopicReadingUserPrompt(input({ items }));
    for (const s of ["At home", "Rooms and daily life", "A2", "between 60 and 100 words", "el hogar", "la domus"]) {
      expect(prompt).toContain(s);
    }
    for (const w of WORDS) expect(prompt).toContain(w);
    expect(prompt).not.toContain(uuid(1));
  });
});
