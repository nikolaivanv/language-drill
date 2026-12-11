import Link from 'next/link';
import type { PhraseTopicSummary } from '@language-drill/api-client';
import { Chip } from '../../../../components/ui/chip';

type PhraseTopicCardProps = {
  topic: PhraseTopicSummary;
};

/**
 * One topic row in the phrases index — the phrase counterpart of
 * VocabTopicCard (same row layout and ok/hilite mastery bar), linking to the
 * topic's study list.
 */
export function PhraseTopicCard({ topic }: PhraseTopicCardProps) {
  const total = Math.max(topic.total, 1);
  const strong = Math.min(topic.strong, topic.total);
  const shaky = Math.max(0, Math.min(topic.practiced, topic.total) - strong);
  const started = topic.practiced > 0;

  return (
    <Link
      href={`/phrases/${topic.key}`}
      className="flex items-center justify-between gap-3 border-b border-rule px-[14px] py-[11px] text-ink no-underline last:border-b-0 hover:bg-paper-2"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="text-[14px] font-medium">{topic.name}</span>
          <Chip className="t-mono">{topic.cefrLevel}</Chip>
        </div>
        <div
          className="vocab-mastery-bar mt-2"
          role="img"
          aria-label={`${strong} of ${topic.total} phrases strong, ${shaky} shaky`}
        >
          <span
            className="vocab-mastery-bar__strong"
            style={{ width: `${(strong / total) * 100}%` }}
          />
          <span
            className="vocab-mastery-bar__shaky"
            style={{ width: `${(shaky / total) * 100}%` }}
          />
        </div>
        <p className="t-small mt-1 text-ink-mute">
          {started ? (
            <>
              {strong} / {topic.total} strong
              {shaky > 0 ? ` · ${shaky} shaky` : ''}
            </>
          ) : (
            <>
              {topic.total} phrases · {topic.available} drillable · not started
            </>
          )}
        </p>
      </div>
      <span aria-hidden="true" className="text-[14px] text-ink-mute">
        →
      </span>
    </Link>
  );
}
