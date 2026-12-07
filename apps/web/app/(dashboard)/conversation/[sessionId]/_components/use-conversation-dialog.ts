'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  conversationErrorCode,
  useConversationHints,
  useEndConversation,
  useSendTurn,
  type AuthenticatedFetch,
  type HintsResponse,
  type SessionView,
} from '@language-drill/api-client';
import { MAX_HINT_LEVEL } from './hint-ladder';

const LIMIT_CODES = new Set(['RATE_LIMIT_EXCEEDED', 'GLOBAL_CAPACITY']);
/** The server will take no more turns: go straight to the debrief. */
const CLOSED_CODES = new Set(['SESSION_CLOSED', 'TURN_LIMIT']);

function turnErrorMessage(code: string | null): string {
  if (code === 'TURN_CONFLICT') {
    return 'This conversation moved on in another tab — it has been refreshed. Your message is still here.';
  }
  if (code === 'AI_UNAVAILABLE') {
    return "Couldn't get a reply just now. Your message is still here — try sending again.";
  }
  if (code && LIMIT_CODES.has(code)) {
    return "You've reached your daily conversation limit. Try again tomorrow.";
  }
  return "Couldn't send that. Your message is still here — try again.";
}

function hintErrorMessage(code: string | null): string {
  if (code && LIMIT_CODES.has(code)) return "You've used up today's hints.";
  return "Couldn't load hints. Try again.";
}

function endErrorMessage(code: string | null): string {
  if (code && LIMIT_CODES.has(code)) {
    return 'The service is busy right now — try again in a moment.';
  }
  return "Couldn't build your debrief.";
}

function latestInterlocutorIdx(turns: SessionView['turns']): number | null {
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    if (turns[i].role === 'interlocutor') return turns[i].idx;
  }
  return null;
}

export interface ConversationDialogState {
  draft: string;
  setDraft: (text: string) => void;
  /** The sent text, shown as a local bubble while the turn is in flight. */
  pendingText: string | null;
  canSend: boolean;
  send: () => void;
  sendError: string | null;
  /** A non-error outcome of a send, e.g. a resend that turned out to be already delivered. */
  sendNotice: string | null;
  /** The interlocutor turn whose audio should fetch and play on arrival. */
  autoplayIdx: number | null;
  hintLevel: number;
  hintIntents: HintsResponse['intents'] | null;
  hintIntentIndex: number | null;
  hintsPending: boolean;
  hintError: string | null;
  canStuck: boolean;
  stuck: () => void;
  chooseIntent: (index: number) => void;
  /** The conversation is over (shouldEnd / closed); waiting on the debrief. */
  finished: boolean;
  endPending: boolean;
  /** End is held while a turn is in flight: /end must see that turn in its transcript. */
  canEnd: boolean;
  /** Learner turns stored so far; 0 means ending abandons with no debrief. */
  learnerTurnCount: number;
  endError: string | null;
  end: () => void;
}

/**
 * Everything the dialog does besides rendering: the send flow (pending bubble,
 * draft restore, per-code error handling), the per-turn hint ladder, autoplay
 * targeting, and ending. The page flips to the debrief on its own once `/end`
 * writes `debrief`/`status` into the session cache.
 */
export function useConversationDialog({
  session,
  fetchFn,
  onRefresh,
}: {
  session: SessionView;
  fetchFn: AuthenticatedFetch;
  onRefresh: () => void;
}): ConversationDialogState {
  const sessionId = session.id;
  const sendTurn = useSendTurn({ fetchFn, sessionId });
  const hints = useConversationHints({ fetchFn, sessionId });
  const endMutation = useEndConversation({ fetchFn, sessionId });

  const [draft, setDraft] = useState('');
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendNotice, setSendNotice] = useState<string | null>(null);
  // Armed by a TURN_CONFLICT: the text we sent and the idx it would have taken.
  // A send whose response was lost (e.g. an API Gateway 504) may have been
  // stored anyway, so the resend conflicts; the refetch then shows it.
  const conflictCheckRef = useRef<{ text: string; idx: number } | null>(null);
  // Begin was the user gesture: the newest interlocutor line plays on arrival.
  const [autoplayIdx, setAutoplayIdx] = useState<number | null>(() =>
    latestInterlocutorIdx(session.turns),
  );
  const [hintLevel, setHintLevel] = useState(0);
  const [hintIntentIndex, setHintIntentIndex] = useState<number | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const { mutate: endMutate } = endMutation;
  const end = useCallback(() => endMutate(), [endMutate]);

  // `/end` fires once per finish (shouldEnd, or a closed/limit 409); a 502
  // there is retried through `end` from the dialog's retry button.
  const finishedRef = useRef(false);
  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setFinished(true);
    end();
  }, [end]);

  const outOfTurns = session.learnerTurnsLeft <= 0;
  const inputLocked = finished || outOfTurns || endMutation.isPending;
  const canSend = !sendTurn.isPending && !inputLocked && draft.trim().length > 0;

  const resetHints = hints.reset;
  useEffect(() => {
    const check = conflictCheckRef.current;
    if (!check) return;
    let lastLearner: SessionView['turns'][number] | undefined;
    for (let i = session.turns.length - 1; i >= 0; i -= 1) {
      if (session.turns[i].role === 'learner') {
        lastLearner = session.turns[i];
        break;
      }
    }
    if (!lastLearner || lastLearner.idx < check.idx || lastLearner.text.trim() !== check.text) return;
    conflictCheckRef.current = null;
    setDraft((d) => (d.trim() === check.text ? '' : d));
    setSendError(null);
    setSendNotice('Your message was delivered.');
    setHintLevel(0);
    setHintIntentIndex(null);
    resetHints();
  }, [session.turns, resetHints]);

  function send() {
    if (!canSend) return;
    const text = draft.trim();
    const hint = hintLevel > 0 ? { level: hintLevel, intentIndex: hintIntentIndex } : undefined;
    const sentIdx = session.turns.length;
    conflictCheckRef.current = null;
    setSendError(null);
    setSendNotice(null);
    setPendingText(text);
    setDraft('');
    sendTurn.mutate(
      { text, ...(hint ? { hint } : {}) },
      {
        onSuccess: (res) => {
          setPendingText(null);
          setHintLevel(0);
          setHintIntentIndex(null);
          setHintError(null);
          hints.reset();
          const replyIdx = latestInterlocutorIdx(res.turns);
          if (replyIdx !== null) setAutoplayIdx(replyIdx);
          if (res.shouldEnd) finish();
        },
        onError: (error) => {
          setPendingText(null);
          setDraft(text);
          const code = conversationErrorCode(error);
          if (code && CLOSED_CODES.has(code)) {
            finish();
            return;
          }
          if (code === 'TURN_CONFLICT') {
            conflictCheckRef.current = { text, idx: sentIdx };
            onRefresh();
          }
          setSendError(turnErrorMessage(code));
        },
      },
    );
  }

  const canStuck = !hints.isPending && !inputLocked && !sendTurn.isPending && hintLevel < MAX_HINT_LEVEL;

  function stuck() {
    if (!canStuck) return;
    if (hintLevel > 0) {
      // Every level was generated on the first press; later presses only reveal.
      setHintLevel((l) => Math.min(MAX_HINT_LEVEL, l + 1));
      return;
    }
    setHintError(null);
    hints.mutate(undefined, {
      onSuccess: (res) => {
        if (res.intents.length > 0) setHintLevel(1);
      },
      onError: (error) => {
        const code = conversationErrorCode(error);
        if (code && CLOSED_CODES.has(code)) {
          finish();
          return;
        }
        setHintError(hintErrorMessage(code));
      },
    });
  }

  return {
    draft,
    setDraft,
    pendingText,
    canSend,
    send,
    sendError,
    sendNotice,
    autoplayIdx,
    hintLevel,
    hintIntents: hints.data?.intents ?? null,
    hintIntentIndex,
    hintsPending: hints.isPending,
    hintError,
    canStuck,
    stuck,
    chooseIntent: setHintIntentIndex,
    finished,
    endPending: endMutation.isPending,
    canEnd: !endMutation.isPending && !sendTurn.isPending,
    learnerTurnCount: session.turns.filter((t) => t.role === 'learner').length,
    endError: endMutation.isError ? endErrorMessage(conversationErrorCode(endMutation.error)) : null,
    end,
  };
}
