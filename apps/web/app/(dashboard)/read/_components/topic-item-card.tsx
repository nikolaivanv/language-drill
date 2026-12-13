'use client';

// ---------------------------------------------------------------------------
// TopicItemCard — what a marked vocabulary or phrase item means
// ---------------------------------------------------------------------------
// Filled from the topic snapshot stored with the text, so it opens instantly
// and costs no AI call. "look closer" hands over to the AI card for the tapped
// word. Shown in a popover on desktop and a bottom sheet on mobile.
// ---------------------------------------------------------------------------

import type { ReadingTopicItem } from '@language-drill/shared';
import { Button } from '../../../../components/ui/button';

type Props = {
  item: ReadingTopicItem;
  topicName: string;
  onLookCloser: () => void;
  onClose: () => void;
};

export function TopicItemCard({ item, topicName, onLookCloser, onClose }: Props) {
  return (
    <>
      <div className="border-b border-rule px-[16px] pt-[14px] pb-[10px]">
        <div className="t-micro text-ink-mute mb-[4px]">{topicName}</div>
        <div
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 22,
            fontWeight: 500,
            letterSpacing: '-0.2px',
          }}
        >
          {item.displayForm}
        </div>
        <p className="t-body text-ink-2 mt-[4px]">{item.gloss}</p>
        {item.variants.length > 0 && (
          <p className="t-small text-ink-soft mt-[4px]">also: {item.variants.join(', ')}</p>
        )}
      </div>
      {item.exampleSentence !== '' && (
        <div className="px-[16px] py-[12px]">
          <div className="t-micro mb-[6px]">example</div>
          <p style={{ fontFamily: 'var(--font-display)', fontSize: 15, lineHeight: 1.5 }}>
            {item.exampleSentence}
          </p>
        </div>
      )}
      <div className="flex items-center justify-end gap-[6px] border-t border-rule bg-paper-2 px-[12px] py-[10px]">
        <Button variant="ghost" size="sm" onClick={onClose}>
          close
        </Button>
        <Button variant="default" size="sm" onClick={onLookCloser}>
          look closer →
        </Button>
      </div>
    </>
  );
}
