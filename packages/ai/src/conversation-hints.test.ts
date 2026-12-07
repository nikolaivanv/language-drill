import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import type { ConversationScenario } from "@language-drill/shared";
import { getConversationScenario } from "@language-drill/shared/conversation-scenarios";

import {
  CONVERSATION_HINTS_MODEL,
  CONVERSATION_HINTS_PROMPT_VERSION,
  CONVERSATION_HINTS_SYSTEM_PROMPT,
  CONVERSATION_HINTS_TOOL,
  CONVERSATION_HINTS_TOOL_NAME,
  buildHintsUserPrompt,
  generateHintLadder,
  parseHintLadder,
  type TranscriptTurn,
} from "./index.js";
import { requestShape } from "./test-utils/request-shape";

function scenario(key: string): ConversationScenario {
  const s = getConversationScenario(key);
  if (!s) throw new Error(`missing scenario ${key}`);
  return s;
}

const pharmacy = scenario("es-b1-pharmacy");
const variant = pharmacy.variants.find((v) => v.id === "sore-throat")!;

const transcript: TranscriptTurn[] = [
  { idx: 0, role: "interlocutor", text: "Buenos días, ¿qué le pongo?" },
  { idx: 1, role: "learner", text: "Hola, me duele la garganta." },
  { idx: 2, role: "interlocutor", text: "¿Desde cuándo le pasa?" },
];

const intent = (n: number) => ({
  en: `Say thing ${n}`,
  vocab: [{ term: "desde ayer", glossEn: "since yesterday" }],
  frame: "Me duele ___ desde ___.",
  model: `Me duele la garganta desde ayer ${n}.`,
});

describe("parseHintLadder", () => {
  it("keeps 2-4 intents, truncating extras", () => {
    const six = { intents: [1, 2, 3, 4, 5, 6].map(intent) };
    expect(parseHintLadder(six).intents).toHaveLength(4);
    expect(parseHintLadder({ intents: [intent(1), intent(2)] }).intents).toHaveLength(2);
  });

  it("drops an intent missing en/frame/model", () => {
    const { en: _en, ...noEn } = intent(2);
    const { frame: _f, ...noFrame } = intent(3);
    const { model: _m, ...noModel } = intent(4);
    const out = parseHintLadder({ intents: [intent(1), noEn, noFrame, noModel, intent(5)] });
    expect(out.intents.map((i) => i.en)).toEqual(["Say thing 1", "Say thing 5"]);
  });

  it("keeps at most 5 vocab per intent and drops vocab without a gloss", () => {
    const vocab = [
      { term: "a", glossEn: "A" },
      { term: "b", glossEn: "" },
      { term: "c" },
      { term: "d", glossEn: "D" },
      { term: "e", glossEn: "E" },
      { term: "f", glossEn: "F" },
      { term: "g", glossEn: "G" },
      { term: "h", glossEn: "H" },
    ];
    const out = parseHintLadder({ intents: [{ ...intent(1), vocab }, intent(2)] });
    expect(out.intents[0].vocab.map((v) => v.term)).toEqual(["a", "d", "e", "f", "g"]);
  });

  it("throws when fewer than 2 valid intents remain", () => {
    expect(() => parseHintLadder({ intents: [intent(1)] })).toThrow();
    expect(() => parseHintLadder({ intents: [intent(1), { en: "x" }] })).toThrow();
    expect(() => parseHintLadder({})).toThrow();
    expect(() => parseHintLadder(null)).toThrow();
  });

  it("accepts intents sent as a JSON-encoded string", () => {
    expect(parseHintLadder({ intents: JSON.stringify([intent(1), intent(2)]) }).intents).toHaveLength(2);
  });
});

describe("buildHintsUserPrompt", () => {
  const args = { scenario: pharmacy, variantId: "sore-throat", transcript, goalsDone: ["remedy"] };

  it("uses only the learner's facts, never interlocutorFacts", () => {
    const text = buildHintsUserPrompt(args);
    for (const f of variant.learnerFactsEn) expect(text).toContain(f);
    for (const f of variant.interlocutorFacts) expect(text).not.toContain(f);
    for (const g of pharmacy.goals) expect(text).not.toContain(g.doneWhenEn);
  });

  it("lists the unmet goals", () => {
    const text = buildHintsUserPrompt(args);
    const unmet = pharmacy.goals.filter((g) => g.id !== "remedy");
    expect(unmet.length).toBeGreaterThan(0);
    for (const g of unmet) expect(text).toContain(g.descriptionEn);
    expect(text).not.toContain(pharmacy.goals.find((g) => g.id === "remedy")!.descriptionEn);
  });

  it("includes the transcript in order, the register and the level", () => {
    const text = buildHintsUserPrompt(args);
    expect(text.indexOf(transcript[0].text)).toBeLessThan(text.indexOf(transcript[2].text));
    expect(text).toContain("usted");
    expect(text).toContain("B1");
  });

  it("throws on an unknown variant", () => {
    expect(() => buildHintsUserPrompt({ ...args, variantId: "nope" })).toThrow(/variant/);
  });
});

describe("conversation hints system prompt", () => {
  it("states the rules, names the tool and stays generic", () => {
    for (const phrase of ["3-8 words", "___", "persona sheet", "CEFR"]) {
      expect(CONVERSATION_HINTS_SYSTEM_PROMPT).toContain(phrase);
    }
    expect(CONVERSATION_HINTS_SYSTEM_PROMPT).toContain(CONVERSATION_HINTS_TOOL_NAME);
    expect(CONVERSATION_HINTS_SYSTEM_PROMPT).not.toContain("Carmen");
  });

  it("has a dated version", () => {
    expect(CONVERSATION_HINTS_PROMPT_VERSION).toBe("conversation-hints@2026-12-07");
  });
});

describe("generateHintLadder", () => {
  const usage = { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const toolReply = (input: unknown) => ({
    stop_reason: "tool_use",
    usage,
    content: [{ type: "tool_use", name: CONVERSATION_HINTS_TOOL_NAME, input }],
  });
  const good = { intents: [intent(1), intent(2), intent(3)] };
  const args = { scenario: pharmacy, variantId: "sore-throat", transcript, goalsDone: [] };

  it("uses Haiku 5.5, forces the tool, caches the system prompt and parses", async () => {
    const create = vi.fn().mockResolvedValue(toolReply(good));
    const client = { messages: { create } } as unknown as Anthropic;
    const out = await generateHintLadder(client, args);
    const req = create.mock.calls[0][0];
    expect(CONVERSATION_HINTS_MODEL).toBe("claude-haiku-5-5");
    expect(req.model).toBe("claude-haiku-5-5");
    expect(req.tool_choice).toEqual({ type: "tool", name: CONVERSATION_HINTS_TOOL_NAME });
    expect(req.thinking).toBeUndefined();
    expect(req.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(req.system[0].text).toBe(CONVERSATION_HINTS_SYSTEM_PROMPT);
    expect(req.messages[0].content).toBe(buildHintsUserPrompt(args));
    expect(out.result.intents).toHaveLength(3);
    expect(out.tokenUsage.inputTokens).toBe(100);
  });

  it("retries once on an unusable ladder, summing usage", async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce(toolReply({ intents: [intent(1)] }))
      .mockResolvedValueOnce(toolReply(good));
    const client = { messages: { create } } as unknown as Anthropic;
    const out = await generateHintLadder(client, args);
    expect(create).toHaveBeenCalledTimes(2);
    expect(out.tokenUsage.inputTokens).toBe(200);
  });

  it("throws when the retry fails too", async () => {
    const create = vi.fn().mockResolvedValue(toolReply({ intents: [] }));
    const client = { messages: { create } } as unknown as Anthropic;
    await expect(generateHintLadder(client, args)).rejects.toThrow();
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("names max_tokens when the reply was truncated to an empty input", async () => {
    const create = vi.fn().mockResolvedValue({ ...toolReply({}), stop_reason: "max_tokens" });
    const client = { messages: { create } } as unknown as Anthropic;
    await expect(generateHintLadder(client, args)).rejects.toThrow(/max_tokens/);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("request shape for the default model", async () => {
    const create = vi.fn().mockResolvedValue(toolReply(good));
    const client = { messages: { create } } as unknown as Anthropic;
    await generateHintLadder(client, args);
    expect(requestShape(create.mock.calls[0][0])).toEqual({
      model: "claude-haiku-5-5",
      max_tokens: 2000,
      system: [{ type: "text", cache_control: { type: "ephemeral" } }],
      tools: [
        { name: CONVERSATION_HINTS_TOOL_NAME, strict: null, input_schema: CONVERSATION_HINTS_TOOL.input_schema },
      ],
      tool_choice: { type: "tool", name: CONVERSATION_HINTS_TOOL_NAME },
      temperature: null,
      thinking: null,
      output_config: null,
    });
  });
});
