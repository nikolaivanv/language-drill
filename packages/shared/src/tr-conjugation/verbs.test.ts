import { describe, expect, it } from 'vitest';
import { conjugate } from './conjugate';
import { TR_CONJUGATION_FIXTURE } from './fixture';
import { isPublishedCell } from './published';
import { TR_SECTIONS } from './sections';
import type { TrPerson, TrPolarity } from './types';
import {
  TR_VERBS,
  findTrVerb,
  trVerbSlug,
  verbsForTopic,
  type TrVerbEntry,
  type TrVerbPattern,
} from './verbs';

const PATTERNS: TrVerbPattern[] = ['regular', 'vowel-stem', 't-to-d', 'r-aorist', 'de-ye', 'compound'];
const POLARITIES: TrPolarity[] = ['pos', 'neg'];

/** Every form a verb page shows: all published cells of every section. */
function publishedForms(v: TrVerbEntry): Set<string> {
  const out = new Set<string>();
  for (const s of TR_SECTIONS) {
    for (const person of s.persons as TrPerson[]) {
      for (const polarity of POLARITIES) {
        for (const question of s.hasQuestion ? [false, true] : [false]) {
          if (!isPublishedCell(v, s.id, person, polarity, question)) continue;
          out.add(conjugate(v, s.id, person, polarity, question));
        }
      }
    }
  }
  return out;
}

/**
 * Every Turkish form each note quotes, listed by hand. Each must appear in the
 * note and be a form the engine publishes for that verb (or the infinitive).
 * Forms the note marks wrong with a leading `*` must NOT be engine output.
 */
const NOTE_FORMS: Record<string, string[]> = {
  gitmek: ['gidiyorum', 'gider', 'gittim'],
  gelmek: ['gelir', 'gelmez'],
  görmek: ['görür', 'görüyorum'],
  olmak: ['olur', 'olmaz'],
  almak: ['alır', 'alıyorum'],
  bilmek: ['bilir', 'bilmem', 'bilmiyorum'],
  bulmak: ['bulur'],
  durmak: ['durur'],
  kalmak: ['kalır', 'kalırsa'],
  ölmek: ['ölür'],
  sanmak: ['sanırım'],
  varmak: ['varır'],
  vermek: ['verir', 'veriyorum'],
  vurmak: ['vurur'],
  yemek: ['yiyorum', 'yiyeceğim', 'yiyebilirim', 'yiyemem', 'yiyelim', 'yedim', 'yemiyor', 'yer'],
  demek: ['diyor', 'diyecek', 'diyebilir', 'diyelim', 'dedi', 'demiyor', 'der'],
  etmek: ['ediyorum', 'eder', 'ettim'],
  tatmak: ['tadıyor', 'tadar', 'tattı'],
  hissetmek: ['hissediyorum', 'hisseder', 'hissettim'],
  kaybetmek: ['kaybediyor', 'kaybeder', 'kaybettim'],
  'yardım-etmek': ['yardım ederim', 'yardım ettim'],
  'telefon-etmek': ['telefon ediyorum', 'telefon eder'],
  'teşekkür-etmek': ['teşekkür ederim', 'teşekkür ederiz'],
  'devam-etmek': ['devam ediyor', 'devam edecek'],
  'kabul-etmek': ['kabul ediyorum', 'kabul etmiyorum'],
  yapmak: ['yapar', 'yapıyorum'],
  konuşmak: ['konuşur', 'konuşuyorum'],
  içmek: ['içer', 'içiyorum'],
  ısınmak: ['ısınır', 'ısınıyor'],
  sevmek: ['sever', 'seviyorum'],
  yazmak: ['yazar', 'yazıyorum'],
  çalışmak: ['çalışır', 'çalışıyorum'],
  öğrenmek: ['öğrenir', 'öğreniyorum'],
  düşünmek: ['düşünür', 'düşünüyorum'],
  kullanmak: ['kullanır'],
  getirmek: ['getirir'],
  oturmak: ['oturur', 'oturuyorum'],
  unutmak: ['unutuyorum', 'unutur'],
  anlatmak: ['anlatıyor', 'anlatır'],
  göstermek: ['gösterir'],
  açmak: ['açar', 'açıyor'],
  kalkmak: ['kalkar', 'kalkıyorum'],
  satmak: ['satıyor', 'satar'],
  tutmak: ['tutuyor', 'tutar'],
  koşmak: ['koşar'],
  düşmek: ['düşer'],
  girmek: ['girer'],
  sormak: ['sorar'],
  inmek: ['iner'],
  dönmek: ['döner'],
  giymek: ['giyer', 'giyiyorum'],
  bakmak: ['bakıyor', 'bakar', 'bak'],
  çıkmak: ['çıkıyor', 'çıkar'],
  gülmek: ['güler'],
  bitmek: ['bitiyor', 'biter'],
  yüzmek: ['yüzer'],
  beklemek: ['bekliyorum', 'bekler'],
  okumak: ['okuyorum', 'okur'],
  anlamak: ['anlıyorum', 'anlamıyorum', 'anlar'],
  başlamak: ['başlıyor', 'başlar'],
  istemek: ['istiyorum', 'ister'],
  söylemek: ['söylüyor', 'söyler'],
  oynamak: ['oynuyor', 'oynar'],
  aramak: ['arıyorum', 'arar'],
  yaşamak: ['yaşıyorum', 'yaşar'],
  uyumak: ['uyuyor', 'uyur'],
  yürümek: ['yürüyor', 'yürür'],
  dinlemek: ['dinliyorum', 'dinler'],
  izlemek: ['izliyorum', 'izler'],
  ağlamak: ['ağlıyor', 'ağlar'],
  ödemek: ['ödüyorum', 'öder'],
  hatırlamak: ['hatırlıyorum', 'hatırlar'],
};

describe('trVerbSlug', () => {
  it('lower-cases with Turkish rules', () => {
    expect(trVerbSlug('İçmek')).toBe('içmek');
    expect(trVerbSlug('IŞIK')).toBe('ışık');
  });

  it('joins compounds with a hyphen', () => {
    expect(trVerbSlug('yardım etmek')).toBe('yardım-etmek');
  });
});

describe('TR_VERBS', () => {
  it('has 50–80 verbs', () => {
    expect(TR_VERBS.length).toBeGreaterThanOrEqual(50);
    expect(TR_VERBS.length).toBeLessThanOrEqual(80);
  });

  it('has unique slugs equal to trVerbSlug(infinitive)', () => {
    const slugs = TR_VERBS.map((v) => v.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const v of TR_VERBS) expect(v.slug).toBe(trVerbSlug(v.infinitive));
  });

  it('includes all 13 -r aorist stems (G&K §8.2.3.3) with aorist r', () => {
    const rStems = ['al', 'bil', 'bul', 'dur', 'gel', 'gör', 'kal', 'ol', 'öl', 'san', 'var', 'ver', 'vur'];
    for (const stem of rStems) {
      const v = TR_VERBS.find((x) => x.infinitive === `${stem}m${/[aıou]/.test(stem) ? 'a' : 'e'}k`);
      expect(v, stem).toBeDefined();
      expect(v!.aorist, stem).toBe('r');
      expect(v!.pattern, stem).toBe('r-aorist');
    }
    expect(TR_VERBS.filter((v) => v.aorist === 'r')).toHaveLength(13);
  });

  it('only marks G&K §2.1 t→d verbs (et-, git-, güt-, tat-) as softening', () => {
    for (const v of TR_VERBS) {
      const stem = v.infinitive.split(' ').pop()!.replace(/m[ae]k$/, '');
      // et- and its fused compounds (hisset-, kaybet-); no listed non-et- stem ends in -et.
      const isTd = ['git', 'güt', 'tat'].includes(stem) || stem.endsWith('et');
      expect(v.softens, v.infinitive).toBe(isTd);
    }
  });

  it('reuses the hand-verified fixture lexemes', () => {
    for (const [inf, { lexeme }] of Object.entries(TR_CONJUGATION_FIXTURE)) {
      const v = TR_VERBS.find((x) => x.infinitive === inf);
      expect(v, inf).toBeDefined();
      expect({ aorist: v!.aorist, softens: v!.softens, special: v!.special }).toEqual({
        aorist: lexeme.aorist,
        softens: lexeme.softens,
        special: lexeme.special,
      });
    }
  });

  it('has no circumflex vowels (lastVowel does not handle them)', () => {
    for (const v of TR_VERBS) expect(v.infinitive, v.infinitive).not.toMatch(/[âîû]/);
  });

  it('covers every pattern, with ≥ 2 compounds', () => {
    for (const p of PATTERNS) expect(TR_VERBS.some((v) => v.pattern === p), p).toBe(true);
    expect(TR_VERBS.filter((v) => v.pattern === 'compound').length).toBeGreaterThanOrEqual(2);
  });

  it('assigns patterns consistently with the lexical record', () => {
    for (const v of TR_VERBS) {
      const compound = v.infinitive.includes(' ');
      const stem = v.infinitive.split(' ').pop()!.replace(/m[ae]k$/, '');
      const expected: TrVerbPattern = compound
        ? 'compound'
        : v.special
          ? 'de-ye'
          : v.aorist === 'r'
            ? 'r-aorist'
            : v.softens
              ? 't-to-d'
              : /[aeıioöuü]$/.test(stem)
                ? 'vowel-stem'
                : 'regular';
      expect(v.pattern, v.infinitive).toBe(expected);
    }
  });

  it('has a non-empty gloss and a note of at most 300 chars', () => {
    for (const v of TR_VERBS) {
      expect(v.gloss, v.infinitive).toMatch(/^to /);
      expect(v.note.trim().length, v.infinitive).toBeGreaterThan(0);
      expect(v.note.length, v.infinitive).toBeLessThanOrEqual(300);
    }
  });

  it.each(TR_VERBS.map((v) => [v.slug, v] as const))(
    '%s conjugates every published cell with no archiphoneme left',
    (_slug, v) => {
      const forms = publishedForms(v);
      expect(forms.size).toBeGreaterThan(0);
      for (const f of forms) expect(f, f).not.toMatch(/[AIDC]|\(/);
    },
  );
});

describe('note forms', () => {
  it('lists the quoted forms of every note', () => {
    expect(Object.keys(NOTE_FORMS).sort()).toEqual(TR_VERBS.map((v) => v.slug).sort());
  });

  it.each(TR_VERBS.map((v) => [v.slug, v] as const))('%s note quotes only engine forms', (slug, v) => {
    const forms = publishedForms(v);
    for (const f of NOTE_FORMS[slug] ?? []) {
      expect(v.note, `${slug}: note lacks ${f}`).toContain(f);
      expect(forms.has(f) || f === v.infinitive, `${slug}: engine does not publish ${f}`).toBe(true);
    }
    for (const [, bad] of v.note.matchAll(/\*([a-zçğıöşü]+)/g)) {
      expect(forms.has(bad!), `${slug}: starred ${bad} is engine output`).toBe(false);
    }
  });
});

describe('findTrVerb', () => {
  it('accepts raw and percent-encoded slugs', () => {
    expect(findTrVerb('görmek')?.infinitive).toBe('görmek');
    expect(findTrVerb('g%C3%B6rmek')?.infinitive).toBe('görmek');
    expect(findTrVerb('yardım-etmek')?.infinitive).toBe('yardım etmek');
    expect(findTrVerb('yard%C4%B1m-etmek')?.infinitive).toBe('yardım etmek');
  });

  it('returns undefined for an unknown or malformed slug', () => {
    expect(findTrVerb('nope')).toBeUndefined();
    expect(findTrVerb('%E0%A4%A')).toBeUndefined();
  });
});

describe('verbsForTopic', () => {
  it('returns one verb per pattern first, default max 4', () => {
    const vs = verbsForTopic('a2-aorist');
    expect(vs).toHaveLength(4);
    expect(new Set(vs.map((v) => v.pattern)).size).toBe(4);
  });

  it('covers all six patterns before repeating one', () => {
    const vs = verbsForTopic('a1-future', 8);
    expect(vs).toHaveLength(8);
    expect(new Set(vs.slice(0, 6).map((v) => v.pattern)).size).toBe(6);
    expect(new Set(vs.map((v) => v.slug)).size).toBe(8);
  });

  it('returns nothing for a topic that is not a verb-page section', () => {
    expect(verbsForTopic('a1-noun-plural')).toEqual([]);
  });

  it('rotates the examples by topic, so topic pages do not all link the same verbs', () => {
    const topics = [...new Set(TR_SECTIONS.map((s) => s.topicSlug))];
    const sets = topics.map((t) => verbsForTopic(t).map((v) => v.slug).join(','));
    expect(new Set(sets).size).toBe(topics.length);
    const linked = new Set(topics.flatMap((t) => verbsForTopic(t).map((v) => v.slug)));
    expect(linked.size).toBeGreaterThan(4 * 2);
  });

  it('is deterministic for a topic', () => {
    expect(verbsForTopic('a2-aorist')).toEqual(verbsForTopic('a2-aorist'));
  });
});
