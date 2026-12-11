import { describe, expect, it } from 'vitest';
import {
  PHRASE_TARGET_GENERATION_PROMPT_VERSION,
  PHRASE_TARGET_GENERATION_SYSTEM_PROMPT_TEMPLATE,
  PHRASE_TARGET_GENERATION_TOOL,
  PHRASE_TARGET_VALIDATION_PROMPT_VERSION,
  PHRASE_TARGET_VALIDATION_SYSTEM_PROMPT_TEMPLATE,
  PHRASE_TARGET_VALIDATION_TOOL,
  buildPhraseTargetUserPrompt,
  buildPhraseValidationUserPrompt,
  type PhraseCandidate,
} from './phrase-target-prompts';

const candidate = (phrase: string): PhraseCandidate => ({
  phrase,
  displayForm: phrase,
  gloss: 'to make a mistake',
  variants: [],
  avoid: ['hacer un error'],
  exampleSentence: 'Cometí un error.',
});

// Every object schema must be strict-mode compatible.
function assertStrict(schema: any): void {
  if (schema?.type === 'object') {
    expect(schema.additionalProperties).toBe(false);
    expect([...schema.required].sort()).toEqual(Object.keys(schema.properties).sort());
    Object.values(schema.properties).forEach(assertStrict);
  }
  if (schema?.type === 'array') assertStrict(schema.items);
}

describe('phrase-target prompts', () => {
  it('versions are dated surface tags', () => {
    expect(PHRASE_TARGET_GENERATION_PROMPT_VERSION).toBe('phrase-target-generate@2026-12-11');
    expect(PHRASE_TARGET_VALIDATION_PROMPT_VERSION).toBe('phrase-target-validate@2026-12-11a');
  });

  it('generation template exposes every substitution slot', () => {
    for (const slot of ['languageName', 'cefrLevel', 'topicName', 'topicDescription', 'count']) {
      expect(PHRASE_TARGET_GENERATION_SYSTEM_PROMPT_TEMPLATE).toContain(`{{${slot}}}`);
    }
  });

  it('validation template exposes its slots', () => {
    for (const slot of ['languageName', 'cefrLevel', 'topicName', 'topicDescription']) {
      expect(PHRASE_TARGET_VALIDATION_SYSTEM_PROMPT_TEMPLATE).toContain(`{{${slot}}}`);
    }
  });

  it('user prompt lists every already-listed phrase', () => {
    const out = buildPhraseTargetUserPrompt({ avoidPhrases: ['cometer un error', 'dar las gracias'] });
    expect(out).toContain('cometer un error');
    expect(out).toContain('dar las gracias');
  });

  it('user prompt works with no existing phrases', () => {
    expect(buildPhraseTargetUserPrompt({ avoidPhrases: [] })).not.toContain('already');
  });

  it('validation user prompt numbers candidates from 0', () => {
    const out = buildPhraseValidationUserPrompt([candidate('cometer un error'), candidate('dar las gracias')]);
    expect(out).toContain('0.');
    expect(out).toContain('1.');
    expect(out).toContain('cometer un error');
    expect(out).toContain('dar las gracias');
    expect(out).toContain('hacer un error');
  });

  it('tools are strict-compatible with the expected shapes', () => {
    assertStrict(PHRASE_TARGET_GENERATION_TOOL.input_schema);
    assertStrict(PHRASE_TARGET_VALIDATION_TOOL.input_schema);
    const props = PHRASE_TARGET_GENERATION_TOOL.input_schema.properties as any;
    expect(Object.keys(props)).toEqual(['phrases']);
    expect(Object.keys(props.phrases.items.properties).sort()).toEqual(
      ['avoid', 'displayForm', 'exampleSentence', 'gloss', 'phrase', 'variants'],
    );
    const v = PHRASE_TARGET_VALIDATION_TOOL.input_schema.properties as any;
    expect(Object.keys(v.verdicts.items.properties).sort()).toEqual(['avoid', 'index', 'keep', 'reason', 'variants']);
  });
});
