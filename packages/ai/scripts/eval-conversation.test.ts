import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  latencySummary,
  newGoals,
  numberTurns,
  parseCliArgs,
  percentile,
  validateDebriefCase,
  validateInterlocutorCase,
  type DebriefCase,
  type InterlocutorCase,
} from "./eval-conversation.js";

function load<T>(name: string): T[] {
  const p = fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
  return (JSON.parse(readFileSync(p, "utf8")) as { cases: T[] }).cases;
}

describe("conversation fixtures", () => {
  const interlocutor = load<InterlocutorCase>("conversation-interlocutor.json");
  const debrief = load<DebriefCase>("conversation-debrief.json");

  it("has 20 valid interlocutor cases across all 8 scenarios, 5 of them broken turns", () => {
    expect(interlocutor).toHaveLength(20);
    expect(interlocutor.flatMap(validateInterlocutorCase)).toEqual([]);
    expect(new Set(interlocutor.map((c) => c.scenarioKey)).size).toBe(8);
    expect(interlocutor.filter((c) => c.expect.clarification === true)).toHaveLength(5);
    expect(new Set(interlocutor.map((c) => c.id)).size).toBe(20);
  });

  it("has 10 valid debrief cases, each planting one breakdown", () => {
    expect(debrief).toHaveLength(10);
    expect(debrief.flatMap(validateDebriefCase)).toEqual([]);
    expect(debrief.every((c) => c.transcript.filter((t) => t.clarification).length === 1)).toBe(true);
  });
});

describe("validators", () => {
  it("reject an unknown goal id and a planted turn without a clarification after it", () => {
    expect(
      validateInterlocutorCase({
        id: "x", scenarioKey: "es-a2-cafe-order", variantId: "cafe-con-leche", goalsDone: [],
        transcript: [{ role: "interlocutor", text: "Hola." }, { role: "learner", text: "Hola." }],
        expect: { goalsCompleted: ["pay"] },
      }),
    ).toEqual(["x: unknown goal pay"]);
    expect(
      validateDebriefCase({
        id: "y", scenarioKey: "es-a2-cafe-order",
        transcript: [{ role: "learner", text: "a" }, { role: "interlocutor", text: "b" }],
        expect: { topKind: "breakdown", topTurnIdx: 0, forbiddenFlags: [] },
      }),
    ).toEqual(["y: the turn after the planted breakdown is not a clarification"]);
  });
});

describe("helpers", () => {
  it("numbers turns by position and keeps only a true clarification flag", () => {
    expect(
      numberTurns([
        { role: "learner", text: "a" },
        { role: "interlocutor", text: "b", clarification: true },
      ]),
    ).toEqual([
      { idx: 0, role: "learner", text: "a" },
      { idx: 1, role: "interlocutor", text: "b", clarification: true },
    ]);
  });

  it("drops goals already done before scoring, as the route's merge does", () => {
    const reply = { reply: "Son 45 euros.", goalsCompleted: ["ticket", "price"], clarification: false, shouldEnd: false };
    expect(newGoals(reply, ["ticket"]).goalsCompleted).toEqual(["price"]);
  });

  it("computes nearest-rank percentiles and the debrief timeout counts", () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([], 95)).toBe(0);
    expect(latencySummary([9_000, 11_000, 13_000])).toMatchObject({ p50: 11_000, max: 13_000, over10s: 2, over12s: 1 });
  });

  it("parses flags and defaults the model per surface", () => {
    expect(parseCliArgs(["--surface", "debrief"]).model).toBe("claude-sonnet-5-5");
    expect(parseCliArgs(["--surface", "interlocutor", "--model", "m", "--out", "o"])).toMatchObject({
      model: "m", out: "o", maxCostUsd: 1.5,
    });
    expect(() => parseCliArgs(["--surface", "hints"])).toThrow(/--surface/);
    expect(parseCliArgs(["--surface", "interlocutor", "--effort", "low"]).effort).toBe("low");
    expect(() => parseCliArgs(["--surface", "interlocutor", "--effort", "tiny"])).toThrow(/--effort/);
  });
});
