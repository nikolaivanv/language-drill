'use client';

// ---------------------------------------------------------------------------
// TopicPicker — choose the vocabulary or phrase topic a text is built around
// ---------------------------------------------------------------------------
// Lists only the topics of the level chosen above it, so the list stays short
// and the text's level is never in question.
// ---------------------------------------------------------------------------

import type { CefrLevel } from '@language-drill/shared';
import { Button } from '../../../../components/ui/button';
import { cn } from '../../../../lib/cn';
import type { ReadingTopicChoice } from '../_state/read-page-reducer';

type Props = {
  level: CefrLevel;
  phraseTopics: readonly ReadingTopicChoice[];
  vocabTopics: readonly ReadingTopicChoice[];
  selectedKey: string | null;
  onPick: (choice: ReadingTopicChoice) => void;
  status: 'loading' | 'error' | 'ready';
  onRetry: () => void;
  disabled?: boolean;
};

export function TopicPicker({
  level,
  phraseTopics,
  vocabTopics,
  selectedKey,
  onPick,
  status,
  onRetry,
  disabled,
}: Props) {
  if (status === 'loading') {
    return (
      <p role="status" className="t-small text-ink-mute">
        loading topics…
      </p>
    );
  }
  if (status === 'error') {
    return (
      <div className="flex items-center gap-[12px]">
        <p className="t-small text-ink-soft">couldn&apos;t load topics</p>
        <Button size="sm" onClick={onRetry}>
          try again
        </Button>
      </div>
    );
  }

  const groups = [
    { label: 'PHRASES', topics: phraseTopics },
    { label: 'VOCABULARY', topics: vocabTopics },
  ]
    .map((g) => ({ ...g, topics: g.topics.filter((t) => t.cefr === level) }))
    .filter((g) => g.topics.length > 0);

  if (groups.length === 0) {
    return <p className="t-small text-ink-mute">no topics at {level} yet</p>;
  }

  return (
    <div className="flex flex-col gap-[16px]">
      {groups.map(({ label, topics }) => (
        <div key={label} role="group" aria-label={label}>
          <div className="t-micro mb-[8px]">{label}</div>
          <div className="flex flex-wrap gap-[8px]">
            {topics.map((topic) => {
              const isSelected = topic.umbrellaKey === selectedKey;
              return (
                <button
                  key={topic.umbrellaKey}
                  type="button"
                  aria-pressed={isSelected}
                  disabled={disabled}
                  onClick={() => onPick(topic)}
                  className={cn(
                    'rounded-pill border px-[14px] py-[8px] text-left text-[13px] transition-colors',
                    isSelected
                      ? 'border-ink bg-ink text-paper'
                      : 'border-rule bg-card text-ink hover:bg-paper-2',
                    disabled && 'cursor-not-allowed opacity-50',
                  )}
                >
                  {topic.name}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
