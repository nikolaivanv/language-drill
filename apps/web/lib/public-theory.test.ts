import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// vi.mock(...) is hoisted above every other statement in this file, including
// `const` declarations — a plain `const notFound = vi.fn(...)` referenced
// directly in the factory below throws "Cannot access 'notFound' before
// initialization". `vi.hoisted` runs before that hoisted vi.mock, so the
// factory can see an already-initialized mock.
const { notFound } = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));
vi.mock('next/navigation', () => ({ notFound }));

import {
  fetchPublicTopicList,
  fetchPublicTopic,
  countTopicWords,
  clampToSnippet,
  topicMetaDescription,
  TOPIC_REVALIDATE_SECONDS,
  LIST_REVALIDATE_SECONDS,
  LIST_CACHE_VERSION,
} from './public-theory';
import { THEORY_TAXONOMY_FINGERPRINT } from '@language-drill/shared';

// The list URL carries the taxonomy fingerprint as a Data Cache key (that
// cache outlives deployments, and the list is where categories come from).
const LIST_URL = `https://api.test/public/theory/ES?v=${LIST_CACHE_VERSION}&taxonomy=${THEORY_TAXONOMY_FINGERPRINT}`;

const TOPIC = {
  id: 'es-a2-ser-vs-estar',
  title: 'Ser vs estar',
  subtitle: 'Two verbs.',
  cefr: 'A2',
  sections: [
    { id: 'short', title: 'Short', body: [{ kind: 'paragraph', text: [{ kind: 'text', text: 'Ser is essence.' }] }] },
  ],
  related: { buildsOn: [], leadsTo: [], siblings: [] },
  hasConjugationDrill: true,
  quickCheck: [],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.test');
  vi.stubGlobal('fetch', vi.fn());
  // `notFound` is created via vi.hoisted, outside vi.restoreAllMocks' reach
  // (that only restores spies). Without this, a prior test's call to
  // notFound() leaks into a later "not called" assertion.
  notFound.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('fetchPublicTopic', () => {
  it('returns a rendered topic and its envelope', async () => {
    vi.mocked(fetch).mockImplementation(async () => jsonResponse(TOPIC));
    const { topic, envelope } = await fetchPublicTopic('ES', 'a2-ser-vs-estar');
    expect(topic.title).toBe('Ser vs estar');
    expect(topic.sections[0].id).toBe('short');
    expect(envelope.hasConjugationDrill).toBe(true);
  });

  it('calls notFound() on a 404', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ code: 'TOPIC_NOT_FOUND' }, 404));
    await expect(fetchPublicTopic('ES', 'a2-nope')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalled();
  });

  it('calls notFound() on a 400 (a bad-shape slug), not a 500', async () => {
    // The API returns 400 VALIDATION_ERROR for a topicId outside
    // /^[a-z0-9-]+$/ — a mistyped, capitalised or scanner-generated path.
    // That must read as "not found", the same as a real 404, never a 500.
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ code: 'VALIDATION_ERROR' }, 400));
    await expect(fetchPublicTopic('ES', 'A2-Ser-Vs-Estar')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalled();
  });

  it('THROWS on a 500 instead of 404ing', async () => {
    // A transient outage must not teach Google that 312 URLs are gone.
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ code: 'INTERNAL_ERROR' }, 500));
    await expect(fetchPublicTopic('ES', 'a2-ser-vs-estar')).rejects.toThrow(/500/);
    expect(notFound).not.toHaveBeenCalled();
  });

  it('throws on a network failure', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('ECONNRESET'));
    await expect(fetchPublicTopic('ES', 'a2-ser-vs-estar')).rejects.toThrow();
    expect(notFound).not.toHaveBeenCalled();
  });

  it('throws when the envelope fails validation', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ ...TOPIC, hasConjugationDrill: 'yes' }));
    await expect(fetchPublicTopic('ES', 'a2-ser-vs-estar')).rejects.toThrow();
  });

  it('requests the topic with a week of ISR and the list with a day', async () => {
    vi.mocked(fetch).mockImplementation(async () => jsonResponse(TOPIC));
    await fetchPublicTopic('ES', 'a2-ser-vs-estar');
    const calls = vi.mocked(fetch).mock.calls;
    const topicCall = calls.find(([url]) => url === 'https://api.test/public/theory/ES/a2-ser-vs-estar');
    const listCall = calls.find(([url]) => url === LIST_URL);
    expect(topicCall?.[1]).toMatchObject({ next: { revalidate: TOPIC_REVALIDATE_SECONDS } });
    expect(listCall?.[1]).toMatchObject({ next: { revalidate: LIST_REVALIDATE_SECONDS } });
    expect(listCall).toBeDefined();
    // Every miss wakes the production database; an hour kept it awake 74% of
    // the time. Guard against a quiet regression back toward that.
    expect(TOPIC_REVALIDATE_SECONDS).toBeGreaterThanOrEqual(7 * 24 * 3600);
    expect(LIST_REVALIDATE_SECONDS).toBeGreaterThanOrEqual(24 * 3600);
  });

  describe('slug gate against the cached hub list', () => {
    const LIST = {
      topics: [
        { id: 'a2-ser-vs-estar', title: 'Ser vs estar', cefr: 'A2', subtitle: 'Two verbs.', category: 'pairs', order: 7, hasConjugationDrill: true },
      ],
    };
    function routeFetch(listResponse: () => Response | Promise<Response>) {
      vi.mocked(fetch).mockImplementation(async (input) =>
        String(input) === LIST_URL ? listResponse() : jsonResponse(TOPIC),
      );
    }
    const topicFetched = () =>
      vi.mocked(fetch).mock.calls.some(([url]) => String(url).startsWith('https://api.test/public/theory/ES/'));

    it('404s an unlisted slug without fetching the topic', async () => {
      // `/spanish/grammar/null` from crawlers: a 404 render is never cached,
      // so each one used to reach the database.
      routeFetch(() => jsonResponse(LIST));
      await expect(fetchPublicTopic('ES', 'null')).rejects.toThrow('NEXT_NOT_FOUND');
      expect(topicFetched()).toBe(false);
    });

    it('fetches a listed slug', async () => {
      routeFetch(() => jsonResponse(LIST));
      const { topic } = await fetchPublicTopic('ES', 'a2-ser-vs-estar');
      expect(topic.title).toBe('Ser vs estar');
      expect(topicFetched()).toBe(true);
    });

    it('falls through to the topic fetch when the list is unavailable', async () => {
      // A list outage must not 404 every live topic page.
      routeFetch(() => jsonResponse({ code: 'INTERNAL_ERROR' }, 500));
      const { topic } = await fetchPublicTopic('ES', 'a2-ser-vs-estar');
      expect(topic.title).toBe('Ser vs estar');
      expect(notFound).not.toHaveBeenCalled();
    });
  });

  it('throws when no API base URL is configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', '');
    await expect(fetchPublicTopic('ES', 'a2-ser-vs-estar')).rejects.toThrow(/NEXT_PUBLIC_API_URL/);
  });
});

describe('fetchPublicTopicList', () => {
  it('returns the topics array', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({
        topics: [
          { id: 'a2-ser-vs-estar', title: 'Ser vs estar', cefr: 'A2', subtitle: 'Two verbs.', category: 'pairs', order: 7, hasConjugationDrill: true },
        ],
      }),
    );
    const topics = await fetchPublicTopicList('ES');
    expect(topics).toHaveLength(1);
  });

  it('throws on a 500 so the hub does not render as empty', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ code: 'INTERNAL_ERROR' }, 500));
    await expect(fetchPublicTopicList('ES')).rejects.toThrow(/500/);
  });

  it('throws (not notFound()) on a 400 — lang comes from the route folder, not user input', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ code: 'VALIDATION_ERROR' }, 400));
    await expect(fetchPublicTopicList('ES')).rejects.toThrow(/400/);
    expect(notFound).not.toHaveBeenCalled();
  });
});

describe('countTopicWords', () => {
  const json = {
    id: 'es-a2-x', title: 'Ser vs estar', subtitle: 'Two verbs here',
    cefr: 'A2',
    sections: [
      {
        id: 'short', title: 'The short version',
        body: [{ kind: 'paragraph', text: [{ kind: 'text', text: 'one two three' }] }],
      },
    ],
  } as unknown as Parameters<typeof countTopicWords>[0];

  it('counts title, subtitle, section titles and paragraph text', () => {
    // 3 (title) + 3 (subtitle) + 3 (section title) + 3 (paragraph) = 12
    expect(countTopicWords(json)).toBe(12);
  });

  it('counts nested inline nodes', () => {
    const nested = {
      ...json,
      sections: [
        {
          id: 's', title: 'T',
          body: [
            {
              kind: 'paragraph',
              text: [
                { kind: 'text', text: 'plain' },
                { kind: 'strong', children: [{ kind: 'text', text: 'bold words here' }] },
              ],
            },
          ],
        },
      ],
    } as unknown as Parameters<typeof countTopicWords>[0];
    // 3 + 3 + 1 (title "T") + 1 + 3 = 11
    expect(countTopicWords(nested)).toBe(11);
  });

  it('counts a conjugation table by cells, not by prose', () => {
    const table = {
      ...json,
      sections: [
        {
          id: 's', title: 'T',
          body: [{ kind: 'conjugation-table', head: ['', 'Preterite'], rows: [['yo', 'hablé']] }],
        },
      ],
    } as unknown as Parameters<typeof countTopicWords>[0];
    // 3 + 3 + 1 + (2 head + 2 cells) = 11
    expect(countTopicWords(table)).toBe(11);
  });
});

describe('fetchPublicTopic reading time', () => {
  it('never reports less than a minute', async () => {
    vi.mocked(fetch).mockImplementation(async () => jsonResponse(TOPIC));
    const { readingMinutes } = await fetchPublicTopic('ES', 'a2-ser-vs-estar');
    expect(readingMinutes).toBe(1);
  });
});

describe('topicMetaDescription', () => {
  type TopicJson = Parameters<typeof topicMetaDescription>[0];
  const lead = (text: string) => ({ kind: 'paragraph', text: [{ kind: 'text', text }] });
  const topic = (subtitle: string, body: unknown[]) =>
    ({ ...TOPIC, subtitle, sections: [{ id: 'what-is-it', title: 'what is it?', body }] }) as unknown as TopicJson;

  it('uses a sentence-length subtitle as is', () => {
    const subtitle = 'How placing an adjective before or after the noun changes what it means, with the common adjectives that shift.';
    expect(topicMetaDescription(topic(subtitle, [lead('Ignored.')]))).toBe(subtitle);
  });

  it('replaces a tagline subtitle with the opening paragraph, flattening inline marks', () => {
    const body = [
      { kind: 'example', target: [{ kind: 'text', text: 'un buen día' }], en: 'a good day' },
      {
        kind: 'paragraph',
        text: [
          { kind: 'text', text: 'A few adjectives drop their ending ' },
          { kind: 'strong', children: [{ kind: 'hilite', children: [{ kind: 'text', text: 'before a noun' }] }] },
          { kind: 'text', text: '.' },
        ],
      },
    ];
    expect(topicMetaDescription(topic('buen, gran, algún…', body))).toBe(
      'A few adjectives drop their ending before a noun.',
    );
  });

  it('falls back to the subtitle when the article has no paragraph', () => {
    expect(topicMetaDescription(topic('as / in the capacity of', []))).toBe('as / in the capacity of');
  });
});

describe('clampToSnippet', () => {
  it('keeps whole sentences within the limit', () => {
    const text = `${'a'.repeat(80)}. ${'b'.repeat(60)}. ${'c'.repeat(40)}.`;
    expect(clampToSnippet(text)).toBe(`${'a'.repeat(80)}. ${'b'.repeat(60)}.`);
  });

  it('cuts mid-sentence when whole sentences would leave the snippet mostly empty', () => {
    const out = clampToSnippet(`Turkish has no prepositions. ${'Instead, relational nouns '.repeat(10)}`);
    expect(out.startsWith('Turkish has no prepositions. Instead,')).toBe(true);
    expect(out.length).toBeGreaterThan(140);
    expect(out.endsWith('…')).toBe(true);
  });

  it('cuts one over-long sentence at a word boundary with an ellipsis', () => {
    const out = clampToSnippet(`${'word '.repeat(40)}end.`);
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out).toMatch(/word…$/);
  });
});
