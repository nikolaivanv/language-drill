import { describe, it, expect } from 'vitest';
import { CefrLevel } from '@language-drill/shared';
import { updateMastery, replayHistory, MAX_PRIOR_WEIGHT, type MasteryPrev } from './update';

const d = (s: string) => new Date(s);

describe('updateMastery', () => {
  it('initializes from the first observation, shrunk toward the neutral prior', () => {
    const next = updateMastery(null, { score: 0.8, difficulty: CefrLevel.B1, at: d('2026-01-01') });
    expect(next.masteryScore).toBeCloseTo(0.97 / 1.4, 5); // ≈ 0.6929
    expect(next.evidenceCount).toBe(1);
    expect(next.confidence).toBeCloseTo(1 - Math.exp(-1 / 5), 5);
    expect(next.lastPracticedAt).toEqual(d('2026-01-01'));
  });

  it('seeds a first observation against a neutral prior instead of taking it raw', () => {
    // Weighted average of NEUTRAL_PRIOR (0.5, weight PRIOR_PSEUDO_COUNT 0.5)
    // and the observation (weight = difficulty weight, B1 = 0.9, since
    // 1.0 >= 0.5 takes the reward branch):
    //   (0.5 * 0.5 + 0.9 * 1.0) / (0.5 + 0.9) = 1.15 / 1.4 = 0.8214...
    const next = updateMastery(null, { score: 1, difficulty: CefrLevel.B1, at: d('2026-01-01') });
    expect(next.masteryScore).toBeCloseTo(1.15 / 1.4, 5);
    expect(next.masteryScore).toBeLessThan(1); // the point of the change
  });

  it('leaves room to move in BOTH directions after a first observation', () => {
    const perfect = updateMastery(null, { score: 1, difficulty: CefrLevel.B1, at: d('2026-01-01') });
    const zero = updateMastery(null, { score: 0, difficulty: CefrLevel.B1, at: d('2026-01-01') });
    expect(perfect.masteryScore).toBeLessThan(1);
    expect(zero.masteryScore).toBeGreaterThan(0);
  });

  it('treats NEUTRAL_PRIOR as the fixed point of the seeding rule', () => {
    // A first observation of exactly 0.5 cannot move off the prior, at any
    // difficulty — the average of 0.5 and 0.5 is 0.5 for every weighting.
    for (const level of [CefrLevel.A1, CefrLevel.B1, CefrLevel.C2]) {
      const next = updateMastery(null, { score: 0.5, difficulty: level, at: d('2026-01-01') });
      expect(next.masteryScore).toBeCloseTo(0.5, 10);
    }
  });

  it('seeds a perfect first answer higher on a harder item', () => {
    const at = d('2026-01-01');
    const a1 = updateMastery(null, { score: 1, difficulty: CefrLevel.A1, at });
    const c2 = updateMastery(null, { score: 1, difficulty: CefrLevel.C2, at });
    expect(c2.masteryScore).toBeGreaterThan(a1.masteryScore);
    expect(a1.masteryScore).toBeCloseTo(0.75, 5);  // (0.25 + 0.5) / 1.0
    expect(c2.masteryScore).toBeCloseTo(0.875, 5); // (0.25 + 1.5) / 2.0
  });

  it('does not let the pseudo-count leak into evidence or confidence', () => {
    const next = updateMastery(null, { score: 1, difficulty: CefrLevel.B1, at: d('2026-01-01') });
    expect(next.evidenceCount).toBe(1);
    expect(next.confidence).toBeCloseTo(1 - Math.exp(-1 / 5), 10);
  });

  it('pulls a hinted first observation toward the neutral prior', () => {
    const at = d('2026-01-01');
    const full = updateMastery(null, { score: 1, difficulty: CefrLevel.B1, at });
    const hinted = updateMastery(null, { score: 1, difficulty: CefrLevel.B1, at, evidenceWeight: 0.1 });
    expect(hinted.masteryScore).toBeLessThan(full.masteryScore);
    expect(hinted.masteryScore).toBeGreaterThan(0.5);
  });

  it('rewards a correct answer on a hard item more than on an easy item', () => {
    const prior: MasteryPrev = {
      masteryScore: 0.5, confidence: 0.5, evidenceCount: 4, lastPracticedAt: d('2026-01-01'),
    };
    const at = d('2026-01-01');
    const hard = updateMastery(prior, { score: 1, difficulty: CefrLevel.C2, at });
    const easy = updateMastery(prior, { score: 1, difficulty: CefrLevel.A1, at });
    expect(hard.masteryScore).toBeGreaterThan(easy.masteryScore);
  });

  it('punishes an error on an easy item more than on a hard item', () => {
    const prior: MasteryPrev = {
      masteryScore: 0.5, confidence: 0.5, evidenceCount: 4, lastPracticedAt: d('2026-01-01'),
    };
    const at = d('2026-01-01');
    const easy = updateMastery(prior, { score: 0, difficulty: CefrLevel.A1, at });
    const hard = updateMastery(prior, { score: 0, difficulty: CefrLevel.C2, at });
    expect(easy.masteryScore).toBeLessThan(hard.masteryScore);
  });

  it('lets new evidence dominate a stale prior (recency decay)', () => {
    const prior: MasteryPrev = {
      masteryScore: 0.9, confidence: 0.9, evidenceCount: 10, lastPracticedAt: d('2026-01-01'),
    };
    const recent = updateMastery(prior, { score: 0, difficulty: CefrLevel.B1, at: d('2026-01-01') });
    const stale = updateMastery(prior, { score: 0, difficulty: CefrLevel.B1, at: d('2026-03-02') });
    expect(stale.masteryScore).toBeLessThan(recent.masteryScore);
  });

  it('grows confidence with evidence and clamps mastery to [0,1]', () => {
    let s = updateMastery(null, { score: 1, difficulty: CefrLevel.C2, at: d('2026-01-01') });
    const c1 = s.confidence;
    s = updateMastery(s, { score: 1, difficulty: CefrLevel.C2, at: d('2026-01-02') });
    expect(s.confidence).toBeGreaterThan(c1);
    expect(s.masteryScore).toBeLessThanOrEqual(1);
    expect(s.masteryScore).toBeGreaterThanOrEqual(0);
  });
});

describe('replayHistory', () => {
  it('folds rows per grammar point in chronological order', () => {
    const map = replayHistory([
      { grammarPointKey: 'es-b1-x', score: 1, difficulty: CefrLevel.B1, evaluatedAt: d('2026-01-02') },
      { grammarPointKey: 'es-b1-x', score: 0, difficulty: CefrLevel.B1, evaluatedAt: d('2026-01-01') },
      { grammarPointKey: 'es-b2-y', score: 1, difficulty: CefrLevel.B2, evaluatedAt: d('2026-01-03') },
    ]);
    expect(map.get('es-b1-x')!.evidenceCount).toBe(2);
    expect(map.get('es-b2-y')!.evidenceCount).toBe(1);
  });

  it('is order-independent on input (sorts by evaluatedAt internally)', () => {
    const rows = [
      { grammarPointKey: 'k', score: 0.2, difficulty: CefrLevel.B1, evaluatedAt: d('2026-01-01') },
      { grammarPointKey: 'k', score: 0.9, difficulty: CefrLevel.B1, evaluatedAt: d('2026-01-05') },
    ];
    const a = replayHistory(rows);
    const b = replayHistory([...rows].reverse());
    expect(a.get('k')!.masteryScore).toBeCloseTo(b.get('k')!.masteryScore, 10);
  });
});

describe('updateMastery evidenceWeight', () => {
  const prev = { masteryScore: 0.5, confidence: 0.5, evidenceCount: 3, lastPracticedAt: new Date('2026-07-01') };
  const at = new Date('2026-07-01'); // same day → no decay

  it('a down-weighted correct answer moves mastery less than a full-weight one', () => {
    const full = updateMastery(prev, { score: 1, difficulty: CefrLevel.A1, at });
    const hinted = updateMastery(prev, { score: 1, difficulty: CefrLevel.A1, at, evidenceWeight: 0.1 });
    expect(hinted.masteryScore).toBeLessThan(full.masteryScore);
    expect(hinted.masteryScore).toBeGreaterThan(prev.masteryScore);
    // confidence still grows via evidenceCount regardless of weight
    expect(hinted.confidence).toBe(full.confidence);
  });

  it('evidenceWeight defaults to 1 (unchanged behavior)', () => {
    const a = updateMastery(prev, { score: 1, difficulty: CefrLevel.A1, at });
    const b = updateMastery(prev, { score: 1, difficulty: CefrLevel.A1, at, evidenceWeight: 1 });
    expect(a.masteryScore).toBe(b.masteryScore);
  });

  it('replayHistory honors per-row evidenceWeight', () => {
    // Second observation is a MISS (score 0 < prior masteryScore 1), so the
    // threaded evidenceWeight is load-bearing: a down-weighted miss must move
    // mastery LESS than a full-weight miss. (Both series use the same seed,
    // so an all-hits series would pass even with evidenceWeight deleted.)
    const downWeighted = [
      { grammarPointKey: 'g', score: 1, difficulty: CefrLevel.A1, evaluatedAt: d('2026-07-01') },
      { grammarPointKey: 'g', score: 0, difficulty: CefrLevel.A1, evaluatedAt: d('2026-07-02'), evidenceWeight: 0.1 },
    ];
    const fullWeight = [
      { grammarPointKey: 'g', score: 1, difficulty: CefrLevel.A1, evaluatedAt: d('2026-07-01') },
      { grammarPointKey: 'g', score: 0, difficulty: CefrLevel.A1, evaluatedAt: d('2026-07-02') },
    ];
    expect(replayHistory(downWeighted).get('g')!.masteryScore)
      .toBeGreaterThan(replayHistory(fullWeight).get('g')!.masteryScore);
  });
});

describe('replayHistory ordering', () => {
  const at = d('2026-01-01');

  it('folds a host observation before an incidental one at the same instant', () => {
    // Same timestamp, opposite order in the input array. sourceRank pins a
    // deterministic host-then-incidental fold regardless of input order. This
    // does NOT mirror the live path, which actually folds incidental first
    // and host last (`infra/lambda/src/routes/exercises.ts`) — that live
    // order has no numeric effect because `incidentalObservations` excludes
    // any error attributed to the host point, so within one submission the
    // host point and incidental points are disjoint and never actually
    // compete for fold order on the same point. sourceRank is defence in
    // depth against that invariant changing, and this test just pins that
    // the tie-break itself is order-independent.
    const host = { grammarPointKey: 'p', score: 1, difficulty: CefrLevel.A1, evaluatedAt: at, sourceRank: 0 as const };
    const incidental = { grammarPointKey: 'p', score: 0, difficulty: CefrLevel.A1, evaluatedAt: at, sourceRank: 1 as const };

    const a = replayHistory([host, incidental]).get('p')!;
    const b = replayHistory([incidental, host]).get('p')!;

    expect(a.masteryScore).toBeCloseTo(b.masteryScore, 10);
    expect(a.evidenceCount).toBe(2);
  });

  it('treats a row with no sourceRank as host', () => {
    const legacy = { grammarPointKey: 'p', score: 1, difficulty: CefrLevel.A1, evaluatedAt: at };
    const incidental = { grammarPointKey: 'p', score: 0, difficulty: CefrLevel.A1, evaluatedAt: at, sourceRank: 1 as const };

    const withDefault = replayHistory([incidental, legacy]).get('p')!;
    const explicit = replayHistory([
      { ...legacy, sourceRank: 0 as const },
      incidental,
    ]).get('p')!;

    expect(withDefault.masteryScore).toBeCloseTo(explicit.masteryScore, 10);
  });

  it('still orders primarily by timestamp', () => {
    const early = { grammarPointKey: 'p', score: 0, difficulty: CefrLevel.A1, evaluatedAt: d('2026-01-01'), sourceRank: 1 as const };
    const late = { grammarPointKey: 'p', score: 1, difficulty: CefrLevel.A1, evaluatedAt: d('2026-02-01'), sourceRank: 0 as const };
    const state = replayHistory([late, early]).get('p')!;
    expect(state.lastPracticedAt).toEqual(d('2026-02-01'));
  });
});

describe('bounded, persisted prior weight', () => {
  const at = d('2026-11-08');
  // A heavily-practised point, read back from a pre-column row: weight falls
  // back to min(evidenceCount, MAX_PRIOR_WEIGHT).
  const veteran: MasteryPrev = {
    masteryScore: 0.747, confidence: 1, evidenceCount: 134, lastPracticedAt: at,
  };

  it('caps the prior weight so a heavily-practised point still moves', () => {
    const next = updateMastery(veteran, { score: 1, difficulty: CefrLevel.A1, at });
    // (10 * 0.747 + 0.5 * 1) / 10.5 — the old rule used 134 here (+0.0009).
    expect(next.masteryScore).toBeCloseTo((10 * 0.747 + 0.5) / 10.5, 6);
    expect(next.masteryScore - veteran.masteryScore).toBeGreaterThan(0.01);
  });

  it('keeps evidenceCount and confidence on the raw count', () => {
    const next = updateMastery(veteran, { score: 1, difficulty: CefrLevel.A1, at });
    expect(next.evidenceCount).toBe(135);
    expect(next.confidence).toBeCloseTo(1 - Math.exp(-135 / 5), 10);
    expect(next.effectiveWeight).toBe(MAX_PRIOR_WEIGHT);
  });

  it('a set of five perfect A1 answers moves a capped point by several points', () => {
    let s = updateMastery(veteran, { score: 1, difficulty: CefrLevel.A1, at });
    for (let i = 0; i < 4; i++) s = updateMastery(s, { score: 1, difficulty: CefrLevel.A1, at });
    expect(s.masteryScore - veteran.masteryScore).toBeGreaterThan(0.05);
  });

  it('persists decay: a second answer after a gap still sees the decayed weight', () => {
    const stored: MasteryPrev = { ...veteran, effectiveWeight: MAX_PRIOR_WEIGHT, lastPracticedAt: d('2026-10-09') };
    const first = updateMastery(stored, { score: 1, difficulty: CefrLevel.A1, at });
    // 30 days → priorW = 10/e ≈ 3.68; persisted weight = 3.68 + 1.
    expect(first.effectiveWeight).toBeCloseTo(10 * Math.exp(-1) + 1, 6);
    const second = updateMastery(first, { score: 1, difficulty: CefrLevel.A1, at });
    // Old rule: second answer saw evidenceCount (135) again. Now it sees ~4.68.
    expect(second.masteryScore - first.masteryScore)
      .toBeCloseTo((0.5 * (1 - first.masteryScore)) / (first.effectiveWeight + 0.5), 6);
  });

  it('first observation persists weight 1, not the pseudo-count', () => {
    const next = updateMastery(null, { score: 1, difficulty: CefrLevel.B1, at });
    expect(next.effectiveWeight).toBe(1);
  });

  it('a hinted answer adds proportionally less weight', () => {
    const prev: MasteryPrev = { masteryScore: 0.5, confidence: 0.5, evidenceCount: 3, lastPracticedAt: at, effectiveWeight: 3 };
    const hinted = updateMastery(prev, { score: 1, difficulty: CefrLevel.A1, at, evidenceWeight: 0.25 });
    expect(hinted.effectiveWeight).toBeCloseTo(3.25, 10);
  });

  it('never persists a weight above the cap', () => {
    let s = updateMastery(null, { score: 1, difficulty: CefrLevel.B1, at });
    for (let i = 0; i < 50; i++) s = updateMastery(s, { score: 1, difficulty: CefrLevel.B1, at });
    expect(s.effectiveWeight).toBe(MAX_PRIOR_WEIGHT);
    expect(s.evidenceCount).toBe(51);
  });
});

describe('loss weight (halved asymmetry)', () => {
  const at = d('2026-11-08');
  const prev: MasteryPrev = {
    masteryScore: 0.95, confidence: 1, evidenceCount: 50, lastPracticedAt: at, effectiveWeight: MAX_PRIOR_WEIGHT,
  };

  it.each([
    [CefrLevel.A1, 1.25], [CefrLevel.A2, 1.15], [CefrLevel.B1, 1.05],
    [CefrLevel.B2, 0.95], [CefrLevel.C1, 0.85], [CefrLevel.C2, 0.75],
  ])('weights a miss at %s by %f', (level, w) => {
    const next = updateMastery(prev, { score: 0, difficulty: level, at });
    expect(next.masteryScore).toBeCloseTo((10 * 0.95) / (10 + w), 6);
  });

  it('one A1 miss on a 0.95 point costs ~11pt, not ~12', () => {
    const next = updateMastery(prev, { score: 0, difficulty: CefrLevel.A1, at });
    expect(next.masteryScore).toBeCloseTo(0.844, 3);
  });

  it('leaves gain weights unchanged', () => {
    const low: MasteryPrev = { ...prev, masteryScore: 0.75 };
    const next = updateMastery(low, { score: 1, difficulty: CefrLevel.A1, at });
    expect(next.masteryScore).toBeCloseTo((10 * 0.75 + 0.5) / 10.5, 6);
  });
});

describe('replayHistory zero-weight evidence', () => {
  const row = (key: string, day: string, evidenceWeight?: number) => ({
    grammarPointKey: key, score: 1, difficulty: CefrLevel.A1, evaluatedAt: d(day), evidenceWeight,
  });

  it('skips rows with evidenceWeight 0: no count increment, no lastPracticedAt change', () => {
    const out = replayHistory([row('p', '2026-01-01'), row('p', '2026-02-01', 0)]).get('p')!;
    const only = replayHistory([row('p', '2026-01-01')]).get('p')!;
    expect(out).toEqual(only);
    expect(out.evidenceCount).toBe(1);
    expect(out.lastPracticedAt).toEqual(d('2026-01-01'));
  });

  it('a point whose only evidence has weight 0 has no state', () => {
    expect(replayHistory([row('p', '2026-01-01', 0)]).has('p')).toBe(false);
  });

  it('still counts a small positive weight', () => {
    expect(replayHistory([row('p', '2026-01-01', 0.1)]).get('p')!.evidenceCount).toBe(1);
  });
});
