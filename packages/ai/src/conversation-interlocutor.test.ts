import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import type { ConversationScenario } from "@language-drill/shared";
import { JUDGE_ONLY_FACT_PREFIX, getConversationScenario } from "@language-drill/shared/conversation-scenarios";

import {
  CONVERSATION_INTERLOCUTOR_EFFORT,
  CONVERSATION_INTERLOCUTOR_MODEL,
  CONVERSATION_INTERLOCUTOR_PROMPT_VERSION,
  CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT,
  CONVERSATION_INTERLOCUTOR_TOOL,
  CONVERSATION_INTERLOCUTOR_TOOL_NAME,
  NoToolCallError,
  buildInterlocutorUserPrompt,
  generateInterlocutorReply,
  parseInterlocutorReply,
  type TranscriptTurn,
} from "./index.js";
import { requestShape } from "./test-utils/request-shape";

function scenario(key: string): ConversationScenario {
  const s = getConversationScenario(key);
  if (!s) throw new Error(`missing scenario ${key}`);
  return s;
}

const pharmacy = scenario("es-b1-pharmacy");
const landlord = scenario("es-b2-landlord-repair");

const pharmacyTranscript: TranscriptTurn[] = [
  { idx: 0, role: "interlocutor", text: "Buenos días, ¿qué le pongo?" },
  { idx: 1, role: "learner", text: "Hola, me duele la garganta y tengo fiebre." },
  { idx: 2, role: "interlocutor", text: "¿Desde cuándo le pasa?" },
  { idx: 3, role: "learner", text: "Desde ayer." },
];

describe("parseInterlocutorReply", () => {
  const ids = ["g1", "g2"];

  it("drops unknown goal ids", () => {
    const r = parseInterlocutorReply(
      { reply: "Vale.", goalsCompleted: ["g1", "zz"], clarification: false, shouldEnd: false },
      ids,
    );
    expect(r.goalsCompleted).toEqual(["g1"]);
  });

  it("dedupes goal ids", () => {
    const r = parseInterlocutorReply(
      { reply: "Vale.", goalsCompleted: ["g2", "g1", "g2"], clarification: false, shouldEnd: false },
      ids,
    );
    expect(r.goalsCompleted).toEqual(["g2", "g1"]);
  });

  it("throws on empty reply", () => {
    expect(() =>
      parseInterlocutorReply({ reply: "   \n", goalsCompleted: [], clarification: false, shouldEnd: false }, ids),
    ).toThrow();
    expect(() => parseInterlocutorReply({ goalsCompleted: [] }, ids)).toThrow();
    expect(() => parseInterlocutorReply("x", ids)).toThrow();
    expect(() => parseInterlocutorReply(null, ids)).toThrow();
  });

  it("coerces missing booleans to false", () => {
    expect(parseInterlocutorReply({ reply: " ¿Perdone? " }, ids)).toEqual({
      reply: "¿Perdone?",
      goalsCompleted: [],
      clarification: false,
      shouldEnd: false,
    });
  });

  it("accepts goalsCompleted sent as a JSON-encoded string array", () => {
    expect(
      parseInterlocutorReply({ reply: "Vale.", goalsCompleted: '["g2"]', clarification: false, shouldEnd: false }, ids)
        .goalsCompleted,
    ).toEqual(["g2"]);
    expect(
      parseInterlocutorReply({ reply: "Vale.", goalsCompleted: "not json", clarification: false, shouldEnd: false }, ids)
        .goalsCompleted,
    ).toEqual([]);
  });

  it("keeps true booleans and ignores non-string goal entries", () => {
    expect(
      parseInterlocutorReply({ reply: "Adiós.", goalsCompleted: ["g1", 3, null], clarification: true, shouldEnd: true }, ids),
    ).toEqual({ reply: "Adiós.", goalsCompleted: ["g1"], clarification: true, shouldEnd: true });
  });
});

describe("conversation interlocutor system prompt", () => {
  it("states the hard rules", () => {
    for (const phrase of [
      "at most 2 sentences",
      "never praise",
      "never teach",
      "never switch to English",
      "ask for clarification",
      "neutral, everyday tone",
      "no exclamation-heavy friendliness",
    ]) {
      expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).toContain(phrase);
    }
  });

  it("bans unrequested extras, recaps and grade-like acknowledgements", () => {
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).toContain("do not add information or offers the learner did not ask for");
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).toContain("never read back everything agreed so far");
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).toContain(
      'Never open a reply with "Perfecto", "Muy bien" or "Estupendo"',
    );
  });

  it("lets the opener state what the character came for when they started the conversation", () => {
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).toContain(
      "Reveal none of your facts unless your character would naturally state it as their opening",
    );
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).not.toContain("Reveal none of your facts, and");
    // When the learner holds the information (role reversal), the character asks its own questions.
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).toContain("when you are the one who needs something");
  });

  it("makes scene actions happen through speech and keeps judge-only facts unsaid", () => {
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).toContain(
      "Things that happen in the scene happen through what you say",
    );
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).toContain("never a stage direction");
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).toContain(`"${JUDGE_ONLY_FACT_PREFIX}"`);
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).toContain("Use it only to decide goalsCompleted");
  });

  it("names the tool and stays generic (no scenario specifics)", () => {
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).toContain(CONVERSATION_INTERLOCUTOR_TOOL_NAME);
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).not.toContain("Carmen");
    expect(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT).not.toContain("ibuprofeno");
  });

  it("has a dated version", () => {
    expect(CONVERSATION_INTERLOCUTOR_PROMPT_VERSION).toBe("conversation-interlocutor@2026-12-07");
  });
});

describe("buildInterlocutorUserPrompt", () => {
  const variant = pharmacy.variants.find((v) => v.id === "sore-throat")!;

  it("contains interlocutor facts, doneWhenEn, the transcript in order, and turns left", () => {
    const text = buildInterlocutorUserPrompt({
      scenario: pharmacy,
      variantId: "sore-throat",
      transcript: pharmacyTranscript,
      goalsDone: [],
      learnerTurnsLeft: 7,
    });
    for (const fact of variant.interlocutorFacts) expect(text).toContain(fact);
    for (const goal of pharmacy.goals) {
      expect(text).toContain(goal.id);
      expect(text).toContain(goal.doneWhenEn);
    }
    let last = -1;
    for (const turn of pharmacyTranscript) {
      const at = text.indexOf(turn.text);
      expect(at).toBeGreaterThan(last);
      last = at;
    }
    expect(text).toContain("7");
    expect(text).toMatch(/turns? left/i);
    expect(text).toContain("Carmen");
    expect(text).toContain("usted");
    expect(text).toContain("B1");
    expect(text).toContain("Spanish");
  });

  it("never includes the learner's own facts", () => {
    const text = buildInterlocutorUserPrompt({
      scenario: pharmacy,
      variantId: "sore-throat",
      transcript: pharmacyTranscript,
      goalsDone: [],
      learnerTurnsLeft: 7,
    });
    for (const fact of variant.learnerFactsEn) expect(text).not.toContain(fact);
    // Other variants' hidden facts do not leak into this session either.
    const other = pharmacy.variants.find((v) => v.id === "stomach")!;
    // (Some facts are shared word-for-word across variants, so check a distinctive one.)
    expect(text).not.toContain(other.interlocutorFacts[0]);
  });

  it("marks goals already done", () => {
    const text = buildInterlocutorUserPrompt({
      scenario: pharmacy,
      variantId: "sore-throat",
      transcript: pharmacyTranscript,
      goalsDone: ["remedy"],
      learnerTurnsLeft: 7,
    });
    expect(text).toMatch(/remedy[^\n]*\(done\)/);
    expect(text).not.toMatch(/dosage[^\n]*\(done\)/);
  });

  it("for an empty transcript asks for an opening line", () => {
    const text = buildInterlocutorUserPrompt({
      scenario: pharmacy,
      variantId: "sore-throat",
      transcript: [],
      goalsDone: [],
      learnerTurnsLeft: pharmacy.maxLearnerTurns,
    });
    expect(text).toMatch(/opening line/i);
    expect(text).not.toContain("Learner:");
  });

  it("builds the role-reversal opener (B2 give-directions): the tourist's facts are present", () => {
    const giveDirections = scenario("es-b2-give-directions");
    const variant = giveDirections.variants.find((v) => v.id === "cathedral")!;
    const text = buildInterlocutorUserPrompt({
      scenario: giveDirections,
      variantId: "cathedral",
      transcript: [],
      goalsDone: [],
      learnerTurnsLeft: giveDirections.maxLearnerTurns,
    });
    expect(text).toMatch(/opening line/i);
    expect(text).toContain(variant.interlocutorFacts[0]);
    expect(text).toContain(giveDirections.interlocutor.name);
    expect(text).not.toContain("Learner:");
    // The complication (stairs) is withheld at the opener.
    expect(text).not.toContain(giveDirections.complicationEn!);
  });

  it("asks for a closing line when the learner has no turns left", () => {
    const text = buildInterlocutorUserPrompt({
      scenario: pharmacy,
      variantId: "sore-throat",
      transcript: pharmacyTranscript,
      goalsDone: [],
      learnerTurnsLeft: 0,
    });
    expect(text).toMatch(/last line/i);
  });

  it("includes complicationEn only once ≥3 learner turns exist (B2)", () => {
    const turns = (learnerCount: number): TranscriptTurn[] => {
      const out: TranscriptTurn[] = [];
      for (let i = 0; i < learnerCount; i++) {
        out.push({ idx: out.length, role: "learner", text: `Frase del inquilino ${i}.` });
        out.push({ idx: out.length, role: "interlocutor", text: `Respuesta ${i}.` });
      }
      return out;
    };
    const build = (n: number) =>
      buildInterlocutorUserPrompt({
        scenario: landlord,
        variantId: "boiler",
        transcript: turns(n),
        goalsDone: [],
        learnerTurnsLeft: 12 - n,
      });
    expect(build(2)).not.toContain(landlord.complicationEn!);
    expect(build(3)).toContain(landlord.complicationEn!);
    // A B1 scenario has no complication at all.
    expect(
      buildInterlocutorUserPrompt({
        scenario: pharmacy,
        variantId: "sore-throat",
        transcript: turns(5),
        goalsDone: [],
        learnerTurnsLeft: 2,
      }),
    ).not.toMatch(/complication/i);
  });

  it("throws on an unknown variant", () => {
    expect(() =>
      buildInterlocutorUserPrompt({
        scenario: pharmacy,
        variantId: "nope",
        transcript: [],
        goalsDone: [],
        learnerTurnsLeft: 10,
      }),
    ).toThrow(/variant/);
  });
});

describe("generateInterlocutorReply", () => {
  const usage = { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const toolReply = (input: unknown) => ({
    stop_reason: "tool_use",
    usage,
    content: [{ type: "tool_use", name: CONVERSATION_INTERLOCUTOR_TOOL_NAME, input }],
  });
  const args = {
    scenario: pharmacy,
    variantId: "sore-throat",
    transcript: pharmacyTranscript,
    goalsDone: [],
    learnerTurnsLeft: 7,
  };

  it("uses Sonnet 5.5 with the reply tool on auto, caches the system prompt and parses the reply", async () => {
    const create = vi.fn().mockResolvedValue(
      toolReply({ reply: "Le recomiendo ibuprofeno.", goalsCompleted: ["remedy", "bogus"], clarification: false, shouldEnd: false }),
    );
    const client = { messages: { create } } as unknown as Anthropic;
    const out = await generateInterlocutorReply(client, args);
    const req = create.mock.calls[0][0];
    expect(CONVERSATION_INTERLOCUTOR_MODEL).toBe("claude-sonnet-5-5");
    expect(req.model).toBe("claude-sonnet-5-5");
    expect(req.tool_choice).toEqual({ type: "auto" });
    expect(req.temperature).toBeUndefined();
    expect(req.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(req.system[0].text).toBe(CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT);
    expect(req.messages[0].content).toBe(buildInterlocutorUserPrompt(args));
    expect(out.result).toEqual({
      reply: "Le recomiendo ibuprofeno.",
      goalsCompleted: ["remedy"],
      clarification: false,
      shouldEnd: false,
    });
    expect(out.tokenUsage.inputTokens).toBe(100);
  });

  it("honours a model override", async () => {
    const create = vi.fn().mockResolvedValue(toolReply({ reply: "Vale.", goalsCompleted: [], clarification: false, shouldEnd: false }));
    const client = { messages: { create } } as unknown as Anthropic;
    await generateInterlocutorReply(client, args, { model: "claude-haiku-5-5" });
    expect(create.mock.calls[0][0].model).toBe("claude-haiku-5-5");
  });

  it("passes an effort override through to the request", async () => {
    const create = vi.fn().mockResolvedValue(toolReply({ reply: "Vale.", goalsCompleted: [], clarification: false, shouldEnd: false }));
    const client = { messages: { create } } as unknown as Anthropic;
    await generateInterlocutorReply(client, args, { effort: "high" });
    expect(create.mock.calls[0][0].output_config).toEqual({ effort: "high" });
  });

  it("retries once on an unparseable reply, summing usage", async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce(toolReply({ reply: "  " }))
      .mockResolvedValueOnce(toolReply({ reply: "¿Perdone?", goalsCompleted: [], clarification: true, shouldEnd: false }));
    const client = { messages: { create } } as unknown as Anthropic;
    const out = await generateInterlocutorReply(client, args);
    expect(create).toHaveBeenCalledTimes(2);
    expect(out.result.clarification).toBe(true);
    expect(out.tokenUsage.inputTokens).toBe(200);
  });

  it("throws when the retry fails too", async () => {
    const create = vi.fn().mockResolvedValue(toolReply({ reply: "" }));
    const client = { messages: { create } } as unknown as Anthropic;
    await expect(generateInterlocutorReply(client, args)).rejects.toThrow(/reply/);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("retries a max_tokens reply even when its truncated reply is non-empty", async () => {
    const truncated = { ...toolReply({ reply: "Claro, le pongo" }), stop_reason: "max_tokens" };
    const create = vi
      .fn()
      .mockResolvedValueOnce(truncated)
      .mockResolvedValueOnce(toolReply({ reply: "Vale.", goalsCompleted: ["remedy"], clarification: false, shouldEnd: false }));
    const client = { messages: { create } } as unknown as Anthropic;
    const out = await generateInterlocutorReply(client, args);
    expect(create).toHaveBeenCalledTimes(2);
    expect(out.result.reply).toBe("Vale.");
    expect(out.result.goalsCompleted).toEqual(["remedy"]);
  });

  it("throws a max_tokens NoToolCallError when both attempts are truncated", async () => {
    const truncated = { ...toolReply({ reply: "Claro, le pongo" }), stop_reason: "max_tokens" };
    const create = vi.fn().mockResolvedValue(truncated);
    const client = { messages: { create } } as unknown as Anthropic;
    const err = await generateInterlocutorReply(client, args).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NoToolCallError);
    expect((err as Error).message).toMatch(/max_tokens/);
    expect((err as NoToolCallError).stopReason).toBe("max_tokens");
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("request shape for the default model", async () => {
    const create = vi.fn().mockResolvedValue(toolReply({ reply: "Vale.", goalsCompleted: [], clarification: false, shouldEnd: false }));
    const client = { messages: { create } } as unknown as Anthropic;
    await generateInterlocutorReply(client, args);
    const shape = requestShape(create.mock.calls[0][0]);
    expect(shape).toMatchObject({
      model: "claude-sonnet-5-5",
      max_tokens: 600,
      system: [{ type: "text", cache_control: { type: "ephemeral" } }, { type: "text", cache_control: null }],
      tool_choice: { type: "auto" },
      temperature: null,
      thinking: { type: "between_tools" },
      output_config: { effort: "low" },
    });
    expect(CONVERSATION_INTERLOCUTOR_EFFORT).toBe("low");
    expect(shape.tools).toHaveLength(1);
    expect(shape.tools[0].name).toBe(CONVERSATION_INTERLOCUTOR_TOOL_NAME);
    expect(shape.tools[0].strict).toBe(true);
  });

  it("request shape for a Haiku 5.5 override: forced tool, not strict", async () => {
    const create = vi.fn().mockResolvedValue(toolReply({ reply: "Vale.", goalsCompleted: [], clarification: false, shouldEnd: false }));
    const client = { messages: { create } } as unknown as Anthropic;
    await generateInterlocutorReply(client, args, { model: "claude-haiku-5-5" });
    expect(requestShape(create.mock.calls[0][0])).toEqual({
      model: "claude-haiku-5-5",
      max_tokens: 600,
      system: [{ type: "text", cache_control: { type: "ephemeral" } }],
      tools: [
        {
          name: CONVERSATION_INTERLOCUTOR_TOOL_NAME,
          strict: null,
          input_schema: CONVERSATION_INTERLOCUTOR_TOOL.input_schema,
        },
      ],
      tool_choice: { type: "tool", name: CONVERSATION_INTERLOCUTOR_TOOL_NAME },
      temperature: null,
      thinking: null,
      output_config: { effort: "low" },
    });
  });

  it("tool schema requires all four fields", () => {
    expect(CONVERSATION_INTERLOCUTOR_TOOL.input_schema.required).toEqual([
      "reply",
      "goalsCompleted",
      "clarification",
      "shouldEnd",
    ]);
  });
});
