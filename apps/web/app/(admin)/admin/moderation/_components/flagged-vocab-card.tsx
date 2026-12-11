'use client';

import { useState } from 'react';
import type { FlaggedVocabEdit, FlaggedVocabItem } from '@language-drill/api-client';
import { Button, Input } from '../../../../../components/ui';

/** Server-side cap on variants / avoid entries (mirrors the PATCH validator). */
const MAX_LIST = 12;

type Draft = {
  displayForm: string;
  gloss: string;
  exampleSentence: string;
  variants: string[];
  avoid: string[];
};

function draftOf(item: FlaggedVocabItem): Draft {
  return {
    displayForm: item.displayForm,
    gloss: item.gloss,
    exampleSentence: item.exampleSentence,
    variants: [...item.variants],
    avoid: [...item.avoid],
  };
}

const lower = (s: string) => s.toLocaleLowerCase();

/** Returns an error message, or null when the draft is a valid edit. */
function validate(d: Draft): string | null {
  if (!d.displayForm.trim()) return 'Display form cannot be empty.';
  if (!d.gloss.trim()) return 'Gloss cannot be empty.';
  if (!d.exampleSentence.trim()) return 'Example sentence cannot be empty.';
  if (d.variants.length > MAX_LIST) return `At most ${MAX_LIST} variants.`;
  if (d.avoid.length > MAX_LIST) return `At most ${MAX_LIST} avoid entries.`;
  const avoidSet = new Set(d.avoid.map(lower));
  const both = d.variants.find((v) => avoidSet.has(lower(v)));
  if (both) return `"${both}" is in both variants and avoid.`;
  return null;
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Only the fields that changed — keeps the audit row's metadata minimal. */
function diff(item: FlaggedVocabItem, d: Draft): FlaggedVocabEdit {
  const edit: FlaggedVocabEdit = {};
  if (d.displayForm.trim() !== item.displayForm) edit.displayForm = d.displayForm.trim();
  if (d.gloss.trim() !== item.gloss) edit.gloss = d.gloss.trim();
  if (d.exampleSentence.trim() !== item.exampleSentence) edit.exampleSentence = d.exampleSentence.trim();
  if (!sameList(d.variants, item.variants)) edit.variants = d.variants;
  if (!sameList(d.avoid, item.avoid)) edit.avoid = d.avoid;
  return edit;
}

function ChipEditor({
  label, noun, values, onChange, struck, onPendingChange,
}: {
  label: string;
  /** Singular noun for a11y labels, e.g. "variant" / "avoid entry". */
  noun: string;
  values: string[];
  onChange: (next: string[]) => void;
  struck?: boolean;
  /** Reports whether the add box holds text not yet added, so Save can refuse to drop it. */
  onPendingChange?: (hasText: boolean) => void;
}) {
  const [text, setTextState] = useState('');
  const setText = (v: string) => {
    setTextState(v);
    onPendingChange?.(v.trim().length > 0);
  };
  const add = () => {
    const v = text.trim();
    if (!v) return;
    // Dedup case-insensitively, like the server does.
    if (!values.some((x) => lower(x) === lower(v))) onChange([...values, v]);
    setText('');
  };
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[12px] text-ink-soft">{label}</span>
      <ul aria-label={label} className="flex gap-1.5 flex-wrap">
        {values.map((v) => (
          <li key={v} className="flex items-center gap-1 text-[12px] bg-paper-2 text-ink pl-2 pr-1 py-px rounded-full">
            {struck ? <s>{v}</s> : <span>{v}</span>}
            <button
              type="button"
              aria-label={`Remove ${noun} ${v}`}
              onClick={() => onChange(values.filter((x) => x !== v))}
              className="text-ink-soft hover:text-ink px-1"
            >
              ×
            </button>
          </li>
        ))}
        {values.length === 0 ? <li className="text-[12px] text-ink-soft">none</li> : null}
      </ul>
      <div className="flex gap-2 items-center">
        <Input
          aria-label={`add ${noun}`}
          className="rounded-md"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button type="button" variant="ghost" size="sm" onClick={add}>
          Add {noun}
        </Button>
      </div>
    </div>
  );
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[12px] text-ink-soft">{label}</span>
      <Input aria-label={label} className="rounded-md" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function FlaggedVocabCard({
  item, onResolve, onEdit, pending, note,
}: {
  item: FlaggedVocabItem;
  onResolve: (action: 'approve' | 'reject') => void;
  /** Resolves true when the edit landed, so the form can close. */
  onEdit: (edit: FlaggedVocabEdit) => Promise<boolean>;
  pending: boolean;
  /** Outcome feedback for this row (e.g. already resolved by someone else). */
  note?: string | null;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [unadded, setUnadded] = useState<{ variants: boolean; avoid: boolean }>({ variants: false, avoid: false });

  const startEdit = () => {
    setDraft(draftOf(item));
    setFormError(null);
    setUnadded({ variants: false, avoid: false });
  };

  const save = async (approve: boolean) => {
    if (!draft) return;
    if (unadded.variants || unadded.avoid) {
      setFormError('Add or clear the text typed in the variant/avoid box before saving.');
      return;
    }
    const err = validate(draft);
    if (err) {
      setFormError(err);
      return;
    }
    const edit = diff(item, draft);
    if (approve) edit.approve = true;
    if (Object.keys(edit).length === 0) {
      setDraft(null);
      return;
    }
    setFormError(null);
    if (await onEdit(edit)) setDraft(null);
  };

  return (
    <div className="border border-rule rounded-sm p-4 flex flex-col gap-3 bg-paper">
      <div className="flex items-center gap-2 text-[13px] text-ink-soft flex-wrap">
        <span className="font-medium text-ink">{item.pos === 'phrase' ? 'phrase' : 'vocab'}</span>
        <span>· {item.language}</span>
        <span>· {item.level}</span>
        <span className="font-mono text-[12px]">· {item.umbrellaKey}</span>
        {item.pos && item.pos !== 'phrase' ? <span>· {item.pos}</span> : null}
        <span>· {item.source}</span>
      </div>

      {draft ? (
        <div className="flex flex-col gap-3">
          <p className="text-[12px] text-ink-soft">
            lemma <span className="font-mono text-ink">{item.lemma}</span> (not editable)
          </p>
          <TextField label="Display form" value={draft.displayForm} onChange={(v) => setDraft({ ...draft, displayForm: v })} />
          <TextField label="Gloss" value={draft.gloss} onChange={(v) => setDraft({ ...draft, gloss: v })} />
          <TextField
            label="Example sentence"
            value={draft.exampleSentence}
            onChange={(v) => setDraft({ ...draft, exampleSentence: v })}
          />
          <ChipEditor label="Variants" noun="variant" values={draft.variants} onChange={(v) => setDraft({ ...draft, variants: v })} onPendingChange={(p) => setUnadded((u) => ({ ...u, variants: p }))} />
          <ChipEditor label="Avoid" noun="avoid entry" values={draft.avoid} onChange={(v) => setDraft({ ...draft, avoid: v })} onPendingChange={(p) => setUnadded((u) => ({ ...u, avoid: p }))} struck />
          {formError ? <p role="alert" className="text-[12px] text-red-600">{formError}</p> : null}
          {note ? <p className="text-[12px] text-ink-soft">{note}</p> : null}
          <div className="flex gap-2">
            <Button variant="primary" size="sm" disabled={pending} onClick={() => void save(true)}>
              Save &amp; approve
            </Button>
            <Button variant="default" size="sm" disabled={pending} onClick={() => void save(false)}>
              Save
            </Button>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <p className="text-[16px] font-semibold text-ink">{item.displayForm}</p>
            <p className="text-[13px] text-ink-soft">{item.gloss}</p>
            <p className="text-[13px] text-ink italic">{item.exampleSentence}</p>
          </div>
          <div className="flex flex-col gap-1 text-[12px]">
            <div className="flex gap-1.5 flex-wrap items-center">
              <span className="text-ink-soft">variants:</span>
              {item.variants.length === 0 ? <span className="text-ink-soft">none</span> : null}
              {item.variants.map((v) => (
                <span key={v} className="bg-paper-2 text-ink px-2 py-px rounded-full">{v}</span>
              ))}
            </div>
            <div className="flex gap-1.5 flex-wrap items-center">
              <span className="text-ink-soft">avoid:</span>
              {item.avoid.length === 0 ? <span className="text-ink-soft">none</span> : null}
              {item.avoid.map((v) => (
                <s key={v} className="bg-paper-2 text-ink px-2 py-px rounded-full">{v}</s>
              ))}
            </div>
          </div>
          {note ? <p className="text-[12px] text-ink-soft">{note}</p> : null}
          <div className="flex gap-2">
            <Button variant="primary" size="sm" disabled={pending} onClick={() => onResolve('approve')}>
              Approve
            </Button>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => onResolve('reject')}>
              Reject
            </Button>
            <Button variant="default" size="sm" disabled={pending} onClick={startEdit}>
              Edit
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
