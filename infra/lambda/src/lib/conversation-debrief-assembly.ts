// Pure assembly of the end-of-dialog debrief from the stored session, its
// turns and the debrief model's parsed analysis. No I/O: the caller supplies
// the curriculum check so this stays testable without the curriculum.

import type { ConversationSession, ConversationTurn } from '@language-drill/db';
import type { ConversationScenario, Debrief, DebriefAnalysis } from '@language-drill/shared';

import { countLearnerTurns, normalizeGoalsState } from './conversation-view';

type TurnLike = Pick<ConversationTurn, 'idx' | 'role' | 'hints'>;

/** The hint level that reveals an intent's vocabulary chips. */
const VOCAB_HINT_LEVEL = 2;

/**
 * Every vocab chip the learner revealed: the chosen intent's vocab on learner
 * turns whose hint reached level ≥ 2. Level 1 shows intents only, and a turn
 * with no chosen intent (`intentIndex: null`) revealed no chips. Deduped by
 * term (case- and whitespace-insensitive), first occurrence wins, in turn order.
 */
export function lookedUpWordsOf(turns: TurnLike[]): Debrief['lookedUpWords'] {
  const seen = new Set<string>();
  const out: Debrief['lookedUpWords'] = [];
  for (const turn of [...turns].sort((a, b) => a.idx - b.idx)) {
    const hints = turn.hints;
    if (turn.role !== 'learner' || !hints || hints.level < VOCAB_HINT_LEVEL || hints.intentIndex === null) continue;
    const intent = hints.ladder?.intents?.[hints.intentIndex];
    for (const v of intent?.vocab ?? []) {
      const key = v.term.trim().toLocaleLowerCase();
      if (key === '' || seen.has(key)) continue;
      seen.add(key);
      out.push({ term: v.term, glossEn: v.glossEn });
    }
  }
  return out;
}

/**
 * The stored/returned debrief. `analysis` is null when there is nothing to
 * analyse; issues then come back empty. A `grammarPointKey` the curriculum
 * does not know is nulled: the model picks from a hint list but is not trusted
 * to copy a key exactly.
 */
export function assembleDebrief(
  session: Pick<ConversationSession, 'goalsState' | 'hintsUsed'>,
  turns: TurnLike[],
  scenario: ConversationScenario,
  analysis: DebriefAnalysis | null,
  isKnownPointKey: (key: string) => boolean,
): Debrief {
  const goalsState = normalizeGoalsState(session.goalsState, scenario);
  return {
    goals: scenario.goals.map((g) => ({
      id: g.id,
      descriptionEn: g.descriptionEn,
      done: goalsState[g.id]?.done === true,
    })),
    learnerTurns: countLearnerTurns(turns),
    hintsUsed: session.hintsUsed,
    issues: (analysis?.issues ?? []).map((issue) => ({
      ...issue,
      grammarPointKey:
        issue.grammarPointKey !== null && isKnownPointKey(issue.grammarPointKey) ? issue.grammarPointKey : null,
    })),
    naturalTip: analysis?.naturalTip ?? null,
    lookedUpWords: lookedUpWordsOf(turns),
  };
}
