import { describe, it, expect, vi, beforeEach } from 'vitest';

const TABLES = vi.hoisted(() => ({
  vocabTarget: {
    id: 'id', displayForm: 'display_form', lemma: 'lemma', gloss: 'gloss', variants: 'variants',
    avoid: 'avoid', exampleSentence: 'example_sentence', language: 'language',
    umbrellaKey: 'umbrella_key', status: 'status',
  },
  userVocabTargetReads: { userId: 'user_id', targetId: 'target_id', timesRead: 'times_read' },
}));
let targetRows: unknown[] = [];
const insertedRows: unknown[] = [];
const conflictConfigs: Array<{ target: unknown; set: Record<string, unknown> }> = [];
const mockInsert = vi.fn(() => ({
  values: (rows: unknown) => {
    insertedRows.push(rows);
    return {
      onConflictDoUpdate: (cfg: { target: unknown; set: Record<string, unknown> }) => {
        conflictConfigs.push(cfg);
        return Promise.resolve();
      },
    };
  },
}));

vi.mock('../db', () => ({
  db: {
    select: () => ({
      from: () => ({ leftJoin: () => ({ where: () => Promise.resolve(targetRows) }) }),
    }),
    insert: () => mockInsert(),
  },
}));
const mockListedPhraseTargetFilter = vi.fn(() => 'LISTED');
vi.mock('@language-drill/db', () => ({
  ...TABLES,
  listedPhraseTargetFilter: () => mockListedPhraseTargetFilter(),
}));
const mockLoadWordStats = vi.fn();
vi.mock('./vocab-word-stats', () => ({ loadWordStats: (...a: unknown[]) => mockLoadWordStats(...a) }));
const mockLoadPhraseStats = vi.fn();
vi.mock('./phrase-coverage', async (importActual) => ({
  derivePhraseState: (await importActual<typeof import('./phrase-coverage')>()).derivePhraseState,
  loadPhraseStats: (...a: unknown[]) => mockLoadPhraseStats(...a),
}));

import {
  loadTopicCandidates,
  rankTopicCandidates,
  recordTopicReads,
  type TopicCandidate,
} from './topic-reading';

const candidate = (
  id: string,
  state: TopicCandidate['state'],
  timesRead: number,
): TopicCandidate => ({
  id, state, timesRead, displayForm: id, gloss: id, variants: [], avoid: [], exampleSentence: '',
});
const ids = (cs: readonly TopicCandidate[]) => cs.map((c) => c.id);
const fixed = () => 0.5;

beforeEach(() => {
  vi.clearAllMocks();
  insertedRows.length = 0;
  conflictConfigs.length = 0;
});

describe('rankTopicCandidates', () => {
  it('puts items never met nor practised first, then other weak spots, then strong ones', () => {
    const ranked = rankTopicCandidates(
      [
        candidate('strong', 'practiced-strong', 0),
        candidate('weak', 'practiced-weak', 0),
        candidate('met', 'untested', 1),
        candidate('new', 'untested', 0),
        candidate('new-no-drill', 'not-yet', 0),
      ],
      fixed,
    );
    expect(ids(ranked).slice(0, 2).sort()).toEqual(['new', 'new-no-drill']);
    expect(ids(ranked).slice(2)).toEqual(['weak', 'met', 'strong']);
  });

  it('prefers fewer readings over weakness, and weakness at equal readings', () => {
    const ranked = rankTopicCandidates(
      [
        candidate('weak-2', 'practiced-weak', 2),
        candidate('unpractised-1', 'untested', 1),
        candidate('weak-1', 'practiced-weak', 1),
      ],
      fixed,
    );
    expect(ids(ranked)).toEqual(['weak-1', 'unpractised-1', 'weak-2']);
  });

  it('orders strong items by fewest readings', () => {
    const ranked = rankTopicCandidates(
      [candidate('b', 'practiced-strong', 3), candidate('a', 'practiced-strong', 1)],
      fixed,
    );
    expect(ids(ranked)).toEqual(['a', 'b']);
  });

  it('shuffles only within ties, and leaves the input alone', () => {
    const input = [
      candidate('a', 'untested', 0),
      candidate('b', 'untested', 0),
      candidate('c', 'practiced-strong', 0),
    ];
    const up = [0.1, 0.9, 0.5];
    const down = [0.9, 0.1, 0.5];
    expect(ids(rankTopicCandidates(input, () => up.shift()!))).toEqual(['a', 'b', 'c']);
    expect(ids(rankTopicCandidates(input, () => down.shift()!))).toEqual(['b', 'a', 'c']);
    expect(ids(input)).toEqual(['a', 'b', 'c']);
  });
});

describe('loadTopicCandidates', () => {
  const row = {
    id: 't1', displayForm: 'la casa', lemma: 'casa', gloss: 'house', variants: [], avoid: [],
    exampleSentence: 'La casa es grande.', timesRead: null,
  };

  it('attaches word coverage and treats a missing reading row as never read', async () => {
    targetRows = [row];
    mockLoadWordStats.mockResolvedValue(new Map([['casa', { attempts: 1, bestScore: 0.4 }]]));
    const [c] = await loadTopicCandidates('u1', {
      key: 'es-a1-vocab-home', kind: 'vocab', language: 'ES',
    } as never);
    expect(c).toEqual({
      id: 't1', displayForm: 'la casa', gloss: 'house', variants: [], avoid: [],
      exampleSentence: 'La casa es grande.', timesRead: 0, state: 'practiced-weak',
    });
    expect(mockListedPhraseTargetFilter).not.toHaveBeenCalled();
  });

  it('uses phrase coverage and the listed-phrase filter for phrase topics', async () => {
    targetRows = [{ ...row, timesRead: 2 }];
    mockLoadPhraseStats.mockResolvedValue(
      new Map([['t1', { exercises: 1, attempts: 1, bestUsedScore: 0.9 }]]),
    );
    const [c] = await loadTopicCandidates('u1', {
      key: 'es-b1-phrases-x', kind: 'phrases', language: 'ES',
    } as never);
    expect(c).toMatchObject({ state: 'practiced-strong', timesRead: 2 });
    expect(mockListedPhraseTargetFilter).toHaveBeenCalled();
  });
});

describe('recordTopicReads', () => {
  it('upserts one reading per item', async () => {
    await recordTopicReads('u1', ['t1', 't2']);
    expect(insertedRows).toEqual([
      [
        { userId: 'u1', targetId: 't1', timesRead: 1 },
        { userId: 'u1', targetId: 't2', timesRead: 1 },
      ],
    ]);
    expect(conflictConfigs[0].target).toEqual(['user_id', 'target_id']);
    expect(Object.keys(conflictConfigs[0].set).sort()).toEqual(['lastReadAt', 'timesRead']);
  });

  it('writes nothing for an empty list', async () => {
    await recordTopicReads('u1', []);
    expect(mockInsert).not.toHaveBeenCalled();
  });
});
