'use client';

// ---------------------------------------------------------------------------
// TopicItemsPanel — "in this text": the meanings of the topic items used
// ---------------------------------------------------------------------------
// Lists the English meanings only, so the learner can try to recall each item
// before looking. Picking one shows where it is in the text.
// ---------------------------------------------------------------------------

import Link from 'next/link';
import type { ReadingTopic } from '@language-drill/shared';
import { cn } from '../../../../lib/cn';

type Props = {
  topic: ReadingTopic;
  /** Index into `topic.items` of the item highlighted in the text. */
  activeItem: number | null;
  onPick: (itemIndex: number) => void;
};

export function TopicItemsPanel({ topic, activeItem, onPick }: Props) {
  const inTextOrder = topic.items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => a.item.ranges[0].start - b.item.ranges[0].start);
  return (
    <section className="rounded-lg border border-rule bg-card px-[18px] pt-[18px] pb-[14px]">
      <h3 className="t-micro">{`IN THIS TEXT (${topic.items.length})`}</h3>
      <p className="t-small text-ink-mute mt-[4px] mb-[10px]">
        can you recall each one? tap to find it.
      </p>
      <ul className="flex flex-col gap-[2px]">
        {inTextOrder.map(({ item, index }) => (
          <li key={index}>
            <button
              type="button"
              aria-pressed={activeItem === index}
              onClick={() => onPick(index)}
              className={cn(
                't-small w-full cursor-pointer rounded-sm border-none px-[8px] py-[7px] text-left text-ink transition-colors hover:bg-paper-2 max-md:min-h-[44px]',
                activeItem === index ? 'bg-accent-soft' : 'bg-transparent',
              )}
            >
              {item.gloss}
            </button>
          </li>
        ))}
      </ul>
      <Link
        href={`/${topic.kind}/${topic.umbrellaKey}`}
        className="t-small mt-[10px] inline-block text-accent-2 hover:underline"
      >
        {`open “${topic.name}” →`}
      </Link>
    </section>
  );
}
