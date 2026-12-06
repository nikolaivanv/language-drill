// Goal-driven conversation scenarios. Hand-authored in v1; see
// docs/superpowers/specs/2026-12-07-conversation-practice-design.md
// ("Content: scenarios").
//
// `Language` / `CefrLevel` are imported as types only: this module is
// re-exported from ../index, so a runtime import of the enums would be
// circular (the scenario modules would evaluate before the enums exist).
// Scenario files therefore spell the values as `"ES" as Language.ES` etc.
import type { CefrLevel, Language } from '../index';

export type ConversationRegister = 'usted' | 'tú';

export interface ConversationGoal {
  id: string;
  /** Shown on the scenario card. */
  descriptionEn: string;
  /** Judge criterion for the interlocutor's goalsCompleted; never shown. */
  doneWhenEn: string;
}

export interface ConversationVariant {
  id: string;
  /** Persona sheet: supplies WHAT the learner says. English. */
  learnerFactsEn: string[];
  /** Hidden info sheet for the interlocutor: the information gap. Target language. */
  interlocutorFacts: string[];
}

export interface ConversationScenario {
  key: string;
  /** Bump on any edit; stored on the session. */
  version: number;
  language: Language;
  cefr: CefrLevel;
  /** Target language. */
  title: string;
  settingEn: string;
  learnerRoleEn: string;
  interlocutor: {
    roleEn: string;
    name: string;
    register: ConversationRegister;
    mannerEn: string;
  };
  goals: ConversationGoal[];
  /** ≥3; one picked per session, rotated on replay. */
  variants: ConversationVariant[];
  warmupVocab: Array<{ term: string; glossEn: string }>;
  /** Curriculum keys this scenario naturally exercises. */
  targetGrammarPoints: string[];
  opener: 'interlocutor' | 'learner';
  /** Hard cap on learner turns; default 12. */
  maxLearnerTurns: number;
  /** B2 only: a twist the interlocutor introduces mid-dialog. */
  complicationEn?: string;
}

export const ES = 'ES' as Language.ES;
export const A2 = 'A2' as CefrLevel.A2;
export const B1 = 'B1' as CefrLevel.B1;
export const B2 = 'B2' as CefrLevel.B2;
