'use client';

export interface GoalChecklistItem {
  id: string;
  descriptionEn: string;
  done: boolean;
}

export interface GoalChecklistProps {
  goals: GoalChecklistItem[];
  /** Wording for an unticked goal: mid-dialog it is "not yet", in the debrief "not reached". */
  pendingLabel?: 'not yet' | 'not reached';
}

/**
 * The scenario's goals with a tick per goal. In the dialog the ticks come from
 * the server's `goalsState` (the interlocutor confirmed the information was
 * exchanged); in the debrief from the final outcome.
 */
export function GoalChecklist({ goals, pendingLabel = 'not yet' }: GoalChecklistProps) {
  return (
    <ul aria-label="Goals" className="flex flex-col gap-[8px]">
      {goals.map((g) => (
        <li key={g.id} className="flex items-start gap-[10px]">
          <span
            role="img"
            aria-label={g.done ? 'done' : pendingLabel}
            className={`mt-[2px] inline-flex h-[18px] w-[18px] flex-shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold ${
              g.done ? 'border-ok bg-ok-soft text-ok' : 'border-rule-strong text-ink-mute'
            }`}
          >
            {g.done ? '✓' : pendingLabel === 'not reached' ? '✗' : ''}
          </span>
          <span className={`t-small ${g.done ? 'text-ink' : 'text-ink-soft'}`}>
            {g.descriptionEn}
          </span>
        </li>
      ))}
    </ul>
  );
}
