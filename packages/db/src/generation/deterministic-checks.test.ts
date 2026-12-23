import { describe, it, expect } from 'vitest';
import {
  type ClozeContent,
  type ExerciseContent,
  ExerciseType,
  type GenerationReason,
  GenerationReasonCode,
  Language,
} from '@language-drill/shared';

import { checkTurkishCloze } from '@language-drill/ai';

import { applyDeterministicChecks } from './deterministic-checks';
import type { RoutingDecision } from './routing';

// ---------------------------------------------------------------------------
// Deterministic routing combiner (tr-harmony-eval-grounding spec R3). Uses the
// real tr.json lexicon (via checkTurkishCloze) so verdict→routing mapping is
// pinned end-to-end.
// ---------------------------------------------------------------------------

function cloze(sentence: string, correctAnswer: string): ClozeContent {
  return {
    type: ExerciseType.CLOZE,
    instructions: 'Fill in the blank.',
    sentence,
    correctAnswer,
  };
}

const approved = (reasons: GenerationReason[] = []): RoutingDecision => ({
  reviewStatus: 'auto-approved',
  flaggedReasons: reasons,
});

// Canonical detail strings the checker produces for the fixtures below.
const HARMONY = {
  code: GenerationReasonCode.VowelHarmonyAllomorph,
  detail: 'expected lar, got ler',
} as const;
const MALFORMED = {
  code: GenerationReasonCode.MalformedSurfaceForm,
  detail: 'domeşler',
} as const;

// Fixtures keyed to known checkTurkishCloze verdicts:
const WRONG_HARMONY = cloze('Pazarda taze domat___ satıyorlar.', 'ler'); // expects lar
const NON_WORD = cloze('Bu domeş___ geldi.', 'ler'); // harmony ok, not a lexeme
const OK = cloze('Sokakta ev___ var.', 'ler'); // ev + ler, real word

describe('applyDeterministicChecks — wrong-harmony', () => {
  it('forces rejected from a high-score auto-approved decision', () => {
    const out = applyDeterministicChecks(approved(), WRONG_HARMONY, Language.TR);
    expect(out.reviewStatus).toBe('rejected');
    // Interpolated allomorph values live in `detail`; the code is bounded.
    expect(out.flaggedReasons[0]).toEqual(HARMONY);
  });

  it('prepends its reason ahead of pre-existing LLM reasons', () => {
    const out = applyDeterministicChecks(
      {
        reviewStatus: 'flagged',
        flaggedReasons: [{ code: GenerationReasonCode.Ambiguous }],
      },
      WRONG_HARMONY,
      Language.TR,
    );
    expect(out.reviewStatus).toBe('rejected');
    expect(out.flaggedReasons).toEqual([
      HARMONY,
      { code: GenerationReasonCode.Ambiguous },
    ]);
  });
});

describe('applyDeterministicChecks — non-word-stem', () => {
  it('downgrades auto-approved to flagged and appends its reason', () => {
    const out = applyDeterministicChecks(approved(), NON_WORD, Language.TR);
    expect(out.reviewStatus).toBe('flagged');
    expect(out.flaggedReasons).toEqual([MALFORMED]);
  });

  it('keeps an already-flagged status and appends after existing reasons', () => {
    const out = applyDeterministicChecks(
      {
        reviewStatus: 'flagged',
        flaggedReasons: [{ code: GenerationReasonCode.Ambiguous }],
      },
      NON_WORD,
      Language.TR,
    );
    expect(out.reviewStatus).toBe('flagged');
    expect(out.flaggedReasons).toEqual([
      { code: GenerationReasonCode.Ambiguous },
      MALFORMED,
    ]);
  });

  it('never upgrades an already-rejected decision', () => {
    const out = applyDeterministicChecks(
      {
        reviewStatus: 'rejected',
        flaggedReasons: [{ code: GenerationReasonCode.LowQualityReject }],
      },
      NON_WORD,
      Language.TR,
    );
    expect(out.reviewStatus).toBe('rejected');
    expect(out.flaggedReasons).toContainEqual(MALFORMED);
  });
});

describe('applyDeterministicChecks — pass-through', () => {
  it('leaves an ok verdict unchanged', () => {
    const decision = approved();
    expect(applyDeterministicChecks(decision, OK, Language.TR)).toEqual(decision);
  });

  it('leaves a lexical (whole-word) blank unchanged', () => {
    const decision = approved();
    const lexical = cloze('Sınıfta sekiz ___ var.', 'öğrenci');
    expect(applyDeterministicChecks(decision, lexical, Language.TR)).toEqual(decision);
  });

  it('does not touch non-Turkish drafts, even a would-be wrong-harmony one', () => {
    const decision = approved();
    // Same content shape, but language ES → checker must not run.
    expect(applyDeterministicChecks(decision, WRONG_HARMONY, Language.ES)).toEqual(
      decision,
    );
  });

  it('does not touch non-cloze content', () => {
    const decision = approved();
    const translation: ExerciseContent = {
      type: ExerciseType.TRANSLATION,
      instructions: 'Translate.',
      sourceText: 'The tomatoes are fresh.',
      sourceLanguage: Language.EN,
      targetLanguage: Language.TR,
      referenceTranslation: 'Domatesler taze.',
    };
    expect(applyDeterministicChecks(decision, translation, Language.TR)).toEqual(
      decision,
    );
  });
});

// ---------------------------------------------------------------------------
// R1.5 — whole-word blanks must not regress the deterministic harmony gate.
// Under the new universal whole-word convention the `___` is a standalone token
// (whitespace before it), so `extractSuffixalStem` finds no visible suffixal
// stem and the gate is inert: it can never emit a false wrong-harmony /
// non-word-stem on a full inflected surface — including stems that mutate at the
// boundary, the cases a partial-blank checker was most likely to misfire on.
// ---------------------------------------------------------------------------

describe('whole-word TR cloze — R1.5 no harmony-gate regression', () => {
  // Each fixture blanks the WHOLE inflected word (lemma in parens) over a stem
  // that mutates under the inflection — the format-change risk surface for R1.
  const wholeWordClozes: ReadonlyArray<{
    label: string;
    content: ClozeContent;
    answer: string;
  }> = [
    {
      label: 'accusative + buffer -y- (kahve → kahveyi)',
      content: cloze('Annem her sabah ___ içiyor. (kahve)', 'kahveyi'),
      answer: 'kahveyi',
    },
    {
      label: 'accusative + consonant softening p→b (kitap → kitabı)',
      content: cloze('Öğretmen ___ açtı. (kitap)', 'kitabı'),
      answer: 'kitabı',
    },
    {
      label: 'dative + consonant softening k→ğ (köpek → köpeğe)',
      content: cloze('Mamayı ___ verdim. (köpek)', 'köpeğe'),
      answer: 'köpeğe',
    },
  ];

  for (const { label, content, answer } of wholeWordClozes) {
    it(`emits no false wrong-harmony/non-word-stem verdict: ${label}`, () => {
      // The checker sees no suffixal stem (whitespace before `___`), so it must
      // NOT manufacture a harmony/word-formedness verdict on the whole word.
      const verdict = checkTurkishCloze(content);
      expect(verdict.kind).not.toBe('wrong-harmony');
      expect(verdict.kind).not.toBe('non-word-stem');

      // The routing decision therefore passes through untouched (no downgrade).
      const decision = approved();
      expect(
        applyDeterministicChecks(decision, content, Language.TR),
      ).toEqual(decision);

      // And the stored answer is the COMPLETE inflected word, not a bare suffix.
      expect(content.correctAnswer).toBe(answer);
    });
  }
});

// ---------------------------------------------------------------------------
// Answer/stem overlap (2026-08-08). Language-agnostic, unlike the TR harmony
// gate: 38 rows across ES + DE were live in prod with a `correctAnswer` that
// restated the stem word beside the blank, all approved at 0.85-0.9 by the LLM
// validator. Certain (multi-word answer) → rejected; suspected (single-word,
// where adjacent repetition can be a real construction) → flagged.
// ---------------------------------------------------------------------------

// Real demoted prod rows.
const OVERLAP_ES = cloze(
  'No me gusta este abrigo; prefiero ___ del escaparate.',
  'el del',
);
const OVERLAP_DE = cloze('Ich habe ___ Bruder.', 'einen Bruder');
const OVERLAP_SINGLE = cloze('Mein Vater ist ___ Arzt.', 'Arzt');
const CLEAN_ES = cloze('Mi batería está casi vacía; voy a usar ___ Ana.', 'la de');

describe('applyDeterministicChecks — answer/stem overlap', () => {
  it('rejects a multi-word overlap in a NON-Turkish cloze', () => {
    const out = applyDeterministicChecks(approved(), OVERLAP_ES, Language.ES);
    expect(out.reviewStatus).toBe('rejected');
    expect(out.flaggedReasons[0].code).toBe(
      GenerationReasonCode.AnswerStemOverlap,
    );
    // The broken substitution is the evidence an operator needs.
    expect(out.flaggedReasons[0].detail).toContain(
      'prefiero el del del escaparate.',
    );
  });

  it('rejects regardless of language (DE)', () => {
    expect(
      applyDeterministicChecks(approved(), OVERLAP_DE, Language.DE)
        .reviewStatus,
    ).toBe('rejected');
  });

  it('prepends its reason ahead of pre-existing LLM reasons', () => {
    const llmReason = { code: GenerationReasonCode.Ambiguous };
    const out = applyDeterministicChecks(
      approved([llmReason]),
      OVERLAP_ES,
      Language.ES,
    );
    expect(out.flaggedReasons.map((r) => r.code)).toEqual([
      GenerationReasonCode.AnswerStemOverlap,
      GenerationReasonCode.Ambiguous,
    ]);
  });

  it('only FLAGS a single-word overlap — adjacent repetition can be real', () => {
    const out = applyDeterministicChecks(
      approved(),
      OVERLAP_SINGLE,
      Language.DE,
    );
    expect(out.reviewStatus).toBe('flagged');
    expect(out.flaggedReasons.map((r) => r.code)).toEqual([
      GenerationReasonCode.SuspectedAnswerStemOverlap,
    ]);
  });

  it('never upgrades an already-rejected decision on a suspected overlap', () => {
    const rejected: RoutingDecision = {
      reviewStatus: 'rejected',
      flaggedReasons: [{ code: GenerationReasonCode.LowQualityReject }],
    };
    expect(
      applyDeterministicChecks(rejected, OVERLAP_SINGLE, Language.DE)
        .reviewStatus,
    ).toBe('rejected');
  });

  it('passes a clean non-Turkish cloze through untouched', () => {
    const decision = approved();
    expect(applyDeterministicChecks(decision, CLEAN_ES, Language.ES)).toEqual(
      decision,
    );
  });

  it('leaves non-cloze content untouched', () => {
    const translation = {
      type: ExerciseType.TRANSLATION,
      instructions: 'Translate.',
      sourceText: 'I prefer the one from the shop window.',
      sourceLanguage: Language.EN,
      targetLanguage: Language.ES,
      referenceTranslation: 'Prefiero el del escaparate.',
    } as unknown as ExerciseContent;
    const decision = approved();
    expect(
      applyDeterministicChecks(decision, translation, Language.ES),
    ).toEqual(decision);
  });

  it('still applies the TR harmony gate alongside the overlap check', () => {
    // Overlap check is inert here; the harmony verdict must survive.
    const out = applyDeterministicChecks(approved(), WRONG_HARMONY, Language.TR);
    expect(out.reviewStatus).toBe('rejected');
    expect(out.flaggedReasons[0]).toEqual(HARMONY);
  });
});

// ---------------------------------------------------------------------------
// Missing verb hint (2026-09-22). `es-b1-imperative-negative-pronouns` is
// marked `requiresLexemeHint` in the curriculum: the point drills mood +
// clitic placement, so the verb's lexeme is never the target and must be handed
// over as a parenthetical infinitive. Added after `generate@2026-09-21` left
// the call to the LLM ("does the stem entail the verb?") and it failed at the
// margin on a live row.
// ---------------------------------------------------------------------------

const HINT_POINT = 'es-b1-imperative-negative-pronouns';

describe('applyDeterministicChecks — missing verb hint', () => {
  // The exact prod row a learner flagged: kept auto-approved at qs 0.90 by the
  // LLM validator, which read "con la mano sucia, usa una servilleta" as an
  // entailment anchor though `no te la limpies` fits identically.
  const REPORTED = cloze(
    'Tienes una mancha en la mejilla. ___ con la mano sucia, usa una servilleta.',
    'No te la toques',
  );

  it('downgrades an approved row with no parenthetical infinitive', () => {
    const out = applyDeterministicChecks(approved(), REPORTED, Language.ES, HINT_POINT);
    expect(out.reviewStatus).toBe('flagged');
    expect(out.flaggedReasons.map((r) => r.code)).toContain(
      GenerationReasonCode.MissingLexemeHint,
    );
  });

  it('leaves the row alone when the stem supplies the infinitive', () => {
    const withHint = cloze(
      'Tienes que hablar con tu jefe hoy — ___ mañana. (irse)',
      'no te vayas',
    );
    const out = applyDeterministicChecks(approved(), withHint, Language.ES, HINT_POINT);
    expect(out.reviewStatus).toBe('auto-approved');
    expect(out.flaggedReasons).toEqual([]);
  });

  it('does not fire on a point without the flag', () => {
    // Same defective shape, different point — the gate is opt-in per point so
    // it can never demote a cell nobody has reviewed for this property.
    const out = applyDeterministicChecks(
      approved(),
      REPORTED,
      Language.ES,
      'es-b2-verbs-of-change',
    );
    expect(out.reviewStatus).toBe('auto-approved');
  });

  it('does not fire when the caller omits the grammar point key', () => {
    const out = applyDeterministicChecks(approved(), REPORTED, Language.ES);
    expect(out.reviewStatus).toBe('auto-approved');
  });

  it('never upgrades an already-rejected decision', () => {
    const rejected: RoutingDecision = { reviewStatus: 'rejected', flaggedReasons: [] };
    const out = applyDeterministicChecks(rejected, REPORTED, Language.ES, HINT_POINT);
    expect(out.reviewStatus).toBe('rejected');
  });

  it('keeps the LLM reasons and appends its own', () => {
    const prior = { code: GenerationReasonCode.Ambiguous } as GenerationReason;
    const out = applyDeterministicChecks(approved([prior]), REPORTED, Language.ES, HINT_POINT);
    expect(out.flaggedReasons.map((r) => r.code)).toEqual([
      GenerationReasonCode.Ambiguous,
      GenerationReasonCode.MissingLexemeHint,
    ]);
  });
});

// ---------------------------------------------------------------------------
// Mixed script — a Cyrillic letter spliced into a word (prod, 2026-11-11).
// Applies to every exercise type, not only cloze.
// ---------------------------------------------------------------------------

describe('applyDeterministicChecks — mixed script', () => {
  const translation: ExerciseContent = {
    type: ExerciseType.TRANSLATION,
    instructions: 'Translate.',
    sourceText: 'Is your umbrella in your bag?',
    sourceLanguage: Language.EN,
    targetLanguage: Language.TR,
    referenceTranslation: 'Senin şemsiyен çantanda mı?',
  };

  it('rejects a non-cloze draft carrying a Cyrillic letter', () => {
    const out = applyDeterministicChecks(approved(), translation, Language.TR);
    expect(out).toEqual({
      reviewStatus: 'rejected',
      flaggedReasons: [
        {
          code: GenerationReasonCode.MixedScript,
          detail: 'referenceTranslation: şemsiyен',
        },
      ],
    });
  });

  it('rejects a cloze whose answer holds an invisible homoglyph, ahead of LLM reasons', () => {
    const llm = { code: GenerationReasonCode.Ambiguous };
    const out = applyDeterministicChecks(
      approved([llm]),
      cloze('Çayımı ___ içiyorum. (süt)', 'sütле'),
      Language.TR,
    );
    expect(out.reviewStatus).toBe('rejected');
    expect(out.flaggedReasons[0].code).toBe(GenerationReasonCode.MixedScript);
    expect(out.flaggedReasons[1]).toEqual(llm);
  });

  it('leaves clean Latin content alone', () => {
    const clean = { ...translation, referenceTranslation: 'Senin şemsiyen çantanda mı?' };
    expect(applyDeterministicChecks(approved(), clean, Language.TR)).toEqual(approved());
  });
});

describe('applyDeterministicChecks — free-standing Turkish clitics', () => {
  it('rejects a mis-harmonised question clitic keyed across a space', () => {
    const out = applyDeterministicChecks(
      approved(),
      cloze('Biz bugün açık ___ ?', 'miyiz'),
      Language.TR,
    );
    expect(out).toEqual({
      reviewStatus: 'rejected',
      flaggedReasons: [
        {
          code: GenerationReasonCode.VowelHarmonyAllomorph,
          detail: 'after "açık": expected mıyız, got miyiz',
        },
      ],
    });
  });

  it('flags a possible loanword exception instead of rejecting it', () => {
    const out = applyDeterministicChecks(
      approved(),
      cloze('Bu bir moral ___ ?', 'mi'),
      Language.TR,
    );
    expect(out.reviewStatus).toBe('flagged');
    expect(out.flaggedReasons[0].code).toBe(GenerationReasonCode.MalformedSurfaceForm);
  });

  it('does not run for other languages', () => {
    const decision = approved();
    expect(
      applyDeterministicChecks(decision, cloze('Soy ___ Vasco de Gama.', 'yo'), Language.ES),
    ).toEqual(decision);
  });
});
