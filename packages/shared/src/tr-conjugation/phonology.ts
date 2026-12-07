const BACK = 'aıou';
const ROUNDED = 'oöuü';
const VOWELS = 'aeıioöuü';
const VOICELESS = 'fstkçşhp';

const lower = (s: string): string => s.toLocaleLowerCase('tr');

export function splitCompound(infinitive: string): { prefix: string; verb: string } {
  const i = infinitive.lastIndexOf(' ');
  if (i === -1) return { prefix: '', verb: infinitive };
  return { prefix: infinitive.slice(0, i + 1), verb: infinitive.slice(i + 1) };
}

export function stemOf(verb: string): string {
  return verb.replace(/m[ae]k$/, '');
}

export function lastVowel(s: string): string | null {
  const chars = [...lower(s)];
  for (let i = chars.length - 1; i >= 0; i--) {
    if (VOWELS.includes(chars[i]!)) return chars[i]!;
  }
  return null;
}

export function harmony2(s: string): 'e' | 'a' {
  const v = lastVowel(s);
  return v !== null && BACK.includes(v) ? 'a' : 'e';
}

export function harmony4(s: string): 'i' | 'ı' | 'u' | 'ü' {
  const v = lastVowel(s);
  if (v === null) return 'i';
  const back = BACK.includes(v);
  const rounded = ROUNDED.includes(v);
  if (back) return rounded ? 'u' : 'ı';
  return rounded ? 'ü' : 'i';
}

export function isVoiceless(ch: string): boolean {
  return ch.length > 0 && VOICELESS.includes(lower(ch));
}

function endsInVowel(s: string): boolean {
  const last = [...lower(s)].pop();
  return last !== undefined && VOWELS.includes(last);
}

/**
 * Attach `suffix` to `base`, resolving archiphonemes against the text built so far:
 * A (e/a), I (i/ı/u/ü), D (d/t), C (c/ç), and buffers (y)/(n)/(s) (kept after a
 * vowel, dropped after a consonant) and (I) (dropped after a vowel).
 */
export function attach(base: string, suffix: string): string {
  let out = base;
  for (let i = 0; i < suffix.length; i++) {
    const ch = suffix[i]!;
    if (ch === '(') {
      const end = suffix.indexOf(')', i);
      if (end === -1) throw new Error(`attach: unclosed "(" in suffix "${suffix}"`);
      const inner = suffix.slice(i + 1, end);
      i = end;
      if (inner === 'I') {
        if (!endsInVowel(out)) out += harmony4(out);
      } else if (endsInVowel(out)) {
        out += inner;
      }
    } else if (ch === 'A') {
      out += harmony2(out);
    } else if (ch === 'I') {
      out += harmony4(out);
    } else if (ch === 'D') {
      out += isVoiceless([...out].pop() ?? '') ? 't' : 'd';
    } else if (ch === 'C') {
      out += isVoiceless([...out].pop() ?? '') ? 'ç' : 'c';
    } else {
      out += ch;
    }
  }
  return out;
}

const SOFTENING: Record<string, string> = { t: 'd', k: 'ğ', p: 'b', ç: 'c' };

export function soften(stem: string): string {
  const last = stem.slice(-1);
  const soft = SOFTENING[last];
  return soft ? stem.slice(0, -1) + soft : stem;
}
