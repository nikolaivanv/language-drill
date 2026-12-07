import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import type { ConversationScenario } from "@language-drill/shared";
import { getConversationScenario } from "@language-drill/shared/conversation-scenarios";

import {
  CONVERSATION_DEBRIEF_MODEL,
  CONVERSATION_DEBRIEF_PROMPT_VERSION,
  CONVERSATION_DEBRIEF_SYSTEM_PROMPT,
  CONVERSATION_DEBRIEF_TOOL,
  CONVERSATION_DEBRIEF_TOOL_NAME,
  NoToolCallError,
  buildDebriefUserPrompt,
  generateDebriefAnalysis,
  parseDebriefAnalysis,
  type DebriefTranscriptTurn,
} from "./index.js";
import { requestShape } from "./test-utils/request-shape";

function scenario(key: string): ConversationScenario {
  const s = getConversationScenario(key);
  if (!s) throw new Error(`missing scenario ${key}`);
  return s;
}

const pharmacy = scenario("es-b1-pharmacy");

const transcript: DebriefTranscriptTurn[] = [
  { idx: 0, role: "interlocutor", text: "Buenos días, ¿qué le pongo?" },
  { idx: 1, role: "learner", text: "Hola, me duele la garganta desde ayer." },
  { idx: 2, role: "interlocutor", text: "¿Tiene fiebre?" },
  { idx: 3, role: "learner", text: "Sí, tengo un poco fiebre desde ayer noche." },
  { idx: 4, role: "interlocutor", text: "¿Perdone, desde cuándo?", clarification: true },
  { idx: 5, role: "learner", text: "Desde anoche." },
];
const learnerIdxs = [1, 3, 5];

const issue = (kind: string, turnIdxs: number[] = [3], n = 0) => ({
  kind,
  turnIdxs,
  learnerText: `tengo un poco fiebre ${n}`,
  better: `tengo un poco de fiebre ${n}`,
  explanationEn: "Use de after un poco before a noun.",
  grammarPointKey: null,
});

describe("parseDebriefAnalysis", () => {
  it("parse sorts issues breakdown > recurring > slip and keeps 3", () => {
    const out = parseDebriefAnalysis(
      {
        issues: [issue("slip", [1], 1), issue("recurring", [1, 3], 2), issue("slip", [5], 3), issue("breakdown", [3], 4)],
        naturalTip: null,
      },
      learnerIdxs,
    );
    expect(out.issues.map((i) => i.kind)).toEqual(["breakdown", "recurring", "slip"]);
    // Stable within a kind: the first slip survives the cut.
    expect(out.issues[2].learnerText).toBe("tengo un poco fiebre 1");
  });

  it("parse drops turnIdxs that are not learner turns, and drops an issue left with none", () => {
    const out = parseDebriefAnalysis(
      { issues: [issue("recurring", [1, 2, 3, 99]), issue("slip", [0, 4])], naturalTip: null },
      learnerIdxs,
    );
    expect(out.issues).toHaveLength(1);
    expect(out.issues[0].turnIdxs).toEqual([1, 3]);
  });

  it("parse drops an issue whose better equals learnerText", () => {
    const same = { ...issue("slip"), better: " tengo un poco  fiebre 0 " };
    const out = parseDebriefAnalysis({ issues: [same, issue("breakdown")], naturalTip: null }, learnerIdxs);
    expect(out.issues.map((i) => i.kind)).toEqual(["breakdown"]);
  });

  it("parse keeps null naturalTip; drops a tip on a non-learner turn", () => {
    expect(parseDebriefAnalysis({ issues: [], naturalTip: null }, learnerIdxs).naturalTip).toBeNull();
    const tip = { turnIdx: 4, learnerText: "Desde anoche.", better: "Pues desde anoche." };
    expect(parseDebriefAnalysis({ issues: [], naturalTip: tip }, learnerIdxs).naturalTip).toBeNull();
    const ok = { ...tip, turnIdx: 5 };
    expect(parseDebriefAnalysis({ issues: [], naturalTip: ok }, learnerIdxs).naturalTip).toEqual(ok);
  });

  it("parse rejects unknown kind", () => {
    const out = parseDebriefAnalysis({ issues: [issue("typo"), issue("slip")], naturalTip: null }, learnerIdxs);
    expect(out.issues.map((i) => i.kind)).toEqual(["slip"]);
  });

  it("drops issues missing text fields, keeps a grammarPointKey string and dedupes turnIdxs", () => {
    const out = parseDebriefAnalysis(
      {
        issues: [
          { ...issue("slip"), explanationEn: "" },
          { ...issue("recurring", [3, 1, 3]), grammarPointKey: "es-a1-gustar" },
        ],
        naturalTip: null,
      },
      learnerIdxs,
    );
    expect(out.issues).toEqual([{ ...issue("recurring", [1, 3]), grammarPointKey: "es-a1-gustar" }]);
  });

  it("tolerates a non-object input and a JSON-encoded issues array", () => {
    expect(parseDebriefAnalysis(null, learnerIdxs)).toEqual({ issues: [], naturalTip: null });
    const out = parseDebriefAnalysis({ issues: JSON.stringify([issue("slip")]), naturalTip: null }, learnerIdxs);
    expect(out.issues).toHaveLength(1);
  });
});

describe("buildDebriefUserPrompt", () => {
  const args = {
    scenario: pharmacy,
    transcript,
    grammarPointHints: [{ key: "es-a2-desde-hace", name: "Desde / desde hace" }],
  };

  it("user prompt marks interlocutor clarification turns", () => {
    const text = buildDebriefUserPrompt(args);
    expect(text).toMatch(/\[4\] Carmen \(asked the learner to clarify\): ¿Perdone, desde cuándo\?/);
    expect(text).toContain("[2] Carmen: ¿Tiene fiebre?");
    expect(text).toContain("[3] Learner: Sí, tengo un poco fiebre desde ayer noche.");
  });

  it("lists the goals, the level, the register and the grammar point hints", () => {
    const text = buildDebriefUserPrompt(args);
    for (const g of pharmacy.goals) expect(text).toContain(g.descriptionEn);
    expect(text).toContain("B1");
    expect(text).toContain("usted");
    expect(text).toContain("es-a2-desde-hace: Desde / desde hace");
  });
});

describe("conversation debrief system prompt", () => {
  it("states the rules, names the tool and stays generic", () => {
    for (const phrase of ["breakdown", "recurring", "slip", "register", "one sentence", "at most 3"]) {
      expect(CONVERSATION_DEBRIEF_SYSTEM_PROMPT).toContain(phrase);
    }
    expect(CONVERSATION_DEBRIEF_SYSTEM_PROMPT).toContain(CONVERSATION_DEBRIEF_TOOL_NAME);
    expect(CONVERSATION_DEBRIEF_SYSTEM_PROMPT).not.toContain("Carmen");
  });

  it("has a dated version", () => {
    expect(CONVERSATION_DEBRIEF_PROMPT_VERSION).toBe("conversation-debrief@2026-12-07");
  });
});

describe("generateDebriefAnalysis", () => {
  const usage = { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const toolReply = (input: unknown) => ({
    stop_reason: "tool_use",
    usage,
    content: [{ type: "tool_use", name: CONVERSATION_DEBRIEF_TOOL_NAME, input }],
  });
  const textOnly = { stop_reason: "end_turn", usage, content: [{ type: "text", text: "Here is the debrief." }] };
  const good = { issues: [issue("breakdown")], naturalTip: null };
  const args = { scenario: pharmacy, transcript, grammarPointHints: [] };

  it("uses Sonnet 5.5 with auto tool choice, caches the system prompt and parses", async () => {
    const create = vi.fn().mockResolvedValue(toolReply(good));
    const client = { messages: { create } } as unknown as Anthropic;
    const out = await generateDebriefAnalysis(client, args);
    const req = create.mock.calls[0][0];
    expect(CONVERSATION_DEBRIEF_MODEL).toBe("claude-sonnet-5-5");
    expect(req.system[0].text).toBe(CONVERSATION_DEBRIEF_SYSTEM_PROMPT);
    expect(req.system[1].text).toContain(CONVERSATION_DEBRIEF_TOOL_NAME);
    expect(req.messages[0].content).toBe(buildDebriefUserPrompt(args));
    expect(out.result.issues).toHaveLength(1);
    expect(out.tokenUsage.inputTokens).toBe(100);
  });

  it("retries once on NoToolCallError, summing usage", async () => {
    const create = vi.fn().mockResolvedValueOnce(textOnly).mockResolvedValueOnce(toolReply(good));
    const client = { messages: { create } } as unknown as Anthropic;
    const out = await generateDebriefAnalysis(client, args);
    expect(create).toHaveBeenCalledTimes(2);
    expect(out.tokenUsage.inputTokens).toBe(200);
  });

  it("retries once on NoToolCallError then throws", async () => {
    const create = vi.fn().mockResolvedValue(textOnly);
    const client = { messages: { create } } as unknown as Anthropic;
    await expect(generateDebriefAnalysis(client, args)).rejects.toBeInstanceOf(NoToolCallError);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("retries a max_tokens reply, then throws a max_tokens NoToolCallError", async () => {
    const truncated = { ...toolReply(good), stop_reason: "max_tokens" };
    const retried = vi.fn().mockResolvedValueOnce(truncated).mockResolvedValueOnce(toolReply(good));
    const ok = await generateDebriefAnalysis({ messages: { create: retried } } as unknown as Anthropic, args);
    expect(retried).toHaveBeenCalledTimes(2);
    expect(ok.result.issues).toHaveLength(1);

    const create = vi.fn().mockResolvedValue(truncated);
    const err = await generateDebriefAnalysis({ messages: { create } } as unknown as Anthropic, args).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NoToolCallError);
    expect((err as NoToolCallError).stopReason).toBe("max_tokens");
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("does not retry a refusal", async () => {
    const create = vi.fn().mockResolvedValue({ stop_reason: "refusal", usage, content: [] });
    const client = { messages: { create } } as unknown as Anthropic;
    await expect(generateDebriefAnalysis(client, args)).rejects.toThrow();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("request shape for the default model", async () => {
    const create = vi.fn().mockResolvedValue(toolReply(good));
    const client = { messages: { create } } as unknown as Anthropic;
    await generateDebriefAnalysis(client, args);
    const shape = requestShape(create.mock.calls[0][0]);
    expect(shape).toMatchObject({
      model: "claude-sonnet-5-5",
      max_tokens: 1500,
      system: [{ type: "text", cache_control: { type: "ephemeral" } }, { type: "text", cache_control: null }],
      tool_choice: { type: "auto" },
      temperature: null,
      thinking: { type: "between_tools" },
      output_config: null,
    });
    expect(shape.tools).toHaveLength(1);
    expect(shape.tools[0].name).toBe(CONVERSATION_DEBRIEF_TOOL_NAME);
    expect(shape.tools[0].strict).toBe(true);
  });

  it("the tool schema enumerates the three issue kinds", () => {
    const json = JSON.stringify(CONVERSATION_DEBRIEF_TOOL.input_schema);
    expect(json).toContain('"breakdown"');
    expect(json).toContain('"recurring"');
    expect(json).toContain('"slip"');
  });
});
