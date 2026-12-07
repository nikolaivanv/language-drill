import type { TrPerson, TrSectionId } from './types';

export interface TrSectionSpec {
  id: TrSectionId;
  /** 'Present continuous (-Iyor)' */
  title: string;
  /** 'tr-a1-present-continuous' */
  grammarPointKey: string;
  /** Public grammar topic slug: the key minus `tr-`. */
  topicSlug: string;
  cefr: 'A1' | 'A2' | 'B1';
  /** Exactly the persons the linked grammar point teaches. */
  persons: TrPerson[];
  /** Whether the section shows question forms. */
  hasQuestion: boolean;
}

const ALL: TrPerson[] = ['1sg', '2sg', '3sg', '1pl', '2pl', '3pl'];

function section(
  id: TrSectionId,
  title: string,
  grammarPointKey: string,
  cefr: TrSectionSpec['cefr'],
  persons: TrPerson[],
  hasQuestion: boolean,
): TrSectionSpec {
  return {
    id,
    title,
    grammarPointKey,
    topicSlug: grammarPointKey.replace(/^tr-/, ''),
    cefr,
    persons: [...persons],
    hasQuestion,
  };
}

/**
 * Sections of a verb page, in page order. Cells follow each grammar point's own
 * scope (spec "Cells per section"): no 3rd-person imperative, no 2nd/3rd-person
 * optative, no questions on the imperative or the real conditional.
 */
export const TR_SECTIONS: readonly TrSectionSpec[] = [
  section('present-continuous', 'Present continuous (-Iyor)', 'tr-a1-present-continuous', 'A1', ALL, true),
  section('past', 'Past (-DI)', 'tr-a1-dili-past', 'A1', ALL, true),
  section('future', 'Future (-(y)AcAk)', 'tr-a1-future', 'A1', ALL, true),
  section('imperative', 'Imperative', 'tr-a1-imperative', 'A1', ['2sg', '2pl'], false),
  section('aorist', 'Aorist (-r / -Ir / -Ar)', 'tr-a2-aorist', 'A2', ALL, true),
  section('reported-past', 'Reported past (-mIş)', 'tr-a2-mis-evidential', 'A2', ALL, true),
  section('optative', 'Optative (-(y)A)', 'tr-a2-optative', 'A2', ['1sg', '1pl'], true),
  section('ability', 'Ability (-(y)Abil / -(y)AmA)', 'tr-a2-ability-necessity', 'A2', ALL, true),
  section('necessity', 'Necessity (-mAlI)', 'tr-a2-ability-necessity', 'A2', ALL, true),
  section('past-continuous', 'Past continuous (-Iyordu)', 'tr-b1-past-continuous-iyordu', 'B1', ALL, true),
  section('real-conditional', 'Real conditional (-(I)rsA)', 'tr-b1-real-conditional', 'B1', ALL, false),
];
