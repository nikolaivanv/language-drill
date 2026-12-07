import { TR_SECTIONS } from './sections';
import type { TrPerson, TrPolarity, TrSectionId, TrVerbLexeme } from './types';

interface UnsettledCell {
  special: NonNullable<TrVerbLexeme['special']>;
  section: TrSectionId;
  person: TrPerson;
  polarity: TrPolarity;
  question: boolean;
  why: string;
}

/**
 * Cells `conjugate` can build but which must not be published: the spelling is
 * not settled by Göksel & Kerslake and usage splits (spec: "if still in doubt the
 * cell or verb is dropped rather than published"). To settle one, decide the
 * spelling, fix `conjugate`, add it to `fixture.ts`, and delete the entry here.
 */
export const TR_UNSETTLED_CELLS: readonly UnsettledCell[] = [
  {
    special: 'ye',
    section: 'imperative',
    person: '2pl',
    polarity: 'pos',
    question: false,
    why: 'yiyin vs yeyin — G&K §2.6 does not list imperative -(y)In among the suffixes that raise ye-',
  },
  {
    special: 'de',
    section: 'imperative',
    person: '2pl',
    polarity: 'pos',
    question: false,
    why: 'deyin vs diyin — as for ye-; G&K writes unraised "deyip" (§27), so the raising is not general',
  },
];

/**
 * Whether a cell may be shown on a public page: the section shows it (person and
 * question match `TR_SECTIONS`) and it is not in `TR_UNSETTLED_CELLS`. Pages
 * must consult this before rendering `conjugate(...)`.
 */
export function isPublishedCell(
  lex: TrVerbLexeme,
  section: TrSectionId,
  person: TrPerson,
  polarity: TrPolarity,
  question: boolean,
): boolean {
  const spec = TR_SECTIONS.find((s) => s.id === section);
  if (!spec || !spec.persons.includes(person) || (question && !spec.hasQuestion)) return false;
  return !TR_UNSETTLED_CELLS.some(
    (u) =>
      u.special === lex.special &&
      u.section === section &&
      u.person === person &&
      u.polarity === polarity &&
      u.question === question,
  );
}
