import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { AuthenticatedFetch } from '../fetchClient';
import {
  FlaggedExercisesResponseSchema,
  FlaggedTheoryResponseSchema,
  ResolveResponseSchema,
  FlaggedVocabResponseSchema,
  EditFlaggedVocabResponseSchema,
  ApproveAllFlaggedVocabResponseSchema,
  type EditFlaggedVocabResponse,
  type FlaggedVocabEdit,
  type FlaggedVocabFilters,
  type FlaggedExerciseFilters,
  type FlaggedTheoryFilters,
  type ResolveOutcome,
} from '../schemas/flagged';
import { buildQueryString } from '../lib/build-query-string';

export function useFlaggedExercises({
  fetchFn, filters = {}, enabled = true,
}: { fetchFn: AuthenticatedFetch; filters?: FlaggedExerciseFilters; enabled?: boolean }) {
  return useQuery({
    queryKey: ['admin', 'flagged', 'exercises', filters],
    queryFn: async () => {
      const res = await fetchFn(`/admin/flagged/exercises${buildQueryString(filters)}`);
      const json: unknown = await res.json();
      return FlaggedExercisesResponseSchema.parse(json);
    },
    enabled,
  });
}

export function useFlaggedTheory({
  fetchFn, filters = {}, enabled = true,
}: { fetchFn: AuthenticatedFetch; filters?: FlaggedTheoryFilters; enabled?: boolean }) {
  return useQuery({
    queryKey: ['admin', 'flagged', 'theory', filters],
    queryFn: async () => {
      const res = await fetchFn(`/admin/flagged/theory${buildQueryString(filters)}`);
      const json: unknown = await res.json();
      return FlaggedTheoryResponseSchema.parse(json);
    },
    enabled,
  });
}

export function useResolveFlaggedExercise({ fetchFn }: { fetchFn: AuthenticatedFetch }) {
  const queryClient = useQueryClient();
  return useMutation<ResolveOutcome, Error, { id: string; action: 'approve' | 'reject' }>({
    mutationFn: async ({ id, action }) => {
      const res = await fetchFn(`/admin/flagged/exercises/${id}/${action}`, { method: 'POST' });
      const json: unknown = await res.json();
      return ResolveResponseSchema.parse(json).outcome;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'flagged', 'exercises'] });
    },
  });
}

export function useResolveFlaggedTheory({ fetchFn }: { fetchFn: AuthenticatedFetch }) {
  const queryClient = useQueryClient();
  return useMutation<ResolveOutcome, Error, { id: string; action: 'approve' | 'reject' }>({
    mutationFn: async ({ id, action }) => {
      const res = await fetchFn(`/admin/flagged/theory/${id}/${action}`, { method: 'POST' });
      const json: unknown = await res.json();
      return ResolveResponseSchema.parse(json).outcome;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'flagged', 'theory'] });
    },
  });
}

const VOCAB_KEY = ['admin', 'flagged', 'vocab'] as const;

function invalidateVocabViews(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: VOCAB_KEY });
  // Approving/editing changes what the public-to-learner Phrases pages show.
  void queryClient.invalidateQueries({ queryKey: ['phrases', 'topics'] });
  void queryClient.invalidateQueries({ queryKey: ['phrases', 'topic'] });
  void queryClient.invalidateQueries({ queryKey: ['vocab', 'topics'] });
  void queryClient.invalidateQueries({ queryKey: ['vocab', 'topic'] });
}

export function useFlaggedVocab({
  fetchFn, filters, enabled = true,
}: { fetchFn: AuthenticatedFetch; filters: FlaggedVocabFilters; enabled?: boolean }) {
  return useQuery({
    queryKey: [...VOCAB_KEY, filters],
    queryFn: async () => {
      const res = await fetchFn(`/admin/flagged/vocab${buildQueryString(filters)}`);
      const json: unknown = await res.json();
      return FlaggedVocabResponseSchema.parse(json);
    },
    enabled,
  });
}

export function useResolveFlaggedVocab({ fetchFn }: { fetchFn: AuthenticatedFetch }) {
  const queryClient = useQueryClient();
  return useMutation<ResolveOutcome, Error, { id: string; action: 'approve' | 'reject' }>({
    mutationFn: async ({ id, action }) => {
      const res = await fetchFn(`/admin/flagged/vocab/${id}/${action}`, { method: 'POST' });
      const json: unknown = await res.json();
      return ResolveResponseSchema.parse(json).outcome;
    },
    onSuccess: () => invalidateVocabViews(queryClient),
  });
}

export function useEditFlaggedVocab({ fetchFn }: { fetchFn: AuthenticatedFetch }) {
  const queryClient = useQueryClient();
  return useMutation<EditFlaggedVocabResponse, Error, { id: string; edit: FlaggedVocabEdit }>({
    mutationFn: async ({ id, edit }) => {
      const res = await fetchFn(`/admin/flagged/vocab/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(edit),
      });
      const json: unknown = await res.json();
      return EditFlaggedVocabResponseSchema.parse(json);
    },
    onSuccess: () => invalidateVocabViews(queryClient),
  });
}

export function useApproveAllFlaggedVocab({ fetchFn }: { fetchFn: AuthenticatedFetch }) {
  const queryClient = useQueryClient();
  return useMutation<number, Error, { umbrella: string; kind: 'vocab' | 'phrase' }>({
    mutationFn: async ({ umbrella, kind }) => {
      const res = await fetchFn('/admin/flagged/vocab/approve-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ umbrella, kind }),
      });
      const json: unknown = await res.json();
      return ApproveAllFlaggedVocabResponseSchema.parse(json).approved;
    },
    onSuccess: () => invalidateVocabViews(queryClient),
  });
}
