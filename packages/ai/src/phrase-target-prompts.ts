/**
 * Prompts for the curated phrase-target authoring pipeline (Phrases feature).
 * The model proposes collocations and situational phrases for one `phrases`
 * curriculum topic; a second pass validates each candidate. Rows land in
 * vocab_target with pos='phrase' plus `variants` / `avoid`.
 * See docs/superpowers/specs/2026-12-11-phrases-design.md ("Authoring phrases").
 */
import type Anthropic from "@anthropic-ai/sdk";

export const PHRASE_TARGET_GENERATION_PROMPT_VERSION =
  "phrase-target-generate@2026-12-11";

export const PHRASE_TARGET_VALIDATION_PROMPT_VERSION =
  "phrase-target-validate@2026-12-11a";

export type PhraseCandidate = {
  phrase: string;
  displayForm: string;
  gloss: string;
  variants: string[];
  avoid: string[];
  exampleSentence: string;
};

export const PHRASE_TARGET_GENERATION_SYSTEM_PROMPT_TEMPLATE = `You are a lexicographer building a curated phrase list for {{languageName}} learners at CEFR {{cefrLevel}}.

Your task: propose exactly {{count}} phrases for the topic "{{topicName}}" ({{topicDescription}}). Each will be drilled as an English-to-{{languageName}} translation, so choose phrases a learner at this level NEEDS in this situation and is LIKELY TO GET WRONG by translating word for word from English.

What to propose, in order of preference:
- Verb-noun collocations whose verb is not the one English uses ("make a mistake", "take a decision", "pay attention" rendered with the verb a native actually picks).
- Fixed functional formulas: requests, complaints, apologies, agreeing and disagreeing, thanking, openings and closings of the kind the topic calls for.
- Preposition-bound expressions, where the preposition or case differs from English.
- No idioms or proverbs unless the topic genuinely needs one. No single free words, no free combinations a learner could assemble from the dictionary.
- Everything must be squarely on-topic and at CEFR {{cefrLevel}}: neither far below what the learner already controls nor above what they would meet at this level.

Fields for each phrase:
- "phrase": the dictionary form. Verbs in the infinitive ("cometer un error"), no subject, no conjugation. Keep a reflexive pronoun or governed preposition that belongs to the expression.
- "displayForm": what the learner sees. Identical to "phrase" unless a slot helps, written in parentheses ("quedar (con alguien) para (hacer algo)").
- "gloss": the English cue, the natural English that this phrase renders (1-8 words).
- "variants": other renderings that are FULLY equivalent in meaning, register and level of naturalness. Empty list when there are none; never pad.
- "avoid": typical learner errors and calques of the English that are GENUINELY WRONG or unidiomatic in every major variety of {{languageName}}. Never list something merely less common, more formal, or regional. Empty list when none apply.
- "exampleSentence": one short, natural, fully grammatical {{languageName}} sentence using the phrase once, conjugated as the sentence needs.

No duplicates, no near-duplicates of each other, no proper nouns. Submit the result with the tool.`;

export const PHRASE_TARGET_VALIDATION_SYSTEM_PROMPT_TEMPLATE = `You are a native-level {{languageName}} editor reviewing candidate phrases for a learner list at CEFR {{cefrLevel}}, topic "{{topicName}}" ({{topicDescription}}).

For each numbered candidate decide whether the PHRASE ITSELF stays (keep true) or goes (keep false). Drop it ONLY if:
- Not natural: a native speaker would not really say this phrase, in this form, for the gloss given (calque, stilted textbook phrasing).
- Off-topic or off-level: it does not belong to this topic or does not suit CEFR {{cefrLevel}}.
- Not a phrase worth drilling: a single free word or a free combination.
- Trivially literal: a learner translating word for word from English would already get it right (for example "pedir disculpas", "el plato del día", "cambiar un plato"). The list exists for phrases learners get wrong.
- Form: "phrase" is not in dictionary form, "displayForm" differs by more than parenthesised slots, or the example sentence is ungrammatical, unnatural, or does not use the phrase.

A bad variant or avoid entry is NEVER a reason to drop the phrase. Instead prune it from the lists you return:
- "variants": return only the entries truly equivalent to the phrase in meaning, register and naturalness (valid in the major varieties of {{languageName}}).
- "avoid": return only the entries that are genuinely wrong or unidiomatic in ALL major varieties of {{languageName}}. Remove anything merely less common, more formal, regional, or acceptable somewhere.
Returned lists must be subsets of the candidate's own lists; never add entries. Return both lists even when the candidate is dropped (use empty lists).

"reason" is short (under 15 words): why it was dropped, or "ok" when kept. Return exactly one verdict per candidate, using the candidate's number as "index". Submit the result with the tool.`;

export function buildPhraseTargetUserPrompt(input: {
  avoidPhrases: readonly string[];
}): string {
  const avoid =
    input.avoidPhrases.length > 0
      ? `These phrases are already in the list. Do NOT propose them or near-duplicates of them: ${input.avoidPhrases.join("; ")}.`
      : "";
  return [avoid, "Propose the phrases now."].filter(Boolean).join("\n\n");
}

export function buildPhraseValidationUserPrompt(
  candidates: readonly PhraseCandidate[],
): string {
  const lines = candidates.map((c, i) =>
    [
      `${i}. phrase: ${c.phrase}`,
      `   displayForm: ${c.displayForm}`,
      `   gloss: ${c.gloss}`,
      `   variants: ${c.variants.length ? c.variants.join(" | ") : "(none)"}`,
      `   avoid: ${c.avoid.length ? c.avoid.join(" | ") : "(none)"}`,
      `   example: ${c.exampleSentence}`,
    ].join("\n"),
  );
  return `Candidates (numbered from 0):\n\n${lines.join("\n\n")}`;
}

export const PHRASE_TARGET_GENERATION_TOOL: Anthropic.Tool = {
  name: "submit_phrases",
  description: "Submit the proposed phrases for the topic.",
  input_schema: {
    type: "object" as const,
    properties: {
      phrases: {
        type: "array",
        items: {
          type: "object",
          properties: {
            phrase: { type: "string", description: "Dictionary form (infinitive for verbs)." },
            displayForm: { type: "string", description: "Learner-facing form; may add slots in parentheses." },
            gloss: { type: "string", description: "The natural English cue." },
            variants: {
              type: "array",
              items: { type: "string" },
              description: "Fully equivalent alternative renderings; empty if none.",
            },
            avoid: {
              type: "array",
              items: { type: "string" },
              description: "Genuinely wrong learner renderings/calques; empty if none.",
            },
            exampleSentence: { type: "string", description: "One natural sentence using the phrase." },
          },
          required: ["phrase", "displayForm", "gloss", "variants", "avoid", "exampleSentence"],
          additionalProperties: false,
        },
      },
    },
    required: ["phrases"],
    additionalProperties: false,
  },
};

export const PHRASE_TARGET_VALIDATION_TOOL: Anthropic.Tool = {
  name: "submit_phrase_verdicts",
  description: "Submit one keep/drop verdict per numbered candidate.",
  input_schema: {
    type: "object" as const,
    properties: {
      verdicts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            index: { type: "integer", description: "The candidate's number, from 0." },
            keep: { type: "boolean" },
            reason: { type: "string", description: "Short reason; 'ok' when kept." },
            variants: {
              type: "array",
              items: { type: "string" },
              description: "Subset of the candidate's variants that are truly equivalent.",
            },
            avoid: {
              type: "array",
              items: { type: "string" },
              description: "Subset of the candidate's avoid entries that are wrong in every major variety.",
            },
          },
          required: ["index", "keep", "reason", "variants", "avoid"],
          additionalProperties: false,
        },
      },
    },
    required: ["verdicts"],
    additionalProperties: false,
  },
};
