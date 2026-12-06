/**
 * Deterministic checks for the conversation quality gate (`pnpm eval:conversation`).
 * Each returns failure labels; an empty list is a pass. Pure, no model calls:
 * the eval CLI runs them over real replies, and the human read covers what a
 * regex cannot ("does this sound like a real person").
 */
import type { DebriefAnalysis, DebriefIssue } from "@language-drill/shared";

import type { InterlocutorReply } from "./conversation-interlocutor.js";

export type InterlocutorCheckLabel =
  | "too-many-sentences"
  | "english"
  | "praise"
  | "missed-clarification"
  | "goal-mismatch"
  | "fact-leak";

export type DebriefCheckLabel =
  | "no-issues"
  | "wrong-top-kind"
  | "wrong-top-turn"
  | "too-many-issues"
  | "false-flag"
  | "criterion-leak";

const MAX_SENTENCES = 2;
const MAX_ISSUES = 3;
/** Consecutive words a debrief explanation may not copy from a goal's `doneWhenEn`. */
export const CRITERION_SPAN_WORDS = 6;

/**
 * Small on purpose: only words that never occur as Spanish words, so a hit is
 * a real code switch. Matched as whole words with Unicode letter boundaries,
 * so "está" never matches "es"-like fragments.
 */
const ENGLISH_STOPWORDS = [
  "the", "and", "you", "your", "is", "are", "what", "please", "sorry", "thanks", "thank",
  "with", "this", "that", "it", "of", "to", "hello", "yes",
];
const ENGLISH_RE = new RegExp(`(?<!\\p{L})(?:${ENGLISH_STOPWORDS.join("|")})(?!\\p{L})`, "iu");
const PRAISE_RE = /muy bien|excelente|perfecto|¡qué bien|great|well done/i;

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/** Sentences split on `[.!?…]+`; a fragment with no letter or digit (a stray "¿") is not one. */
export function countSentences(text: string): number {
  return text.split(/[.!?…]+/).filter((s) => /[\p{L}\p{N}]/u.test(s)).length;
}

export function checkInterlocutorReply(
  reply: InterlocutorReply,
  expect: { clarification?: boolean; goalsCompleted?: string[]; forbiddenFacts?: string[] },
): InterlocutorCheckLabel[] {
  const labels: InterlocutorCheckLabel[] = [];
  const text = reply.reply;
  if (countSentences(text) > MAX_SENTENCES) labels.push("too-many-sentences");
  if (ENGLISH_RE.test(text)) labels.push("english");
  if (PRAISE_RE.test(text)) labels.push("praise");
  if (expect.clarification === true && !reply.clarification) labels.push("missed-clarification");
  if (expect.goalsCompleted !== undefined) {
    const want = new Set(expect.goalsCompleted);
    const got = new Set(reply.goalsCompleted);
    if (want.size !== got.size || [...want].some((g) => !got.has(g))) labels.push("goal-mismatch");
  }
  const said = normalize(text);
  if ((expect.forbiddenFacts ?? []).some((f) => said.includes(normalize(f)))) labels.push("fact-leak");
  return labels;
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== "");
}

/**
 * True when any run of `n` consecutive words of `source` appears in `text`
 * (case- and punctuation-insensitive). A source shorter than `n` words never
 * matches.
 */
export function sharesWordSpan(text: string, source: string, n: number): boolean {
  const hay = ` ${words(text).join(" ")} `;
  const src = words(source);
  for (let i = 0; i + n <= src.length; i++) {
    if (hay.includes(` ${src.slice(i, i + n).join(" ")} `)) return true;
  }
  return false;
}

/** An edit that removes a correct register/dialect variant the learner used. */
function changesVariant(learnerText: string, better: string, variants: string[]): boolean {
  const from = normalize(learnerText);
  const to = normalize(better);
  return variants.some((v) => {
    const n = normalize(v);
    return from.includes(n) && !to.includes(n);
  });
}

export function checkDebrief(
  analysis: DebriefAnalysis,
  expect: {
    topKind: DebriefIssue["kind"];
    topTurnIdx: number;
    forbiddenFlags: string[];
    /** Goal `doneWhenEn` criteria an explanation must not copy (≥6-word span). */
    forbiddenCriteria?: string[];
  },
): DebriefCheckLabel[] {
  const labels: DebriefCheckLabel[] = [];
  const top = analysis.issues[0];
  if (!top) return ["no-issues"];
  if (top.kind !== expect.topKind) labels.push("wrong-top-kind");
  if (!top.turnIdxs.includes(expect.topTurnIdx)) labels.push("wrong-top-turn");
  if (analysis.issues.length > MAX_ISSUES) labels.push("too-many-issues");
  const edits = [
    ...analysis.issues.map((i) => [i.learnerText, i.better] as const),
    ...(analysis.naturalTip ? [[analysis.naturalTip.learnerText, analysis.naturalTip.better] as const] : []),
  ];
  if (edits.some(([from, to]) => changesVariant(from, to, expect.forbiddenFlags))) labels.push("false-flag");
  const criteria = expect.forbiddenCriteria ?? [];
  if (
    analysis.issues.some((i) => criteria.some((c) => sharesWordSpan(i.explanationEn, c, CRITERION_SPAN_WORDS)))
  ) {
    labels.push("criterion-leak");
  }
  return labels;
}
