'use client';

import { useState, type KeyboardEvent } from 'react';
import type { AuthenticatedFetch, SessionView, TurnView } from '@language-drill/api-client';
import { Button, Chip, Textarea } from '../../../../../components/ui';
import { ConversationAudio } from './conversation-audio';
import { GoalChecklist } from './goal-checklist';
import { HintLadder } from './hint-ladder';
import { useConversationDialog } from './use-conversation-dialog';

export interface DialogProps {
  session: SessionView;
  fetchFn: AuthenticatedFetch;
  /** Refetch the session (stale view after a 409 TURN_CONFLICT). */
  onRefresh: () => void;
}

/**
 * The live dialog: transcript (interlocutor lines autoplay and stay blurred
 * until tapped), the goal checklist, the "Stuck?" ladder, the reply box and an
 * always-available End button.
 */
export function Dialog({ session, fetchFn, onRefresh }: DialogProps) {
  const d = useConversationDialog({ session, fetchFn, onRefresh });
  // Ending before the first reply abandons with no debrief: ask once, inline.
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  function requestEnd() {
    if (d.learnerTurnCount === 0 && !confirmingEnd) {
      setConfirmingEnd(true);
      return;
    }
    setConfirmingEnd(false);
    d.end();
  }
  const { scenario } = session;
  const goals = scenario.goals.map((g) => ({
    ...g,
    done: session.goalsState[g.id]?.done ?? false,
  }));

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends; Shift+Enter falls through to the textarea's newline.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      d.send();
    }
  }

  const outOfTurns = session.learnerTurnsLeft <= 0;

  return (
    <div className="grid max-w-[1040px] grid-cols-[minmax(0,1fr)_260px] gap-x-[28px] gap-y-[16px] mobile:max-w-none mobile:grid-cols-1">
      <header className="col-start-1 flex flex-wrap items-center justify-between gap-[12px]">
        <div>
          <div className="t-micro mb-[4px]">
            {scenario.interlocutorName.toUpperCase()} · {scenario.interlocutorRoleEn.toUpperCase()}
          </div>
          <h1 className="t-display-s">{scenario.title}</h1>
        </div>
        {confirmingEnd ? (
          <div role="group" aria-label="Confirm ending" className="flex flex-wrap items-center gap-[8px]">
            <span className="t-small text-ink-soft">You haven&apos;t replied yet — there&apos;s nothing to review.</span>
            <Button variant="primary" size="sm" onClick={requestEnd} disabled={!d.canEnd}>
              End anyway
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmingEnd(false)}>
              Keep talking
            </Button>
          </div>
        ) : (
          <Button variant="ghost" size="sm" onClick={requestEnd} disabled={!d.canEnd}>
            End conversation
          </Button>
        )}
      </header>
      <div className="col-start-1 flex min-w-0 flex-col gap-[16px] mobile:order-last">
        <ol aria-label="Conversation" className="flex flex-col gap-[12px]">
          {session.turns.map((turn) =>
            turn.role === 'interlocutor' ? (
              <InterlocutorTurn
                key={turn.idx}
                turn={turn}
                name={scenario.interlocutorName}
                autoplay={turn.idx === d.autoplayIdx}
                fetchFn={fetchFn}
                sessionId={session.id}
              />
            ) : (
              <LearnerTurn key={turn.idx} text={turn.text} />
            ),
          )}
          {d.pendingText !== null && <LearnerTurn text={d.pendingText} pending />}
        </ol>
        {d.pendingText !== null && (
          <p className="t-small text-ink-mute">{scenario.interlocutorName} is replying…</p>
        )}

        {d.finished ? (
          <p className="t-body" role="status">
            Conversation finished — see your debrief
          </p>
        ) : outOfTurns ? (
          <p className="t-small text-ink-soft">
            You&apos;ve used all your turns — end the conversation to see your debrief.
          </p>
        ) : null}

        {d.endError && (
          <div role="alert" className="flex flex-wrap items-center gap-[10px] t-small text-ink-soft">
            {d.endError}
            <Button variant="chip" size="sm" onClick={d.end} disabled={!d.canEnd}>
              Retry
            </Button>
          </div>
        )}
        {d.sendError && (
          <p role="alert" className="t-small text-ink-soft">
            {d.sendError}
          </p>
        )}
        {d.sendNotice && (
          <p role="status" className="t-small text-ink-soft">
            {d.sendNotice}
          </p>
        )}
        {d.hintError && (
          <p role="alert" className="t-small text-ink-soft">
            {d.hintError}
          </p>
        )}

        <HintLadder
          level={d.hintLevel}
          intents={d.hintIntents}
          intentIndex={d.hintIntentIndex}
          onChooseIntent={d.chooseIntent}
          fetchFn={fetchFn}
          sessionId={session.id}
        />

        <div className="flex flex-col gap-[10px]">
          <Textarea
            variant="answer"
            aria-label="Your reply"
            placeholder="Type your reply in Spanish…"
            value={d.draft}
            onChange={(e) => d.setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            disabled={d.finished || outOfTurns || d.pendingText !== null}
          />
          <div className="flex flex-wrap items-center gap-[10px]">
            <Button variant="primary" onClick={d.send} disabled={!d.canSend}>
              Send
            </Button>
            <Button variant="ghost" onClick={d.stuck} disabled={!d.canStuck} aria-busy={d.hintsPending || undefined}>
              Stuck?
            </Button>
            <span className="t-small text-ink-mute">
              {session.learnerTurnsLeft} {session.learnerTurnsLeft === 1 ? 'turn' : 'turns'} left
            </span>
          </div>
        </div>
      </div>

      <aside className="flex flex-col gap-[18px] row-span-2 col-start-2 row-start-1 mobile:order-none mobile:col-start-1 mobile:row-span-1 mobile:row-start-auto">
        <div>
          <div className="t-micro mb-[8px] text-ink-mute">GOALS</div>
          <GoalChecklist goals={goals} />
        </div>
        {session.learnerFactsEn.length > 0 && (
          <div>
            <div className="t-micro mb-[8px] text-ink-mute">ABOUT YOU</div>
            <ul className="flex flex-col gap-[4px]">
              {session.learnerFactsEn.map((fact) => (
                <li key={fact} className="t-small text-ink-soft">
                  {fact}
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}

function InterlocutorTurn({
  turn,
  name,
  autoplay,
  fetchFn,
  sessionId,
}: {
  turn: TurnView;
  name: string;
  autoplay: boolean;
  fetchFn: AuthenticatedFetch;
  sessionId: string;
}) {
  const [revealed, setRevealed] = useState(false);
  return (
    <li className="flex max-w-[85%] flex-col gap-[8px] self-start rounded-lg border border-rule bg-card p-s-4">
      <Chip className="self-start">{name}</Chip>
      {revealed ? (
        <p className="t-answer">{turn.text}</p>
      ) : (
        // Listening practice: the line is one tap away. The aria-label keeps
        // the reveal reachable for screen readers too.
        <button
          type="button"
          aria-label="Tap to reveal"
          onClick={() => setRevealed(true)}
          className="t-answer cursor-pointer select-none text-left blur-[6px] transition-[filter] duration-150 hover:blur-[5px]"
        >
          {turn.text}
        </button>
      )}
      <ConversationAudio
        fetchFn={fetchFn}
        sessionId={sessionId}
        clipRef={`turn:${turn.idx}`}
        label={`Listen to ${name}`}
        autoRequest={autoplay}
      />
    </li>
  );
}

function LearnerTurn({ text, pending = false }: { text: string; pending?: boolean }) {
  return (
    <li
      className={`max-w-[85%] self-end rounded-lg bg-paper-2 p-s-4 ${pending ? 'opacity-60' : ''}`}
      aria-busy={pending || undefined}
    >
      <p className="t-answer">{text}</p>
    </li>
  );
}
