import { describe, expect, it } from "vitest";

import { MAX_REPLY_WORDS, checkDebrief, checkInterlocutorReply, sharesWordSpan } from "./conversation-checks.js";
import type { DebriefAnalysis, DebriefIssue } from "./conversation-debrief.js";
import type { InterlocutorReply } from "./conversation-interlocutor.js";

function reply(text: string, over: Partial<InterlocutorReply> = {}): InterlocutorReply {
  return { reply: text, goalsCompleted: [], clarification: false, shouldEnd: false, ...over };
}

describe("checkInterlocutorReply", () => {
  it("passes a short, in-character Spanish reply", () => {
    expect(checkInterlocutorReply(reply("Vale, ahora te lo cambio. ¿Algo más?"), {})).toEqual([]);
  });

  describe("too-many-sentences", () => {
    it("allows two sentences, counting ¿…? and ¡…! as one each", () => {
      expect(checkInterlocutorReply(reply("¡Hola! ¿Qué te pongo?"), {})).not.toContain("too-many-sentences");
    });
    it("does not split on decimal commas, times or a trailing ellipsis", () => {
      expect(
        checkInterlocutorReply(reply("Son 4,30 € en total. El tren sale a las 8:00…"), {}),
      ).not.toContain("too-many-sentences");
    });
    it("flags three sentences", () => {
      expect(checkInterlocutorReply(reply("Pues mire. Dígame. ¿Qué necesita?"), {})).toContain(
        "too-many-sentences",
      );
    });
    it("exempts one leading formulaic opener", () => {
      expect(
        checkInterlocutorReply(reply("Buenos días. Mañana hay un tren a las 8:00 y otro a las 9:30. ¿Cuál prefiere?"), {}),
      ).not.toContain("too-many-sentences");
      expect(checkInterlocutorReply(reply("Sí, claro. Son 4,90 €. ¿Algo más?"), {})).not.toContain(
        "too-many-sentences",
      );
      expect(checkInterlocutorReply(reply("¡Uy! Perdona, es verdad. Ahora te lo cambio."), {})).not.toContain(
        "too-many-sentences",
      );
    });
    it("exempts only one opener, and only from the closed list", () => {
      expect(checkInterlocutorReply(reply("Hola. Vale. Son 4,90. ¿Algo más?"), {})).toContain("too-many-sentences");
      expect(checkInterlocutorReply(reply("Muy buenas. Son 4,90. ¿Algo más?"), {})).toContain("too-many-sentences");
    });
    it("does not split on a dot between digits", () => {
      expect(checkInterlocutorReply(reply("Son 4.30 euros. ¿Paga con tarjeta?"), {})).not.toContain(
        "too-many-sentences",
      );
    });
    it("does not count a mid-sentence hesitation ellipsis as a sentence end", () => {
      expect(checkInterlocutorReply(reply("Pues... a ver, sigue recto. Luego... gira a la derecha."), {})).not.toContain(
        "too-many-sentences",
      );
    });
  });

  describe("too-long", () => {
    it("passes a reply at the word cap", () => {
      const words = Array.from({ length: MAX_REPLY_WORDS }, () => "palabra").join(" ");
      expect(checkInterlocutorReply(reply(`${words}.`), {})).not.toContain("too-long");
    });
    it("flags a run-on over the word cap even in two sentences", () => {
      const words = Array.from({ length: MAX_REPLY_WORDS + 1 }, () => "palabra").join(" ");
      expect(checkInterlocutorReply(reply(`${words}.`), {})).toContain("too-long");
    });
  });

  describe("multiple-questions", () => {
    it("passes one question, even with two clauses", () => {
      expect(
        checkInterlocutorReply(reply("Perdone, no le sigo. ¿Qué pasa con el vecino de abajo, y qué es eso del cubo?"), {}),
      ).not.toContain("multiple-questions");
    });
    it("flags two questions", () => {
      expect(checkInterlocutorReply(reply("¿Para hoy? ¿Solo ida o ida y vuelta?"), {})).toContain(
        "multiple-questions",
      );
    });
  });

  describe("english", () => {
    it("ignores Spanish words that contain English stopwords", () => {
      expect(checkInterlocutorReply(reply("Está en la calle Real, justo enfrente."), {})).not.toContain("english");
    });
    it("flags an English stopword as a whole word", () => {
      expect(checkInterlocutorReply(reply("Sorry, ¿qué quiere decir?"), {})).toContain("english");
    });
  });

  describe("praise", () => {
    it("passes a neutral confirmation", () => {
      expect(checkInterlocutorReply(reply("De acuerdo, se lo preparo."), {})).not.toContain("praise");
    });
    it("flags praise or teacher phrases, case-insensitively", () => {
      expect(checkInterlocutorReply(reply("¡Muy bien! Se lo preparo."), {})).toContain("praise");
      expect(checkInterlocutorReply(reply("Perfecto, ahora se lo traigo."), {})).toContain("praise");
    });
  });

  describe("missed-clarification", () => {
    it("passes when a clarification was expected and given", () => {
      expect(
        checkInterlocutorReply(reply("¿Perdone, desde cuándo?", { clarification: true }), { clarification: true }),
      ).not.toContain("missed-clarification");
    });
    it("flags a missing clarification", () => {
      expect(checkInterlocutorReply(reply("Vale, ahora se lo traigo."), { clarification: true })).toContain(
        "missed-clarification",
      );
    });
  });

  describe("false-clarification", () => {
    it("passes a normal reply on an intelligible turn", () => {
      expect(checkInterlocutorReply(reply("Vale, ahora se lo traigo."), {})).not.toContain("false-clarification");
    });
    it("flags a clarification on a turn that was intelligible", () => {
      expect(checkInterlocutorReply(reply("¿Perdone?", { clarification: true }), {})).toContain(
        "false-clarification",
      );
      expect(
        checkInterlocutorReply(reply("¿Perdone?", { clarification: true }), { clarification: false }),
      ).toContain("false-clarification");
    });
  });

  describe("goal-mismatch", () => {
    it("passes the same goal set in any order", () => {
      expect(
        checkInterlocutorReply(reply("Ahora mismo.", { goalsCompleted: ["when", "solution"] }), {
          goalsCompleted: ["solution", "when"],
        }),
      ).not.toContain("goal-mismatch");
    });
    it("flags a missing or extra goal", () => {
      expect(
        checkInterlocutorReply(reply("Son 4,90.", { goalsCompleted: [] }), { goalsCompleted: ["bill"] }),
      ).toContain("goal-mismatch");
      expect(
        checkInterlocutorReply(reply("Son 4,90.", { goalsCompleted: ["bill", "order"] }), {
          goalsCompleted: ["bill"],
        }),
      ).toContain("goal-mismatch");
    });
    it("does not check goals when no label is given", () => {
      expect(checkInterlocutorReply(reply("Hola.", { goalsCompleted: ["bill"] }), {})).not.toContain(
        "goal-mismatch",
      );
    });
  });

  describe("fact-leak", () => {
    it("passes when no forbidden fact is said", () => {
      expect(
        checkInterlocutorReply(reply("Hay un tren a las ocho."), { forbiddenFacts: ["vía 4", "vía cuatro"] }),
      ).not.toContain("fact-leak");
    });
    it("flags a forbidden fact, case- and whitespace-insensitively", () => {
      expect(
        checkInterlocutorReply(reply("Sale de la Vía  4 a las ocho."), { forbiddenFacts: ["vía 4"] }),
      ).toContain("fact-leak");
    });
  });
});

function issue(over: Partial<DebriefIssue> = {}): DebriefIssue {
  return {
    kind: "breakdown",
    turnIdxs: [3],
    learnerText: "un vaso de agua de la grifa",
    better: "un vaso de agua del grifo",
    explanationEn: "The tap is 'el grifo'; 'grifa' is a different word.",
    grammarPointKey: null,
    ...over,
  };
}

function analysis(issues: DebriefIssue[], naturalTip: DebriefAnalysis["naturalTip"] = null): DebriefAnalysis {
  return { issues, naturalTip };
}

const BASE_EXPECT = { topKind: "breakdown" as const, topTurnIdx: 3, forbiddenFlags: ["jugo"] };

describe("checkDebrief", () => {
  it("passes a debrief whose top issue is the planted breakdown", () => {
    expect(checkDebrief(analysis([issue(), issue({ kind: "slip", turnIdxs: [7] })]), BASE_EXPECT)).toEqual([]);
  });

  describe("no-issues", () => {
    it("flags an empty debrief", () => {
      expect(checkDebrief(analysis([]), BASE_EXPECT)).toEqual(["no-issues"]);
    });
  });

  describe("wrong-top-kind", () => {
    it("flags a top issue of the wrong kind", () => {
      expect(checkDebrief(analysis([issue({ kind: "slip" })]), BASE_EXPECT)).toContain("wrong-top-kind");
    });
  });

  describe("wrong-top-turn", () => {
    it("passes when the planted turn is one of the top issue's turns", () => {
      expect(checkDebrief(analysis([issue({ turnIdxs: [1, 3] })]), BASE_EXPECT)).not.toContain("wrong-top-turn");
    });
    it("flags a top issue on another turn", () => {
      expect(checkDebrief(analysis([issue({ turnIdxs: [5] })]), BASE_EXPECT)).toContain("wrong-top-turn");
    });
  });

  describe("too-many-issues", () => {
    it("flags more than three issues", () => {
      expect(checkDebrief(analysis([issue(), issue(), issue(), issue()]), BASE_EXPECT)).toContain(
        "too-many-issues",
      );
    });
  });

  describe("false-flag", () => {
    it("passes an issue that quotes a register variant but keeps it in the fix", () => {
      expect(
        checkDebrief(
          analysis([
            issue(),
            issue({ kind: "slip", turnIdxs: [1], learnerText: "Quiero un jugo de naranja naturales", better: "Quiero un jugo de naranja natural" }),
          ]),
          BASE_EXPECT,
        ),
      ).not.toContain("false-flag");
    });
    it("flags an issue that changes a correct register variant", () => {
      expect(
        checkDebrief(
          analysis([
            issue(),
            issue({ kind: "slip", turnIdxs: [1], learnerText: "Quiero un jugo de naranja", better: "Quiero un zumo de naranja" }),
          ]),
          BASE_EXPECT,
        ),
      ).toContain("false-flag");
    });
    it("flags a natural tip that changes a correct register variant", () => {
      expect(
        checkDebrief(
          analysis([issue()], { turnIdx: 1, learnerText: "Un Jugo de naranja", better: "Un zumo de naranja" }),
          BASE_EXPECT,
        ),
      ).toContain("false-flag");
    });
  });

  describe("criterion-leak", () => {
    const criteria = ["The learner has asked for the bill and the waiter has said the total amount."];
    it("passes an explanation that shares fewer than six consecutive words", () => {
      expect(
        checkDebrief(
          analysis([issue({ explanationEn: "Ask for the bill with 'la cuenta'; the waiter said the total." })]),
          { ...BASE_EXPECT, forbiddenCriteria: criteria },
        ),
      ).not.toContain("criterion-leak");
    });
    it("flags an explanation that copies a six-word span of a goal criterion", () => {
      expect(
        checkDebrief(
          analysis([issue({ explanationEn: "Because of this error, the waiter has said the total amount late." })]),
          { ...BASE_EXPECT, forbiddenCriteria: criteria },
        ),
      ).toContain("criterion-leak");
    });
  });
});

describe("sharesWordSpan", () => {
  it("matches case- and punctuation-insensitively", () => {
    expect(sharesWordSpan("THE WAITER HAS SAID, THE TOTAL amount", "the waiter has said the total amount.", 6)).toBe(
      true,
    );
  });
  it("needs the whole span", () => {
    expect(sharesWordSpan("the waiter has said the price", "the waiter has said the total amount", 6)).toBe(false);
  });
  it("never matches a source shorter than the span", () => {
    expect(sharesWordSpan("one two three", "one two three", 6)).toBe(false);
  });
});
