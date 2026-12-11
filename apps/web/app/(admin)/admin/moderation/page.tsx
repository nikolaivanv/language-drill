'use client';

import { useMemo, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import {
  createAuthenticatedFetch,
  useCurriculum,
  useFlaggedExercises,
  useFlaggedTheory,
  useResolveFlaggedExercise,
  useResolveFlaggedTheory,
  useFlaggedVocab,
  useResolveFlaggedVocab,
  useEditFlaggedVocab,
  useApproveAllFlaggedVocab,
  type FlaggedExerciseFilters,
  type FlaggedVocabEdit,
} from '@language-drill/api-client';
import { ExerciseType } from '@language-drill/shared';
import { FlaggedExerciseCard } from './_components/flagged-exercise-card';
import { FlaggedTheoryCard } from './_components/flagged-theory-card';
import { FlaggedVocabCard } from './_components/flagged-vocab-card';
import { GrammarPointCombobox } from '../../../../components/admin/grammar-point-combobox';
import { FilterSelect } from '../../../../components/admin/filter-select';
import { Button } from '../../../../components/ui';

const EXERCISE_TYPES = Object.values(ExerciseType);

type Tab = 'exercises' | 'theory' | 'vocab' | 'phrases';

/** Vocab tabs: API `kind` filter and the curriculum kind that supplies topics. */
const VOCAB_TABS = {
  vocab: { kind: 'vocab', curriculumKind: 'vocab', noun: 'words' },
  phrases: { kind: 'phrase', curriculumKind: 'phrases', noun: 'phrases' },
} as const;
const isVocabTab = (t: Tab): t is keyof typeof VOCAB_TABS => t === 'vocab' || t === 'phrases';

const VOCAB_OUTCOME_NOTE: Record<string, string> = {
  already_resolved: 'Already resolved by someone else — nothing was changed.',
  not_found: 'This item no longer exists.',
};

export default function ModerationPage() {
  const { getToken } = useAuth();
  const fetchFn = useMemo(() => createAuthenticatedFetch(getToken), [getToken]);
  const [tab, setTab] = useState<Tab>('exercises');
  const [filters, setFilters] = useState<FlaggedExerciseFilters>({});
  const [demotedId, setDemotedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const exercises = useFlaggedExercises({ fetchFn, filters, enabled: tab === 'exercises' });
  const theory = useFlaggedTheory({
    fetchFn,
    filters: { language: filters.language, level: filters.level, grammarPoint: filters.grammarPoint },
    enabled: tab === 'theory',
  });
  const resolveExercise = useResolveFlaggedExercise({ fetchFn });
  const resolveTheory = useResolveFlaggedTheory({ fetchFn });

  const vocabTab = isVocabTab(tab) ? VOCAB_TABS[tab] : null;
  const vocabQueryFilters = (kind: 'vocab' | 'phrase') => ({
    kind,
    language: filters.language,
    level: filters.level,
    umbrella: filters.grammarPoint,
  });
  const vocab = useFlaggedVocab({
    fetchFn, filters: vocabQueryFilters('vocab'), enabled: tab === 'vocab',
  });
  const phrases = useFlaggedVocab({
    fetchFn, filters: vocabQueryFilters('phrase'), enabled: tab === 'phrases',
  });
  const vocabList = tab === 'phrases' ? phrases : vocab;
  const resolveVocab = useResolveFlaggedVocab({ fetchFn });
  const editVocab = useEditFlaggedVocab({ fetchFn });
  const approveAll = useApproveAllFlaggedVocab({ fetchFn });
  const vocabPending = resolveVocab.isPending || editVocab.isPending || approveAll.isPending;
  // Per-row outcome feedback (already resolved / not found).
  const [vocabNote, setVocabNote] = useState<{ id: string; text: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmingBulk, setConfirmingBulk] = useState(false);

  // Grammar-point options scoped to the selected language/level.
  const curriculum = useCurriculum({
    fetchFn,
    params: { language: filters.language, level: filters.level },
  });
  // Vocab tabs offer only their own kind's topics (umbrellas); the exercise and
  // theory tabs keep the full list.
  const curriculumKind = vocabTab?.curriculumKind;
  const grammarOptions = useMemo(
    () =>
      (curriculum.data?.items ?? [])
        .filter((e) => !curriculumKind || e.kind === curriculumKind)
        .map((e) => ({ key: e.key, name: e.name })),
    [curriculum.data, curriculumKind],
  );

  const setFilter = (key: keyof FlaggedExerciseFilters, value: string) => {
    setFilters((f) => {
      const next = { ...f, [key]: value || undefined };
      // The selected grammar point may not belong to the new language/level.
      if (key === 'language' || key === 'level') next.grammarPoint = undefined;
      return next;
    });
    setConfirmingBulk(false);
    setNotice(null);
  };

  const switchTab = (next: Tab) => {
    // Topic options differ per vocab tab, so a selected topic cannot carry
    // across into or out of one.
    if (isVocabTab(tab) || isVocabTab(next)) {
      setFilters((f) => ({ ...f, grammarPoint: undefined }));
    }
    setTab(next);
    setDemotedId(null);
    setError(null);
    setVocabNote(null);
    setNotice(null);
    setConfirmingBulk(false);
  };

  const resolveVocabItem = async (id: string, action: 'approve' | 'reject') => {
    try {
      const outcome = await resolveVocab.mutateAsync({ id, action });
      setVocabNote(VOCAB_OUTCOME_NOTE[outcome] ? { id, text: VOCAB_OUTCOME_NOTE[outcome] } : null);
      setError(null);
    } catch {
      setError('Failed to resolve item. Please try again.');
    }
  };

  const editVocabItem = async (id: string, edit: FlaggedVocabEdit): Promise<boolean> => {
    try {
      const { outcome } = await editVocab.mutateAsync({ id, edit });
      setVocabNote(VOCAB_OUTCOME_NOTE[outcome] ? { id, text: VOCAB_OUTCOME_NOTE[outcome] } : null);
      setError(null);
      return true;
    } catch (e) {
      const detail = e instanceof Error && e.message ? ` (${e.message})` : '';
      setError(`Failed to save the edit${detail}. Please try again.`);
      return false;
    }
  };

  const runApproveAll = async () => {
    if (!vocabTab || !filters.grammarPoint) return;
    try {
      const approved = await approveAll.mutateAsync({ umbrella: filters.grammarPoint, kind: vocabTab.kind });
      setNotice(`Approved ${approved} ${vocabTab.noun} in ${filters.grammarPoint}.`);
      setError(null);
    } catch {
      setError('Failed to approve the topic. Please try again.');
    }
    setConfirmingBulk(false);
  };

  const hasFilters = Boolean(filters.language || filters.level || filters.type || filters.grammarPoint);
  const clearFilters = () => {
    setFilters({});
    setConfirmingBulk(false);
    setNotice(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-[24px] font-semibold text-ink">Moderation</h1>
      {error ? <p role="alert" className="text-[13px] text-red-600">{error}</p> : null}
      {notice ? <p role="status" className="text-[13px] text-ink">{notice}</p> : null}

      <div className="flex gap-2" role="tablist">
        <button
          id="tab-exercises"
          role="tab"
          aria-selected={tab === 'exercises'}
          aria-controls="moderation-panel"
          onClick={() => switchTab('exercises')}
          className={tab === 'exercises' ? 'font-semibold text-ink' : 'text-ink-soft'}
        >
          Exercises{exercises.data ? ` (${exercises.data.total})` : ''}
        </button>
        <button
          id="tab-theory"
          role="tab"
          aria-selected={tab === 'theory'}
          aria-controls="moderation-panel"
          onClick={() => switchTab('theory')}
          className={tab === 'theory' ? 'font-semibold text-ink' : 'text-ink-soft'}
        >
          Theory{theory.data ? ` (${theory.data.total})` : ''}
        </button>
        <button
          id="tab-vocab"
          role="tab"
          aria-selected={tab === 'vocab'}
          aria-controls="moderation-panel"
          onClick={() => switchTab('vocab')}
          className={tab === 'vocab' ? 'font-semibold text-ink' : 'text-ink-soft'}
        >
          Vocabulary{vocab.data ? ` (${vocab.data.total})` : ''}
        </button>
        <button
          id="tab-phrases"
          role="tab"
          aria-selected={tab === 'phrases'}
          aria-controls="moderation-panel"
          onClick={() => switchTab('phrases')}
          className={tab === 'phrases' ? 'font-semibold text-ink' : 'text-ink-soft'}
        >
          Phrases{phrases.data ? ` (${phrases.data.total})` : ''}
        </button>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <FilterSelect aria-label="language" value={filters.language ?? ''} onChange={(e) => setFilter('language', e.target.value)}>
          <option value="">All languages</option>
          <option value="ES">ES</option>
          <option value="DE">DE</option>
          <option value="TR">TR</option>
        </FilterSelect>
        <FilterSelect aria-label="level" value={filters.level ?? ''} onChange={(e) => setFilter('level', e.target.value)}>
          <option value="">All levels</option>
          <option value="A1">A1</option>
          <option value="A2">A2</option>
          <option value="B1">B1</option>
          <option value="B2">B2</option>
        </FilterSelect>
        {tab === 'exercises' ? (
          <FilterSelect aria-label="type" value={filters.type ?? ''} onChange={(e) => setFilter('type', e.target.value)}>
            <option value="">All types</option>
            {EXERCISE_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </FilterSelect>
        ) : null}
        <div className="min-w-[220px]">
          <GrammarPointCombobox
            options={grammarOptions}
            value={filters.grammarPoint ?? ''}
            onChange={(key) => setFilter('grammarPoint', key)}
            placeholder={vocabTab ? 'topic' : undefined}
            ariaLabel={vocabTab ? 'topic' : undefined}
          />
        </div>
        {hasFilters ? (
          <button type="button" onClick={clearFilters} className="text-[13px] text-ink-soft hover:text-ink">clear filters</button>
        ) : null}
      </div>

      {vocabTab && filters.grammarPoint && (vocabList.data?.total ?? 0) > 0 ? (
        <div className="flex items-center gap-2 flex-wrap text-[13px]">
          {confirmingBulk ? (
            <>
              <span className="text-ink">
                Approve all {vocabList.data!.total} flagged {vocabTab.noun} in{' '}
                <span className="font-mono">{filters.grammarPoint}</span>?
              </span>
              <Button variant="primary" size="sm" disabled={vocabPending} onClick={() => void runApproveAll()}>
                Confirm
              </Button>
              <Button variant="ghost" size="sm" disabled={vocabPending} onClick={() => setConfirmingBulk(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button variant="default" size="sm" disabled={vocabPending} onClick={() => setConfirmingBulk(true)}>
              Approve all {vocabList.data!.total} in this topic
            </Button>
          )}
        </div>
      ) : null}

      <div id="moderation-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {vocabTab ? (
          <Section
            loading={vocabList.isLoading}
            error={vocabList.isError}
            count={vocabList.data?.items.length ?? 0}
            total={vocabList.data?.total ?? 0}
          >
            {vocabList.data?.items.map((item) => (
              <FlaggedVocabCard
                key={item.id}
                item={item}
                pending={vocabPending}
                note={vocabNote?.id === item.id ? vocabNote.text : null}
                onResolve={(action) => void resolveVocabItem(item.id, action)}
                onEdit={(edit) => editVocabItem(item.id, edit)}
              />
            ))}
          </Section>
        ) : tab === 'exercises' ? (
          <Section
            loading={exercises.isLoading}
            error={exercises.isError}
            count={exercises.data?.items.length ?? 0}
            total={exercises.data?.total ?? 0}
          >
            {exercises.data?.items.map((item) => (
              <FlaggedExerciseCard
                key={item.id}
                item={item}
                pending={resolveExercise.isPending}
                demoted={demotedId === item.id}
                onResolve={async (action) => {
                  try {
                    const outcome = await resolveExercise.mutateAsync({ id: item.id, action });
                    setDemotedId(outcome === 'demoted' ? item.id : null);
                    setError(null);
                  } catch {
                    setError('Failed to resolve item. Please try again.');
                  }
                }}
              />
            ))}
          </Section>
        ) : (
          <Section
            loading={theory.isLoading}
            error={theory.isError}
            count={theory.data?.items.length ?? 0}
            total={theory.data?.total ?? 0}
          >
            {theory.data?.items.map((item) => (
              <FlaggedTheoryCard
                key={item.id}
                item={item}
                pending={resolveTheory.isPending}
                demoted={demotedId === item.id}
                onResolve={async (action) => {
                  try {
                    const outcome = await resolveTheory.mutateAsync({ id: item.id, action });
                    setDemotedId(outcome === 'demoted' ? item.id : null);
                    setError(null);
                  } catch {
                    setError('Failed to resolve item. Please try again.');
                  }
                }}
              />
            ))}
          </Section>
        )}
      </div>
    </div>
  );
}

function Section({
  loading, error, count, total, children,
}: {
  loading: boolean; error: boolean; count: number; total: number; children: React.ReactNode;
}) {
  if (loading) return <p className="text-ink-soft text-[13px]">Loading…</p>;
  if (error) return <p className="text-ink-soft text-[13px]">Failed to load flagged items.</p>;
  if (count === 0) return <p className="text-ink-soft text-[13px]">No flagged items.</p>;
  return (
    <div className="flex flex-col gap-3">
      {count < total ? <p className="text-[12px] text-ink-soft">Showing {count} of {total}.</p> : null}
      {children}
    </div>
  );
}
