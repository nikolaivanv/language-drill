'use client';

import Link from 'next/link';
import {
  usePhraseTopics,
  type AuthenticatedFetch,
  type SessionView,
} from '@language-drill/api-client';
import { useActiveLanguage } from '../../../../../components/shell/active-language-provider';
import { Button, Card, Chip } from '../../../../../components/ui';
import { ConversationAudio } from './conversation-audio';

export interface BriefProps {
  session: SessionView;
  fetchFn: AuthenticatedFetch;
  onBegin: () => void;
}

/**
 * The ~30 s brief: the scenario card (setting, the learner's role, the goals,
 * the learner's fact sheet) and the skippable warm-up vocab with
 * tap-to-hear. Begin is the user gesture that lets the dialog autoplay.
 */
export function Brief({ session, fetchFn, onBegin }: BriefProps) {
  const { scenario } = session;
  // Phrase topics linked to this scenario. The scenario list is driven by the
  // active language, and the API omits topics with no approved phrase, so a
  // link only appears when there is something to study.
  const { activeLanguage } = useActiveLanguage();
  const phraseTopics = usePhraseTopics({ language: activeLanguage, fetchFn });
  const prepTopics = (phraseTopics.data?.topics ?? []).filter((t) =>
    t.scenarioKeys.includes(scenario.key),
  );
  return (
    <div className="max-w-[800px] mobile:max-w-none">
      <div className="t-micro mb-[6px]">CONVERSATION PRACTICE</div>
      <div className="mb-[22px] flex flex-wrap items-center gap-[10px]">
        <h1 className="t-display-m">{scenario.title}</h1>
        <Chip>{scenario.cefr}</Chip>
      </div>

      <Card className="mb-[20px] flex flex-col gap-[14px]">
        <p className="t-body">{scenario.settingEn}</p>
        <div>
          <div className="t-micro mb-[4px] text-ink-mute">YOUR ROLE</div>
          <p className="t-small text-ink-soft">{scenario.learnerRoleEn}</p>
        </div>
        <div>
          <div className="t-micro mb-[4px] text-ink-mute">YOU&apos;RE TALKING TO</div>
          <p className="t-small text-ink-soft">
            {scenario.interlocutorName}, {scenario.interlocutorRoleEn}
          </p>
        </div>
        <div>
          <div className="t-micro mb-[6px] text-ink-mute">GOALS</div>
          <ul className="flex flex-col gap-[6px]">
            {scenario.goals.map((g) => (
              <li key={g.id} className="t-small">
                {g.descriptionEn}
              </li>
            ))}
          </ul>
        </div>
        {session.learnerFactsEn.length > 0 && (
          <div>
            <div className="t-micro mb-[6px] text-ink-mute">ABOUT YOU</div>
            <ul className="flex flex-col gap-[4px]">
              {session.learnerFactsEn.map((fact) => (
                <li key={fact} className="t-small text-ink-soft">
                  {fact}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      {prepTopics.length > 0 && (
        <section className="mb-[24px]">
          <div className="t-micro mb-[6px] text-ink-mute">Prepare: phrases for this situation</div>
          <ul className="flex flex-col gap-[6px]">
            {prepTopics.map((t) => (
              <li key={t.key}>
                <Link
                  href={`/phrases/${t.key}`}
                  className="t-small inline-flex items-center gap-1 text-ink-soft underline underline-offset-2 hover:text-ink"
                >
                  {t.name} <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {scenario.warmupVocab.length > 0 && (
        <section className="mb-[24px]">
          <h2 className="t-display-s mb-[4px]">Warm-up vocab</h2>
          <p className="t-small mb-[12px] text-ink-mute">Optional — skip straight to Begin if you like.</p>
          <ul className="grid grid-cols-2 gap-[12px] mobile:grid-cols-1">
            {scenario.warmupVocab.map((v, i) => (
              <li
                key={`${v.term}-${i}`}
                className="flex flex-col gap-[6px] rounded-md border border-rule bg-paper-2 p-s-3"
              >
                <span className="t-answer">{v.term}</span>
                <span className="t-small text-ink-soft">{v.glossEn}</span>
                <ConversationAudio
                  fetchFn={fetchFn}
                  sessionId={session.id}
                  clipRef={`vocab:${i}`}
                  label={`Listen to ${v.term}`}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-[12px]">
        <Button variant="primary" size="lg" onClick={onBegin}>
          Begin
        </Button>
        <Button variant="ghost" href="/conversation">
          All scenarios
        </Button>
      </div>
    </div>
  );
}
