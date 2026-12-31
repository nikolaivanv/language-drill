import { CONVERSATION_SCENARIOS } from '@language-drill/shared/conversation-scenarios';
import {
  ExerciseType,
  Language,
  PHRASE_TOPIC_SKELETON,
  phraseTopicKey,
  resolveTheoryCategory,
  variantsForType,
  type LearningLanguage,
} from '@language-drill/shared';
import { describe, expect, it } from 'vitest';

import { compatibleTypes, enumerateCurriculumCells } from '../generation/cells';

import {
  ALL_CURRICULA,
  assertCurriculumInvariants,
  CURRICULUM_VERSION_BY_LANGUAGE,
  CURRICULUM_VERSION_DE,
  CURRICULUM_VERSION_ES,
  CURRICULUM_VERSION_TR,
  curriculumOrderOf,
  deCurriculum,
  esCurriculum,
  getGrammarPoint,
  grammarPointsAtOrBelow,
  trCurriculum,
} from './index';
import type { GrammarPoint } from './types';
import { COLLAPSE_DISMISSALS, findDismissal, isDismissed } from './collapse-dismissals';

/**
 * Returns a shallow clone of ALL_CURRICULA where the entry at `index` has been
 * shallow-merged with `overrides`. Used by the mutation tests so the frozen
 * production array stays untouched.
 */
function mutateAt(index: number, overrides: Partial<GrammarPoint>): GrammarPoint[] {
  const clone = ALL_CURRICULA.map((entry) => ({ ...entry }));
  clone[index] = { ...clone[index], ...overrides };
  return clone;
}

const FIRST_ES_INDEX = 0;
const FIRST_GRAMMAR_KEY = ALL_CURRICULA[FIRST_ES_INDEX].key;

describe('assertCurriculumInvariants', () => {
  it('passes for the shipped curriculum', () => {
    expect(() => assertCurriculumInvariants()).not.toThrow();
  });

  it('throws on a malformed key', () => {
    const broken = mutateAt(FIRST_ES_INDEX, { key: 'es-Z9-bad-key' });
    expect(() => assertCurriculumInvariants(broken)).toThrow(/malformed key 'es-Z9-bad-key'/);
  });

  it('throws on a duplicate key', () => {
    const broken = mutateAt(1, { key: FIRST_GRAMMAR_KEY });
    expect(() => assertCurriculumInvariants(broken)).toThrow(
      new RegExp(`duplicate key '${FIRST_GRAMMAR_KEY}'`),
    );
  });

  it('throws when language does not match the key prefix', () => {
    const broken = mutateAt(FIRST_ES_INDEX, { language: 'DE' as GrammarPoint['language'] });
    expect(() => assertCurriculumInvariants(broken)).toThrow(/does not match key prefix/);
  });

  it('throws when cefrLevel does not match the key infix', () => {
    const broken = mutateAt(FIRST_ES_INDEX, {
      cefrLevel: 'B2' as GrammarPoint['cefrLevel'],
    });
    expect(() => assertCurriculumInvariants(broken)).toThrow(/does not match key infix/);
  });

  it('throws on fewer than two positive examples', () => {
    const broken = mutateAt(FIRST_ES_INDEX, { examplesPositive: ['only one'] });
    expect(() => assertCurriculumInvariants(broken)).toThrow(/fewer than 2 positive examples/);
  });

  it('throws on missing negative examples', () => {
    const broken = mutateAt(FIRST_ES_INDEX, { examplesNegative: [] });
    expect(() => assertCurriculumInvariants(broken)).toThrow(/no negative examples/);
  });

  it('throws on a negative example missing the leading "*"', () => {
    const broken = mutateAt(FIRST_ES_INDEX, { examplesNegative: ['no asterisk here'] });
    expect(() => assertCurriculumInvariants(broken)).toThrow(/missing the leading '\*'/);
  });

  it('throws on missing commonErrors', () => {
    const broken = mutateAt(FIRST_ES_INDEX, { commonErrors: [] });
    expect(() => assertCurriculumInvariants(broken)).toThrow(/no commonErrors/);
  });

  it('throws on an over-long description', () => {
    const broken = mutateAt(FIRST_ES_INDEX, { description: 'x'.repeat(451) });
    expect(() => assertCurriculumInvariants(broken)).toThrow(/exceeds 450 characters/);
  });

  it('allows a description between the old and new caps', () => {
    const ok = mutateAt(FIRST_ES_INDEX, { description: 'x'.repeat(350) });
    expect(() => assertCurriculumInvariants(ok)).not.toThrow();
  });

  it('throws on a dangling prerequisite key', () => {
    const broken = mutateAt(FIRST_ES_INDEX, {
      prerequisiteKeys: ['es-a1-this-does-not-exist'],
    });
    expect(() => assertCurriculumInvariants(broken)).toThrow(/dangling prerequisite/);
  });

  it('throws on a cross-language prerequisite', () => {
    // DE is temporarily disabled (see de.ts), so use TR for the cross-language
    // example. Restore to DE when DE entries are uncommented.
    const esIndex = ALL_CURRICULA.findIndex((e) => e.language === 'ES');
    const trKey = ALL_CURRICULA.find((e) => e.language === 'TR')!.key;
    const broken = mutateAt(esIndex, { prerequisiteKeys: [trKey] });
    expect(() => assertCurriculumInvariants(broken)).toThrow(/cross-language prerequisite/);
  });

  it('throws when a per-language grammar count drops below the minimum', () => {
    const trimmed = ALL_CURRICULA
      .filter((e) => !(e.language === 'ES' && e.cefrLevel === 'A1'))
      .map((e) => ({ ...e, prerequisiteKeys: undefined }));
    expect(() => assertCurriculumInvariants(trimmed)).toThrow(
      /ES A1 grammar count 0 below minimum 23/,
    );
  });
});

describe('curriculum clozeUnsuitable flag', () => {
  it('passes invariants on the shipped curriculum (with the four TR-A2 flags)', () => {
    expect(() => assertCurriculumInvariants()).not.toThrow();
  });

  it('throws when a vocab umbrella is flagged clozeUnsuitable', () => {
    const syntheticFlaggedVocab: GrammarPoint = {
      key: 'tr-a2-synthetic-vocab-umbrella',
      kind: 'vocab',
      name: 'Synthetic vocab umbrella',
      description: 'Synthetic vocab entry for clozeUnsuitable invariant testing.',
      cefrLevel: 'A2',
      language: Language.TR,
      examplesPositive: ['bir', 'iki'],
      examplesNegative: ['*yanlış'],
      commonErrors: ['hata'],
      clozeUnsuitable: true,
    };
    expect(() => assertCurriculumInvariants([syntheticFlaggedVocab])).toThrow(
      "'tr-a2-synthetic-vocab-umbrella' is clozeUnsuitable but not kind 'grammar'",
    );
  });
});

describe('curriculum vocabGroup', () => {
  const vocabEntry = (vocabGroup: unknown, kind: 'vocab' | 'grammar' = 'vocab'): GrammarPoint =>
    ({
      key: 'tr-a2-synthetic-vg',
      kind,
      name: 'Synthetic vocab group',
      description: 'Synthetic vocab entry for vocabGroup invariant testing.',
      cefrLevel: 'A2',
      language: Language.TR,
      examplesPositive: ['a', 'b'],
      examplesNegative: ['*c'],
      commonErrors: ['e'],
      vocabGroup,
    }) as GrammarPoint;

  it('accepts a well-formed group', () => {
    expect(() =>
      assertCurriculumInvariants([...ALL_CURRICULA, vocabEntry({ label: 'verbs', pos: ['verb'] })]),
    ).not.toThrow();
  });

  it('throws when a non-vocab entry declares vocabGroup', () => {
    expect(() => assertCurriculumInvariants([vocabEntry({ label: 'verbs', pos: ['verb'] }, 'grammar')])).toThrow(
      "'tr-a2-synthetic-vg' has vocabGroup but is not kind 'vocab'",
    );
  });

  it('throws on an unknown label, an empty class list and an unknown class', () => {
    expect(() => assertCurriculumInvariants([vocabEntry({ label: 'nouns', pos: ['noun'] })])).toThrow(
      "vocabGroup.label 'nouns' is not one of",
    );
    expect(() => assertCurriculumInvariants([vocabEntry({ label: 'verbs', pos: [] })])).toThrow(
      'vocabGroup.pos must be non-empty',
    );
    expect(() => assertCurriculumInvariants([vocabEntry({ label: 'verbs', pos: ['adj'] })])).toThrow(
      "vocabGroup.pos has unknown class 'adj'",
    );
  });
});

describe('curriculum sentenceConstructionSuitable flag', () => {
  it('throws when a vocab umbrella is flagged sentenceConstructionSuitable', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          key: 'tr-a2-synthetic-vocab-sc',
          kind: 'vocab',
          name: 'Synthetic vocab',
          description: 'Synthetic vocab entry for sentenceConstructionSuitable invariant testing.',
          cefrLevel: 'A2',
          language: Language.TR,
          examplesPositive: ['a', 'b'],
          examplesNegative: ['*c'],
          commonErrors: ['e'],
          sentenceConstructionSuitable: true,
        },
      ]),
    ).toThrow(/sentenceConstructionSuitable but not kind 'grammar'/);
  });
});

describe('curriculum conjugationSuitable flag', () => {
  it('throws when a vocab umbrella is flagged conjugationSuitable', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          key: 'tr-a2-synthetic-vocab-conj',
          kind: 'vocab',
          name: 'Synthetic vocab',
          description: 'Synthetic vocab entry for conjugationSuitable invariant testing.',
          cefrLevel: 'A2',
          language: Language.TR,
          examplesPositive: ['a', 'b'],
          examplesNegative: ['*c'],
          commonErrors: ['e'],
          conjugationSuitable: true,
        },
      ]),
    ).toThrow(/conjugationSuitable/);
  });

  it('flagged conjugation points each have at least one coverage axis (person, case, or number)', () => {
    // Verb-inflection points carry a person axis; nominal-inflection points
    // (cases, possessive+case stacking) carry case or number axes instead.
    const flagged = ALL_CURRICULA.filter((p) => p.conjugationSuitable);
    expect(flagged.length).toBeGreaterThan(0);
    for (const p of flagged) {
      expect(p.kind).toBe('grammar');
      const names = (p.coverageSpec?.axes ?? []).map((a) => a.name);
      const hasRelevantAxis = names.some((n) => n === 'person' || n === 'case' || n === 'number');
      expect(hasRelevantAxis, `${p.key}: conjugationSuitable point must have person, case, or number axis`).toBe(true);
    }
  });
});

describe('curriculum conjugationSeedKind (nominal-inflection points seed from the noun band)', () => {
  // Nominal-inflection points decline a noun, not a verb. Unseeded they collapsed
  // onto a couple of nouns and exhausted their identity space, so they now draw
  // from the noun band with conjugationSeedKind: 'noun' (the strict directive
  // names "the noun to inflect"). The COPULAR point (personal-suffixes) is the
  // exception — it makes a "subject IS <predicate>" sentence, so it uses
  // 'predicate-nominal' instead (see the separate describe below). No point
  // currently uses the legacy 'none'.
  it('the full conjugationSeedKind:"noun" set is exactly these five TR case/possessive points + four DE declension points', () => {
    const nounSeeded = ALL_CURRICULA.filter((g) => g.conjugationSeedKind === 'noun')
      .map((g) => g.key)
      .sort();
    expect(nounSeeded).toEqual(
      [
        'tr-a1-accusative-definite-object',
        'tr-a1-ablative-dative',
        'tr-a1-locative',
        'tr-a1-possessive-suffixes',
        'tr-a2-possessive-case-stacking',
        // DE nominal-inflection cells (2026-07-17): NP-shaped targets — case
        // marked on the article/adjective, gender rides the seeded noun.
        'de-a2-adjective-declension-indefinite',
        'de-a2-adjective-declension-definite',
        'de-a2-adjective-declension-zero',
        'de-b1-n-declension',
      ].sort(),
    );
  });

  it('de-b1-n-declension seeds from a curated closed weak-masculine pool', () => {
    // Weak masculines are a small closed class — an arbitrary band noun cannot
    // exercise the -(e)n endings, so the curated pool REPLACES the noun band
    // (the 'noun'-kind analogue of the curated-verb override).
    const point = ALL_CURRICULA.find((g) => g.key === 'de-b1-n-declension');
    const pool = point?.conjugationSeedWords ?? [];
    // Sized above the case-floor sum (7+7+4 = 18) so the lemma-keyed exclude
    // has some room before it exhausts; saturation is then handled by the
    // scheduler's dedup give-up.
    expect(pool.length).toBeGreaterThanOrEqual(18);
    // All entries are capitalized German nouns.
    for (const w of pool) expect(w, w).toMatch(/^[A-ZÄÖÜ][a-zäöüß]+$/);
  });

  it('de-b1-n-declension floors no nominative — the value has no marked form', () => {
    // Removed 2026-08-16. The nominative singular is the ONE case where a weak
    // masculine takes no suffix, so a pinned-nominative draft asks for the
    // citation form: the prompt hands over the answer. Measured over five prod
    // runs (docs/analysis/generation-run-2026-08-16.md): 145 nominative drafts
    // requested across conjugation/cloze/translation, 3 approved (2%), and the
    // two approved conjugation rows drill article gender, not n-declension.
    // Form-relevance is a PER-VALUE test, not a per-axis one — `case` is
    // form-relevant here, `case: nominative` is not. Re-adding this floor
    // restarts a deficit loop that cannot converge.
    const point = ALL_CURRICULA.find((g) => g.key === 'de-b1-n-declension');
    const caseAxis = point?.coverageSpec?.axes.find((a) => a.name === 'case');
    expect(caseAxis, 'de-b1-n-declension must keep its case axis').toBeDefined();
    expect(Object.keys(caseAxis?.floors ?? {}).sort()).toEqual([
      'accusative',
      'dative',
      'genitive',
    ]);
  });

  it('tr-a1-vowel-harmony floors no locative — the validator assigns it to another point', () => {
    // Removed 2026-08-17. Unlike de-b1-n-declension above, the value is not
    // linguistically degenerate — a locative draft is perfectly well-formed. It
    // is unapprovable for a DIFFERENT reason: the validator's grammarPointMatch
    // rule names this exact case as its worked example, so a locative blank in a
    // vowel-harmony cell is grammarPointMatch=false by construction and belongs
    // to `tr-a1-locative`. The curriculum was requesting what the validator is
    // told to reject — a generate<->validate contract split.
    //
    // Localised to this one value by prod data (succeeded runs since 2026-07-01,
    // approved/requested): accusative 8/14, dative 9/19, ablative 8/17, locative
    // 2/17. Keep the other three: the axis exists to force BOTH harmony patterns
    // and ablative still carries the 2-way -DAn half.
    const point = ALL_CURRICULA.find((g) => g.key === 'tr-a1-vowel-harmony');
    const caseAxis = point?.coverageSpec?.axes.find((a) => a.name === 'case');
    expect(caseAxis, 'tr-a1-vowel-harmony must keep its case axis').toBeDefined();
    expect(Object.keys(caseAxis?.floors ?? {}).sort()).toEqual([
      'ablative',
      'accusative',
      'dative',
    ]);
  });

  it('the DE adjective-declension noun-seeded points draw from the band (no curated pool)', () => {
    // Their identity space is the open noun inventory — a curated pool would
    // only shrink it. Only the closed-class n-declension curates.
    for (const key of [
      'de-a2-adjective-declension-indefinite',
      'de-a2-adjective-declension-definite',
      'de-a2-adjective-declension-zero',
    ]) {
      const point = ALL_CURRICULA.find((g) => g.key === key);
      expect(point?.conjugationSeedWords, key).toBeUndefined();
    }
  });

  it('no point uses the legacy unseeded conjugationSeedKind:"none"', () => {
    const seedless = ALL_CURRICULA.filter((g) => g.conjugationSeedKind === 'none').map((g) => g.key);
    expect(seedless).toEqual([]);
  });

  it('every conjugationSeedKind:"noun" point is also conjugationSuitable', () => {
    for (const g of ALL_CURRICULA.filter((p) => p.conjugationSeedKind === 'noun')) {
      expect(g.conjugationSuitable, g.key).toBe(true);
    }
  });

  it('the copular point seeds from a curated predicate pool (conjugationSeedKind:"predicate-nominal")', () => {
    const predicateSeeded = ALL_CURRICULA.filter(
      (g) => g.conjugationSeedKind === 'predicate-nominal',
    );
    expect(predicateSeeded.map((g) => g.key)).toEqual(['tr-a1-personal-suffixes']);
    const copular = predicateSeeded[0];
    // Pool must be present, non-trivial, and sized above the person-floor target
    // (5 per × 6 persons = 30) so the lemma-keyed exclude has room before it
    // exhausts.
    expect((copular.conjugationSeedWords ?? []).length).toBeGreaterThanOrEqual(30);
    expect(copular.conjugationSuitable).toBe(true);
  });

  it('throws when a predicate-nominal point has no conjugationSeedWords pool', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          key: 'tr-a1-synthetic-copular',
          kind: 'grammar',
          name: 'Synthetic copular',
          description: 'Synthetic entry for predicate-nominal invariant testing.',
          cefrLevel: 'A1',
          language: Language.TR,
          examplesPositive: ['a', 'b'],
          examplesNegative: ['*c'],
          commonErrors: ['e'],
          conjugationSuitable: true,
          conjugationSeedKind: 'predicate-nominal',
          // conjugationSeedWords intentionally omitted.
        },
      ]),
    ).toThrow(/conjugationSeedWords/);
  });

  it('throws when conjugationSeedWords is set on a kind with no curated-pool support', () => {
    // 'noun' joined the allowed kinds on 2026-07-17 (closed-class n-declension
    // pools); 'none' remains the only kind where a pool is dead config.
    expect(() =>
      assertCurriculumInvariants([
        {
          key: 'tr-a1-synthetic-misplaced-pool',
          kind: 'grammar',
          name: 'Synthetic misplaced pool',
          description: 'Synthetic entry for predicate-nominal invariant testing.',
          cefrLevel: 'A1',
          language: Language.TR,
          examplesPositive: ['a', 'b'],
          examplesNegative: ['*c'],
          commonErrors: ['e'],
          conjugationSuitable: true,
          conjugationSeedKind: 'none',
          conjugationSeedWords: ['doktor'],
        },
      ]),
    ).toThrow(/conjugationSeedWords/);
  });

  it('allows a curated verb pool on a verb-morphology point (conjugationSeedWords, no predicate-nominal flag)', () => {
    // The seed-words invariant must ACCEPT conjugationSeedWords on a verb point.
    // (This synthetic single-entry set still trips the unrelated grammar-count
    // floor, so assert only that the seed-words rule itself does not fire — the
    // real-curriculum validity test covers the full positive path.)
    expect(() =>
      assertCurriculumInvariants([
        {
          key: 'es-a1-synthetic-curated-verb',
          kind: 'grammar',
          name: 'Synthetic curated verb pool',
          description: 'Synthetic entry for curated-verb-pool invariant testing.',
          cefrLevel: 'A1',
          language: Language.ES,
          examplesPositive: ['a', 'b'],
          examplesNegative: ['*c'],
          commonErrors: ['e'],
          conjugationSuitable: true,
          // conjugationSeedKind omitted → defaults to the verb path; a closed
          // target-verb set is a legitimate curated pool here.
          conjugationSeedWords: ['hacer', 'poner', 'tener'],
        },
      ]),
    ).not.toThrow(/conjugationSeedWords/);
  });

  it('verb-morphology conjugation points keep the default verb seed (no flag)', () => {
    for (const key of [
      'tr-a2-aorist',
      'tr-b1-real-conditional',
      'es-b1-present-subjunctive',
    ]) {
      expect(getGrammarPoint(key)?.conjugationSeedKind).toBeUndefined();
    }
  });

  it('throws when a self-revealing point has no elicitationSeedValues pool', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          key: 'tr-a1-synthetic-numbers',
          kind: 'grammar',
          name: 'Synthetic numbers',
          description: 'Synthetic entry for self-revealing invariant testing.',
          cefrLevel: 'A1',
          language: Language.TR,
          examplesPositive: ['a', 'b'],
          examplesNegative: ['*c'],
          commonErrors: ['e'],
          selfRevealingElicitation: 'digit-form',
          // elicitationSeedValues intentionally omitted.
        },
      ]),
    ).toThrow(/elicitationSeedValues/);
  });

  it('throws when elicitationSeedValues is set without selfRevealingElicitation', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          key: 'tr-a1-synthetic-numbers',
          kind: 'grammar',
          name: 'Synthetic numbers',
          description: 'Synthetic entry for self-revealing invariant testing.',
          cefrLevel: 'A1',
          language: Language.TR,
          examplesPositive: ['a', 'b'],
          examplesNegative: ['*c'],
          commonErrors: ['e'],
          elicitationSeedValues: ['birinci'],
        },
      ]),
    ).toThrow(/selfRevealingElicitation/);
  });

  it('rejects a paraphrase umbrella with no paraphrase config', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          key: 'es-b1-paraphrase',
          kind: 'paraphrase',
          name: 'Paraphrase (B1)',
          description: 'x',
          cefrLevel: 'B1',
          language: Language.ES,
          examplesPositive: ['a', 'b'],
          examplesNegative: ['*c'],
          commonErrors: ['d'],
          // paraphrase config intentionally missing
        } as never,
      ]),
    ).toThrow(/paraphrase/i);
  });
});

describe('phrases invariants', () => {
  const base = {
    kind: 'phrases',
    name: 'Eating out (B1)',
    description: 'x',
    cefrLevel: 'B1',
    language: Language.ES,
    examplesPositive: ['a', 'b'],
    examplesNegative: ['*c'],
    commonErrors: ['d'],
  };

  it('rejects a phrases entry with no phrases config', () => {
    expect(() =>
      assertCurriculumInvariants([{ ...base, key: 'es-b1-phrases-restaurant-cafe' } as never]),
    ).toThrow(/no phrases config/);
  });

  it('rejects phrases config on a non-phrases kind', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          ...base,
          kind: 'vocab',
          key: 'es-b1-phrases-restaurant-cafe',
          phrases: { skeletonSlug: 'restaurant-cafe' },
        } as never,
      ]),
    ).toThrow(/not kind 'phrases'/);
  });

  it('rejects a key that does not match the derived phrase topic key', () => {
    expect(() =>
      assertCurriculumInvariants([
        { ...base, key: 'es-b1-phrases-eating', phrases: { skeletonSlug: 'restaurant-cafe' } } as never,
      ]),
    ).toThrow(/must have key 'es-b1-phrases-restaurant-cafe'/);
  });

  it("rejects a level outside the slug's levels", () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          ...base,
          cefrLevel: 'B2',
          key: 'es-b2-phrases-shopping-returns',
          phrases: { skeletonSlug: 'shopping-returns' },
        } as never,
      ]),
    ).toThrow(/not in skeleton slug/);
  });

  const phraseTopics = esCurriculum.filter((e) => e.kind === 'phrases');

  it('has exactly one ES entry per skeleton slug x level', () => {
    const expected = PHRASE_TOPIC_SKELETON.flatMap((t) =>
      t.levels.map((l) => phraseTopicKey('es', l, t.slug)),
    );
    expect(phraseTopics.map((e) => e.key).sort()).toEqual(expected.sort());
  });

  it('has one TR entry per skeleton slug at each level shipped so far', () => {
    const shippedLevels = ['A2'];
    const expected = PHRASE_TOPIC_SKELETON.flatMap((t) =>
      t.levels.filter((l) => shippedLevels.includes(l)).map((l) => phraseTopicKey('tr', l, t.slug)),
    );
    const actual = trCurriculum.filter((e) => e.kind === 'phrases').map((e) => e.key);
    expect(actual.sort()).toEqual(expected.sort());
  });

  it('every scenarioKey exists with matching language and level', () => {
    for (const topic of phraseTopics) {
      for (const key of topic.phrases?.scenarioKeys ?? []) {
        const scenario = CONVERSATION_SCENARIOS.find((s) => s.key === key);
        expect(scenario, `${topic.key} -> ${key}`).toBeDefined();
        expect(scenario?.language, `${topic.key} -> ${key}`).toBe(topic.language);
        expect(scenario?.cefr, `${topic.key} -> ${key}`).toBe(topic.cefrLevel);
      }
    }
  });

  it('every conversation scenario is linked from a phrases topic of its language and level', () => {
    const all = [...esCurriculum, ...deCurriculum, ...trCurriculum].filter(
      (e) => e.kind === 'phrases',
    );
    for (const scenario of CONVERSATION_SCENARIOS) {
      const linked = all.some(
        (t) =>
          t.language === scenario.language &&
          t.cefrLevel === scenario.cefr &&
          t.phrases?.scenarioKeys?.includes(scenario.key),
      );
      expect(linked, `${scenario.key} has no phrases topic`).toBe(true);
    }
  });
});

describe('self-revealing elicitation — flagged entries', () => {
  // es-b2-appreciative-suffixes: the derived form cannot be elicited without
  // identifying the base word, so the cell uses the base-word-cue convention
  // (2026-07-08 run: 4/41 approved, 23 context-spoils-answer rejects).
  it('es-b2-appreciative-suffixes uses base-word-cue with a curated pool', () => {
    const entry = getGrammarPoint('es-b2-appreciative-suffixes');
    expect(entry?.selfRevealingElicitation).toBe('base-word-cue');
    // Bounded pool = the cell's capacity; must be big enough to be worth
    // running (mirrors the digit-form pools: ES 28, TR 24).
    expect(entry?.elicitationSeedValues?.length ?? 0).toBeGreaterThanOrEqual(30);
  });

  it('the appreciative pool holds only transparent derivations — lexicalized forms stay recognition-only', () => {
    const entry = getGrammarPoint('es-b2-appreciative-suffixes');
    // These are "entirely new words" (B&B 43.2.3e / 43.3b): opaque stem or
    // lexicalized meaning a learner cannot transparently produce from the base.
    for (const lexicalized of ['portazo', 'bolsillo', 'sillón', 'cajón', 'ratón', 'bombilla']) {
      expect(entry?.elicitationSeedValues).not.toContain(lexicalized);
    }
    // Forms already saturated in the approved pool are excluded so the seed
    // rotation doesn't regenerate near-duplicates of existing exercises.
    for (const alreadyPooled of ['sillita', 'cajita', 'besito', 'casucha', 'palmita', 'pulgarcito']) {
      expect(entry?.elicitationSeedValues).not.toContain(alreadyPooled);
    }
  });

  // de-a1-numbers-ordinals was never flagged while TR and ES were, so it kept
  // generating written-word cues: 1/17 approved cloze rows carried a digit
  // cue, against 19/19 for es-a1-numbers-ordinals post-directive.
  it('de-a1-numbers-ordinals uses digit-form with a curated pool', () => {
    const entry = getGrammarPoint('de-a1-numbers-ordinals');
    expect(entry?.selfRevealingElicitation).toBe('digit-form');
    // Floor matches the existing digit-form pools (ES 28, TR 24).
    expect(entry?.elicitationSeedValues?.length ?? 0).toBeGreaterThanOrEqual(24);
  });

  it('the German pool seeds the forms the point actually gets wrong', () => {
    const entry = getGrammarPoint('de-a1-numbers-ordinals');
    const pool = entry?.elicitationSeedValues ?? [];
    // Irregular ordinals and the -te/-ste boundary at 20 (commonErrors 1).
    for (const hard of ['dritte', 'siebte', 'zwanzigste']) {
      expect(pool).toContain(hard);
    }
    // Units-before-tens compounds written as one word (commonErrors 2).
    expect(pool).toContain('einundzwanzig');
    // The declined date form, am + ordinal (commonErrors 3).
    expect(pool).toContain('achten');
    // Hundred-based year-reading, not tausend (commonErrors 4).
    expect(pool).toContain('neunzehnhundertachtundneunzig');
  });
});

// ---------------------------------------------------------------------------
// The four variants scoped out of cloze on 2026-08-25. These pin the actual
// prod fix, not the mechanism: each was measured unrealizable as a cloze (a
// free alternant a blank cannot exclude, or a frame that ends up in the stem)
// while approving cleanly as a translation. A future edit that drops the
// `appliesTo` — or renames the variant — puts the cell straight back to
// spending most of its nightly slots on drafts the validator must flag.
// See the CURRICULUM_VERSION changelogs in es.ts / de.ts for the measurements.
// ---------------------------------------------------------------------------
describe('cloze-unrealizable construction variants stay translation-only', () => {
  it.each([
    ['es-b2-complex-conditionals', 'past-counterfactual-hubiera-result'],
    ['es-b2-clitic-advanced', 'ello-after-preposition'],
    ['es-b2-perception-verbs', 'perception-verb-que-clause'],
    ['de-b2-conditional-connectors', 'es-sei-denn-unless'],
  ])('%s / %s', (key, variantId) => {
    const gp = getGrammarPoint(key);
    if (!gp) throw new Error(`curriculum is missing '${key}'`);
    const clozeIds = variantsForType(gp, ExerciseType.CLOZE).map((v) => v.id);
    const translationIds = variantsForType(gp, ExerciseType.TRANSLATION).map((v) => v.id);

    expect(clozeIds).not.toContain(variantId);
    expect(translationIds).toContain(variantId);
    // The cloze cell must keep something to rotate over, or it silently falls
    // back to frequency seeding and loses its construction control entirely.
    expect(clozeIds.length).toBeGreaterThan(0);
  });
});

describe('constructionVariants invariants', () => {
  const base = {
    key: 'es-b1-test-point',
    kind: 'grammar' as const,
    name: 'Test point',
    description: 'A test point.',
    cefrLevel: 'B1',
    language: 'ES',
    examplesPositive: ['uno', 'dos'],
    examplesNegative: ['*tres'],
    commonErrors: ['an error'],
  };

  it('rejects fewer than two variants', () => {
    expect(() =>
      assertCurriculumInvariants([
        { ...base, constructionVariants: [{ id: 'only-one', directive: 'x' }] },
      ] as never),
    ).toThrow(/at least 2 constructionVariants/);
  });

  // `appliesTo` (prod 2026-08-25). An empty list scopes the variant to nowhere,
  // which is just a deletion written confusingly — and it would silently shrink
  // the rotation for every type.
  it('rejects an empty appliesTo', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          ...base,
          constructionVariants: [
            { id: 'a', directive: 'x' },
            { id: 'b', directive: 'y', appliesTo: [] },
          ],
        },
      ] as never),
    ).toThrow(/empty appliesTo/i);
  });

  // Only cloze/translation/sentence_construction seed from the variant pool
  // (`seedKindFor`). Naming any other type reads as a deliberate scoping
  // decision but has no effect whatsoever — the author must be told.
  it('rejects an appliesTo naming a type that does not seed from variants', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          ...base,
          constructionVariants: [
            { id: 'a', directive: 'x' },
            { id: 'b', directive: 'y', appliesTo: ['conjugation'] },
          ],
        },
      ] as never),
    ).toThrow(/appliesTo.*conjugation/i);
  });

  // Scoped to the appliesTo message: this lone-entry fixture always trips the
  // unrelated ES-A1 coverage floor, same as the conjugationSeedWords case above.
  it('accepts an appliesTo naming a variant-seeded type', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          ...base,
          constructionVariants: [
            { id: 'a', directive: 'x' },
            { id: 'b', directive: 'y', appliesTo: ['translation'] },
          ],
        },
      ] as never),
    ).not.toThrow(/appliesTo/);
  });

  it('rejects duplicate variant ids', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          ...base,
          constructionVariants: [
            { id: 'dup', directive: 'x' },
            { id: 'dup', directive: 'y' },
          ],
        },
      ] as never),
    ).toThrow(/duplicate constructionVariant id 'dup'/);
  });

  it('rejects a non-kebab-case variant id', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          ...base,
          constructionVariants: [
            { id: 'Not Kebab', directive: 'x' },
            { id: 'fine-id', directive: 'y' },
          ],
        },
      ] as never),
    ).toThrow(/malformed constructionVariant id 'Not Kebab'/);
  });

  it('rejects an empty directive', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          ...base,
          constructionVariants: [
            { id: 'a-id', directive: '' },
            { id: 'b-id', directive: 'y' },
          ],
        },
      ] as never),
    ).toThrow(/empty directive/);
  });

  it('rejects a non-positive share', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          ...base,
          constructionVariants: [
            { id: 'a-id', directive: 'x', share: 0 },
            { id: 'b-id', directive: 'y' },
          ],
        },
      ] as never),
    ).toThrow(/share must be > 0/);
  });

  it('rejects constructionVariants on a non-grammar entry', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          ...base,
          kind: 'vocab' as const,
          constructionVariants: [
            { id: 'a-id', directive: 'x' },
            { id: 'b-id', directive: 'y' },
          ],
        },
      ] as never),
    ).toThrow(/constructionVariants but is not kind 'grammar'/);
  });

  it('rejects constructionVariants alongside selfRevealingElicitation', () => {
    expect(() =>
      assertCurriculumInvariants([
        {
          ...base,
          selfRevealingElicitation: 'digit-form' as const,
          elicitationSeedValues: ['tercero'],
          constructionVariants: [
            { id: 'a-id', directive: 'x' },
            { id: 'b-id', directive: 'y' },
          ],
        },
      ] as never),
    ).toThrow(/cannot combine constructionVariants with selfRevealingElicitation/);
  });

  it('accepts a well-formed pair', () => {
    // Invariant 10 (per-language grammar count minimums) may throw for a single-entry
    // fixture; we only care that no constructionVariants-related error is thrown.
    try {
      assertCurriculumInvariants([
        {
          ...base,
          constructionVariants: [
            { id: 'hearsay-dicen-que', directive: 'x', share: 3 },
            { id: 'adversity-experiencer', directive: 'y' },
          ],
        },
      ] as never);
    } catch (e) {
      expect((e as Error).message).not.toMatch(
        /constructionVariants|malformed constructionVariant|duplicate constructionVariant|empty directive|share must be/,
      );
    }
  });

  it('rejects a targetOverride too small to cover the variant floor (MIN_PER_VARIANT)', () => {
    // 5 variants * MIN_PER_VARIANT (4) = 20; an override of 6 can't cover it.
    expect(() =>
      assertCurriculumInvariants([
        {
          ...base,
          targetOverride: 6,
          constructionVariants: [
            { id: 'a-id', directive: 'x' },
            { id: 'b-id', directive: 'y' },
            { id: 'c-id', directive: 'z' },
            { id: 'd-id', directive: 'w' },
            { id: 'e-id', directive: 'v' },
          ],
        },
      ] as never),
    ).toThrow(
      /has targetOverride 6 but needs >= 20 to cover 5 constructionVariants/,
    );
  });

  it('accepts a targetOverride that covers the variant floor', () => {
    // Invariant 10 (per-language grammar count minimums) may throw for a single-entry
    // fixture; we only care that no targetOverride/constructionVariants-related error is thrown.
    try {
      assertCurriculumInvariants([
        {
          ...base,
          targetOverride: 20,
          constructionVariants: [
            { id: 'hearsay-dicen-que', directive: 'x', share: 3 },
            { id: 'adversity-experiencer', directive: 'y' },
          ],
        },
      ] as never);
    } catch (e) {
      expect((e as Error).message).not.toMatch(
        /constructionVariants|malformed constructionVariant|duplicate constructionVariant|empty directive|share must be|targetOverride/,
      );
    }
  });
});

describe('curriculum personRotation flag (migrated to coverageSpec — Task 4)', () => {
  // The `personRotation` field has been migrated to `coverageSpec` in Task 4 of
  // the Pool Coverage Controller Phase 2 migration. Active entries no longer have
  // `personRotation`; they carry a person-axis `coverageSpec` instead.

  it('person-marked TR tense/copular points have a person-axis coverageSpec (not personRotation)', () => {
    const flaggedKeys = [
      'tr-a1-present-continuous',
      'tr-a1-dili-past',
      'tr-a1-future',
      'tr-a1-negation',
      'tr-a1-personal-suffixes',
      'tr-a2-aorist',
    ];
    for (const key of flaggedKeys) {
      const gp = getGrammarPoint(key);
      expect(gp?.personRotation, `${key}: personRotation should be gone`).toBeUndefined();
      expect(
        gp?.coverageSpec?.axes.some((a) => a.name === 'person'),
        `${key}: coverageSpec should have a person axis`,
      ).toBe(true);
    }
  });

  it('does not give coverageSpec.person to person-less points or the eval-excluded weak cells', () => {
    // mis-evidential / ability-necessity: rotation eval (2026-06-12) showed
    // both chronically weak cells degrade further under rotation — excluded
    // pending cell-specific fixes (see comments in tr.ts).
    const excluded = [
      'tr-a1-var-yok',
      'tr-a1-locative',
      'es-b1-passive-se',
      'tr-a2-mis-evidential',
      'tr-a2-ability-necessity',
    ];
    for (const key of excluded) {
      const gp = getGrammarPoint(key);
      expect(gp?.personRotation, `${key}: personRotation should be absent`).toBeUndefined();
      const hasPersonAxis = gp?.coverageSpec?.axes.some((a) => a.name === 'person') ?? false;
      expect(hasPersonAxis, `${key}: should have no person axis in coverageSpec`).toBe(false);
    }
  });
});

describe('comparison coverageSpec floors', () => {
  const cases: Array<[string, Record<string, number>]> = [
    ['tr-a1-comparative-superlative', { comparative: 12, superlative: 6, less: 2 }],
    ['de-a2-comparison', { comparative: 14, superlative: 10, equative: 6 }],
  ];
  it.each(cases)('%s carries the expected comparison floors', (key, floors) => {
    const gp = getGrammarPoint(key);
    const axis = gp?.coverageSpec?.axes.find((a) => a.name === 'comparison');
    expect(axis, `${key}: missing comparison axis`).toBeDefined();
    expect(axis?.floors).toEqual(floors);
  });

  // es-a2-comparatives-superlatives lost its comparison axis on 2026-08-19 when
  // constructionVariants were authored: four of the five variants encode a
  // comparison value, so spec and variants would emit contradictory MUSTs into
  // the same draft prompt. The variants are strictly finer — the spec's single
  // `equative` value is split into the tan…como and tanto…como halves, which is
  // the collapse the audit found. Asserted here so a future edit cannot restore
  // the axis without reading this.
  it('es-a2-comparatives-superlatives carries variants INSTEAD of a comparison axis', () => {
    const gp = getGrammarPoint('es-a2-comparatives-superlatives');
    expect(gp?.coverageSpec?.axes.some((a) => a.name === 'comparison') ?? false).toBe(false);
    expect(gp?.constructionVariants?.map((v) => v.id)).toEqual([
      'comparative-superiority',
      'comparative-inferiority',
      'equality-adjective-adverb',
      'equality-noun-verb',
      'irregular-comparatives',
    ]);
  });
});

describe('curriculum clozeUnsuitable flag — specific entries', () => {
  it('flags the four bipartite TR-A2 grammar points', () => {
    const flaggedKeys = [
      'tr-a2-converbs',
      'tr-a2-correlative-conjunctions',
      'tr-a2-nominalization',
      'tr-a2-relative-an',
    ];
    for (const key of flaggedKeys) {
      expect(getGrammarPoint(key)?.clozeUnsuitable).toBe(true);
    }
  });

  it('flags the two ambiguity-driven TR-A1 grammar points', () => {
    // -A göre / bence: a single L2 sentence cannot fix the opinion-holder, so
    // the slot accepts every person. -DEn beri / -DIr: near-synonym alternants
    // both fit. Both are unsolvable as a single-blank cloze without spoiling;
    // they keep only the translation cell. See investigation 2026-06-07.
    for (const key of ['tr-a1-gore-bence', 'tr-a1-beri-dir']) {
      expect(getGrammarPoint(key)?.clozeUnsuitable).toBe(true);
    }
  });

  it('flags the three morphology-invisible / ambiguous points retired from cloze (2026-06-21)', () => {
    // stem-changes & consonant-doubling only surface WITH a vowel suffix, so a
    // whole-word blank shows no change or forces a 2nd grammar point;
    // reflexive-reciprocal leaves the case under-constrained (birbirine /
    // birbirini / birbiriyle). See the 2026-06-21 generation-run analysis.
    for (const key of [
      'tr-a1-stem-changes',
      'tr-a2-consonant-doubling',
      'tr-a2-reflexive-reciprocal-pronouns',
    ]) {
      expect(getGrammarPoint(key)?.clozeUnsuitable).toBe(true);
    }
  });

  it('caps tr-a2-consonant-doubling translation volume via targetOverride (2026-06-23)', () => {
    // Cloze was retired 2026-06-21; the surviving translation surface yields
    // poorly (2/27 on the 2026-06-22 run) because gemination is bypassable and
    // the closed Arabic-origin set is tiny. Cap the per-cell target so the
    // scheduler stops grinding the A2 default (30) into dedup/ambiguous waste.
    expect(getGrammarPoint('tr-a2-consonant-doubling')?.targetOverride).toBe(10);
  });

  it('raises every TR dictation target to 30 via targetOverride (2026-06-25b)', () => {
    // The A1 15-trial landed (pool 6→11 on the 2026-06-24 run after the
    // level-scope fix), so all three TR dictation levels are raised to 30 to
    // build deeper pools. Point-wide is safe: a dictation umbrella only feeds the
    // dictation cell.
    expect(getGrammarPoint('tr-a1-dictation')?.targetOverride).toBe(30);
    expect(getGrammarPoint('tr-a2-dictation')?.targetOverride).toBe(30);
    expect(getGrammarPoint('tr-b1-dictation')?.targetOverride).toBe(30);
    expect(getGrammarPoint('tr-b2-dictation')?.targetOverride).toBe(30);
  });

  it('raises every DE dictation target to 30 via targetOverride (2026-09-04)', () => {
    // Same reasoning as TR: the (type, level) table gives dictation 6/10/15/15,
    // which is too shallow to carry a level's whole listening track. A
    // dictation umbrella only feeds the dictation cell, so a point-wide
    // override is safe.
    for (const key of [
      'de-a1-dictation',
      'de-a2-dictation',
      'de-b1-dictation',
      'de-b2-dictation',
    ]) {
      expect(getGrammarPoint(key)?.targetOverride).toBe(30);
    }
  });

  it('caps tr-b2-double-voice translation volume via targetOverride (2026-07-20a)', () => {
    // Combined voice is translation-only (SC retired #604) and caps low
    // (~8–17%): an eval:gen A/B of a natural-English-frame generation rule
    // cleared the ambiguity/mismatch flags but did NOT lift approval (8% → 8%),
    // because combined voice has no clean English equivalent. Cap the target so
    // the scheduler stops grinding the B2 default (50) into low-quality waste.
    expect(getGrammarPoint('tr-b2-double-voice')?.targetOverride).toBe(15);
  });

  it('leaves tr-a2-indefinite-compound uncapped — its translation surface is healthy', () => {
    // The cloze quality fix lives in the generation prompt (bare-head hint,
    // nominative answer, no case-stacking). targetOverride is point-wide and
    // would also clamp the healthy translation surface (13/41 on 2026-06-22),
    // so it is deliberately NOT set here.
    expect(
      getGrammarPoint('tr-a2-indefinite-compound')?.targetOverride,
    ).toBeUndefined();
  });

  it('the full TR clozeUnsuitable set is exactly these thirty-seven points', () => {
    const flagged = trCurriculum
      .filter((g) => g.clozeUnsuitable === true)
      .map((g) => g.key)
      .sort();
    expect(flagged).toEqual(
      [
        'tr-a1-beri-dir',
        'tr-a1-gore-bence',
        'tr-a1-stem-changes',
        'tr-a2-consonant-doubling',
        'tr-a2-converbs',
        'tr-a2-correlative-conjunctions',
        'tr-a2-nominalization',
        'tr-a2-possessive-case-stacking',
        'tr-a2-reflexive-reciprocal-pronouns',
        'tr-a2-suffix-order-buffers',
        'tr-a2-relative-an',
        // A2 audit additions (near-synonym / placement-clitic / semantic-choice blanks)
        'tr-a2-clitics-da-bile',
        'tr-a2-with-without-li-siz',
        'tr-b1-converb-while-yken',
        'tr-b1-participles-dik-acak',
        'tr-b1-since-converb',
        // -(y)IncA vs -DIğIndA contrast + -DIğIndA person agreement: a single
        // blank can't force both; drill via translation + SC (2026-07-20).
        'tr-b1-when-converbs',
        'tr-b1-causative-voice',
        'tr-b1-obligation-periphrases',
        'tr-b1-passive-voice',
        'tr-b1-reciprocal-voice',
        'tr-b1-reflexive-voice-kendi',
        // B1 audit addition (ol- across free TAM under-constrains a single blank)
        'tr-b1-copula-ol',
        // B2 (clause-linking / bipartite / under-constrained blanks)
        'tr-b2-participle-aorist',
        'tr-b2-converb-until',
        'tr-b2-proportion-assoon',
        'tr-b2-duration-throughout',
        'tr-b2-reported-statements',
        'tr-b2-reported-questions',
        'tr-b2-reported-directives',
        'tr-b2-double-voice',
        'tr-b2-concessive',
        'tr-b2-instead-of',
        'tr-b2-conditional-formal',
        'tr-b2-aspectual-verbs',
        'tr-b2-dir-generalizing',
        'tr-b2-as-if-gibi',
      ].sort(),
    );
  });
});

describe('getGrammarPoint', () => {
  it('returns the matching entry for a known key', () => {
    const entry = getGrammarPoint('es-b1-present-subjunctive');
    expect(entry).toBeDefined();
    expect(entry?.key).toBe('es-b1-present-subjunctive');
    expect(entry?.language).toBe('ES');
    expect(entry?.cefrLevel).toBe('B1');
  });

  it('returns undefined for an unknown key', () => {
    expect(getGrammarPoint('xx-z9-no-such-thing')).toBeUndefined();
  });
});

describe('curriculumOrderOf', () => {
  it('returns the 0-based index of a key within its own language array', () => {
    esCurriculum.forEach((entry, index) => {
      expect(curriculumOrderOf(entry.key)).toBe(index);
    });
    trCurriculum.forEach((entry, index) => {
      expect(curriculumOrderOf(entry.key)).toBe(index);
    });
  });

  it('restarts numbering per language (each first entry is 0)', () => {
    if (esCurriculum.length > 0) {
      expect(curriculumOrderOf(esCurriculum[0].key)).toBe(0);
    }
    if (trCurriculum.length > 0) {
      expect(curriculumOrderOf(trCurriculum[0].key)).toBe(0);
    }
  });

  it('orders consecutive entries within a language ascending', () => {
    for (let i = 1; i < trCurriculum.length; i++) {
      const prev = curriculumOrderOf(trCurriculum[i - 1].key);
      const curr = curriculumOrderOf(trCurriculum[i].key);
      expect(prev).toBeDefined();
      expect(curr).toBeDefined();
      expect(curr as number).toBeGreaterThan(prev as number);
    }
  });

  it('returns undefined for an unknown key', () => {
    expect(curriculumOrderOf('xx-z9-no-such-thing')).toBeUndefined();
  });
});

describe('per-language counts', () => {
  function countsFor(curriculum: readonly GrammarPoint[]) {
    const grammar = { A1: 0, A2: 0, B1: 0, B2: 0 } as Record<string, number>;
    let vocab = 0;
    let dictation = 0;
    let freeWriting = 0;
    let paraphrase = 0;
    for (const entry of curriculum) {
      if (entry.kind === 'grammar') {
        grammar[entry.cefrLevel]++;
      } else if (entry.kind === 'vocab') {
        vocab++;
      } else if (entry.kind === 'dictation') {
        dictation++;
      } else if (entry.kind === 'paraphrase') {
        paraphrase++;
      } else if (entry.kind === 'phrases') {
        continue;
      } else {
        freeWriting++;
      }
    }
    return { grammar, vocab, dictation, freeWriting, paraphrase };
  }

  // ES is at full PCIC A1-B2 parity plus the 2026-07-09 Butt & Benjamin gap
  // audit (22 extra points): 24 A1 + 34 A2 + 25 B1 + 32 B2 grammar points.
  // (2026-07-11: A2 33→34 — es-a2-preterite-stem-spelling split into a
  // 3rd-person point + the new es-a2-preterite-yo-spelling.)
  // (2026-07-15: B2 31→32 — es-b2-remote-conditionals fills the B&B ch. 29.3
  // gap between es-b1-conditional and es-b2-past-subjunctive.)
  // DE was re-enabled 2026-07-12 at full Menschen A1–B1 / Sicher! B2 parity,
  // then expanded 2026-07-16 by the Hammer gap triage to 19 A1 + 31 A2 +
  // 27 B1 + 27 B2 grammar. TR (2026-05-28) is now at
  // full Yedi İklim A1+A2 parity (26 A1 + 14 A2 grammar + 10 themed vocab
  // umbrellas); B1/B2 remain disabled.

  it('Spanish is at full PCIC A1–B2 parity (+ B&B gap audit), has 40 vocab umbrellas, 4 dictation umbrellas, 30 free-writing umbrellas, and 2 paraphrase umbrellas', () => {
    const { grammar, vocab, dictation, freeWriting, paraphrase } = countsFor(esCurriculum);
    expect(grammar.A1).toBeGreaterThanOrEqual(24);
    expect(grammar.A2).toBeGreaterThanOrEqual(34);
    expect(grammar.B1).toBeGreaterThanOrEqual(25);
    expect(grammar.B2).toBeGreaterThanOrEqual(32);
    // 10 per level A1–B2. The original 20: 5 A1 + 5 A2 + 4 B1 + 4 B2 themed
    // umbrellas (2026-07-17 expansion) + es-b1-environment-vocab +
    // es-b2-abstract-noun-vocab kept as one theme of their levels. The
    // 2026-10-17 vocab expansion added 5 per level: 3 themed + 2 word-class
    // groups (A1: 2 themed + 3 groups, the greetings umbrella being one).
    expect(vocab).toBe(40);
    // es-a1-dictation + es-a2-dictation + es-b1-dictation + es-b2-dictation (Phase 2 dictation generation pipeline).
    expect(dictation).toBe(4);
    // 6 × A1 + 6 × A2 + 9 × B1 + 9 × B2 free-writing topic umbrellas: the
    // original 3/3/6/6 (Phase 2) plus three per level on 2026-10-10.
    expect(freeWriting).toBe(30);
    // es-b1-paraphrase + es-b2-paraphrase (Phase 2 contextual-paraphrase generation).
    expect(paraphrase).toBe(2);
  });

  it('ES has 3 word-class groups at A1 and 2 per level A2–B2', () => {
    // A1's third group is the greetings umbrella: fixed expressions, which the
    // themed mix would trim to ≤10% phrases.
    for (const level of ['A1', 'A2', 'B1', 'B2']) {
      const groups = esCurriculum.filter((p) => p.kind === 'vocab' && p.cefrLevel === level && p.vocabGroup);
      expect(groups).toHaveLength(level === 'A1' ? 3 : 2);
    }
    expect(esCurriculum.find((p) => p.key === 'es-a1-vocab-greetings-phrases')?.vocabGroup).toEqual({
      label: 'expressions',
      pos: ['phrase', 'other'],
    });
  });

  it('German is at full Menschen A1–B1 / Sicher! B2 parity, has 40 vocab umbrellas, 4 dictation umbrellas, 30 free-writing umbrellas, and 2 paraphrase umbrellas', () => {
    const { grammar, vocab, dictation, freeWriting, paraphrase } = countsFor(deCurriculum);
    expect(grammar.A1).toBeGreaterThanOrEqual(19);
    expect(grammar.A2).toBeGreaterThanOrEqual(31);
    expect(grammar.B1).toBeGreaterThanOrEqual(27);
    expect(grammar.B2).toBeGreaterThanOrEqual(27);
    // 10 per level A1–B2. The original 20: 5 themed umbrellas per level
    // (2026-07-17 expansion), each level keeping its original broad umbrella
    // (housing / environment / academic-noun) as one of its themes. The
    // 2026-10-17 vocab expansion added 5 per level: 3 themed + 2 word-class
    // groups (A1: 2 themed + 3 groups, the greetings umbrella being one).
    expect(vocab).toBe(40);
    // de-a1 + de-a2 + de-b1 + de-b2 dictation (2026-09-04): the follow-up the
    // 2026-07-12 plan doc deferred. German was the only language with zero
    // dictation / free-writing / paraphrase cells, so a DE learner had no
    // listening-adjacent drill, no extended writing prompt, and no
    // register-rewrite drill at any level.
    expect(dictation).toBe(4);
    // 3 A1 + 3 A2 + 6 B1 + 6 B2 free-writing topic umbrellas, mirroring the ES
    // density. A1/A2 reuse the universal ES beginner topics; B1/B2 are shaped
    // by the Goethe Zertifikat B1/B2 writing parts (Forumsbeitrag,
    // halbformelle E-Mail, Beschwerde, Stellungnahme). +3 per level on
    // 2026-10-10 → 6 A1 + 6 A2 + 9 B1 + 9 B2.
    expect(freeWriting).toBe(30);
    // de-b1-paraphrase + de-b2-paraphrase.
    expect(paraphrase).toBe(2);
  });

  it('DE has 3 word-class groups at A1 and 2 per level A2–B2', () => {
    // A1's third group is the greetings umbrella: fixed expressions, which the
    // themed mix would trim to ≤10% phrases.
    for (const level of ['A1', 'A2', 'B1', 'B2']) {
      const groups = deCurriculum.filter((p) => p.kind === 'vocab' && p.cefrLevel === level && p.vocabGroup);
      expect(groups).toHaveLength(level === 'A1' ? 3 : 2);
    }
    expect(deCurriculum.find((p) => p.key === 'de-a1-vocab-greetings-phrases')?.vocabGroup).toEqual({
      label: 'expressions',
      pos: ['phrase', 'other'],
    });
  });

  it('Turkish is at full Yedi İklim A1 + A2 + B1 + B2 parity, has 40 vocab umbrellas, 4 dictation umbrellas, 24 free-writing umbrellas, and 2 paraphrase umbrellas', () => {
    const { grammar, vocab, dictation, freeWriting, paraphrase } = countsFor(trCurriculum);
    expect(grammar.A1).toBeGreaterThanOrEqual(26);
    // A2 gained 5 G&K reverse-audit points (2026-07-10): spatial postpositions,
    // nominal past copula, dA/bile clitics, -lI/-sIz, tane → 27.
    expect(grammar.A2).toBeGreaterThanOrEqual(27);
    // B1 gained 2 audit points (2026-07-10): suppletive ol-, olarak → 13;
    // +3 G&K book-coverage-ledger points (2026-07-16): abstract postpositions,
    // -DIğI için reason clauses, "when" converbs → 16.
    expect(grammar.B1).toBe(16);
    // B2 (2026-07-17): 15 Yedi İklim exam points + 2 G&K reverse-audit additions
    // (two of the original 19 dropped as now taught at B1 by the 2026-07-16b
    // book-coverage cycle). B2 dictation/free-writing remain out of scope; B2
    // vocab umbrellas added 2026-07-17.
    expect(grammar.B2).toBe(17);
    // 10 per level A1–B2. The original 20: 5 themed umbrellas per level
    // (2026-07-17 expansion). The 2026-10-17 vocab expansion added 5 per
    // level: 3 themed + 2 word-class groups (A1: 2 themed + 3 groups, the
    // greetings umbrella being one).
    expect(vocab).toBe(40);
    // tr-a1 + tr-a2 + tr-b1 + tr-b2 dictation (B2 added 2026-09-04).
    expect(dictation).toBe(4);
    // 3 free-writing topic umbrellas per level, B2 included (2026-09-04);
    // +3 per level on 2026-10-10 → 6 per level.
    expect(freeWriting).toBe(24);
    // tr-b1-paraphrase + tr-b2-paraphrase (2026-09-04): the 2026-07-17 B2
    // cycle was grammar-only, which left B2 as the one TR level with no
    // dictation, free-writing or paraphrase cell.
    expect(paraphrase).toBe(2);
  });

  it('TR has 3 word-class groups at A1 and 2 per level A2–B2', () => {
    // A1's third group is the greetings umbrella: fixed expressions, which the
    // themed mix would trim to ≤10% phrases.
    for (const level of ['A1', 'A2', 'B1', 'B2']) {
      const groups = trCurriculum.filter((p) => p.kind === 'vocab' && p.cefrLevel === level && p.vocabGroup);
      expect(groups).toHaveLength(level === 'A1' ? 3 : 2);
    }
    expect(trCurriculum.find((p) => p.key === 'tr-a1-vocab-greetings-phrases')?.vocabGroup).toEqual({
      label: 'expressions',
      pos: ['phrase', 'other'],
    });
  });
});

describe('free-writing topic umbrellas', () => {
  it('has 6 free-writing topic umbrellas per ES A1 and A2, and 9 per B1 and B2', () => {
    const fw = esCurriculum.filter((e) => e.kind === 'free-writing');
    expect(fw.filter((e) => e.cefrLevel === 'A1')).toHaveLength(6);
    expect(fw.filter((e) => e.cefrLevel === 'A2')).toHaveLength(6);
    expect(fw.filter((e) => e.cefrLevel === 'B1')).toHaveLength(9);
    expect(fw.filter((e) => e.cefrLevel === 'B2')).toHaveLength(9);
    for (const e of fw) {
      expect(e.freeWriting?.register).toBeDefined();
    }
  });

  it("has 6 free-writing topic umbrellas per TR level, B2 included", () => {
    const fw = trCurriculum.filter((e) => e.kind === "free-writing");
    expect(fw.filter((e) => e.cefrLevel === "A1")).toHaveLength(6);
    expect(fw.filter((e) => e.cefrLevel === "A2")).toHaveLength(6);
    expect(fw.filter((e) => e.cefrLevel === "B1")).toHaveLength(6);
    expect(fw.filter((e) => e.cefrLevel === "B2")).toHaveLength(6);
    for (const e of fw) {
      expect(e.freeWriting?.register).toBeDefined();
    }
  });

  it("has 6 free-writing topic umbrellas per DE A1 and A2, and 9 per B1 and B2", () => {
    const fw = deCurriculum.filter((e) => e.kind === "free-writing");
    expect(fw.filter((e) => e.cefrLevel === "A1")).toHaveLength(6);
    expect(fw.filter((e) => e.cefrLevel === "A2")).toHaveLength(6);
    expect(fw.filter((e) => e.cefrLevel === "B1")).toHaveLength(9);
    expect(fw.filter((e) => e.cefrLevel === "B2")).toHaveLength(9);
    for (const e of fw) {
      expect(e.freeWriting?.register).toBeDefined();
    }
  });

  // The formal register was the thinnest of the three before the DE tracks
  // landed (4 entries across the whole curriculum). Goethe B1/B2 writing is
  // half formal, so the DE B1/B2 set deliberately carries formal prompts.
  it("gives DE B1 and B2 at least one formal-register prompt each", () => {
    const fw = deCurriculum.filter((e) => e.kind === "free-writing");
    for (const level of ["B1", "B2"] as const) {
      const formal = fw.filter(
        (e) => e.cefrLevel === level && e.freeWriting?.register === "formal",
      );
      expect(formal.length).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('CURRICULUM_VERSION_<LANG> constants', () => {
  // CLAUDE.md requires that any curriculum edit bumps the matching
  // CURRICULUM_VERSION_<LANG> in the same commit. Asserting the shape here
  // catches typos (e.g. empty string, '2026-5-23', '2026-05-23-draft') at PR
  // time so we never ship a curriculum_version row that breaks the
  // YYYY-MM-DD invariant downstream consumers rely on.
  it('every learning language exports a YYYY-MM-DD version constant (optional single-letter suffix allowed)', () => {
    expect(CURRICULUM_VERSION_ES).toMatch(/^\d{4}-\d{2}-\d{2}[a-z]?$/);
    expect(CURRICULUM_VERSION_DE).toMatch(/^\d{4}-\d{2}-\d{2}[a-z]?$/);
    expect(CURRICULUM_VERSION_TR).toMatch(/^\d{4}-\d{2}-\d{2}[a-z]?$/);
  });
});

describe('CURRICULUM_VERSION_BY_LANGUAGE', () => {
  // LearningLanguage = Exclude<Language, Language.EN> — EN is excluded by the
  // type because it has no curriculum module. If a new learning language is
  // added to the enum, this test will fail until the map gets an entry.
  it('has an entry for every LearningLanguage value (exhaustiveness)', () => {
    const expected: LearningLanguage[] = [Language.ES, Language.DE, Language.TR];
    const keys = Object.keys(CURRICULUM_VERSION_BY_LANGUAGE) as LearningLanguage[];
    expect(new Set(keys)).toEqual(new Set(expected));
  });

  it('each value matches the language-specific constant', () => {
    expect(CURRICULUM_VERSION_BY_LANGUAGE[Language.ES]).toBe(CURRICULUM_VERSION_ES);
    expect(CURRICULUM_VERSION_BY_LANGUAGE[Language.DE]).toBe(CURRICULUM_VERSION_DE);
    expect(CURRICULUM_VERSION_BY_LANGUAGE[Language.TR]).toBe(CURRICULUM_VERSION_TR);
  });
});

function baseGrammar(over: Partial<GrammarPoint>): GrammarPoint {
  return {
    key: 'tr-a1-x-test',
    kind: 'grammar',
    name: 'test',
    description: 'd',
    cefrLevel: 'A1',
    language: Language.TR as GrammarPoint['language'],
    examplesPositive: ['a', 'b'],
    examplesNegative: ['*c'],
    commonErrors: ['e'],
    ...over,
  } as GrammarPoint;
}

describe('coverageSpec invariants', () => {
  it('rejects an illegal floor key for the axis', () => {
    const gp = baseGrammar({ coverageSpec: { axes: [{ name: 'person', floors: { '9sg': 5 } }] } });
    expect(() => assertCurriculumInvariants([gp])).toThrow(/illegal value '9sg'/);
  });
  it('rejects wordClass on a grammar point', () => {
    const gp = baseGrammar({ coverageSpec: { axes: [{ name: 'wordClass', floors: { noun: 5 } }] } });
    expect(() => assertCurriculumInvariants([gp])).toThrow(/wordClass.*only valid on kind 'vocab'/);
  });
  it('rejects person on a vocab point', () => {
    const gp = baseGrammar({
      kind: 'vocab',
      key: 'tr-a1-vocab-test',
      coverageSpec: { axes: [{ name: 'person', floors: { '3sg': 5 } }] },
    });
    expect(() => assertCurriculumInvariants([gp])).toThrow(/person.*only valid on kind 'grammar'/);
  });
  it('rejects a non-positive-integer floor', () => {
    const gp = baseGrammar({ coverageSpec: { axes: [{ name: 'person', floors: { '3sg': 0 } }] } });
    expect(() => assertCurriculumInvariants([gp])).toThrow(/floor.*positive integer/);
  });
  it('rejects a duplicate axis', () => {
    const gp = baseGrammar({
      coverageSpec: { axes: [{ name: 'person', floors: { '3sg': 5 } }, { name: 'person', floors: { '1sg': 5 } }] },
    });
    expect(() => assertCurriculumInvariants([gp])).toThrow(/duplicate axis/);
  });
  it('accepts a valid person spec on a grammar point', () => {
    const gp = baseGrammar({ coverageSpec: { axes: [{ name: 'person', floors: { '1sg': 5, '3sg': 5 } }] } });
    // Invariant 10 (per-language grammar count minimums) may throw for a single-entry
    // fixture; we only care that no coverageSpec-related error is thrown.
    try {
      assertCurriculumInvariants([gp]);
    } catch (e) {
      expect((e as Error).message).not.toMatch(/coverageSpec|duplicate axis|illegal value|only valid|positive integer/);
    }
  });

  it('allows a case+number axis and conjugationSuitable on a grammar point', () => {
    const point = baseGrammar({
      key: 'tr-a1-test-case-axis',
      conjugationSuitable: true,
      coverageSpec: {
        axes: [
          { name: 'case', floors: { dative: 3, ablative: 3 } },
          { name: 'number', floors: { singular: 4, plural: 4 } },
        ],
      },
    });
    // Invariant 10 (per-language grammar count minimums) may throw for a single-entry
    // fixture; we only care that no coverageSpec-related error is thrown.
    try {
      assertCurriculumInvariants([point]);
    } catch (e) {
      expect((e as Error).message).not.toMatch(/coverageSpec|duplicate axis|illegal value|only valid|positive integer/);
    }
  });

  it('still rejects a wordClass axis on a grammar point', () => {
    const point = baseGrammar({
      key: 'tr-a1-test-bad-axis',
      coverageSpec: { axes: [{ name: 'wordClass', floors: { noun: 3 } }] },
    });
    expect(() => assertCurriculumInvariants([point])).toThrow(/wordClass/);
  });
});

describe('grammarPointsAtOrBelow', () => {
  it('returns TR A1+A2 grammar points (only) for TR at A2', () => {
    const pts = grammarPointsAtOrBelow('TR', 'A2');
    expect(pts.length).toBeGreaterThanOrEqual(42); // 27 A1 + 15 A2
    expect(pts.every((p) => p.kind === 'grammar')).toBe(true);
    expect(pts.every((p) => p.language === 'TR')).toBe(true);
    expect(pts.every((p) => p.cefrLevel === 'A1' || p.cefrLevel === 'A2')).toBe(true);
    expect(pts.some((p) => p.key.includes('-vocab-') || p.key.includes('-dictation') || p.key.includes('-fw-'))).toBe(false);
  });

  it('is inclusive of the target level and excludes higher levels', () => {
    const a1 = grammarPointsAtOrBelow('TR', 'A1');
    expect(a1.every((p) => p.cefrLevel === 'A1')).toBe(true);
    expect(a1.some((p) => p.cefrLevel === 'A2')).toBe(false);
    const a2 = grammarPointsAtOrBelow('TR', 'A2');
    expect(a2.length).toBeGreaterThan(a1.length);
  });

  it('returns [] for an out-of-round level', () => {
    expect(grammarPointsAtOrBelow('TR', 'C1')).toEqual([]);
    expect(grammarPointsAtOrBelow('TR', 'C2')).toEqual([]);
  });

  it('scopes by language', () => {
    const tr = grammarPointsAtOrBelow('TR', 'B2');
    expect(tr.length).toBeGreaterThan(0);
    expect(tr.every((p) => p.language === 'TR')).toBe(true);
    // None of TR's scope leaks from ES/DE.
    expect(tr.some((p) => p.language === 'ES' || p.language === 'DE')).toBe(false);
  });
});

describe('theory category coverage', () => {
  // The theory library buckets each topic via resolveTheoryCategory(grammarPointKey).
  // The TR curriculum is live end-to-end (A1+A2+B1), so every TR grammar point
  // must map to a real category — anything falling through to 'other' is a stale
  // or missing KEY_TO_CATEGORY entry (the bug that dumped present-continuous /
  // negation / dili-past into 'other' after the A2→A1 re-numbering).
  it('maps every live TR grammar point to a non-other category', () => {
    const unmapped = trCurriculum
      .filter((p) => p.kind === 'grammar')
      .filter((p) => resolveTheoryCategory(p.key) === 'other')
      .map((p) => p.key);
    expect(unmapped).toEqual([]);
  });

  it('leaves non-grammar TR umbrellas in other', () => {
    const nonGrammar = trCurriculum.filter((p) => p.kind !== 'grammar');
    expect(nonGrammar.length).toBeGreaterThan(0);
    expect(nonGrammar.every((p) => resolveTheoryCategory(p.key) === 'other')).toBe(true);
  });

  // ES is now live end-to-end (49 A1/A2 + 42 B1/B2 grammar points, all mapped),
  // so it gets the same non-other guarantee as TR above.
  it('maps every live ES grammar point to a non-other category', () => {
    const unmapped = esCurriculum
      .filter((p) => p.kind === 'grammar')
      .filter((p) => resolveTheoryCategory(p.key) === 'other')
      .map((p) => p.key);
    expect(unmapped).toEqual([]);
  });
});

describe('TR nominal-inflection conjugation cells (Task 6)', () => {
  const CONJ_POINTS = [
    'tr-a1-personal-suffixes',
    'tr-a1-possessive-suffixes',
    'tr-a1-locative',
    'tr-a1-accusative-definite-object',
    'tr-a1-ablative-dative',
  ];

  it('emits a conjugation cell for each flagged Turkish nominal point', () => {
    const cells = enumerateCurriculumCells(trCurriculum);
    for (const key of CONJ_POINTS) {
      const hasConj = cells.some(
        (c) => c.grammarPoint.key === key && c.exerciseType === ExerciseType.CONJUGATION,
      );
      expect(hasConj, `${key} should have a conjugation cell`).toBe(true);
    }
  });

  it('A1 possessive-suffixes is person-only (stacking moved to its own A2 point)', () => {
    // 2026-06-20: a `case` axis here made the validator flag every stacked form
    // (grammar-point-mismatch + level-mismatch). Stacking now lives on
    // tr-a2-possessive-case-stacking; the A1 point keeps only nominative forms.
    const point = trCurriculum.find((p) => p.key === 'tr-a1-possessive-suffixes');
    const axes = (point?.coverageSpec?.axes ?? []).map((a) => a.name);
    expect(axes).toEqual(['person']);
  });

  it('tr-a2-possessive-case-stacking drills possessive×case at A2 via conjugation, not cloze', () => {
    const point = trCurriculum.find((p) => p.key === 'tr-a2-possessive-case-stacking');
    expect(point).toBeDefined();
    expect(point!.cefrLevel).toBe('A2');
    expect(point!.conjugationSuitable).toBe(true);
    expect(point!.clozeUnsuitable).toBe(true);

    const caseAxis = point!.coverageSpec?.axes.find((a) => a.name === 'case');
    expect(caseAxis).toBeDefined();
    expect(Object.keys(caseAxis!.floors).sort()).toEqual(
      ['ablative', 'accusative', 'dative', 'locative'],
    );
    expect(point!.coverageSpec?.axes.some((a) => a.name === 'person')).toBe(true);

    const types = enumerateCurriculumCells(trCurriculum)
      .filter((c) => c.grammarPoint.key === 'tr-a2-possessive-case-stacking')
      .map((c) => c.exerciseType);
    expect(types).toContain(ExerciseType.CONJUGATION);
    expect(types).toContain(ExerciseType.TRANSLATION);
    expect(types).not.toContain(ExerciseType.CLOZE);
  });
});

describe('collapse dismissals ledger', () => {
  it('every dismissal names a grammar point that exists', () => {
    for (const d of COLLAPSE_DISMISSALS) {
      expect(getGrammarPoint(d.grammarPointKey), `unknown key ${d.grammarPointKey}`).toBeDefined();
    }
  });

  it('every dismissal names an exercise type the point actually has a cell for', () => {
    for (const d of COLLAPSE_DISMISSALS) {
      const gp = getGrammarPoint(d.grammarPointKey)!;
      expect(compatibleTypes(gp), `${d.grammarPointKey} has no ${d.type} cell`).toContain(d.type);
    }
  });

  it('has no duplicate (point, type, surface, signal) entries', () => {
    const keys = COLLAPSE_DISMISSALS.map(
      (d) => `${d.grammarPointKey}|${d.type}|${d.surface ?? '*'}|${d.signal}`,
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('every dismissal records a non-empty reason and an ISO date', () => {
    for (const d of COLLAPSE_DISMISSALS) {
      expect(d.reason.length, `${d.grammarPointKey} has an empty reason`).toBeGreaterThan(0);
      expect(d.dismissedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe('isDismissed', () => {
  it('dismisses the exact (point, type, surface, signal) combination', () => {
    expect(isDismissed('es-a2-personal-a', ExerciseType.CLOZE, 'a', 'answer-surface')).toBe(true);
  });

  it('does NOT dismiss a different dominant surface on the same cell', () => {
    // The whole reason the ledger is keyed on surface: a later, unrelated
    // collapse on a dismissed cell must still be reported.
    expect(isDismissed('es-a2-personal-a', ExerciseType.CLOZE, 'para', 'answer-surface')).toBe(
      false,
    );
  });

  it('does NOT dismiss a different signal on the same surface', () => {
    expect(isDismissed('es-a2-personal-a', ExerciseType.CLOZE, 'a', 'stem-monotony')).toBe(false);
  });

  it('does NOT dismiss a different exercise type', () => {
    expect(isDismissed('es-a2-personal-a', ExerciseType.TRANSLATION, 'a', 'answer-surface')).toBe(
      false,
    );
  });

  it('a null-surface entry dismisses the cell whatever dominates', () => {
    expect(
      isDismissed('es-b1-ser-location-events', ExerciseType.CLOZE, 'anything', 'answer-surface'),
    ).toBe(true);
  });

  it('returns false for a point with no ledger entry', () => {
    expect(isDismissed('es-b1-impersonal-plural', ExerciseType.CLOZE, 'dicen', 'answer-surface')).toBe(
      false,
    );
  });
});

describe('findDismissal', () => {
  it('returns the matched entry so the report can print its rationale and date', () => {
    const d = findDismissal('es-a2-personal-a', ExerciseType.CLOZE, 'a', 'answer-surface')!;
    expect(d.grammarPointKey).toBe('es-a2-personal-a');
    expect(d.surface).toBe('a');
    expect(d.reason.length).toBeGreaterThan(0);
    expect(d.dismissedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('returns undefined when nothing matches', () => {
    expect(
      findDismissal('es-b1-impersonal-plural', ExerciseType.CLOZE, 'dicen', 'answer-surface'),
    ).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// es-b1-que-vs-cual: the `cuál + ser + noun phrase` use.
//
// The point's five original variants and its description covered qué/cuál as a
// definition-vs-selection contrast, but not the very common datum question
// (`¿Cuál es tu nombre?`), where Spanish takes cuál and English takes "what".
// PR #631's rotation PINS a cell's pool to the declared variants, so 21 rows
// demoted by the #647 repass would have refilled without ever generating it.
// ---------------------------------------------------------------------------

describe('es-b1-que-vs-cual covers cuál + ser + noun phrase', () => {
  const point = ALL_CURRICULA.find((p) => p.key === 'es-b1-que-vs-cual');

  it('declares a variant for the datum question', () => {
    expect(point?.constructionVariants?.map((v) => v.id)).toContain(
      'cual-ser-noun-phrase',
    );
  });

  it('describes it, so the validator counts it as on-target', () => {
    // `grammarPointMatch` is judged against the DESCRIPTION ("ANY construction
    // described in the grammar-point description is on-target"), so a variant
    // the description omits would generate and then be flagged off-target.
    expect(point?.description).toMatch(/¿Cuál es tu nombre\?/);
  });

  it('keeps a positive example and the English-interference error', () => {
    expect(point?.examplesPositive).toContain('¿Cuál es tu número de teléfono?');
    expect(point?.commonErrors?.join(' ')).toMatch(/¿Qué es tu nombre\?/);
  });

  // B&B 28.9: adónde is OPTIONAL with verbs of motion, so an `adonde-direction`
  // variant has no wrong answer to test — its clozes listed a correct Dónde as
  // a distractor and its translations drifted onto going-to futures with no
  // motion. The description grounds the evaluator, which told a learner
  // "Spanish requires adónde"; it must state that both forms are correct.
  it('does not drill adónde as if dónde were wrong', () => {
    expect(point?.constructionVariants?.map((v) => v.id)).not.toContain('adonde-direction');
    expect(point?.description).toMatch(/dónde and adónde are both correct/);
    expect(point?.examplesPositive?.some((e) => /adónde/i.test(e))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// es-a1-quantifiers-muy-mucho — sibling exclusion in every variant directive.
//
// Its three constructions are natural collocates in one English sentence, so
// the generic prompt wording ("use exactly this sub-construction; do not
// substitute another") forbids SWAPPING one for another but not STACKING two.
// Measured on prod 2026-08-14: 18 of 20 translation rows realized two variants
// at once and 15 of 20 sat on the single frame "[X] is very [ADJ] and I like it
// a lot", leaving 90% of the cell unlabelled and therefore unmeasurable by the
// rotation. Deleting an exclusion silently re-opens that, and nothing else
// would fail — hence this test.
// ---------------------------------------------------------------------------

describe('es-a1-quantifiers-muy-mucho variants exclude their siblings', () => {
  const point = ALL_CURRICULA.find(
    (p) => p.key === 'es-a1-quantifiers-muy-mucho',
  );

  it('still declares exactly the three constructions', () => {
    expect(point?.constructionVariants?.map((v) => v.id)).toEqual([
      'quantifier-agreeing-with-noun',
      'muy-intensifier',
      'mucho-after-verb',
    ]);
  });

  it('restricts every directive to a single construction', () => {
    for (const variant of point?.constructionVariants ?? []) {
      expect(
        variant.directive,
        `variant '${variant.id}' must restrict the sentence to one construction`,
      ).toMatch(/must realize ONLY this construction/);
    }
  });

  it('bans post-verbal mucho on the two variants it would collide with', () => {
    // The observed collapse was specifically the trailing "and I like it a lot"
    // clause riding along on quantifier and muy sentences. `mucho-after-verb`
    // is exempt because post-verbal mucho IS its target.
    const byId = new Map(
      (point?.constructionVariants ?? []).map((v) => [v.id, v.directive]),
    );
    expect(byId.get('quantifier-agreeing-with-noun')).toMatch(/post-verbal mucho/);
    expect(byId.get('muy-intensifier')).toMatch(/post-verbal mucho/);
    expect(byId.get('mucho-after-verb')).not.toMatch(/post-verbal mucho/);
  });

  it('bans muy on the variants where it is not the target', () => {
    const byId = new Map(
      (point?.constructionVariants ?? []).map((v) => [v.id, v.directive]),
    );
    expect(byId.get('quantifier-agreeing-with-noun')).toMatch(/no muy anywhere/);
    expect(byId.get('mucho-after-verb')).toMatch(/no muy anywhere/);
  });
});

describe('conversation scenarios', () => {
  it('every conversation scenario grammar point exists', () => {
    for (const scenario of CONVERSATION_SCENARIOS) {
      for (const key of scenario.targetGrammarPoints) {
        const point = getGrammarPoint(key);
        expect(point, `${scenario.key} -> ${key}`).toBeDefined();
        expect(point?.language, `${scenario.key} -> ${key}`).toBe(scenario.language);
      }
    }
  });
});
