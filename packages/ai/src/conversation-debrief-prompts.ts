import { LANGUAGE_NAMES, type ConversationScenario } from "@language-drill/shared";

import { oneLine, type TranscriptTurn } from "./conversation-interlocutor-prompts.js";

// Bump in the same commit as any semantic edit to the prompt below.
export const CONVERSATION_DEBRIEF_PROMPT_VERSION = "conversation-debrief@2026-12-07";

export const CONVERSATION_DEBRIEF_TOOL_NAME = "conversation_debrief";

// Generic on purpose: this block is cached across every scenario and session.
// The scene, the goals, the grammar point list and the transcript travel in
// the user message (buildDebriefUserPrompt).
export const CONVERSATION_DEBRIEF_SYSTEM_PROMPT = `You review a finished spoken role-play between a language learner and a native speaker playing a character. The user message gives the scene, the learner's level, the register the learner should use, the learner's goals, a list of grammar points and the full transcript with numbered turns. You pick the few things that most deserve the learner's attention: at most 3 issues, ranked by impact, plus at most one tip for sounding more natural.

WHAT COUNTS AS AN ISSUE
- An issue is a real error in a learner turn: wrong grammar, a wrong word, a wrong form, or a meaning that does not come across. Never flag something a native speaker would accept.
- Never flag a correct register or dialect variant: usted or tú used consistently, vosotros or ustedes, Latin American or Peninsular vocabulary and forms, leaving out a subject pronoun, a correct alternative word order. These are choices, not errors. A register mistake is only an issue when the learner mixes usted and tú with the same person, or uses the register the user message says not to use.
- Ignore punctuation, accents and capitalisation in typed turns unless the missing accent changes the word (e.g. "esta" for "está"). Ignore a one-letter typo that leaves the word recognisable.
- Ignore the other person's lines: only learner turns can have issues.

THE THREE KINDS, IN ORDER OF IMPACT
- breakdown: an error that broke the communication. Either the learner turn right before a turn marked "(asked the learner to clarify)" contains an error that plausibly caused the clarification request, or the error kept a goal from being reached. Name the error that caused the breakdown, not a minor one in the same turn.
- recurring: the same error made in 2 or more learner turns (the same rule broken, e.g. ser for estar twice, or the same missing preposition). Merge every repeat into ONE recurring issue that lists all its turn numbers; never report the same error twice.
- slip: a single error that did not block understanding.
- Rank by impact: every breakdown before every recurring issue, every recurring issue before every slip; within a kind, the error most worth learning first. Report at most 3 issues in total. Fewer is fine, and a clean conversation gets none: never invent an issue to fill a slot.

EACH ISSUE
- kind: breakdown, recurring or slip, as defined above.
- turnIdxs: the numbers of the learner turns the error appears in (one for breakdown and slip, all of them for recurring).
- learnerText: the learner's words, copied exactly from the first turn listed: the clause or sentence that contains the error, not the whole turn when it is long.
- better: the corrected version of exactly that text. Keep it as close to the learner's wording as possible: fix the error and only what the fix forces, keep their words, their word order and their register. Do not rewrite for style. It must differ from learnerText.
- explanationEn: one sentence in plain English that says what was wrong and the rule that fixes it, addressed to the learner ("Use estar for…"). No grammar jargon a learner at this level would not know, no praise.
- grammarPointKey: the key of the grammar point from the user message's list that this error breaks, copied exactly, or null when none of them fits (a vocabulary error, for example). Never make up a key.

SOUND MORE NATURAL
- naturalTip: at most one learner line that was correct but stilted, too literal or unidiomatic, with what a native speaker would naturally say in that moment. turnIdx is the learner turn's number, learnerText the learner's words copied exactly, better the natural version, in the same register.
- Only use a line that has no issue reported above, and only when the natural version is clearly better, not just different. Otherwise set naturalTip to null.

GRADING
- Judge against what a learner at the given CEFR level can be expected to handle, but never call correct language wrong because it is above or below the level.
- The learner's goals tell you what they were trying to say; use them and the other person's replies to understand what the learner meant.

Use the ${CONVERSATION_DEBRIEF_TOOL_NAME} tool.`;

/** A transcript turn for the debrief: interlocutor turns may carry the tool's `clarification` flag. */
export type DebriefTranscriptTurn = TranscriptTurn & { clarification?: boolean };

export type DebriefPromptArgs = {
  scenario: ConversationScenario;
  transcript: DebriefTranscriptTurn[];
  /** Candidate grammar points (keys + names); the model picks a key from here or null. */
  grammarPointHints: Array<{ key: string; name: string }>;
};

/**
 * The scene from the learner's side, the goals, the grammar point list and the
 * numbered transcript. Interlocutor turns that asked the learner to clarify
 * are marked: the prompt ranks the learner turn before one as a `breakdown`.
 */
export function buildDebriefUserPrompt(args: DebriefPromptArgs): string {
  const { scenario, transcript, grammarPointHints } = args;
  const who = scenario.interlocutor;

  const sections: string[] = [];
  sections.push(
    `Language: ${LANGUAGE_NAMES[scenario.language]}
Learner's CEFR level: ${scenario.cefr}
Register the learner should use with ${who.name}: ${who.register}`,
  );
  sections.push(
    `The scene. Setting: ${scenario.settingEn}
The learner's role: ${scenario.learnerRoleEn}
The other person: ${who.name}, ${who.roleEn}.`,
  );
  sections.push(
    `The learner's goals:
${scenario.goals.map((g) => `- ${g.descriptionEn}. Reached when: ${g.doneWhenEn}`).join("\n")}`,
  );
  sections.push(
    grammarPointHints.length > 0
      ? `Grammar points (key: name), for grammarPointKey:
${grammarPointHints.map((g) => `- ${g.key}: ${oneLine(g.name)}`).join("\n")}`
      : "Grammar points: none given; set grammarPointKey to null.",
  );
  const ordered = [...transcript].sort((a, b) => a.idx - b.idx);
  sections.push(
    `Transcript (turn numbers in brackets):
${ordered
  .map((t) => {
    const speaker =
      t.role === "learner" ? "Learner" : `${who.name}${t.clarification ? " (asked the learner to clarify)" : ""}`;
    return `[${t.idx}] ${speaker}: ${oneLine(t.text)}`;
  })
  .join("\n")}`,
  );
  sections.push("Write the debrief.");
  return sections.join("\n\n");
}
