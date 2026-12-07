import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Language } from '@language-drill/shared';
import {
  SessionViewSchema,
  DebriefSchema,
  ScenarioListSchema,
  type SessionView,
  type ConversationAudioResponse,
} from '../schemas/conversation';
import {
  useConversationScenarios,
  useConversationSession,
  useStartConversation,
  useSendTurn,
  useConversationHints,
  useEndConversation,
  useConversationAudio,
  conversationErrorCode,
} from './useConversation';
import type { AuthenticatedFetch } from '../fetchClient';

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status < 400, status, json: async () => body } as unknown as Response;
}

function errorFetch(status: number, code: string): AuthenticatedFetch {
  return vi.fn(async () => {
    throw Object.assign(new Error('boom'), { status, body: { error: 'boom', code } });
  }) as unknown as AuthenticatedFetch;
}

function calls(fn: AuthenticatedFetch): Array<[string, RequestInit]> {
  return (fn as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls;
}

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return { queryClient, wrapper };
}

const SID = '11111111-1111-1111-1111-111111111111';

const DEBRIEF = {
  goals: [{ id: 'g1', descriptionEn: 'Order a coffee', done: true }],
  learnerTurns: 2,
  hintsUsed: 1,
  issues: [
    {
      kind: 'slip',
      turnIdxs: [1],
      learnerText: 'yo quiero un café',
      better: 'quisiera un café',
      explanationEn: 'More polite.',
      grammarPointKey: null,
    },
  ],
  naturalTip: { turnIdx: 1, learnerText: 'a', better: 'b' },
  lookedUpWords: [{ term: 'café', glossEn: 'coffee' }],
};

const SESSION: SessionView = {
  id: SID,
  status: 'active',
  scenario: {
    key: 'cafe',
    title: 'At the cafe',
    settingEn: 'A cafe',
    learnerRoleEn: 'customer',
    cefr: 'A2',
    interlocutorName: 'Marta',
    interlocutorRoleEn: 'waitress',
    goals: [
      { id: 'g1', descriptionEn: 'Order a coffee' },
      { id: 'g2', descriptionEn: 'Ask the price' },
    ],
    warmupVocab: [{ term: 'café', glossEn: 'coffee' }],
  },
  learnerFactsEn: ['You are thirsty'],
  goalsState: {
    g1: { done: false, turnIdx: null },
    g2: { done: false, turnIdx: null },
  },
  turns: [{ idx: 0, role: 'interlocutor', text: 'Hola' }],
  learnerTurnsLeft: 12,
  debrief: null,
} as SessionView;

describe('schemas', () => {
  it('SessionViewSchema parses a full fixture', () => {
    expect(SessionViewSchema.parse(SESSION)).toEqual(SESSION);
    expect(SessionViewSchema.parse({ ...SESSION, debrief: DEBRIEF }).debrief).toEqual(DEBRIEF);
  });

  it('DebriefSchema rejects an unknown issue kind', () => {
    const bad = { ...DEBRIEF, issues: [{ ...DEBRIEF.issues[0], kind: 'nope' }] };
    expect(DebriefSchema.safeParse(bad).success).toBe(false);
  });

  it('ScenarioListSchema parses lastResult null and set', () => {
    const r = ScenarioListSchema.parse({
      scenarios: [
        { key: 'a', title: 'A', settingEn: 's', cefr: 'A2', goalCount: 3, lastResult: null },
        {
          key: 'b', title: 'B', settingEn: 's', cefr: 'B1', goalCount: 3,
          lastResult: { goalsDone: 2, goalCount: 3, endedAt: '2026-12-07T00:00:00.000Z' },
        },
      ],
    });
    expect(r.scenarios).toHaveLength(2);
  });
});

describe('useConversationScenarios', () => {
  it('fetches with the language and uses the documented key', async () => {
    const { queryClient, wrapper } = setup();
    const fetchFn = vi.fn(async () => jsonResponse({ scenarios: [] })) as unknown as AuthenticatedFetch;
    const { result } = renderHook(
      () => useConversationScenarios({ fetchFn, language: Language.ES }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchFn).toHaveBeenCalledWith('/conversations/scenarios?language=ES');
    expect(queryClient.getQueryData(['conversation', 'scenarios', 'ES'])).toEqual({ scenarios: [] });
  });
});

describe('useConversationSession', () => {
  it('fetches the session under its key and is disabled with a null id', async () => {
    const { queryClient, wrapper } = setup();
    const fetchFn = vi.fn(async () => jsonResponse(SESSION)) as unknown as AuthenticatedFetch;
    const { result } = renderHook(
      () => useConversationSession({ fetchFn, sessionId: SID }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchFn).toHaveBeenCalledWith(`/conversations/${SID}`);
    expect(queryClient.getQueryData(['conversation', 'session', SID])).toEqual(SESSION);

    const idle = vi.fn() as unknown as AuthenticatedFetch;
    renderHook(() => useConversationSession({ fetchFn: idle, sessionId: null }), { wrapper });
    expect(idle).not.toHaveBeenCalled();
  });
});

describe('useStartConversation', () => {
  it('posts the scenario key, seeds the session cache and invalidates scenarios', async () => {
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(['conversation', 'scenarios', 'ES'], { scenarios: [] });
    const fetchFn = vi.fn(async () => jsonResponse(SESSION, 201)) as unknown as AuthenticatedFetch;
    const { result } = renderHook(() => useStartConversation({ fetchFn }), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ scenarioKey: 'cafe' });
    });
    const [path, init] = calls(fetchFn)[0];
    expect(path).toBe('/conversations');
    expect(JSON.parse(String(init.body))).toEqual({ scenarioKey: 'cafe' });
    expect(queryClient.getQueryData(['conversation', 'session', SID])).toEqual(SESSION);
    expect(queryClient.getQueryState(['conversation', 'scenarios', 'ES'])?.isInvalidated).toBe(true);
  });
});

describe('useSendTurn', () => {
  const TURN_RESPONSE = {
    turns: [
      { idx: 1, role: 'learner', text: 'Un café, por favor' },
      { idx: 2, role: 'interlocutor', text: 'Claro' },
    ],
    goalsState: { g1: { done: true, turnIdx: 1 }, g2: { done: false, turnIdx: null } },
    shouldEnd: false,
    learnerTurnsLeft: 11,
  };

  it('useSendTurn appends turns to the cached session', async () => {
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(['conversation', 'session', SID], SESSION);
    const fetchFn = vi.fn(async () => jsonResponse(TURN_RESPONSE)) as unknown as AuthenticatedFetch;
    const { result } = renderHook(() => useSendTurn({ fetchFn, sessionId: SID }), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ text: 'Un café, por favor' });
    });
    const cached = queryClient.getQueryData<SessionView>(['conversation', 'session', SID])!;
    expect(cached.turns.map((t) => t.idx)).toEqual([0, 1, 2]);
    expect(cached.goalsState.g1).toEqual({ done: true, turnIdx: 1 });
    expect(cached.learnerTurnsLeft).toBe(11);
  });

  it('always sends expectedIdx computed from the cached turn count', async () => {
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(['conversation', 'session', SID], SESSION);
    const fetchFn = vi.fn(async () => jsonResponse(TURN_RESPONSE)) as unknown as AuthenticatedFetch;
    const { result } = renderHook(() => useSendTurn({ fetchFn, sessionId: SID }), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ text: 'hi', hint: { level: 2, intentIndex: 0 } });
    });
    const [path, init] = calls(fetchFn)[0];
    expect(path).toBe(`/conversations/${SID}/turns`);
    expect(JSON.parse(String(init.body))).toEqual({
      text: 'hi',
      hint: { level: 2, intentIndex: 0 },
      expectedIdx: 1,
    });
  });

  it('surfaces the server code and leaves the cache unchanged on failure', async () => {
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(['conversation', 'session', SID], SESSION);
    const { result } = renderHook(
      () => useSendTurn({ fetchFn: errorFetch(409, 'TURN_CONFLICT'), sessionId: SID }),
      { wrapper },
    );
    await act(async () => {
      await result.current.mutateAsync({ text: 'x' }).catch(() => undefined);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(conversationErrorCode(result.current.error)).toBe('TURN_CONFLICT');
    expect(queryClient.getQueryData(['conversation', 'session', SID])).toEqual(SESSION);
  });
});

describe('useConversationHints', () => {
  it('posts and parses the ladder', async () => {
    const { wrapper } = setup();
    const body = {
      turnIdx: 1,
      intents: [{ en: 'order', vocab: [{ term: 'café', glossEn: 'coffee' }], frame: 'Quisiera ___', model: 'Quisiera un café' }],
    };
    const fetchFn = vi.fn(async () => jsonResponse(body)) as unknown as AuthenticatedFetch;
    const { result } = renderHook(() => useConversationHints({ fetchFn, sessionId: SID }), { wrapper });
    let out: unknown;
    await act(async () => {
      out = await result.current.mutateAsync();
    });
    expect(out).toEqual(body);
    expect(calls(fetchFn)[0][0]).toBe(`/conversations/${SID}/hints`);
  });
});

describe('useEndConversation', () => {
  it('useEndConversation writes the debrief into the session cache', async () => {
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(['conversation', 'session', SID], SESSION);
    queryClient.setQueryData(['conversation', 'scenarios', 'ES'], { scenarios: [] });
    const fetchFn = vi.fn(async () =>
      jsonResponse({ debrief: DEBRIEF, status: 'completed' }),
    ) as unknown as AuthenticatedFetch;
    const { result } = renderHook(() => useEndConversation({ fetchFn, sessionId: SID }), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    const cached = queryClient.getQueryData<SessionView>(['conversation', 'session', SID])!;
    expect(cached.status).toBe('completed');
    expect(cached.debrief).toEqual(DEBRIEF);
    expect(queryClient.getQueryState(['conversation', 'scenarios', 'ES'])?.isInvalidated).toBe(true);
  });

  it('accepts a null debrief (abandoned) and keeps the cache unchanged on 502', async () => {
    const a = setup();
    a.queryClient.setQueryData(['conversation', 'session', SID], SESSION);
    const ok = vi.fn(async () => jsonResponse({ debrief: null, status: 'abandoned' })) as unknown as AuthenticatedFetch;
    const r1 = renderHook(() => useEndConversation({ fetchFn: ok, sessionId: SID }), { wrapper: a.wrapper });
    await act(async () => { await r1.result.current.mutateAsync(); });
    expect(a.queryClient.getQueryData<SessionView>(['conversation', 'session', SID])!.status).toBe('abandoned');

    const b = setup();
    b.queryClient.setQueryData(['conversation', 'session', SID], SESSION);
    const r2 = renderHook(
      () => useEndConversation({ fetchFn: errorFetch(502, 'AI_UNAVAILABLE'), sessionId: SID }),
      { wrapper: b.wrapper },
    );
    await act(async () => { await r2.result.current.mutateAsync().catch(() => undefined); });
    await waitFor(() => expect(r2.result.current.isError).toBe(true));
    expect(conversationErrorCode(r2.result.current.error)).toBe('AI_UNAVAILABLE');
    expect(b.queryClient.getQueryData(['conversation', 'session', SID])).toEqual(SESSION);
  });
});

describe('useConversationAudio', () => {
  it('posts the ref and parses the phrase audio response', async () => {
    const { wrapper } = setup();
    const fetchFn = vi.fn(async () =>
      jsonResponse({ audioUrl: 'https://cdn.example.com/a.mp3', durationSec: 2 }),
    ) as unknown as AuthenticatedFetch;
    const { result } = renderHook(() => useConversationAudio({ fetchFn, sessionId: SID }), { wrapper });
    let out: ConversationAudioResponse | undefined;
    await act(async () => {
      out = await result.current.mutateAsync({ ref: 'turn:0' });
    });
    expect(out?.durationSec).toBe(2);
    const [path, init] = calls(fetchFn)[0];
    expect(path).toBe(`/conversations/${SID}/audio`);
    expect(JSON.parse(String(init.body))).toEqual({ ref: 'turn:0' });
  });
});
