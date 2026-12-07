'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useConversationAudio, type AuthenticatedFetch } from '@language-drill/api-client';

export interface ConversationAudioPlayerState {
  /** True once the clip has been asked for (press or autoplay). */
  requested: boolean;
  isPending: boolean;
  isError: boolean;
  /** The phrase-audio cap was hit (429). */
  limitReached: boolean;
  /** Null until loaded, and also when the server has no audio for the ref. */
  audioUrl: string | null;
  durationSec: number;
  request: () => void;
}

/**
 * One conversation audio clip, addressed by its server `ref`
 * (`turn:<idx>`, `issue:<n>`, `tip`, `hint:<i>`, `vocab:<i>`). The clip is
 * fetched on the first `request()`, or on mount when `autoRequest` is set (the
 * dialog's latest interlocutor turn). Playback itself belongs to `AudioPlayer`.
 */
export function useConversationAudioPlayer({
  fetchFn,
  sessionId,
  clipRef,
  autoRequest = false,
}: {
  fetchFn: AuthenticatedFetch;
  sessionId: string;
  clipRef: string;
  autoRequest?: boolean;
}): ConversationAudioPlayerState {
  const audio = useConversationAudio({ fetchFn, sessionId });
  const { mutate } = audio;
  // A ref, not state: StrictMode's double effect must not fetch twice.
  const requestedRef = useRef(false);

  const request = useCallback(() => {
    requestedRef.current = true;
    mutate({ ref: clipRef });
  }, [mutate, clipRef]);

  useEffect(() => {
    if (autoRequest && !requestedRef.current) request();
  }, [autoRequest, request]);

  return {
    requested: !audio.isIdle,
    isPending: audio.isPending,
    isError: audio.isError,
    limitReached: (audio.error as { status?: number } | null)?.status === 429,
    audioUrl: audio.data?.audioUrl ?? null,
    durationSec: audio.data?.durationSec ?? 0,
    request,
  };
}
