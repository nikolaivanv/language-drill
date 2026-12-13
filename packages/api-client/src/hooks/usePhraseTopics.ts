import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AuthenticatedFetch } from '../fetchClient';
import {
  PhraseTopicsResponseSchema,
  type PhraseTopicsResponse,
} from '../schemas/phrases';

const STALE_TIME_MS = 5 * 60 * 1000;

export type UsePhraseTopicsParams = {
  language: string;
  fetchFn?: AuthenticatedFetch;
  /** Set false to hold the request back until the list is needed. */
  enabled?: boolean;
};

export function usePhraseTopics({
  language,
  fetchFn,
  enabled = true,
}: UsePhraseTopicsParams): UseQueryResult<PhraseTopicsResponse, Error> {
  return useQuery({
    queryKey: ['phrases', 'topics', language],
    queryFn: async () => {
      const response = await fetchFn!(`/phrases/topics?language=${encodeURIComponent(language)}`);
      const json: unknown = await response.json();
      return PhraseTopicsResponseSchema.parse(json);
    },
    enabled: enabled && fetchFn !== undefined,
    staleTime: STALE_TIME_MS,
  });
}
