import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { Language } from '@language-drill/shared';
import {
  ConversationAudioResponseSchema,
  EndResponseSchema,
  HintsResponseSchema,
  ScenarioListSchema,
  SessionViewSchema,
  TurnResponseSchema,
  type ConversationAudioResponse,
  type EndResponse,
  type HintsResponse,
  type ScenarioList,
  type SendTurnInput,
  type SessionView,
  type TurnResponse,
} from '../schemas/conversation';
import type { AuthenticatedFetch } from '../fetchClient';

const SCENARIOS_ROOT = ['conversation', 'scenarios'] as const;
const scenariosKey = (language: Language) => [...SCENARIOS_ROOT, language] as const;
const sessionKey = (id: string | null) => ['conversation', 'session', id] as const;

/**
 * The server's machine-readable error `code` (RATE_LIMIT_EXCEEDED,
 * TURN_CONFLICT, SESSION_CLOSED, TURN_LIMIT, AI_UNAVAILABLE, GLOBAL_CAPACITY,
 * ...). `fetchClient` attaches the parsed JSON error body as `error.body`.
 */
export function conversationErrorCode(error: unknown): string | null {
  const body = (error as { body?: unknown } | null | undefined)?.body;
  if (body && typeof body === 'object' && 'code' in body) {
    const code = (body as { code: unknown }).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

export function useConversationScenarios({
  fetchFn,
  language,
  enabled = true,
}: {
  fetchFn: AuthenticatedFetch;
  language: Language;
  enabled?: boolean;
}): UseQueryResult<ScenarioList, Error> {
  return useQuery<ScenarioList, Error>({
    queryKey: scenariosKey(language),
    queryFn: async () => {
      const response = await fetchFn(
        `/conversations/scenarios?language=${encodeURIComponent(language)}`,
      );
      return ScenarioListSchema.parse(await response.json());
    },
    enabled,
    staleTime: 60 * 1000,
  });
}

export function useConversationSession({
  fetchFn,
  sessionId,
  enabled = true,
}: {
  fetchFn: AuthenticatedFetch;
  sessionId: string | null;
  enabled?: boolean;
}): UseQueryResult<SessionView, Error> {
  return useQuery<SessionView, Error>({
    queryKey: sessionKey(sessionId),
    queryFn: async () => {
      const response = await fetchFn(`/conversations/${sessionId}`);
      return SessionViewSchema.parse(await response.json());
    },
    enabled: enabled && sessionId !== null,
    // Mutations write through this key; a refetch would only race them.
    staleTime: Infinity,
  });
}

export function useStartConversation({
  fetchFn,
}: {
  fetchFn: AuthenticatedFetch;
}): UseMutationResult<SessionView, Error, { scenarioKey: string }> {
  const queryClient = useQueryClient();
  return useMutation<SessionView, Error, { scenarioKey: string }>({
    mutationFn: async ({ scenarioKey }) => {
      const response = await fetchFn('/conversations', {
        method: 'POST',
        body: JSON.stringify({ scenarioKey }),
      });
      return SessionViewSchema.parse(await response.json());
    },
    onSuccess: (session) => {
      queryClient.setQueryData(sessionKey(session.id), session);
      void queryClient.invalidateQueries({ queryKey: SCENARIOS_ROOT });
    },
  });
}

export function useSendTurn({
  fetchFn,
  sessionId,
}: {
  fetchFn: AuthenticatedFetch;
  sessionId: string;
}): UseMutationResult<TurnResponse, Error, SendTurnInput> {
  const queryClient = useQueryClient();
  return useMutation<TurnResponse, Error, SendTurnInput>({
    mutationFn: async ({ text, hint }) => {
      // The learner turn idx we expect to write = turns already in the cache.
      // A mismatch server-side is a 409 TURN_CONFLICT (double-send / stale tab).
      const cached = queryClient.getQueryData<SessionView>(sessionKey(sessionId));
      const expectedIdx = cached?.turns.length;
      const response = await fetchFn(`/conversations/${sessionId}/turns`, {
        method: 'POST',
        body: JSON.stringify({
          text,
          ...(hint ? { hint } : {}),
          ...(expectedIdx !== undefined ? { expectedIdx } : {}),
        }),
      });
      return TurnResponseSchema.parse(await response.json());
    },
    onSuccess: (res) => {
      queryClient.setQueryData<SessionView>(sessionKey(sessionId), (prev) =>
        prev
          ? {
              ...prev,
              turns: [...prev.turns, ...res.turns],
              goalsState: res.goalsState,
              learnerTurnsLeft: res.learnerTurnsLeft,
            }
          : prev,
      );
    },
  });
}

export function useConversationHints({
  fetchFn,
  sessionId,
}: {
  fetchFn: AuthenticatedFetch;
  sessionId: string;
}): UseMutationResult<HintsResponse, Error, void> {
  return useMutation<HintsResponse, Error, void>({
    mutationFn: async () => {
      const response = await fetchFn(`/conversations/${sessionId}/hints`, { method: 'POST' });
      return HintsResponseSchema.parse(await response.json());
    },
  });
}

export function useEndConversation({
  fetchFn,
  sessionId,
}: {
  fetchFn: AuthenticatedFetch;
  sessionId: string;
}): UseMutationResult<EndResponse, Error, void> {
  const queryClient = useQueryClient();
  return useMutation<EndResponse, Error, void>({
    mutationFn: async () => {
      const response = await fetchFn(`/conversations/${sessionId}/end`, { method: 'POST' });
      return EndResponseSchema.parse(await response.json());
    },
    // onSuccess only: on a 502 the session stays active server-side and the
    // cache is untouched, so the UI can offer a retry.
    onSuccess: ({ debrief, status }) => {
      queryClient.setQueryData<SessionView>(sessionKey(sessionId), (prev) =>
        prev ? { ...prev, debrief, status } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: SCENARIOS_ROOT });
    },
  });
}

export function useConversationAudio({
  fetchFn,
  sessionId,
}: {
  fetchFn: AuthenticatedFetch;
  sessionId: string;
}): UseMutationResult<ConversationAudioResponse, Error, { ref: string }> {
  return useMutation<ConversationAudioResponse, Error, { ref: string }>({
    mutationFn: async ({ ref }) => {
      const response = await fetchFn(`/conversations/${sessionId}/audio`, {
        method: 'POST',
        body: JSON.stringify({ ref }),
      });
      return ConversationAudioResponseSchema.parse(await response.json());
    },
  });
}
