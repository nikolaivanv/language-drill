// Pure mappers from stored conversation rows to the API's response shapes.
//
// Hidden content stays server-side: a variant's `interlocutorFacts` and a
// goal's `doneWhenEn` feed the interlocutor prompt only, so every view below is
// built field by field from an allow-list rather than by spreading the
// scenario.

import type { ConversationSession, ConversationTurn, ConversationGoalsState } from '@language-drill/db';
import type { ConversationScenario, Debrief } from '@language-drill/shared';

export type TurnView = { idx: number; role: 'learner' | 'interlocutor'; text: string };

export type SessionView = {
  id: string;
  status: string;
  scenario: {
    key: string;
    title: string;
    settingEn: string;
    learnerRoleEn: string;
    cefr: string;
    interlocutorName: string;
    interlocutorRoleEn: string;
    goals: Array<{ id: string; descriptionEn: string }>;
    warmupVocab: Array<{ term: string; glossEn: string }>;
  };
  learnerFactsEn: string[];
  goalsState: ConversationGoalsState;
  turns: TurnView[];
  learnerTurnsLeft: number;
  debrief: Debrief | null;
};

type TurnLike = Pick<ConversationTurn, 'idx' | 'role' | 'text'>;

export function toTurnView(turn: TurnLike): TurnView {
  return {
    idx: turn.idx,
    role: turn.role === 'learner' ? 'learner' : 'interlocutor',
    text: turn.text,
  };
}

/** Every goal of the scenario, not done. */
export function initialGoalsState(scenario: ConversationScenario): ConversationGoalsState {
  return Object.fromEntries(scenario.goals.map((g) => [g.id, { done: false, turnIdx: null }]));
}

/**
 * The stored state restricted to the scenario's goals, with any goal the row
 * lacks read as not done.
 */
export function normalizeGoalsState(
  state: ConversationGoalsState | null | undefined,
  scenario: ConversationScenario,
): ConversationGoalsState {
  const out = initialGoalsState(scenario);
  for (const id of Object.keys(out)) {
    const s = state?.[id];
    if (s?.done) out[id] = { done: true, turnIdx: s.turnIdx ?? null };
  }
  return out;
}

/**
 * Goals are monotonic: a newly completed goal records `turnIdx` (the
 * interlocutor turn that completed it); a goal already done keeps its first
 * turnIdx; ids the state does not know are ignored. Returns a new object.
 */
export function mergeGoalsCompleted(
  state: ConversationGoalsState,
  completed: string[],
  turnIdx: number,
): ConversationGoalsState {
  const out: ConversationGoalsState = {};
  for (const [id, s] of Object.entries(state)) out[id] = { ...s };
  for (const id of completed) {
    const s = out[id];
    if (s && !s.done) out[id] = { done: true, turnIdx };
  }
  return out;
}

export function doneGoalIds(state: ConversationGoalsState): string[] {
  return Object.entries(state)
    .filter(([, s]) => s.done)
    .map(([id]) => id);
}

export function countLearnerTurns(turns: Array<Pick<ConversationTurn, 'role'>>): number {
  return turns.filter((t) => t.role === 'learner').length;
}

export function toSessionView(
  session: Pick<ConversationSession, 'id' | 'status' | 'variantId' | 'goalsState' | 'debrief'>,
  turns: TurnLike[],
  scenario: ConversationScenario,
): SessionView {
  const variant = scenario.variants.find((v) => v.id === session.variantId);
  const ordered = [...turns].sort((a, b) => a.idx - b.idx);
  return {
    id: session.id,
    status: session.status,
    scenario: {
      key: scenario.key,
      title: scenario.title,
      settingEn: scenario.settingEn,
      learnerRoleEn: scenario.learnerRoleEn,
      cefr: scenario.cefr,
      interlocutorName: scenario.interlocutor.name,
      interlocutorRoleEn: scenario.interlocutor.roleEn,
      goals: scenario.goals.map((g) => ({ id: g.id, descriptionEn: g.descriptionEn })),
      warmupVocab: scenario.warmupVocab.map((w) => ({ term: w.term, glossEn: w.glossEn })),
    },
    learnerFactsEn: variant ? [...variant.learnerFactsEn] : [],
    goalsState: normalizeGoalsState(session.goalsState, scenario),
    turns: ordered.map(toTurnView),
    learnerTurnsLeft: Math.max(0, scenario.maxLearnerTurns - countLearnerTurns(ordered)),
    debrief: session.debrief ?? null,
  };
}
