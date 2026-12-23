/**
 * Deterministic post-LLM gate for the validator routing decision.
 *
 * `routeValidationResult` maps the LLM `ValidationResult` to a `(reviewStatus,
 * flaggedReasons)` pair. `applyDeterministicChecks` runs immediately after it
 * and can only **downgrade** that decision based on pure, non-LLM checkers in
 * `@language-drill/ai`. It never upgrades.
 *
 * Checkers:
 *
 * - `checkMixedScript` (every exercise type, every language): a word carrying a
 *   non-Latin letter — almost always a Cyrillic letter spliced mid-word
 *   ("şemsiyен") — → `rejected`. Added 2026-11-11 after 40 such rows were found
 *   approved in prod, several with the defect inside the graded answer.
 * - `checkTurkishCloze` (Turkish cloze only): a provable vowel-harmony error →
 *   `rejected`; a suspected malformed surface form → `flagged`.
 * - `checkTurkishClitics` (Turkish cloze, translation, free writing): a
 *   free-standing mI / dA that does not harmonise with the word before it
 *   ("açık miyiz") → `rejected`; possible loans, names and the verb `de` →
 *   `flagged`. Added 2026-12-23 after five such rows were found approved.
 * - `checkClozeOverlap` (any-language cloze): the `correctAnswer` restates the
 *   stem word beside the blank, so substituting it duplicates that word →
 *   `rejected` when the answer is multi-word (provable), `flagged` when it is
 *   a single word (adjacent repetition can be a real construction). Added
 *   2026-08-08 after 38 such rows were found live in the prod pool, approved at
 *   0.85-0.9 by the LLM validator.
 *
 * This is the SINGLE place the verdict→routing precedence lives. Both the live
 * generation path (`validate-and-insert.ts`) and the revalidation CLI
 * (`scripts/revalidate-cloze-pool.ts` via `decideDemotion`) call it, so the two
 * cannot diverge.
 *
 * Pure function — no I/O, no Claude calls.
 */

import {
  type ExerciseContent,
  GenerationReasonCode,
  isClozeContent,
  Language,
} from '@language-drill/shared';
import {
  checkClozeOverlap,
  checkLexemeHint,
  checkMixedScript,
  checkTurkishClitics,
  checkTurkishCloze,
} from '@language-drill/ai';

import { getGrammarPoint } from '../curriculum';

import type { ReviewStatus, RoutingDecision } from './routing';

/**
 * Downgrade `auto-approved` to `flagged`; keep an already-`flagged`/`rejected`
 * status. Never upgrades — the deterministic gate is one-directional.
 */
function downgradeToFlagged(status: ReviewStatus): ReviewStatus {
  return status === 'auto-approved' ? 'flagged' : status;
}

/**
 * Combine the LLM routing decision with the deterministic checkers.
 *
 * Pass-through (returns `decision` semantically unchanged) when the draft is
 * not a cloze or every applicable checker returns `ok` / `not-applicable`.
 *
 * Answer/stem overlap is evaluated first and applies to every language: a
 * `certain` overlap is a provable structural defect (the exercise is
 * unanswerable as printed), so it rejects outright regardless of the LLM
 * `qualityScore`, and no later check can matter.
 *
 * Then, for Turkish:
 * - `wrong-harmony` → `rejected`, deterministic reason **prepended** (it is the
 *   dominant cause), regardless of the LLM `qualityScore`.
 * - `non-word-stem` → deterministic reason **appended**; `auto-approved`
 *   downgrades to `flagged`; an already-`flagged`/`rejected` status is kept.
 */
export function applyDeterministicChecks(
  decision: RoutingDecision,
  content: ExerciseContent,
  language: Language,
  grammarPointKey?: string | null,
): RoutingDecision {
  // Mixed script runs first and applies to EVERY exercise type: a Cyrillic
  // letter in a translation reference, conjugation target or cloze answer is a
  // provable defect regardless of what the LLM validator scored.
  const script = checkMixedScript(content);
  if (script.kind === 'mixed-script') {
    return {
      reviewStatus: 'rejected',
      flaggedReasons: [
        { code: GenerationReasonCode.MixedScript, detail: script.hits.join('; ') },
        ...decision.flaggedReasons,
      ],
    };
  }

  if (language === Language.TR) {
    const clitic = checkTurkishClitics(content);
    if (clitic.kind === 'wrong-clitic') {
      const detail = `after "${clitic.word}": expected ${clitic.expected}, got ${clitic.actual}`;
      if (clitic.confidence === 'certain') {
        return {
          reviewStatus: 'rejected',
          flaggedReasons: [
            { code: GenerationReasonCode.VowelHarmonyAllomorph, detail },
            ...decision.flaggedReasons,
          ],
        };
      }
      decision = {
        reviewStatus: downgradeToFlagged(decision.reviewStatus),
        flaggedReasons: [
          ...decision.flaggedReasons,
          { code: GenerationReasonCode.MalformedSurfaceForm, detail },
        ],
      };
    }
  }

  if (!isClozeContent(content)) {
    return decision;
  }

  // Missing verb hint runs first among the flag-level checks: it is decided by
  // the point's own `requiresLexemeHint` flag, not by anything in the draft, so
  // it cannot depend on the others. Omitting the key (older 3-arg callers and
  // their tests) skips it — the check is opt-in per point either way.
  if (grammarPointKey && getGrammarPoint(grammarPointKey)?.requiresLexemeHint) {
    if (checkLexemeHint(content, language).kind === 'missing-hint') {
      decision = {
        reviewStatus: downgradeToFlagged(decision.reviewStatus),
        flaggedReasons: [
          ...decision.flaggedReasons,
          {
            code: GenerationReasonCode.MissingLexemeHint,
            detail: `no parenthetical infinitive in the stem; answer "${content.correctAnswer}"`,
          },
        ],
      };
    }
  }

  const overlap = checkClozeOverlap(content);
  if (overlap.kind === 'answer-stem-overlap') {
    // The broken substitution goes in `detail`; the code stays bounded.
    const detail = `answer "${content.correctAnswer}" restates "${overlap.token}" ${overlap.side} the blank → "${overlap.substituted}"`;
    if (overlap.confidence === 'certain') {
      return {
        reviewStatus: 'rejected',
        flaggedReasons: [
          { code: GenerationReasonCode.AnswerStemOverlap, detail },
          ...decision.flaggedReasons,
        ],
      };
    }
    decision = {
      reviewStatus: downgradeToFlagged(decision.reviewStatus),
      flaggedReasons: [
        ...decision.flaggedReasons,
        { code: GenerationReasonCode.SuspectedAnswerStemOverlap, detail },
      ],
    };
  }

  if (language !== Language.TR) {
    return decision;
  }

  const verdict = checkTurkishCloze(content);

  switch (verdict.kind) {
    case 'ok':
    case 'not-applicable':
      return decision;

    case 'wrong-harmony':
      // Interpolated allomorph values go in `detail`, never in the code key,
      // so the rejection-reason map keys on the bounded `vowel-harmony-allomorph`
      // code rather than a distinct string per token.
      return {
        reviewStatus: 'rejected',
        flaggedReasons: [
          {
            code: GenerationReasonCode.VowelHarmonyAllomorph,
            detail: `expected ${verdict.expected}, got ${verdict.actual}`,
          },
          ...decision.flaggedReasons,
        ],
      };

    case 'non-word-stem': {
      // Reconstructed surface form goes in `detail`, not the code key.
      const reason = {
        code: GenerationReasonCode.MalformedSurfaceForm,
        detail: verdict.reconstructed,
      };
      return {
        // Downgrade only; never upgrade an already-flagged/rejected decision.
        reviewStatus: downgradeToFlagged(decision.reviewStatus),
        flaggedReasons: [...decision.flaggedReasons, reason],
      };
    }
  }
}
