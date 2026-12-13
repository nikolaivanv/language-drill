import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { CefrLevel } from '@language-drill/shared';
import type { ReadingTopicChoice } from '../../_state/read-page-reducer';
import { TopicPicker } from '../topic-picker';

const topic = (
  name: string,
  kind: ReadingTopicChoice['kind'],
  cefr = CefrLevel.B1,
): ReadingTopicChoice => ({ umbrellaKey: `key-${name}`, name, kind, cefr, itemCount: 20 });

const props = {
  level: CefrLevel.B1,
  phraseTopics: [topic('At a restaurant', 'phrases')],
  vocabTopics: [topic('Connectors', 'vocab'), topic('Law', 'vocab', CefrLevel.B2)],
  selectedKey: null,
  onPick: () => {},
  status: 'ready',
  onRetry: () => {},
  disabled: false,
} as const;

describe('TopicPicker', () => {
  it('groups the topics of the level by kind', () => {
    render(<TopicPicker {...props} />);
    const names = (group: RegExp) =>
      within(screen.getByRole('group', { name: group }))
        .getAllByRole('button')
        .map((b) => b.textContent);
    expect(names(/phrases/i)).toEqual(['At a restaurant']);
    expect(names(/vocabulary/i)).toEqual(['Connectors']);
  });

  it('leaves out a group with nothing at this level', () => {
    render(<TopicPicker {...props} level={CefrLevel.B2} />);
    expect(screen.queryByRole('group', { name: /phrases/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Law' })).toBeInTheDocument();
  });

  it('says so when the level has no topics at all', () => {
    render(<TopicPicker {...props} level={CefrLevel.A1} />);
    expect(screen.getByText(/no topics at A1 yet/i)).toBeInTheDocument();
  });

  it('marks the selected topic and reports a pick', () => {
    const onPick = vi.fn();
    render(<TopicPicker {...props} selectedKey="key-Connectors" onPick={onPick} />);
    expect(screen.getByRole('button', { name: 'Connectors' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'At a restaurant' }));
    expect(onPick).toHaveBeenCalledWith(props.phraseTopics[0]);
  });

  it('offers a retry when the lists fail to load', () => {
    const onRetry = vi.fn();
    render(<TopicPicker {...props} status="error" onRetry={onRetry} />);
    expect(screen.getByText("couldn't load topics")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'try again' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('shows that the lists are loading', () => {
    render(<TopicPicker {...props} status="loading" />);
    expect(screen.getByRole('status')).toHaveTextContent(/loading topics/i);
  });
});
