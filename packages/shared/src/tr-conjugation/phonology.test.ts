import { describe, expect, it } from 'vitest';
import {
  attach,
  harmony2,
  harmony4,
  isVoiceless,
  lastVowel,
  soften,
  splitCompound,
  stemOf,
} from './phonology';

describe('tr phonology', () => {
  it('splits compound infinitives', () => {
    expect(splitCompound('yardım etmek')).toEqual({ prefix: 'yardım ', verb: 'etmek' });
    expect(splitCompound('gitmek')).toEqual({ prefix: '', verb: 'gitmek' });
  });

  it('strips the infinitive ending', () => {
    expect(stemOf('gitmek')).toBe('git');
    expect(stemOf('okumak')).toBe('oku');
  });

  it('finds the last vowel and harmony', () => {
    expect(lastVowel('gör')).toBe('ö');
    expect(lastVowel('st')).toBeNull();
    expect(harmony2('gel')).toBe('e');
    expect(harmony2('oku')).toBe('a');
    expect(harmony4('ısın')).toBe('ı');
    expect(harmony4('iç')).toBe('i');
    expect(harmony4('gör')).toBe('ü');
    expect(harmony4('oku')).toBe('u');
  });

  it('knows voiceless consonants', () => {
    for (const c of 'fstkçşhp') expect(isVoiceless(c)).toBe(true);
    expect(isVoiceless('d')).toBe(false);
    expect(isVoiceless('a')).toBe(false);
  });

  it('attaches suffixes with archiphonemes', () => {
    expect(attach('git', 'DI')).toBe('gitti');
    expect(attach('gel', 'DI')).toBe('geldi');
    expect(attach('oku', '(y)AcAk')).toBe('okuyacak');
    expect(attach('gel', '(y)AcAk')).toBe('gelecek');
    expect(attach('iç', 'Iyor')).toBe('içiyor');
    expect(attach('ısın', 'Iyor')).toBe('ısınıyor');
    expect(attach('git', 'CA')).toBe('gitçe');
    expect(attach('gel', 'CA')).toBe('gelce');
    expect(attach('oku', '(s)I')).toBe('okusu');
    expect(attach('gel', '(s)I')).toBe('geli');
    expect(attach('oku', '(I)n')).toBe('okun');
    expect(attach('gel', '(I)n')).toBe('gelin');
    expect(attach('oku', '(n)A')).toBe('okuna');
    expect(attach('gel', '(n)A')).toBe('gele');
  });

  it('applies rounded harmony to I', () => {
    expect(attach('gör', 'Iyor')).toBe('görüyor');
    expect(attach('ol', 'Iyor')).toBe('oluyor');
  });

  it('keeps the (y) buffer before a vowel-initial suffix on a vowel-final base', () => {
    expect(attach('gitmeli', '(y)Im')).toBe('gitmeliyim');
    expect(attach('oku', '(y)Abil')).toBe('okuyabil');
    expect(attach('bekle', '(y)In')).toBe('bekleyin');
  });

  it('throws on an unclosed buffer parenthesis', () => {
    expect(() => attach('gel', '(y')).toThrow();
  });

  it('softens final stops', () => {
    expect(soften('git')).toBe('gid');
    expect(soften('yap')).toBe('yab');
    expect(soften('ek')).toBe('eğ');
    expect(soften('ac')).toBe('ac');
    expect(soften('koç')).toBe('koc');
    expect(soften('gel')).toBe('gel');
  });
});
