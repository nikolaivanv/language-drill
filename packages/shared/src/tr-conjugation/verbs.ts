/**
 * The committed Turkish verb list behind the public conjugation pages
 * (/turkish/verbs/<slug>).
 *
 * Lexical records (`aorist`, `softens`, `special`) are the correctness-critical
 * part: a wrong value silently publishes wrong forms on every page for that verb.
 * Each was checked against Göksel & Kerslake, *Turkish: A Comprehensive Grammar*:
 *  - aorist: -Ir on polysyllabic stems; -Ir on the 13 monosyllables al- bil-
 *    bul- dur- gel- gör- kal- ol- öl- san- var- ver- vur-; -Ar on every other
 *    monosyllable (gir-, sor-, gül- included) — §8.2.3.3. Vowel-final stems take
 *    bare -r whatever the stored class; they follow `fixture.ts` (polysyllabic
 *    → 'Ir', monosyllabic ye-/de- → 'Ar'). et- keeps -Ar inside fused compounds
 *    (hisseder, kaybeder), so those store 'Ar' despite being polysyllabic.
 *  - softens: only et- (and its compounds), git-, güt-, tat- voice t → d before
 *    a vowel; "the vast majority of verbal roots are not subject to these
 *    changes" (kap- keeps p, ak- keeps k) — §2.1.
 * Lexemes of the 13 verbs in `fixture.ts` are copied from it unchanged.
 * No stem contains a circumflex vowel (â/î/û), which `lastVowel` does not handle.
 *
 * Glosses and notes were drafted with an LLM; every Turkish form a note quotes is
 * checked against engine output in `verbs.test.ts`.
 */
// Notes reviewed by: ____ (date: ____)
import { TR_SECTIONS } from './sections';
import type { TrVerbLexeme } from './types';

export type TrVerbPattern = 'regular' | 'vowel-stem' | 't-to-d' | 'r-aorist' | 'de-ye' | 'compound';

export interface TrVerbEntry extends TrVerbLexeme {
  /** = trVerbSlug(infinitive) */
  slug: string;
  /** 'to go' */
  gloss: string;
  cefr: 'A1' | 'A2' | 'B1';
  pattern: TrVerbPattern;
  /** 1–3 sentences, author-reviewed. */
  note: string;
  example?: { tr: string; en: string };
}

/** Lower-case with Turkish rules (İ → i, I → ı); spaces become hyphens. */
export function trVerbSlug(infinitive: string): string {
  return infinitive.trim().toLocaleLowerCase('tr').replace(/\s+/g, '-');
}

type Draft = Omit<TrVerbEntry, 'slug'>;

const v = (
  infinitive: string,
  aorist: TrVerbLexeme['aorist'],
  softens: boolean,
  pattern: TrVerbPattern,
  cefr: TrVerbEntry['cefr'],
  gloss: string,
  note: string,
  special?: TrVerbLexeme['special'],
): Draft => ({ infinitive, aorist, softens, pattern, cefr, gloss, note, ...(special ? { special } : {}) });

const DRAFTS: Draft[] = [
  // ── t → d softening (G&K §2.1: et-, git-, güt-, tat-) ──
  v('gitmek', 'Ar', true, 't-to-d', 'A1', 'to go',
    'The t softens to d before a vowel: gidiyorum, gider. Before a consonant it stays t: gittim. Monosyllabic, so the aorist is -Ar: gider, not *gitir.'),
  v('etmek', 'Ar', true, 't-to-d', 'A1', 'to do, to make',
    'Mostly used as a helper verb after a noun (yardım etmek, teşekkür etmek). The t softens before a vowel: ediyorum, eder; past ettim.'),
  v('tatmak', 'Ar', true, 't-to-d', 'B1', 'to taste',
    'One of the very few verbs whose t softens: tadıyor, tadar. Before a consonant the t stays: tattı.'),
  v('hissetmek', 'Ar', true, 't-to-d', 'A2', 'to feel',
    'Written as one word, his + et- with a doubled s. It conjugates exactly like etmek: hissediyorum, hisseder (aorist -Ar, not -Ir), hissettim.'),
  v('kaybetmek', 'Ar', true, 't-to-d', 'A2', 'to lose',
    'Written as one word from kayıp + et-. It conjugates like etmek: kaybediyor, kaybeder, kaybettim.'),

  // ── The 13 monosyllables with aorist -Ir (G&K §8.2.3.3) ──
  v('gelmek', 'r', false, 'r-aorist', 'A1', 'to come',
    'One of 13 one-syllable verbs whose aorist is -Ir rather than -Ar: gelir, not *geler. The negative aorist is regular: gelmez.'),
  v('görmek', 'r', false, 'r-aorist', 'A1', 'to see',
    'Aorist -Ir with rounded harmony: görür, not *görer. Present continuous: görüyorum.'),
  v('olmak', 'r', false, 'r-aorist', 'A1', 'to be, to become',
    'Aorist -Ir: olur. As one-word replies, olur means "okay, fine" and olmaz "no way, not allowed".'),
  v('almak', 'r', false, 'r-aorist', 'A1', 'to take, to buy',
    'Aorist -Ir: alır, not *alar. Present continuous: alıyorum.'),
  v('bilmek', 'r', false, 'r-aorist', 'A1', 'to know',
    'Aorist -Ir: bilir. "I don\'t know" is bilmiyorum; the negative aorist bilmem is a softer "I wouldn\'t know".'),
  v('bulmak', 'r', false, 'r-aorist', 'A1', 'to find',
    'Aorist -Ir with rounded harmony: bulur, not *bular.'),
  v('durmak', 'r', false, 'r-aorist', 'A2', 'to stop, to stand',
    'Aorist -Ir: durur, not *durar.'),
  v('kalmak', 'r', false, 'r-aorist', 'A1', 'to stay, to remain',
    'Aorist -Ir: kalır, not *kalar. The -Ir carries into the conditional too: kalırsa.'),
  v('ölmek', 'r', false, 'r-aorist', 'A2', 'to die',
    'Aorist -Ir with rounded harmony: ölür, not *öler.'),
  v('sanmak', 'r', false, 'r-aorist', 'B1', 'to think, to suppose',
    'The only one-syllable verb not ending in l or r with aorist -Ir: sanırım, not *sanarım. As a hedge, sanırım means "I think, I suppose".'),
  v('varmak', 'r', false, 'r-aorist', 'B1', 'to arrive, to reach',
    'Aorist -Ir: varır, not *varar. Takes the dative for the destination.'),
  v('vermek', 'r', false, 'r-aorist', 'A1', 'to give',
    'Aorist -Ir: verir, not *verer. Present continuous: veriyorum.'),
  v('vurmak', 'r', false, 'r-aorist', 'B1', 'to hit, to strike',
    'Aorist -Ir with rounded harmony: vurur, not *vurar.'),

  // ── Regular consonant stems ──
  v('yapmak', 'Ar', false, 'regular', 'A1', 'to do, to make',
    'One syllable, so the aorist is -Ar: yapar. The p never softens: yapıyorum.'),
  v('konuşmak', 'Ir', false, 'regular', 'A1', 'to speak, to talk',
    'Two syllables, so the aorist is -Ir: konuşur. Present continuous: konuşuyorum.'),
  v('içmek', 'Ar', false, 'regular', 'A1', 'to drink',
    'One syllable, aorist -Ar: içer. The ç never softens: içiyorum.'),
  v('ısınmak', 'Ir', false, 'regular', 'A2', 'to warm up, to get warm',
    'Two syllables, aorist -Ir: ısınır. "It\'s getting warm" is havalar ısınıyor.'),
  v('sevmek', 'Ar', false, 'regular', 'A1', 'to love, to like',
    'One syllable, aorist -Ar: sever. The present seviyorum covers both "I love" and "I like".'),
  v('yazmak', 'Ar', false, 'regular', 'A1', 'to write',
    'Aorist -Ar: yazar, which is also the noun "writer". Present continuous: yazıyorum.'),
  v('çalışmak', 'Ir', false, 'regular', 'A1', 'to work, to study',
    'Aorist -Ir: çalışır. The present çalışıyorum means both "I am working" and "I am studying".'),
  v('öğrenmek', 'Ir', false, 'regular', 'A1', 'to learn',
    'Two syllables, aorist -Ir: öğrenir. Present continuous: öğreniyorum.'),
  v('düşünmek', 'Ir', false, 'regular', 'A2', 'to think',
    'Aorist -Ir with rounded harmony: düşünür. Present continuous: düşünüyorum.'),
  v('kullanmak', 'Ir', false, 'regular', 'A2', 'to use',
    'Polysyllabic, so the aorist is -Ir: kullanır.'),
  v('getirmek', 'Ir', false, 'regular', 'A2', 'to bring',
    'Polysyllabic stems take -Ir even when they end in r: getirir. Only one-syllable stems are unpredictable.'),
  v('oturmak', 'Ir', false, 'regular', 'A1', 'to sit, to live (somewhere)',
    'Aorist -Ir: oturur. With the locative it means "to live": İstanbul\'da oturuyorum.'),
  v('unutmak', 'Ir', false, 'regular', 'A2', 'to forget',
    'The t does not soften: unutuyorum, unutur. Aorist -Ir because the stem has two syllables.'),
  v('anlatmak', 'Ir', false, 'regular', 'A2', 'to tell, to explain',
    'The t does not soften: anlatıyor, anlatır.'),
  v('göstermek', 'Ir', false, 'regular', 'A2', 'to show',
    'Polysyllabic, aorist -Ir: gösterir.'),
  v('açmak', 'Ar', false, 'regular', 'A1', 'to open',
    'Aorist -Ar: açar. The ç does not soften: açıyor.'),
  v('kalkmak', 'Ar', false, 'regular', 'A1', 'to get up, to depart',
    'Aorist -Ar: kalkar. Present continuous: kalkıyorum. Used for trains and planes leaving too.'),
  v('satmak', 'Ar', false, 'regular', 'A2', 'to sell',
    'Unlike tatmak, the t does not soften: satıyor, satar.'),
  v('tutmak', 'Ar', false, 'regular', 'A2', 'to hold, to catch',
    'The t does not soften: tutuyor, tutar.'),
  v('koşmak', 'Ar', false, 'regular', 'A2', 'to run',
    'One syllable, aorist -Ar: koşar.'),
  v('düşmek', 'Ar', false, 'regular', 'A2', 'to fall',
    'One syllable, aorist -Ar: düşer.'),
  v('girmek', 'Ar', false, 'regular', 'A1', 'to enter',
    'Ends in r but is not one of the 13 -Ir verbs: girer. Takes the dative: eve girmek.'),
  v('sormak', 'Ar', false, 'regular', 'A1', 'to ask',
    'Ends in r but takes -Ar: sorar, not *sorur.'),
  v('inmek', 'Ar', false, 'regular', 'A2', 'to go down, to get off',
    'Aorist -Ar: iner. Takes the ablative for what you get off: otobüsten inmek.'),
  v('dönmek', 'Ar', false, 'regular', 'A2', 'to return, to turn',
    'Aorist -Ar: döner.'),
  v('giymek', 'Ar', false, 'regular', 'A2', 'to put on, to wear',
    'Aorist -Ar: giyer. Present continuous: giyiyorum.'),
  v('bakmak', 'Ar', false, 'regular', 'A1', 'to look',
    'The k does not soften: bakıyor, bakar. Takes the dative: bana bak.'),
  v('çıkmak', 'Ar', false, 'regular', 'A1', 'to go out, to come out',
    'The k does not soften: çıkıyor, çıkar. The place you leave takes the ablative (evden çıkmak); where you go out to takes the dative (sokağa çıkmak).'),
  v('gülmek', 'Ar', false, 'regular', 'A2', 'to laugh',
    'Ends in l but is not one of the 13 -Ir verbs: güler.'),
  v('bitmek', 'Ar', false, 'regular', 'A2', 'to end, to run out',
    'The t does not soften: bitiyor, biter.'),
  v('yüzmek', 'Ar', false, 'regular', 'A2', 'to swim',
    'One syllable, aorist -Ar: yüzer.'),

  // ── Vowel-final stems ──
  v('beklemek', 'Ir', false, 'vowel-stem', 'A1', 'to wait, to expect',
    'Before -yor the final e becomes i: bekliyorum. The aorist is bare -r: bekler.'),
  v('okumak', 'Ir', false, 'vowel-stem', 'A1', 'to read',
    'The final u is already high, so -yor attaches directly: okuyorum. Aorist: okur.'),
  v('anlamak', 'Ir', false, 'vowel-stem', 'A1', 'to understand',
    'Before -yor the final a becomes ı: anlıyorum; negative anlamıyorum. Aorist: anlar.'),
  v('başlamak', 'Ir', false, 'vowel-stem', 'A1', 'to begin',
    'Before -yor the final a becomes ı: başlıyor. Aorist: başlar.'),
  v('istemek', 'Ir', false, 'vowel-stem', 'A1', 'to want',
    'Before -yor the final e becomes i: istiyorum. Aorist: ister.'),
  v('söylemek', 'Ir', false, 'vowel-stem', 'A1', 'to say, to tell',
    'Before -yor the final e becomes a rounded ü after ö: söylüyor. Aorist: söyler.'),
  v('oynamak', 'Ir', false, 'vowel-stem', 'A1', 'to play',
    'Before -yor the final a becomes a rounded u after o: oynuyor. Aorist: oynar.'),
  v('aramak', 'Ir', false, 'vowel-stem', 'A1', 'to look for, to call',
    'Before -yor the final a becomes ı: arıyorum. Aorist: arar. Also "to phone": seni arıyorum.'),
  v('yaşamak', 'Ir', false, 'vowel-stem', 'A1', 'to live',
    'Before -yor the final a becomes ı: yaşıyorum. Aorist: yaşar.'),
  v('uyumak', 'Ir', false, 'vowel-stem', 'A1', 'to sleep',
    'The final u is high, so -yor attaches directly: uyuyor. Aorist: uyur.'),
  v('yürümek', 'Ir', false, 'vowel-stem', 'A2', 'to walk',
    'The final ü is high, so -yor attaches directly: yürüyor. Aorist: yürür.'),
  v('dinlemek', 'Ir', false, 'vowel-stem', 'A1', 'to listen',
    'Before -yor the final e becomes i: dinliyorum. Aorist: dinler.'),
  v('izlemek', 'Ir', false, 'vowel-stem', 'A1', 'to watch',
    'Before -yor the final e becomes i: izliyorum. Aorist: izler.'),
  v('ağlamak', 'Ir', false, 'vowel-stem', 'A2', 'to cry',
    'Before -yor the final a becomes ı: ağlıyor. Aorist: ağlar.'),
  v('ödemek', 'Ir', false, 'vowel-stem', 'A2', 'to pay',
    'Before -yor the final e becomes a rounded ü after ö: ödüyorum. Aorist: öder.'),
  v('hatırlamak', 'Ir', false, 'vowel-stem', 'A2', 'to remember',
    'Before -yor the final a becomes ı: hatırlıyorum. Aorist: hatırlar.'),

  // ── de- / ye- (G&K §2.6) ──
  v('yemek', 'Ar', false, 'de-ye', 'A1', 'to eat',
    'The e of ye- becomes i before -yor and the y-initial future, ability and optative suffixes: yiyorum, yiyeceğim, yiyebilirim, yiyemem, yiyelim. Before a consonant it stays e: yedim, yemiyor, yer.', 'ye'),
  v('demek', 'Ar', false, 'de-ye', 'A1', 'to say',
    'The e of de- becomes i before -yor and the y-initial future, ability and optative suffixes: diyor, diyecek, diyebilir, diyelim. Before a consonant it stays e: dedi, demiyor, der.', 'de'),

  // ── Noun + et- compounds: the noun never changes, et- softens as usual ──
  v('yardım etmek', 'Ar', true, 'compound', 'A1', 'to help',
    'Only et- conjugates, and its t softens before a vowel: yardım ederim. Past: yardım ettim. Takes the dative: sana yardım ederim.'),
  v('teşekkür etmek', 'Ar', true, 'compound', 'A1', 'to thank',
    'The aorist teşekkür ederim is the standard "thank you"; teşekkür ederiz when speaking for a group.'),
  v('telefon etmek', 'Ar', true, 'compound', 'A2', 'to phone',
    'Only et- conjugates: telefon ediyorum, telefon eder. Takes the dative for the person called.'),
  v('devam etmek', 'Ar', true, 'compound', 'A2', 'to continue',
    'Only et- conjugates: devam ediyor, devam edecek. What you continue takes the dative.'),
  v('kabul etmek', 'Ar', true, 'compound', 'B1', 'to accept',
    'Only et- conjugates, and the negative -mA goes on et-: kabul ediyorum, kabul etmiyorum.'),
];

export const TR_VERBS: readonly TrVerbEntry[] = DRAFTS.map((d) => ({ ...d, slug: trVerbSlug(d.infinitive) }));

/** Look up a verb by slug, raw ('görmek') or percent-encoded ('g%C3%B6rmek'). */
export function findTrVerb(slug: string): TrVerbEntry | undefined {
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    return undefined;
  }
  const key = decoded.normalize('NFC');
  return TR_VERBS.find((verb) => verb.slug === key);
}

/** Pattern order for topic examples: the most instructive irregularity first. */
const TOPIC_PATTERN_ORDER: readonly TrVerbPattern[] = [
  't-to-d',
  'r-aorist',
  'regular',
  'vowel-stem',
  'de-ye',
  'compound',
];

/**
 * Example verbs for a grammar topic page: one verb per pattern first, then the
 * rest in list order, up to `max`. Empty when no verb-page section teaches the
 * topic.
 *
 * The choice rotates with the topic's position in `TR_SECTIONS` (each pattern
 * group and the remainder are read from that offset, wrapping), so the topic
 * pages link different verbs rather than all ten linking the same four — the
 * point of the row is to spread inbound links across the verb pages.
 */
export function verbsForTopic(topicSlug: string, max = 4): TrVerbEntry[] {
  const offset = TR_SECTIONS.findIndex((s) => s.topicSlug === topicSlug);
  if (offset < 0) return [];
  const firsts = TOPIC_PATTERN_ORDER.map((p) => {
    const group = TR_VERBS.filter((verb) => verb.pattern === p);
    return group.length > 0 ? group[offset % group.length] : undefined;
  }).filter((verb): verb is TrVerbEntry => verb !== undefined);
  const rest = TR_VERBS.filter((verb) => !firsts.includes(verb));
  const start = rest.length > 0 ? offset % rest.length : 0;
  return [...firsts, ...rest.slice(start), ...rest.slice(0, start)].slice(0, max);
}
