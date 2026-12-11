/**
 * Per-umbrella orchestration for curated phrase authoring (Phrases feature):
 * one Claude call proposes phrases for a `phrases` topic, candidates are
 * deduped against the avoid list, a second call validates them, and the
 * survivors come back as `status:'flagged'` `NewVocabTarget` rows (pos
 * 'phrase', with `variants` / `avoid`) for human review.
 * See docs/superpowers/specs/2026-12-11-phrases-design.md.
 */
import type Anthropic from '@anthropic-ai/sdk';
import {
  GENERATION_MODEL,
  PHRASE_TARGET_GENERATION_SYSTEM_PROMPT_TEMPLATE,
  PHRASE_TARGET_GENERATION_TOOL,
  PHRASE_TARGET_VALIDATION_SYSTEM_PROMPT_TEMPLATE,
  PHRASE_TARGET_VALIDATION_TOOL,
  applyShaped,
  buildPhraseTargetUserPrompt,
  buildPhraseValidationUserPrompt,
  extractToolUse,
  shapeToolRequest,
  type PhraseCandidate,
} from '@language-drill/ai';
import type { CefrLevel, GrammarPoint, LearningLanguage } from '@language-drill/shared';

import type { Db } from '../client';
import type { NewVocabTarget } from '../schema/vocab';

const LANGUAGE_NAME: Record<LearningLanguage, string> = {
  ES: 'Spanish',
  DE: 'German',
  TR: 'Turkish',
};

// ~25 candidates with examples, variants and avoid lists; sized with >=2x headroom
// over the measured output (see task-5 report).
const GENERATION_MAX_TOKENS = 8000;
const VALIDATION_MAX_TOKENS = 4000;

export type TokenUsage = { label: string; inputTokens: number; outputTokens: number };

export type RunOnePhraseUmbrellaDeps = {
  db: Db;
  client: Pick<Anthropic, 'messages'>;
  umbrella: GrammarPoint;
  count: number;
  avoidPhrases: readonly string[];
  /** Called once per Claude call with its token usage. */
  onUsage?: (u: TokenUsage) => void;
};

export type RunOnePhraseUmbrellaResult = {
  rows: NewVocabTarget[];
  rawCount: number;
  keptCount: number;
  droppedByValidator: { phrase: string; reason: string }[];
};

const norm = (s: string): string => s.trim().toLowerCase();

function fill(template: string, vars: Record<string, string>): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{{${k}}}`, v);
  return out;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function strList(v: unknown): string[] {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean)
    : [];
}

/** Coerce tool input to candidates; throws on a malformed shape (aborts the umbrella). */
function parseCandidates(input: unknown): PhraseCandidate[] {
  const phrases = (input as { phrases?: unknown } | null)?.phrases;
  if (!Array.isArray(phrases)) throw new Error('Phrase generation returned malformed tool input (no phrases array)');
  return phrases.map((p) => {
    const o = (p ?? {}) as Record<string, unknown>;
    return {
      phrase: str(o.phrase),
      displayForm: str(o.displayForm),
      gloss: str(o.gloss),
      variants: strList(o.variants),
      avoid: strList(o.avoid),
      exampleSentence: str(o.exampleSentence),
    };
  });
}

type Verdict = { keep: boolean; reason: string; variants: string[]; avoid: string[] };

function parseVerdicts(input: unknown): Map<number, Verdict> {
  const verdicts = (input as { verdicts?: unknown } | null)?.verdicts;
  if (!Array.isArray(verdicts)) throw new Error('Phrase validation returned malformed tool input (no verdicts array)');
  const out = new Map<number, Verdict>();
  for (const v of verdicts) {
    const o = (v ?? {}) as Record<string, unknown>;
    if (typeof o.index === 'number' && typeof o.keep === 'boolean') {
      out.set(o.index, { keep: o.keep, reason: str(o.reason), variants: strList(o.variants), avoid: strList(o.avoid) });
    }
  }
  return out;
}

async function callTool(
  client: Pick<Anthropic, 'messages'>,
  tool: Anthropic.Tool,
  system: string,
  user: string,
  maxTokens: number,
  label: string,
  onUsage?: (u: TokenUsage) => void,
): Promise<unknown> {
  const shaped = shapeToolRequest(GENERATION_MODEL, { tool, thinking: 'off' });
  const response = await client.messages.create(
    applyShaped(
      {
        model: GENERATION_MODEL,
        max_tokens: maxTokens,
        system: [{ type: 'text' as const, text: system }],
        messages: [{ role: 'user' as const, content: user }],
      },
      shaped,
    ),
  );
  const usage = (response as { usage?: { input_tokens?: number; output_tokens?: number } }).usage;
  if (usage) onUsage?.({ label, inputTokens: usage.input_tokens ?? 0, outputTokens: usage.output_tokens ?? 0 });
  return extractToolUse(response, tool.name, { label });
}

export async function runOnePhraseUmbrella(
  deps: RunOnePhraseUmbrellaDeps,
): Promise<RunOnePhraseUmbrellaResult> {
  const { client, umbrella, count, avoidPhrases } = deps;
  const language = umbrella.language as LearningLanguage;
  const cefr = umbrella.cefrLevel as CefrLevel;
  const vars = {
    languageName: LANGUAGE_NAME[language],
    cefrLevel: cefr,
    topicName: umbrella.name,
    topicDescription: umbrella.description,
  };

  const generated = parseCandidates(
    await callTool(
      client,
      PHRASE_TARGET_GENERATION_TOOL,
      fill(PHRASE_TARGET_GENERATION_SYSTEM_PROMPT_TEMPLATE, { ...vars, count: String(count) }),
      buildPhraseTargetUserPrompt({ avoidPhrases }),
      GENERATION_MAX_TOKENS,
      'Phrase generator',
      deps.onUsage,
    ),
  );

  // Structural filter + dedupe against the avoid list and each other.
  const seen = new Set(avoidPhrases.map(norm));
  const candidates: PhraseCandidate[] = [];
  for (const c of generated) {
    if (!c.phrase || !c.gloss || !c.exampleSentence) continue;
    const key = norm(c.phrase);
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({ ...c, displayForm: c.displayForm || c.phrase });
  }

  const droppedByValidator: { phrase: string; reason: string }[] = [];
  const kept: PhraseCandidate[] = [];
  if (candidates.length > 0) {
    const verdicts = parseVerdicts(
      await callTool(
        client,
        PHRASE_TARGET_VALIDATION_TOOL,
        fill(PHRASE_TARGET_VALIDATION_SYSTEM_PROMPT_TEMPLATE, vars),
        buildPhraseValidationUserPrompt(candidates),
        VALIDATION_MAX_TOKENS,
        'Phrase validator',
        deps.onUsage,
      ),
    );
    candidates.forEach((c, i) => {
      const v = verdicts.get(i);
      if (v?.keep) {
        // Pruned lists: only entries the candidate originally carried survive.
        const inList = (orig: string[], ret: string[]): string[] => {
          const allowed = new Set(orig);
          return ret.filter((x) => allowed.has(x));
        };
        kept.push({ ...c, variants: inList(c.variants, v.variants), avoid: inList(c.avoid, v.avoid) });
      }
      else droppedByValidator.push({ phrase: c.phrase, reason: v ? v.reason : 'no verdict returned' });
    });
  }

  const rows: NewVocabTarget[] = kept.map((c) => ({
    language,
    umbrellaKey: umbrella.key,
    cefrLevel: cefr,
    lemma: norm(c.phrase),
    displayForm: c.displayForm,
    gloss: c.gloss,
    exampleSentence: c.exampleSentence,
    freqRank: null,
    tier: 'core',
    status: 'flagged',
    source: 'llm',
    pos: 'phrase',
    variants: c.variants,
    avoid: c.avoid,
  }));

  return { rows, rawCount: generated.length, keptCount: rows.length, droppedByValidator };
}
