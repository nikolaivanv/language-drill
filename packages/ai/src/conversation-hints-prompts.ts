import { LANGUAGE_NAMES, type ConversationScenario } from "@language-drill/shared";

import { oneLine, type TranscriptTurn } from "./conversation-interlocutor-prompts.js";

// Bump in the same commit as any semantic edit to the prompt below.
export const CONVERSATION_HINTS_PROMPT_VERSION = "conversation-hints@2026-12-07";

export const CONVERSATION_HINTS_TOOL_NAME = "conversation_hints";

// Generic on purpose: this block is cached across every scenario and session.
// The scene, the persona sheet, the unmet goals and the transcript travel in
// the user message (buildHintsUserPrompt).
export const CONVERSATION_HINTS_SYSTEM_PROMPT = `You help a language learner who is stuck in the middle of a spoken role-play. The user message gives the scene, the learner's role, the learner's persona sheet (the facts the learner knows about themselves in this scene), the goals they have not yet reached and the conversation so far. You suggest 2 to 4 different things the learner could say next, and for each one the help they need to say it in Spanish.

THE INTENTS
- Each intent is a short English description of what the learner could say next: 3-8 words, an action or a piece of information ("Say how long it has hurt"), not a Spanish sentence.
- Every intent must either move one of the unmet goals forward or answer what the other person said in their last turn. If the last turn asked a question, at least one intent must answer it.
- Make the intents genuinely different from each other: different goals or different ways of replying, not paraphrases.
- Order them by usefulness: the most natural next step first.

USE ONLY THE PERSONA SHEET
- Everything the learner would claim, answer or ask about themselves must come from the persona sheet. Never invent a fact (a name, a date, a symptom, a number, a preference) that the sheet does not give. If the situation needs a detail the sheet lacks, suggest an intent that asks the other person or keeps the detail general.
- You know nothing the other person knows and the learner has not been told. Never suggest saying something that presumes it.

THE SPANISH HELP, FOR EACH INTENT
- vocab: 3 to 5 entries, each a Spanish lemma or a short natural chunk (not a whole sentence) with a short English gloss. Choose the words the learner would be missing, not the ones they surely know.
- frame: a sentence with 1-2 gaps written as ___ . The gaps replace the content words the learner must supply (a noun, a verb form, a time expression); the grammar scaffolding stays visible. A frame must never be complete as written.
- model: the complete, natural Spanish sentence the learner could say, filling the frame and using the vocab. One or two sentences at most.
- Grade the Spanish to the learner's CEFR level: A1-A2: very common words, present tense (plus a near future or a simple past where the situation needs one), short sentences; B1: everyday vocabulary and the common tenses, simple subordinate clauses; B2 and above: natural, idiomatic speech, with the subjunctive and conditionals where a native speaker would use them.
- Use the register the learner has been told to use (usted or tú) and keep it consistent in the frame and the model.

NEVER
- Never write the other person's lines or comment on the conversation.
- No explanations, grammar notes or praise in any field: just the intent, the vocab, the frame and the model.

Use the ${CONVERSATION_HINTS_TOOL_NAME} tool.`;

export type HintsPromptArgs = {
  scenario: ConversationScenario;
  variantId: string;
  transcript: TranscriptTurn[];
  goalsDone: string[];
};

/**
 * The learner's side only: the persona sheet (`learnerFactsEn`) and the goals'
 * learner-facing descriptions. `interlocutorFacts` and the goals' `doneWhenEn`
 * criteria are the hidden information gap and must never reach this prompt.
 */
export function buildHintsUserPrompt(args: HintsPromptArgs): string {
  const { scenario, variantId, transcript, goalsDone } = args;
  const variant = scenario.variants.find((v) => v.id === variantId);
  if (!variant) {
    throw new Error(`conversation scenario ${scenario.key} has no variant ${variantId}`);
  }
  const who = scenario.interlocutor;
  const done = new Set(goalsDone);
  const unmet = scenario.goals.filter((g) => !done.has(g.id));

  const sections: string[] = [];
  sections.push(
    `Language: ${LANGUAGE_NAMES[scenario.language]}
Learner's CEFR level: ${scenario.cefr}
Register the learner uses with ${who.name}: ${who.register}`,
  );
  sections.push(
    `The scene. Setting: ${scenario.settingEn}
The learner's role: ${scenario.learnerRoleEn}
The other person: ${who.name}, ${who.roleEn}.`,
  );
  sections.push(
    `The learner's persona sheet (the only facts about themselves they can use):
${variant.learnerFactsEn.map((f) => `- ${f}`).join("\n")}`,
  );
  sections.push(
    unmet.length > 0
      ? `Goals not yet reached:
${unmet.map((g) => `- ${g.descriptionEn}`).join("\n")}`
      : "All the learner's goals are reached; suggest natural ways to wrap up the conversation.",
  );
  if (transcript.length === 0) {
    sections.push("The conversation has not started yet; suggest how the learner could open it.");
  } else {
    const ordered = [...transcript].sort((a, b) => a.idx - b.idx);
    sections.push(
      `Conversation so far:
${ordered.map((t) => `${t.role === "learner" ? "Learner" : who.name}: ${oneLine(t.text)}`).join("\n")}`,
    );
  }
  sections.push("Suggest what the learner could say next.");
  return sections.join("\n\n");
}
