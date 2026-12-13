'use client';

// ---------------------------------------------------------------------------
// WordPopover — click-anchored word card (Requirement 7)
// ---------------------------------------------------------------------------
// 320px wide card that opens at the click coordinates of a flagged word.
// `left` is clamped to keep the card visible inside `containerWidth`; the
// pointer triangle re-anchors over the original click center so the
// connection between word and card stays visually obvious even when the
// card itself was pushed sideways by the clamp.
//
// `onClick={(e) => e.stopPropagation()}` keeps the parent's outside-click
// dismissal from firing on clicks inside the card. `Escape` calls
// `onClose` so a keyboard user can dismiss without hunting for the skip
// button. The skip button is auto-focused when `autoFocus` is set — used
// when the popover was opened via keyboard (`Enter` / `Space` on the word).
// ---------------------------------------------------------------------------

import * as React from 'react';
import type { WordFlag } from '@language-drill/shared';
import { PopoverFrame } from './popover-frame';
import { WordCardBody, DeepCardContent } from './word-card-body';
import type { DeepCardSlice } from '../_state/read-page-reducer';

type Props = {
  /** The skim entry shown for a flagged word; omitted for a cold deep tap. */
  entry?: WordFlag | null;
  word: string;
  x: number;
  y: number;
  containerWidth: number;
  inBank: boolean;
  onSave: () => void;
  onSkip: () => void;
  onClose: () => void;
  /**
   * The deep-card lifecycle. When present and not `idle` it takes precedence
   * over `entry` and the chrome renders the skeleton / inline error / loaded
   * deep card by status (Req 9.3, 9.4). The chrome stays mounted across the
   * loading→loaded transition so it never tears down (Req 3.3).
   */
  deepCard?: DeepCardSlice;
  /** Re-run the deep annotation from the inline error state (Req 9.4). */
  onRetry?: () => void;
  /** Resolve a sentence-card grammar note to a Theory route (Req 5.3). */
  resolveTheoryHref?: (note: string) => string | null;
  /** When true, focus moves to the skip button on mount — used for keyboard openings. */
  autoFocus?: boolean;
};

export function WordPopover({
  entry,
  word,
  x,
  y,
  containerWidth,
  inBank,
  onSave,
  onSkip,
  onClose,
  deepCard,
  onRetry,
  resolveTheoryHref,
  autoFocus,
}: Props) {
  const skipRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (autoFocus) {
      skipRef.current?.focus();
    }
  }, [autoFocus]);

  return (
    <PopoverFrame
      label={`word card for ${word}`}
      x={x}
      y={y}
      containerWidth={containerWidth}
      onClose={onClose}
    >
      {deepCard?.status === 'loading' && entry ? (
        // Skim preview while the deep card resolves (Req 3.1) — same skim
        // body, with a footer indicator so the user knows a richer card is
        // incoming and the chrome isn't stuck.
        <WordCardBody
          entry={entry}
          inBank={inBank}
          onSave={onSave}
          onSkip={onSkip}
          skipRef={skipRef}
          loadingDeep
        />
      ) : deepCard && deepCard.status !== 'idle' ? (
        <DeepCardContent
          slice={deepCard}
          gloss={entry?.gloss}
          inBank={inBank}
          onSave={onSave}
          onSkip={onSkip}
          onClose={onClose}
          onRetry={onRetry ?? onClose}
          resolveTheoryHref={resolveTheoryHref}
          skipRef={skipRef}
        />
      ) : entry ? (
        <WordCardBody
          entry={entry}
          inBank={inBank}
          onSave={onSave}
          onSkip={onSkip}
          skipRef={skipRef}
        />
      ) : null}
    </PopoverFrame>
  );
}
