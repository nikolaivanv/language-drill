import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFlaggedExercises, useResolveFlaggedExercise, useFlaggedTheory, useResolveFlaggedTheory, useFlaggedVocab, useResolveFlaggedVocab, useEditFlaggedVocab, useApproveAllFlaggedVocab } from './useFlaggedQueue';
import type { AuthenticatedFetch } from '../fetchClient';

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

function buildQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function buildWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children);
  };
}

describe('useFlaggedExercises', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = buildQueryClient();
  });

  it('fetches + parses the list with filters in the query string', async () => {
    const fetchFn = vi
      .fn<AuthenticatedFetch>()
      .mockResolvedValue(jsonResponse({ items: [], total: 0 }));

    const { result } = renderHook(
      () => useFlaggedExercises({ fetchFn, filters: { language: 'ES' } }),
      { wrapper: buildWrapper(queryClient) },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ items: [], total: 0 });
    expect(fetchFn.mock.calls[0]?.[0]).toBe('/admin/flagged/exercises?language=ES');
  });
});

describe('useResolveFlaggedExercise', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = buildQueryClient();
  });

  it('POSTs the action and returns the outcome', async () => {
    const fetchFn = vi
      .fn<AuthenticatedFetch>()
      .mockResolvedValue(jsonResponse({ outcome: 'approved' }));

    const { result } = renderHook(
      () => useResolveFlaggedExercise({ fetchFn }),
      { wrapper: buildWrapper(queryClient) },
    );

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.mutateAsync({ id: 'ex-1', action: 'approve' });
    });

    expect(outcome).toBe('approved');
    expect(fetchFn.mock.calls[0]?.[0]).toBe('/admin/flagged/exercises/ex-1/approve');
    expect(fetchFn.mock.calls[0]?.[1]?.method).toBe('POST');
  });
});

describe('useFlaggedTheory', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = buildQueryClient();
  });

  it('fetches + parses the list with filters in the query string', async () => {
    const fetchFn = vi
      .fn<AuthenticatedFetch>()
      .mockResolvedValue(jsonResponse({ items: [], total: 0 }));

    const { result } = renderHook(
      () => useFlaggedTheory({ fetchFn, filters: { language: 'DE' } }),
      { wrapper: buildWrapper(queryClient) },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ items: [], total: 0 });
    expect(fetchFn.mock.calls[0]?.[0]).toBe('/admin/flagged/theory?language=DE');
  });
});

describe('useResolveFlaggedTheory', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = buildQueryClient();
  });

  it('POSTs the action and returns the outcome', async () => {
    const fetchFn = vi
      .fn<AuthenticatedFetch>()
      .mockResolvedValue(jsonResponse({ outcome: 'rejected' }));

    const { result } = renderHook(
      () => useResolveFlaggedTheory({ fetchFn }),
      { wrapper: buildWrapper(queryClient) },
    );

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.mutateAsync({ id: 'th-1', action: 'reject' });
    });

    expect(outcome).toBe('rejected');
    expect(fetchFn.mock.calls[0]?.[0]).toBe('/admin/flagged/theory/th-1/reject');
    expect(fetchFn.mock.calls[0]?.[1]?.method).toBe('POST');
  });
});

describe('flagged vocab hooks', () => {
  const item = {
    id: 'v1', language: 'ES', level: 'B1', umbrellaKey: 'es-b1-phrases-x', lemma: 'hola',
    displayForm: 'hola', gloss: 'hi', exampleSentence: 'Hola.', pos: 'phrase',
    variants: ['buenas'], avoid: [], source: 'generated', createdAt: '2026-12-01T00:00:00.000Z',
  };

  it('useFlaggedVocab fetches with kind + filters and parses', async () => {
    const queryClient = buildQueryClient();
    const fetchFn = vi.fn<AuthenticatedFetch>().mockResolvedValue(jsonResponse({ items: [item], total: 1 }));
    const { result } = renderHook(
      () => useFlaggedVocab({ fetchFn, filters: { kind: 'phrase', language: 'ES' } }),
      { wrapper: buildWrapper(queryClient) },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.total).toBe(1);
    expect(fetchFn.mock.calls[0]?.[0]).toBe('/admin/flagged/vocab?kind=phrase&language=ES');
  });

  it('useResolveFlaggedVocab POSTs the action, invalidates list + phrases keys', async () => {
    const queryClient = buildQueryClient();
    const spy = vi.spyOn(queryClient, 'invalidateQueries');
    const fetchFn = vi.fn<AuthenticatedFetch>().mockResolvedValue(jsonResponse({ outcome: 'rejected' }));
    const { result } = renderHook(() => useResolveFlaggedVocab({ fetchFn }), { wrapper: buildWrapper(queryClient) });
    let outcome: unknown;
    await act(async () => { outcome = await result.current.mutateAsync({ id: 'v1', action: 'reject' }); });
    expect(outcome).toBe('rejected');
    expect(fetchFn).toHaveBeenCalledWith('/admin/flagged/vocab/v1/reject', { method: 'POST' });
    const keys = spy.mock.calls.map((c) => c[0]?.queryKey);
    expect(keys).toContainEqual(['admin', 'flagged', 'vocab']);
    expect(keys).toContainEqual(['phrases', 'topics']);
    expect(keys).toContainEqual(['phrases', 'topic']);
    expect(keys).toContainEqual(['vocab', 'topics']);
    expect(keys).toContainEqual(['vocab', 'topic']);
  });

  it('useEditFlaggedVocab PATCHes the edit (empty lists allowed) and returns outcome + item', async () => {
    const queryClient = buildQueryClient();
    const spy = vi.spyOn(queryClient, 'invalidateQueries');
    const fetchFn = vi.fn<AuthenticatedFetch>().mockResolvedValue(jsonResponse({ outcome: 'approved', item }));
    const { result } = renderHook(() => useEditFlaggedVocab({ fetchFn }), { wrapper: buildWrapper(queryClient) });
    let res: { outcome: string } | undefined;
    await act(async () => {
      res = await result.current.mutateAsync({ id: 'v1', edit: { variants: [], avoid: [], approve: true } });
    });
    expect(res?.outcome).toBe('approved');
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('/admin/flagged/vocab/v1');
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(init?.body as string)).toEqual({ variants: [], avoid: [], approve: true });
    const keys = spy.mock.calls.map((c) => c[0]?.queryKey);
    expect(keys).toContainEqual(['admin', 'flagged', 'vocab']);
    expect(keys).toContainEqual(['phrases', 'topics']);
  });

  it('useEditFlaggedVocab accepts an item-less already_resolved outcome', async () => {
    const queryClient = buildQueryClient();
    const fetchFn = vi.fn<AuthenticatedFetch>().mockResolvedValue(jsonResponse({ outcome: 'already_resolved' }));
    const { result } = renderHook(() => useEditFlaggedVocab({ fetchFn }), { wrapper: buildWrapper(queryClient) });
    await act(async () => {
      const r = await result.current.mutateAsync({ id: 'v1', edit: { gloss: 'x' } });
      expect(r.item).toBeUndefined();
    });
  });

  it('useApproveAllFlaggedVocab POSTs umbrella+kind and invalidates', async () => {
    const queryClient = buildQueryClient();
    const spy = vi.spyOn(queryClient, 'invalidateQueries');
    const fetchFn = vi.fn<AuthenticatedFetch>().mockResolvedValue(jsonResponse({ approved: 3 }));
    const { result } = renderHook(() => useApproveAllFlaggedVocab({ fetchFn }), { wrapper: buildWrapper(queryClient) });
    let n: unknown;
    await act(async () => { n = await result.current.mutateAsync({ umbrella: 'es-b1-phrases-x', kind: 'phrase' }); });
    expect(n).toBe(3);
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('/admin/flagged/vocab/approve-all');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({ umbrella: 'es-b1-phrases-x', kind: 'phrase' });
    const keys = spy.mock.calls.map((c) => c[0]?.queryKey);
    expect(keys).toContainEqual(['admin', 'flagged', 'vocab']);
    expect(keys).toContainEqual(['phrases', 'topic']);
  });
});
