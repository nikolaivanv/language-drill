import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AuthenticatedFetch } from '../fetchClient';
import {
  PhraseTopicDetailSchema,
  type PhraseTopicDetail,
} from '../schemas/phrases';

const STALE_TIME_MS = 5 * 60 * 1000;

export type UsePhraseTopicDetailParams = {
  umbrellaKey: string;
  fetchFn?: AuthenticatedFetch;
};

export function usePhraseTopicDetail({
  umbrellaKey,
  fetchFn,
}: UsePhraseTopicDetailParams): UseQueryResult<PhraseTopicDetail, Error> {
  return useQuery({
    queryKey: ['phrases', 'topic', umbrellaKey],
    queryFn: async () => {
      const response = await fetchFn!(`/phrases/topics/${encodeURIComponent(umbrellaKey)}`);
      const json: unknown = await response.json();
      return PhraseTopicDetailSchema.parse(json);
    },
    enabled: fetchFn !== undefined && umbrellaKey.length > 0,
    staleTime: STALE_TIME_MS,
  });
}
