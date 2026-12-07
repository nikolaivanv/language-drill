'use client';

import type { AuthenticatedFetch, HintsResponse } from '@language-drill/api-client';
import { Chip } from '../../../../../components/ui';
import { ConversationAudio } from './conversation-audio';

export const MAX_HINT_LEVEL = 4;

export interface HintLadderProps {
  /** Highest level revealed this learner turn: 0 = none, 1 intents … 4 model sentence. */
  level: number;
  intents: HintsResponse['intents'] | null;
  /** The intent chosen at level 1, scoping levels 2–4; null shows them for every intent. */
  intentIndex: number | null;
  onChooseIntent: (index: number) => void;
  fetchFn: AuthenticatedFetch;
  sessionId: string;
}

/**
 * The "Stuck?" ladder's revealed content. Level 1 lists intents in English
 * (choosable); level 2 adds vocab chips, 3 the sentence frame, 4 the model
 * sentence with audio. The model sentence is never sent for the learner.
 *
 * The `hint:<i>` audio only exists server-side until this turn is sent, which
 * is fine here: the ladder unmounts (resets) on a successful send.
 */
export function HintLadder({
  level,
  intents,
  intentIndex,
  onChooseIntent,
  fetchFn,
  sessionId,
}: HintLadderProps) {
  if (level < 1 || !intents || intents.length === 0) return null;

  const scoped = intents
    .map((intent, index) => ({ intent, index }))
    .filter(({ index }) => intentIndex === null || index === intentIndex);

  return (
    <section aria-label="Hints" className="rounded-lg border border-rule bg-paper-2 p-s-4">
      <div className="t-micro mb-[8px] text-ink-mute">YOU COULD…</div>
      <div className="flex flex-wrap gap-[8px]">
        {intents.map((intent, index) => (
          <button
            key={index}
            type="button"
            aria-pressed={intentIndex === index}
            onClick={() => onChooseIntent(index)}
            className={`text-[12px] leading-[1.45] rounded-pill border px-[12px] py-[6px] transition-colors duration-150 ${
              intentIndex === index
                ? 'border-ink bg-ink text-paper'
                : 'border-rule bg-card text-ink-2 hover:border-ink'
            }`}
          >
            {intent.en}
          </button>
        ))}
      </div>

      {level >= 2 && (
        <div className="mt-[14px] flex flex-col gap-[14px]">
          {scoped.map(({ intent, index }) => (
            <div key={index} className="flex flex-col gap-[8px]">
              {intentIndex === null && intents.length > 1 && (
                <div className="t-small text-ink-mute">{intent.en}</div>
              )}
              <div className="flex flex-wrap gap-[6px]">
                {intent.vocab.map((v) => (
                  <Chip key={v.term} className="gap-[6px]">
                    <span className="text-ink">{v.term}</span>
                    <span>{v.glossEn}</span>
                  </Chip>
                ))}
              </div>
              {level >= 3 && <p className="t-answer">{intent.frame}</p>}
              {level >= 4 && (
                <div className="flex flex-col gap-[8px]">
                  <p className="t-answer text-ink-2">{intent.model}</p>
                  <ConversationAudio
                    fetchFn={fetchFn}
                    sessionId={sessionId}
                    clipRef={`hint:${index}`}
                    label={`Listen to the model sentence${scoped.length > 1 ? ` ${index + 1}` : ''}`}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
