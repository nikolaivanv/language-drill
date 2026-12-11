'use client';

import { useState } from 'react';
import type { CoverageState, Phrase } from '@language-drill/api-client';
import { Chip } from '../../../../components/ui/chip';
import { revealWordInExample } from '../../../../lib/drill/example-sentence';

type PhraseRowProps = {
  phrase: Phrase;
};

const STATE_LABEL: Record<CoverageState, string> = {
  'not-yet': 'not ready',
  untested: 'new',
  'practiced-weak': 'shaky',
  'practiced-strong': 'strong',
};

/**
 * One phrase in a topic's study list. English-first: the cue (gloss) is
 * visible and the phrase, its variants, the renderings to avoid (struck
 * through) and the example reveal on tap — the same recall-before-reveal
 * interaction as vocab word cells. `data-state` reuses the `.vocab-cell`
 * coverage tint.
 */
export function PhraseRow({ phrase }: PhraseRowProps) {
  const [revealed, setRevealed] = useState(false);

  return (
    <button
      type="button"
      data-state={phrase.state}
      onClick={() => setRevealed((r) => !r)}
      className="vocab-cell text-left"
      aria-expanded={revealed}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[14px] text-ink-soft">{phrase.gloss}</span>
        <Chip data-testid="phrase-state">{STATE_LABEL[phrase.state]}</Chip>
      </div>
      {revealed ? (
        <div className="mt-2 flex flex-col gap-[3px] text-[13px]">
          <div className="text-[15px] font-medium text-ink">{phrase.displayForm}</div>
          {phrase.variants.length > 0 ? (
            <div className="text-ink-soft">
              <span className="t-micro mr-s-2 text-ink-mute">also</span>
              {phrase.variants.map((v, i) => (
                <span key={v}>
                  {i > 0 ? ' · ' : ''}
                  {v}
                </span>
              ))}
            </div>
          ) : null}
          {phrase.avoid.length > 0 ? (
            <div className="text-ink-mute">
              <span className="t-micro mr-s-2">avoid</span>
              {phrase.avoid.map((a, i) => (
                <span key={a}>
                  {i > 0 ? ' · ' : ''}
                  <s>{a}</s>
                </span>
              ))}
            </div>
          ) : null}
          <div className="mt-[2px] italic text-ink-mute">
            {revealWordInExample(phrase.exampleSentence, phrase.displayForm)}
          </div>
        </div>
      ) : null}
    </button>
  );
}
