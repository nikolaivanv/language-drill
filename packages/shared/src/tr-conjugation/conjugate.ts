/**
 * Rule-based Turkish conjugation for the public verb pages. Pure, deterministic,
 * no lookup tables of forms: every cell is built from the stem, the per-verb
 * lexical record and the suffix rules of Göksel & Kerslake (G&K). The committed
 * hand-written fixture (`fixture.ts`) is the correctness gate.
 */
import { attach, harmony4, soften, splitCompound, stemOf } from './phonology';
import { TR_SECTIONS } from './sections';
import type { TrPerson, TrPolarity, TrSectionId, TrVerbLexeme } from './types';

/** Group 2 person markers (after -(I)yor, -(y)AcAK, -(A/I)r, -mIş, -mAlI) — G&K §8.4. */
const GROUP2: Record<TrPerson, string> = {
  '1sg': '(y)Im',
  '2sg': 'sIn',
  '3sg': '',
  '1pl': '(y)Iz',
  '2pl': 'sInIz',
  '3pl': 'lAr',
};

/** Group 1 person markers (after -DI, -sA, -(y)DI, -(y)sA) — G&K §8.4. */
const GROUP1: Record<TrPerson, string> = {
  '1sg': 'm',
  '2sg': 'n',
  '3sg': '',
  '1pl': 'k',
  '2pl': 'nIz',
  '3pl': 'lAr',
};

const VOWELS = 'aeıioöuü';
const HIGH = 'ıiuü';
const lastChar = (s: string): string => s.slice(-1);
const endsInVowel = (s: string): boolean => VOWELS.includes(lastChar(s));

/** The question particle mI, harmonised to the word it follows — §11.1.1.5. */
const particle = (word: string): string => `m${harmony4(word)}`;

interface Stems {
  /** Bare stem: git, ye, bekle. */
  stem: string;
  /** Before a vowel-initial suffix: git → gid (only for softening verbs). */
  vowel: string;
  /**
   * Before -(I)yor, -(y)AcAk, -(y)A (optative), -(y)Abil, -(y)AmA: de-/ye- → di-/yi-,
   * else `vowel`. G&K attests -(I)yor (§8.2.3.3), -(y)AcAK and 1sg -(y)AyIm (§2.6);
   * 1pl -(y)AlIm, -(y)Abil and -(y)AmA (diyelim, yiyebilir, yiyemem) rest on
   * standard usage / TDK spelling. Not applied to imperative -(y)In: see
   * UNSETTLED_CELLS in `published.ts`.
   */
  y: string;
  /** Negative stem: stem + -mA (§8.2.2). */
  neg: string;
}

function stemsOf(lex: TrVerbLexeme, verb: string): Stems {
  const stem = stemOf(verb);
  if (lex.special && stem !== lex.special) {
    throw new Error(`conjugate: special '${lex.special}' does not match stem '${stem}'`);
  }
  const vowel = lex.softens ? soften(stem) : stem;
  const y = lex.special ? `${lex.special[0]}i` : vowel;
  return { stem, vowel, y, neg: attach(stem, 'mA') };
}

/**
 * -(I)yor: consonant stems take -Iyor; a stem-final a/e (including negative -mA)
 * is replaced by a harmonising high vowel; a high final vowel takes bare -yor —
 * G&K §8.2.2, §8.2.3.3.
 */
function iyor(base: string): string {
  const last = lastChar(base);
  if (last === 'a' || last === 'e') return attach(base.slice(0, -1), 'Iyor');
  if (HIGH.includes(last)) return `${base}yor`;
  return attach(base, 'Iyor');
}

/** Positive aorist: -r after a vowel, else -Ar / -Ir per the stored class — §8.2.3.3. */
function aoristPositive(lex: TrVerbLexeme, s: Stems): string {
  if (endsInVowel(s.stem)) return `${s.stem}r`;
  return attach(s.vowel, lex.aorist === 'Ar' ? 'Ar' : 'Ir');
}

/**
 * A group-2 person marker on a finished tense word. Future -k becomes -ğ before a
 * vowel-initial marker (§8.2.3.3).
 */
function withGroup2(word: string, person: TrPerson): string {
  const ending = GROUP2[person];
  if (ending.startsWith('(y)') && lastChar(word) === 'k') {
    return attach(`${word.slice(0, -1)}ğ`, ending);
  }
  return attach(word, ending);
}

/**
 * Type I (group 2) tense with optional question. With mI the person marker moves
 * onto the particle, except 3pl -lAr which stays on the verb (gidiyor musun,
 * gidiyorlar mı) — §11.1.1.5.
 */
function group2Cell(word: string, person: TrPerson, question: boolean): string {
  if (!question) return withGroup2(word, person);
  if (person === '3pl') {
    const verb = attach(word, 'lAr');
    return `${verb} ${particle(verb)}`;
  }
  return `${word} ${attach(particle(word), GROUP2[person])}`;
}

/**
 * Negative aorist on a stem already ending in -mA (gitme-, gideme-): -z, deleted
 * in 1sg/1pl when no copula or particle follows (gitmem, gitmeyiz) — §8.2.3.3.
 * Under a question the -z stays and the person moves to mI (yetişmez miyiz, §27).
 */
function negativeAoristCell(negBase: string, person: TrPerson, question: boolean): string {
  if (!question && person === '1sg') return attach(negBase, 'm');
  if (!question && person === '1pl') return attach(negBase, 'yIz');
  return group2Cell(`${negBase}z`, person, question);
}

function buildCell(
  lex: TrVerbLexeme,
  s: Stems,
  section: TrSectionId,
  person: TrPerson,
  pos: boolean,
  question: boolean,
): string {
  switch (section) {
    case 'present-continuous':
      return group2Cell(iyor(pos ? s.y : s.neg), person, question);

    case 'past': {
      // -DI + group 1; mI follows the person marker (gittin mi) — §8.4, §11.1.1.5.
      const form = attach(attach(pos ? s.stem : s.neg, 'DI'), GROUP1[person]);
      return question ? `${form} ${particle(form)}` : form;
    }

    case 'future':
      return group2Cell(attach(pos ? s.y : s.neg, '(y)AcAk'), person, question);

    case 'imperative': {
      // 2sg bare stem, 2pl -(y)In; negative on the -mA stem — §8.4 group 4.
      const base = pos ? s.stem : s.neg;
      if (person === '2sg') return base;
      return attach(pos ? s.vowel : s.neg, '(y)In');
    }

    case 'aorist':
      return pos
        ? group2Cell(aoristPositive(lex, s), person, question)
        : negativeAoristCell(s.neg, person, question);

    case 'reported-past':
      return group2Cell(attach(pos ? s.stem : s.neg, 'mIş'), person, question);

    case 'optative': {
      // -(y)A + group 3: 1sg -yIm, 1pl -lIm; mI follows (gideyim mi) — §8.4, §21.4.4.3.
      const opt = attach(pos ? s.y : s.neg, '(y)A');
      const form = attach(opt, person === '1sg' ? 'yIm' : 'lIm');
      return question ? `${form} ${particle(form)}` : form;
    }

    case 'ability':
      // -(y)Abil + aorist -Ir; negative is -(y)AmA + negative aorist — §8.2.3.1–2, §21.4.2.1.
      return pos
        ? group2Cell(attach(s.y, '(y)AbilIr'), person, question)
        : negativeAoristCell(attach(s.y, '(y)AmA'), person, question);

    case 'necessity':
      return group2Cell(attach(pos ? s.stem : s.neg, 'mAlI'), person, question);

    case 'past-continuous': {
      // -(I)yor + copula -(y)DI + group 1; 3pl -lAr before the copula; mI precedes
      // the copula (gidiyor muydum, gidiyorlar mıydı) — §8.3.2, §8.4 (iii), §11.1.1.5.
      const iy = iyor(pos ? s.y : s.neg);
      if (person === '3pl') {
        const verb = attach(iy, 'lAr');
        return question ? `${verb} ${attach(particle(verb), '(y)DI')}` : attach(verb, 'DI');
      }
      if (!question) return attach(attach(iy, 'DI'), GROUP1[person]);
      return `${iy} ${attach(attach(particle(iy), '(y)DI'), GROUP1[person])}`;
    }

    case 'real-conditional': {
      // Aorist (negative keeps -z before a copula) + -(y)sA + group 1; 3pl -lAr
      // before the copula (gelirlerse) — §8.2.3.3, §8.3.2, §8.4 (iii).
      const aor = pos ? aoristPositive(lex, s) : `${s.neg}z`;
      if (person === '3pl') return attach(attach(aor, 'lAr'), '(y)sA');
      return attach(attach(aor, '(y)sA'), GROUP1[person]);
    }
  }
}

/**
 * Conjugate `lex` for one table cell. Throws `RangeError` for a cell the section
 * does not show (a person outside `TrSectionSpec.persons`, or a question where
 * `hasQuestion` is false).
 */
export function conjugate(
  lex: TrVerbLexeme,
  section: TrSectionId,
  person: TrPerson,
  polarity: TrPolarity,
  question: boolean,
): string {
  const spec = TR_SECTIONS.find((s) => s.id === section);
  if (!spec) throw new RangeError(`conjugate: unknown section '${section}'`);
  if (!spec.persons.includes(person)) {
    throw new RangeError(`conjugate: section '${section}' has no ${person} form`);
  }
  if (question && !spec.hasQuestion) {
    throw new RangeError(`conjugate: section '${section}' has no question forms`);
  }
  const { prefix, verb } = splitCompound(lex.infinitive);
  const stems = stemsOf(lex, verb);
  return prefix + buildCell(lex, stems, section, person, polarity === 'pos', question);
}
