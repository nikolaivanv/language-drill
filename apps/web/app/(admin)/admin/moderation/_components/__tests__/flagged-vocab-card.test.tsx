import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { FlaggedVocabEdit, FlaggedVocabItem } from '@language-drill/api-client';
import { FlaggedVocabCard } from '../flagged-vocab-card';

const item: FlaggedVocabItem = {
  id: 'vt-1',
  language: 'ES',
  level: 'B1',
  umbrellaKey: 'es-b1-phrases-restaurant-cafe',
  lemma: 'la cuenta, por favor',
  displayForm: 'La cuenta, por favor',
  gloss: 'The bill, please',
  exampleSentence: 'Camarero, la cuenta, por favor.',
  pos: 'phrase',
  variants: ['¿Me trae la cuenta?'],
  avoid: ['El billete, por favor', 'La factura, por favor'],
  source: 'llm',
  createdAt: '2026-12-01T00:00:00.000Z',
};

function renderCard(overrides: { note?: string } = {}) {
  const onResolve = vi.fn<(action: 'approve' | 'reject') => void>();
  const onEdit = vi.fn<(edit: FlaggedVocabEdit) => Promise<boolean>>().mockResolvedValue(true);
  render(<FlaggedVocabCard item={item} onResolve={onResolve} onEdit={onEdit} pending={false} note={overrides.note} />);
  return { onResolve, onEdit };
}

describe('FlaggedVocabCard', () => {
  it('renders display form, gloss, example, variants, struck-through avoid entries and the topic key', () => {
    renderCard();
    expect(screen.getByText('La cuenta, por favor')).toBeInTheDocument();
    expect(screen.getByText('The bill, please')).toBeInTheDocument();
    expect(screen.getByText('Camarero, la cuenta, por favor.')).toBeInTheDocument();
    expect(screen.getByText('¿Me trae la cuenta?')).toBeInTheDocument();
    const avoid = screen.getByText('El billete, por favor');
    expect(avoid.tagName).toBe('S');
    expect(screen.getByText('La factura, por favor').tagName).toBe('S');
    expect(screen.getByText(/es-b1-phrases-restaurant-cafe/)).toBeInTheDocument();
  });

  it('calls onResolve with approve / reject', () => {
    const { onResolve } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^approve$/i }));
    expect(onResolve).toHaveBeenCalledWith('approve');
    fireEvent.click(screen.getByRole('button', { name: /^reject$/i }));
    expect(onResolve).toHaveBeenCalledWith('reject');
  });

  it('opens the edit form prefilled', () => {
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    expect(screen.getByLabelText(/display form/i)).toHaveValue('La cuenta, por favor');
    expect(screen.getByLabelText(/gloss/i)).toHaveValue('The bill, please');
    expect(screen.getByLabelText(/example/i)).toHaveValue('Camarero, la cuenta, por favor.');
    const avoidList = screen.getByRole('list', { name: /avoid/i });
    expect(within(avoidList).getByText('El billete, por favor')).toBeInTheDocument();
    const variantList = screen.getByRole('list', { name: /variants/i });
    expect(within(variantList).getByText('¿Me trae la cuenta?')).toBeInTheDocument();
  });

  it('removing an avoid chip and saving sends the new avoid array', async () => {
    const { onEdit } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove avoid entry El billete, por favor' }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    const edit = onEdit.mock.calls[0][0];
    expect(edit.avoid).toEqual(['La factura, por favor']);
    expect(edit.approve).toBeUndefined();
    // Unchanged fields are not sent.
    expect(edit.gloss).toBeUndefined();
  });

  it('adds a variant via the add input', () => {
    const { onEdit } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    fireEvent.change(screen.getByLabelText(/add variant/i), { target: { value: '  La cuenta, porfa ' } });
    fireEvent.click(screen.getByRole('button', { name: /^add variant$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(onEdit.mock.calls[0][0].variants).toEqual(['¿Me trae la cuenta?', 'La cuenta, porfa']);
  });

  it('Save & approve passes approve: true', () => {
    const { onEdit } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    fireEvent.change(screen.getByLabelText(/gloss/i), { target: { value: 'Check, please' } });
    fireEvent.click(screen.getByRole('button', { name: /save & approve/i }));
    expect(onEdit).toHaveBeenCalledWith({ gloss: 'Check, please', approve: true });
  });

  it('refuses to save while text typed in an add box has not been added', () => {
    const { onEdit } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    fireEvent.change(screen.getByLabelText(/add avoid entry/i), { target: { value: 'pagar la factura' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/add or clear the text/i);
    expect(onEdit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/add avoid entry/i), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/gloss/i), { target: { value: 'Check, please' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(onEdit).toHaveBeenCalledWith({ gloss: 'Check, please' });
  });

  it('shows a validation message and does not save when a value is in both lists', () => {
    const { onEdit } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    fireEvent.change(screen.getByLabelText(/add variant/i), { target: { value: 'el billete, POR FAVOR' } });
    fireEvent.click(screen.getByRole('button', { name: /^add variant$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/both variants and avoid/i);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('rejects an empty gloss', () => {
    const { onEdit } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    fireEvent.change(screen.getByLabelText(/gloss/i), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/gloss/i);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('rejects an empty display form', () => {
    const { onEdit } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    fireEvent.change(screen.getByLabelText(/display form/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/display form/i);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('rejects more than 12 avoid entries', () => {
    const { onEdit } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    const input = screen.getByLabelText(/add avoid entry/i);
    // item already has 2; add 11 more → 13
    for (let i = 0; i < 11; i++) {
      fireEvent.change(input, { target: { value: `wrong ${i}` } });
      fireEvent.click(screen.getByRole('button', { name: /^add avoid entry$/i }));
    }
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at most 12 avoid/i);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('accepts exactly 12 variants', () => {
    const { onEdit } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    const input = screen.getByLabelText(/add variant/i);
    for (let i = 0; i < 11; i++) {
      fireEvent.change(input, { target: { value: `variant ${i}` } });
      fireEvent.click(screen.getByRole('button', { name: /^add variant$/i }));
    }
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(onEdit.mock.calls[0][0].variants).toHaveLength(12);
  });

  it('rejects more than 12 variants', () => {
    const { onEdit } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    const input = screen.getByLabelText(/add variant/i);
    for (let i = 0; i < 12; i++) {
      fireEvent.change(input, { target: { value: `variant ${i}` } });
      fireEvent.click(screen.getByRole('button', { name: /^add variant$/i }));
    }
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at most 12 variants/i);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('shows the outcome note when given', () => {
    renderCard({ note: 'Already resolved by another admin.' });
    expect(screen.getByText('Already resolved by another admin.')).toBeInTheDocument();
  });
});
