import { describe, expect, it, vi } from 'vitest';
import type { GrammarPoint } from '@language-drill/shared';
import { runOnePhraseUmbrella } from './run-one-phrase-umbrella';

const umbrella = {
  key: 'es-b1-phrases-restaurant-cafe',
  kind: 'phrases',
  name: 'Restaurant and café',
  description: 'Ordering and paying.',
  cefrLevel: 'B1',
  language: 'ES',
} as unknown as GrammarPoint;

const cand = (phrase: string, extra: Record<string, unknown> = {}) => ({
  phrase,
  displayForm: phrase,
  gloss: 'the bill',
  variants: ['v1'],
  avoid: ['a1'],
  exampleSentence: `Ejemplo con ${phrase}.`,
  ...extra,
});

function toolUse(name: string, input: unknown) {
  return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name, input }] };
}

function mockClient(phrases: unknown[], verdicts: { index: number; keep: boolean; reason: string; variants?: string[]; avoid?: string[] }[]) {
  const create = vi
    .fn()
    .mockResolvedValueOnce(toolUse('submit_phrases', { phrases }))
    .mockResolvedValueOnce(toolUse('submit_phrase_verdicts', {
      verdicts: verdicts.map((v) => ({ variants: ['v1'], avoid: ['a1'], ...v })),
    }));
  return { messages: { create } };
}

const run = (client: ReturnType<typeof mockClient>, avoidPhrases: string[] = []) =>
  runOnePhraseUmbrella({
    db: {} as never,
    client: client as never,
    umbrella,
    count: 25,
    avoidPhrases,
  });

describe('runOnePhraseUmbrella', () => {
  it('builds flagged phrase rows', async () => {
    const client = mockClient(
      [cand('  Pedir la Cuenta ')],
      [{ index: 0, keep: true, reason: 'ok' }],
    );
    const out = await run(client);
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0]).toMatchObject({
      language: 'ES',
      umbrellaKey: 'es-b1-phrases-restaurant-cafe',
      cefrLevel: 'B1',
      lemma: 'pedir la cuenta',
      pos: 'phrase',
      status: 'flagged',
      source: 'llm',
      freqRank: null,
      tier: 'core',
      variants: ['v1'],
      avoid: ['a1'],
    });
    expect(out.rawCount).toBe(1);
    expect(out.keptCount).toBe(1);
  });

  it('drops avoid-list and duplicate candidates before validation', async () => {
    const client = mockClient(
      [cand('Pedir la cuenta'), cand('reservar mesa'), cand('RESERVAR MESA')],
      [{ index: 0, keep: true, reason: 'ok' }],
    );
    const out = await run(client, ['pedir la cuenta']);
    expect(out.rows.map((r) => r.lemma)).toEqual(['reservar mesa']);
    expect(out.rawCount).toBe(3);
    const validateUser = client.messages.create.mock.calls[1][0].messages[0].content as string;
    expect(validateUser).not.toContain('pedir la cuenta');
  });

  it('applies pruned lists and ignores entries not in the original', async () => {
    const client = mockClient(
      [cand('uno', { variants: ['v1', 'v2'], avoid: ['a1', 'a2'] })],
      [{ index: 0, keep: true, reason: 'ok', variants: ['v2', 'invented'], avoid: [] }],
    );
    const out = await run(client);
    expect(out.rows[0].variants).toEqual(['v2']);
    expect(out.rows[0].avoid).toEqual([]);
  });

  it('reports token usage per call', async () => {
    const client = mockClient([cand('uno')], [{ index: 0, keep: true, reason: 'ok' }]);
    client.messages.create.mock.results; // eslint-disable-line @typescript-eslint/no-unused-expressions
    const seen: string[] = [];
    await runOnePhraseUmbrella({
      db: {} as never,
      client: {
        messages: {
          create: vi.fn().mockImplementation(async (...a: unknown[]) => ({
            ...(await client.messages.create(...(a as []))),
            usage: { input_tokens: 5, output_tokens: 7 },
          })),
        },
      } as never,
      umbrella,
      count: 1,
      avoidPhrases: [],
      onUsage: (u) => seen.push(`${u.label}:${u.inputTokens}/${u.outputTokens}`),
    });
    expect(seen).toEqual(['Phrase generator:5/7', 'Phrase validator:5/7']);
  });

  it('drops validator rejections and reports them', async () => {
    const client = mockClient(
      [cand('uno'), cand('dos')],
      [
        { index: 0, keep: true, reason: 'ok' },
        { index: 1, keep: false, reason: 'calque' },
      ],
    );
    const out = await run(client);
    expect(out.rows.map((r) => r.lemma)).toEqual(['uno']);
    expect(out.droppedByValidator).toEqual([{ phrase: 'dos', reason: 'calque' }]);
  });

  it('drops candidates with empty gloss or example', async () => {
    const client = mockClient(
      [cand('uno', { gloss: ' ' }), cand('dos', { exampleSentence: '' }), cand('tres')],
      [{ index: 0, keep: true, reason: 'ok' }],
    );
    const out = await run(client);
    expect(out.rows.map((r) => r.lemma)).toEqual(['tres']);
  });

  it('throws on a reply without a tool call', async () => {
    const create = vi.fn().mockResolvedValue({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'hi' }] });
    await expect(run({ messages: { create } } as never)).rejects.toThrow(/tool use/);
  });
});
