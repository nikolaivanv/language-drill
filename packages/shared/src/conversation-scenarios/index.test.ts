import { describe, expect, it } from 'vitest';

import { CefrLevel, Language } from '../index';

import {
  CONVERSATION_SCENARIOS,
  getConversationScenario,
  pickVariant,
  scenariosFor,
} from './index';

const es = scenariosFor(Language.ES);

describe('conversation scenarios', () => {
  it('has 8 ES scenarios: A2×2, B1×4, B2×2', () => {
    expect(es).toHaveLength(8);
    const count = (level: CefrLevel) => es.filter((s) => s.cefr === level).length;
    expect(count(CefrLevel.A2)).toBe(2);
    expect(count(CefrLevel.B1)).toBe(4);
    expect(count(CefrLevel.B2)).toBe(2);
    expect(CONVERSATION_SCENARIOS.every((s) => s.language === Language.ES)).toBe(true);
  });

  it('keys are unique and match ^es-(a2|b1|b2)-[a-z-]+$', () => {
    const keys = CONVERSATION_SCENARIOS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const s of CONVERSATION_SCENARIOS) {
      expect(s.key).toMatch(/^es-(a2|b1|b2)-[a-z-]+$/);
      // The key's level segment agrees with the cefr field.
      expect(s.key.split('-')[1]).toBe(s.cefr.toLowerCase());
    }
  });

  it('every scenario has 2–3 goals, ≥3 variants, 6–8 warmupVocab, maxLearnerTurns ≤ 12', () => {
    for (const s of CONVERSATION_SCENARIOS) {
      expect(s.goals.length, s.key).toBeGreaterThanOrEqual(2);
      expect(s.goals.length, s.key).toBeLessThanOrEqual(3);
      expect(s.variants.length, s.key).toBeGreaterThanOrEqual(3);
      expect(s.warmupVocab.length, s.key).toBeGreaterThanOrEqual(6);
      expect(s.warmupVocab.length, s.key).toBeLessThanOrEqual(8);
      expect(s.maxLearnerTurns, s.key).toBeGreaterThan(0);
      expect(s.maxLearnerTurns, s.key).toBeLessThanOrEqual(12);
      expect(s.version, s.key).toBeGreaterThanOrEqual(1);
      expect(s.targetGrammarPoints.length, s.key).toBeGreaterThan(0);
    }
  });

  it('goal ids are unique within a scenario; variant ids are unique within a scenario', () => {
    for (const s of CONVERSATION_SCENARIOS) {
      const goalIds = s.goals.map((g) => g.id);
      expect(new Set(goalIds).size, s.key).toBe(goalIds.length);
      const variantIds = s.variants.map((v) => v.id);
      expect(new Set(variantIds).size, s.key).toBe(variantIds.length);
    }
  });

  it('every variant has ≥2 learnerFactsEn and ≥3 interlocutorFacts', () => {
    for (const s of CONVERSATION_SCENARIOS) {
      for (const v of s.variants) {
        expect(v.learnerFactsEn.length, `${s.key}/${v.id}`).toBeGreaterThanOrEqual(2);
        expect(v.interlocutorFacts.length, `${s.key}/${v.id}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('exactly one scenario is a role reversal', () => {
    const reversals = CONVERSATION_SCENARIOS.filter((s) =>
      /lost tourist/i.test(s.interlocutor.roleEn),
    );
    expect(reversals.map((s) => s.key)).toEqual(['es-b2-give-directions']);
    const giveDirections = getConversationScenario('es-b2-give-directions');
    expect(giveDirections?.opener).toBe('interlocutor');
    expect(giveDirections?.interlocutor.register).toBe('tú');
  });

  it('B2 scenarios define complicationEn; A2/B1 do not', () => {
    for (const s of CONVERSATION_SCENARIOS) {
      if (s.cefr === CefrLevel.B2) {
        expect(s.complicationEn?.trim().length, s.key).toBeGreaterThan(0);
      } else {
        expect(s.complicationEn, s.key).toBeUndefined();
      }
    }
  });

  it('uses usted for the pharmacist and the landlord, tú for the café, tourist and directions stranger', () => {
    const register = (key: string) => getConversationScenario(key)?.interlocutor.register;
    expect(register('es-b1-pharmacy')).toBe('usted');
    expect(register('es-b2-landlord-repair')).toBe('usted');
    expect(register('es-a2-cafe-order')).toBe('tú');
    expect(register('es-b2-give-directions')).toBe('tú');
    expect(register('es-b1-directions')).toBe('tú');
  });

  it('getConversationScenario returns undefined for an unknown key', () => {
    expect(getConversationScenario('es-b1-pharmacy')?.title).toBeTruthy();
    expect(getConversationScenario('nope')).toBeUndefined();
  });

  it('scenariosFor returns nothing for a language without scenarios', () => {
    expect(scenariosFor(Language.TR)).toEqual([]);
  });
});

describe('pickVariant', () => {
  it('pickVariant returns the first variant not in recent', () => {
    expect(pickVariant(['a', 'b', 'c'], ['a'])).toBe('b');
  });

  it('pickVariant falls back to the least-recently-used', () => {
    expect(pickVariant(['a', 'b', 'c'], ['c', 'a', 'b'])).toBe('b');
  });

  it('pickVariant with no history returns the first', () => {
    expect(pickVariant(['a', 'b'], [])).toBe('a');
  });

  it('pickVariant ignores history ids that are no longer variants', () => {
    expect(pickVariant(['a', 'b'], ['b', 'gone', 'a'])).toBe('a');
  });

  it('pickVariant throws on an empty variant list', () => {
    expect(() => pickVariant([], ['a'])).toThrow();
  });
});
