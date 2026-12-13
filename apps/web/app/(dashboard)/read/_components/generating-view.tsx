'use client';

// ---------------------------------------------------------------------------
// GeneratingView — calm indeterminate loading state during text generation
// ---------------------------------------------------------------------------
// Shown while a POST /read/generate request is in flight (the non-streaming
// generation pass). Once the text lands the caller switches to the annotated
// reader; this component just needs to communicate what is being generated
// and that work is in progress.
//
// Role "status" + aria-live="polite" so screen readers announce the state
// without interrupting ongoing speech.
// ---------------------------------------------------------------------------

import type { CefrLevel, ReadingCategory, ReadingTextLength } from '@language-drill/shared';

type Provenance = {
  category: ReadingCategory | null;
  cefr: CefrLevel;
  length: ReadingTextLength;
  prompt: string;
};

type Props = {
  languageLabel: string;
  provenance: Provenance;
  /** Set when the text is built around a vocabulary or phrase topic. */
  topicName?: string | null;
};

export function GeneratingView({ languageLabel, provenance, topicName = null }: Props) {
  const { category, cefr, length } = provenance;
  const categoryLabel = category ?? 'passage';

  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto max-w-[720px] mobile:max-w-none py-[48px]"
    >
      {/* Eyebrow */}
      <div className="t-hand text-accent text-[22px] mb-[10px]">
        read at your level
      </div>

      {/* Heading */}
      <h2 className="t-display-m">writing your passage…</h2>

      {/* Subline */}
      <p className="t-small text-ink-soft mt-[10px] mb-[32px]">
        tuning a {length} {categoryLabel} to {cefr} in {languageLabel}
        {topicName !== null && ` around “${topicName}”`},
        then calibrating the words worth collecting.
      </p>

      {/* Indeterminate progress bar — a short accent segment sweeps across the
          track so the wait reads as active work, not a stalled page. */}
      <div
        aria-label="generating"
        className="h-[3px] bg-rule rounded-full overflow-hidden"
      >
        <div className="indeterminate-bar h-full bg-accent rounded-full" />
      </div>
    </div>
  );
}
