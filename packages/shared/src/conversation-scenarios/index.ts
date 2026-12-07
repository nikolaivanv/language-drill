import type { Language } from '../index';

import { esA2CafeOrder } from './es/a2-cafe-order';
import { esA2TrainTicket } from './es/a2-train-ticket';
import { esB1BookTable } from './es/b1-book-table';
import { esB1Directions } from './es/b1-directions';
import { esB1Pharmacy } from './es/b1-pharmacy';
import { esB1ReturnItem } from './es/b1-return-item';
import { esB2GiveDirections } from './es/b2-give-directions';
import { esB2LandlordRepair } from './es/b2-landlord-repair';
import type { ConversationScenario } from './types';

export { JUDGE_ONLY_FACT_PREFIX } from './types';

export type {
  ConversationGoal,
  ConversationRegister,
  ConversationScenario,
  ConversationVariant,
  Debrief,
  DebriefAnalysis,
  DebriefIssue,
  HintIntent,
  HintLadder,
} from './types';

export const CONVERSATION_SCENARIOS: readonly ConversationScenario[] = Object.freeze([
  esA2CafeOrder,
  esA2TrainTicket,
  esB1Pharmacy,
  esB1Directions,
  esB1ReturnItem,
  esB1BookTable,
  esB2LandlordRepair,
  esB2GiveDirections,
]);

const SCENARIO_INDEX: ReadonlyMap<string, ConversationScenario> = new Map(
  CONVERSATION_SCENARIOS.map((s) => [s.key, s]),
);

export function getConversationScenario(key: string): ConversationScenario | undefined {
  return SCENARIO_INDEX.get(key);
}

export function scenariosFor(language: Language): ConversationScenario[] {
  return CONVERSATION_SCENARIOS.filter((s) => s.language === language);
}

/**
 * Choose the variant for a new session so replays rotate through the facts.
 *
 * `recentNewestFirst` is the user's past variant ids for this scenario, newest
 * first. Returns the first variant (in authored order) never played recently;
 * when every variant appears in the history, returns the least recently used
 * one (the one whose most recent play is oldest). History ids that are no
 * longer variants are ignored.
 */
export function pickVariant(variantIds: string[], recentNewestFirst: string[]): string {
  if (variantIds.length === 0) {
    throw new Error('pickVariant: scenario has no variants');
  }
  const lastPlayedRank = new Map<string, number>();
  recentNewestFirst.forEach((id, rank) => {
    if (!lastPlayedRank.has(id)) lastPlayedRank.set(id, rank);
  });
  const unplayed = variantIds.find((id) => !lastPlayedRank.has(id));
  if (unplayed !== undefined) return unplayed;
  let best = variantIds[0];
  for (const id of variantIds) {
    if ((lastPlayedRank.get(id) ?? -1) > (lastPlayedRank.get(best) ?? -1)) best = id;
  }
  return best;
}
