import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken: vi.fn() }) }));

const mockUseFlaggedVocab = vi.fn();
const resolveVocab = vi.fn();
const editVocab = vi.fn();
const approveAll = vi.fn();
const idleQuery = { isLoading: false, isError: false, data: { items: [], total: 0 } };
const idleMutation = { isPending: false, mutateAsync: vi.fn() };

const curriculumItems = [
  { key: 'es-b1-subjunctive', kind: 'grammar', name: 'Subjunctive' },
  { key: 'es-b1-vocab-travel', kind: 'vocab', name: 'Travel words' },
  { key: 'es-b1-phrases-restaurant-cafe', kind: 'phrases', name: 'Eating out' },
];

vi.mock('@language-drill/api-client', async () => {
  const actual = await vi.importActual<typeof import('@language-drill/api-client')>('@language-drill/api-client');
  return {
    ...actual,
    createAuthenticatedFetch: () => vi.fn(),
    useFlaggedExercises: () => idleQuery,
    useFlaggedTheory: () => idleQuery,
    useResolveFlaggedExercise: () => idleMutation,
    useResolveFlaggedTheory: () => idleMutation,
    useCurriculum: () => ({ data: { items: curriculumItems, total: curriculumItems.length } }),
    useFlaggedVocab: (args: unknown) => mockUseFlaggedVocab(args),
    useResolveFlaggedVocab: () => ({ isPending: false, mutateAsync: resolveVocab }),
    useEditFlaggedVocab: () => ({ isPending: false, mutateAsync: editVocab }),
    useApproveAllFlaggedVocab: () => ({ isPending: false, mutateAsync: approveAll }),
  };
});

import ModerationPage from '../page';

const phrase = {
  id: 'vt-1', language: 'ES', level: 'B1', umbrellaKey: 'es-b1-phrases-restaurant-cafe',
  lemma: 'la cuenta', displayForm: 'La cuenta, por favor', gloss: 'The bill, please',
  exampleSentence: 'La cuenta, por favor.', pos: 'phrase', variants: [], avoid: ['El billete'],
  source: 'llm', createdAt: '2026-12-01T00:00:00.000Z',
};

beforeEach(() => {
  mockUseFlaggedVocab.mockReset();
  resolveVocab.mockReset();
  editVocab.mockReset();
  approveAll.mockReset();
  mockUseFlaggedVocab.mockImplementation(({ filters }: { filters: { kind: string } }) => ({
    isLoading: false, isError: false,
    data: filters.kind === 'phrase' ? { items: [phrase], total: 7 } : { items: [], total: 0 },
  }));
});

function openTopicOptions() {
  fireEvent.click(screen.getByLabelText('topic'));
  return screen.getAllByRole('option').map((o) => o.textContent);
}

describe('ModerationPage vocabulary/phrases tabs', () => {
  it('has Vocabulary and Phrases tabs', () => {
    render(<ModerationPage />);
    expect(screen.getByRole('tab', { name: /vocabulary/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /phrases/i })).toBeInTheDocument();
  });

  it('Vocabulary tab queries kind=vocab and lists only vocab-kind topics', () => {
    render(<ModerationPage />);
    fireEvent.click(screen.getByRole('tab', { name: /vocabulary/i }));
    const enabledCall = mockUseFlaggedVocab.mock.calls.map((c) => c[0]).find((a) => a.enabled);
    expect(enabledCall.filters.kind).toBe('vocab');
    const options = openTopicOptions();
    expect(options.some((t) => t?.includes('Travel words'))).toBe(true);
    expect(options.some((t) => t?.includes('Eating out'))).toBe(false);
    expect(options.some((t) => t?.includes('Subjunctive'))).toBe(false);
  });

  it('Phrases tab queries kind=phrase, lists phrases-kind topics and renders cards', () => {
    render(<ModerationPage />);
    fireEvent.click(screen.getByRole('tab', { name: /phrases/i }));
    const enabledCall = mockUseFlaggedVocab.mock.calls.map((c) => c[0]).find((a) => a.enabled && a.filters.kind === 'phrase');
    expect(enabledCall).toBeDefined();
    expect(screen.getByText('La cuenta, por favor')).toBeInTheDocument();
    const options = openTopicOptions();
    expect(options.some((t) => t?.includes('Eating out'))).toBe(true);
    expect(options.some((t) => t?.includes('Travel words'))).toBe(false);
  });

  it('per-row Approve calls the resolve mutation', async () => {
    resolveVocab.mockResolvedValue('approved');
    render(<ModerationPage />);
    fireEvent.click(screen.getByRole('tab', { name: /phrases/i }));
    fireEvent.click(screen.getByRole('button', { name: /^approve$/i }));
    await waitFor(() => expect(resolveVocab).toHaveBeenCalledWith({ id: 'vt-1', action: 'approve' }));
  });

  it('shows the already-resolved outcome', async () => {
    resolveVocab.mockResolvedValue('already_resolved');
    render(<ModerationPage />);
    fireEvent.click(screen.getByRole('tab', { name: /phrases/i }));
    fireEvent.click(screen.getByRole('button', { name: /^reject$/i }));
    expect(await screen.findByText(/already resolved/i)).toBeInTheDocument();
  });

  it('bulk approve appears only with a topic selected and needs a confirm click', async () => {
    approveAll.mockResolvedValue(7);
    render(<ModerationPage />);
    fireEvent.click(screen.getByRole('tab', { name: /phrases/i }));
    expect(screen.queryByRole('button', { name: /approve all/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('topic'));
    fireEvent.click(screen.getByRole('option', { name: /eating out/i }));
    const lastCall = mockUseFlaggedVocab.mock.calls.at(-1)![0];
    expect(lastCall.filters).toMatchObject({ kind: 'phrase', umbrella: 'es-b1-phrases-restaurant-cafe' });

    fireEvent.click(screen.getByRole('button', { name: /approve all 7 in this topic/i }));
    expect(approveAll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /confirm/i }));
    await waitFor(() =>
      expect(approveAll).toHaveBeenCalledWith({ umbrella: 'es-b1-phrases-restaurant-cafe', kind: 'phrase' }),
    );
    expect(await screen.findByText(/approved 7/i)).toBeInTheDocument();
  });

  it('switching from Phrases to Vocabulary clears the selected topic', () => {
    render(<ModerationPage />);
    fireEvent.click(screen.getByRole('tab', { name: /phrases/i }));
    fireEvent.click(screen.getByLabelText('topic'));
    fireEvent.click(screen.getByRole('option', { name: /eating out/i }));
    expect(screen.getByRole('button', { name: /approve all 7 in this topic/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /vocabulary/i }));
    const lastCall = mockUseFlaggedVocab.mock.calls.at(-1)![0];
    expect(lastCall.filters.umbrella).toBeUndefined();
    expect(screen.queryByRole('button', { name: /approve all/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText('topic')).toHaveValue('');
  });

  it('a filter change clears the bulk-approve notice', async () => {
    approveAll.mockResolvedValue(7);
    render(<ModerationPage />);
    fireEvent.click(screen.getByRole('tab', { name: /phrases/i }));
    fireEvent.click(screen.getByLabelText('topic'));
    fireEvent.click(screen.getByRole('option', { name: /eating out/i }));
    fireEvent.click(screen.getByRole('button', { name: /approve all 7 in this topic/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirm/i }));
    expect(await screen.findByText(/approved 7/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('level'), { target: { value: 'B2' } });
    expect(screen.queryByText(/approved 7/i)).not.toBeInTheDocument();
  });

  it('the exercises tab keeps the grammar point label', () => {
    render(<ModerationPage />);
    expect(screen.getByLabelText('grammar point')).toBeInTheDocument();
  });

  it('cancelling the confirm step does not approve', () => {
    render(<ModerationPage />);
    fireEvent.click(screen.getByRole('tab', { name: /phrases/i }));
    fireEvent.click(screen.getByLabelText('topic'));
    fireEvent.click(screen.getByRole('option', { name: /eating out/i }));
    fireEvent.click(screen.getByRole('button', { name: /approve all 7 in this topic/i }));
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(approveAll).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /approve all 7 in this topic/i })).toBeInTheDocument();
  });
});
