export type TrPerson = '1sg' | '2sg' | '3sg' | '1pl' | '2pl' | '3pl';
export type TrPolarity = 'pos' | 'neg';
export type TrSectionId =
  | 'present-continuous'
  | 'past'
  | 'future'
  | 'imperative'
  | 'aorist'
  | 'reported-past'
  | 'optative'
  | 'ability'
  | 'necessity'
  | 'past-continuous'
  | 'real-conditional';
export type TrAoristClass = 'r' | 'Ir' | 'Ar';

export interface TrVerbLexeme {
  /** 'gitmek', 'yardım etmek' */
  infinitive: string;
  /** Stored, never inferred. */
  aorist: TrAoristClass;
  /** git- → gid- before a vowel. */
  softens: boolean;
  /** diyor/yiyor, diyecek/yiyecek. */
  special?: 'de' | 'ye';
}
