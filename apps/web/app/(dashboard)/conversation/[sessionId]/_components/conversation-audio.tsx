'use client';

import type { AuthenticatedFetch } from '@language-drill/api-client';
import { Button } from '../../../../../components/ui';
import { AudioPlayer } from '../../../drill/_components/audio-player';
import { useConversationAudioPlayer } from './use-conversation-audio-player';

export interface ConversationAudioProps {
  fetchFn: AuthenticatedFetch;
  sessionId: string;
  /** Server audio ref: `turn:<idx>`, `issue:<n>`, `tip`, `hint:<i>`, `vocab:<i>`. */
  clipRef: string;
  /** Accessible name of the "listen" button shown before the clip is fetched. */
  label: string;
  /** Fetch and play on mount (the dialog's newest interlocutor turn). */
  autoRequest?: boolean;
}

const statusClass = 't-small inline-flex min-h-[32px] items-center self-start text-ink-mute';

/**
 * Press-to-play conversation audio, the same house pattern as the drill's
 * `SpokenSentence`: a "listen" chip that fetches the clip, then `AudioPlayer`
 * (which autoplays once — the press, or Begin, was the user gesture — and
 * silently keeps its play button when the browser blocks that). A null
 * `audioUrl` renders no play control; failures stay quiet inline text.
 */
export function ConversationAudio({
  fetchFn,
  sessionId,
  clipRef,
  label,
  autoRequest = false,
}: ConversationAudioProps) {
  const clip = useConversationAudioPlayer({ fetchFn, sessionId, clipRef, autoRequest });

  if (!clip.requested) {
    return (
      <Button
        variant="chip"
        size="sm"
        className="self-start !rounded-pill"
        aria-label={label}
        onClick={clip.request}
      >
        <SpeakerIcon />
        listen
      </Button>
    );
  }
  if (clip.isPending) {
    return <span className={statusClass}>preparing audio…</span>;
  }
  if (clip.isError) {
    if (clip.limitReached) return <span className={statusClass}>daily audio limit reached</span>;
    return (
      <Button variant="chip" size="sm" className="self-start !rounded-pill" onClick={clip.request}>
        retry audio
      </Button>
    );
  }
  if (clip.audioUrl) {
    return (
      <AudioPlayer src={clip.audioUrl} waveform={[]} durationSec={clip.durationSec} autoPlay />
    );
  }
  return null;
}

function SpeakerIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11 5 6 9H2v6h4l5 4z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
    </svg>
  );
}
