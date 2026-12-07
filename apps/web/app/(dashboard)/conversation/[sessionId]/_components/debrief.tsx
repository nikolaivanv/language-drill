'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  conversationErrorCode,
  useStartConversation,
  type AuthenticatedFetch,
  type SessionView,
} from '@language-drill/api-client';
import { Language } from '@language-drill/shared';
import { Button, Card, Chip } from '../../../../../components/ui';
import { topicIdForGrammarPointKey } from '../../../../../lib/theory-topic-map';
import { ConversationAudio } from './conversation-audio';
import { GoalChecklist } from './goal-checklist';

export interface DebriefProps {
  session: SessionView;
  fetchFn: AuthenticatedFetch;
}

const ISSUE_KIND_LABEL = {
  breakdown: 'caused a misunderstanding',
  recurring: 'came up more than once',
  slip: 'small slip',
} as const;

/**
 * After the conversation: outcome (goals, turns, hints), up to three issues
 * (the learner's line → a better version, with audio), one "sound more
 * natural" tip, the words looked up, and Replay with a twist (the server
 * rotates the variant). A session ended with no learner turns has no debrief.
 */
export function Debrief({ session, fetchFn }: DebriefProps) {
  const { debrief, scenario } = session;

  return (
    <div className="max-w-[800px] mobile:max-w-none">
      <div className="t-micro mb-[6px]">DEBRIEF</div>
      <h1 className="t-display-m mt-[4px] mb-[22px]">{scenario.title}</h1>

      {!debrief ? (
        <Card className="mb-[24px]">
          <p className="t-body">No turns — nothing to review</p>
        </Card>
      ) : (
        <div className="mb-[28px] flex flex-col gap-[24px]">
          <Card className="flex flex-col gap-[14px]">
            <h2 className="t-display-s">Outcome</h2>
            <GoalChecklist goals={debrief.goals} pendingLabel="not reached" />
            <div className="flex flex-wrap gap-[6px]">
              <Chip>
                {debrief.learnerTurns} {debrief.learnerTurns === 1 ? 'turn' : 'turns'}
              </Chip>
              <Chip>
                {debrief.hintsUsed} {debrief.hintsUsed === 1 ? 'hint' : 'hints'} used
              </Chip>
            </div>
          </Card>

          <section className="flex flex-col gap-[12px]">
            <h2 className="t-display-s">Top issues</h2>
            {debrief.issues.length === 0 ? (
              <p className="t-body text-ink-soft">No major issues — nice.</p>
            ) : (
              debrief.issues.map((issue, n) => {
                const topicId = topicIdForGrammarPointKey(issue.grammarPointKey, Language.ES);
                return (
                  <Card key={n} className="flex flex-col gap-[8px]">
                    <div className="t-micro text-ink-mute">{ISSUE_KIND_LABEL[issue.kind].toUpperCase()}</div>
                    <p className="t-answer text-ink-soft line-through decoration-rule-strong">
                      {issue.learnerText}
                    </p>
                    <p className="t-answer">
                      <span aria-hidden="true">→ </span>
                      {issue.better}
                    </p>
                    <p className="t-small text-ink-soft">{issue.explanationEn}</p>
                    {topicId && (
                      <a href={`/theory/${topicId}`} className="link-arrow t-small self-start">
                        Read the grammar
                      </a>
                    )}
                    <ConversationAudio
                      fetchFn={fetchFn}
                      sessionId={session.id}
                      clipRef={`issue:${n}`}
                      label={`Listen to the better version ${n + 1}`}
                    />
                  </Card>
                );
              })
            )}
          </section>

          {debrief.naturalTip && (
            <section className="flex flex-col gap-[12px]">
              <h2 className="t-display-s">Sound more natural</h2>
              <Card className="flex flex-col gap-[8px]">
                <p className="t-answer text-ink-soft">{debrief.naturalTip.learnerText}</p>
                <p className="t-answer">
                  <span aria-hidden="true">→ </span>
                  {debrief.naturalTip.better}
                </p>
                <ConversationAudio
                  fetchFn={fetchFn}
                  sessionId={session.id}
                  clipRef="tip"
                  label="Listen to the natural version"
                />
              </Card>
            </section>
          )}

          {debrief.lookedUpWords.length > 0 && (
            <section className="flex flex-col gap-[12px]">
              <h2 className="t-display-s">Words you looked up</h2>
              <ul className="flex flex-wrap gap-[8px]">
                {debrief.lookedUpWords.map((w) => (
                  <li key={w.term}>
                    <Chip className="gap-[6px]">
                      <span className="text-ink">{w.term}</span>
                      <span>{w.glossEn}</span>
                    </Chip>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <DebriefActions scenarioKey={scenario.key} fetchFn={fetchFn} />
    </div>
  );
}

function DebriefActions({
  scenarioKey,
  fetchFn,
}: {
  scenarioKey: string;
  fetchFn: AuthenticatedFetch;
}) {
  const router = useRouter();
  const start = useStartConversation({ fetchFn });
  const [error, setError] = useState<string | null>(null);

  async function replay() {
    setError(null);
    try {
      const next = await start.mutateAsync({ scenarioKey });
      router.push(`/conversation/${next.id}`);
    } catch (e) {
      const code = conversationErrorCode(e);
      setError(
        code === 'RATE_LIMIT_EXCEEDED' || code === 'GLOBAL_CAPACITY'
          ? "You've reached your daily conversation limit. Try again tomorrow."
          : "Couldn't start that conversation. Please try again.",
      );
    }
  }

  return (
    <div className="flex flex-col gap-[10px]">
      {error && (
        <p role="alert" className="t-small text-ink-soft">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-[12px]">
        <Button variant="primary" onClick={() => void replay()} disabled={start.isPending}>
          Replay with a twist
        </Button>
        <Button variant="ghost" href="/conversation">
          All scenarios
        </Button>
      </div>
    </div>
  );
}
