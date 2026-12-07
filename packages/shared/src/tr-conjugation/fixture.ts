/**
 * Hand-written reference conjugations — the correctness gate for `conjugate`.
 *
 * Every form below was typed by hand from Göksel & Kerslake, *Turkish: A
 * Comprehensive Grammar* (G&K) and standard Turkish orthography. NONE of it was
 * produced by running the engine, and a mismatch must be resolved by re-checking
 * the grammar — never by pasting engine output here.
 *
 * Layout: each row is the forms for one (section, polarity, question) in the
 * section's person order, separated by `/`. `null` marks a cell left out on
 * purpose (see the `// unsettled:` comment beside it).
 *
 * Sources per rule group:
 *  - Person markers: group 1 (-m -n -Ø -k -nIz -lAr) after -DI / -sA / -(y)DI /
 *    -(y)sA; group 2 (-(y)Im -sIn -Ø -(y)Iz -sInIz -lAr) after -mIş, -(A/I)r,
 *    -(y)AcAK, -(I)yor, -mAlI — §8.4. Future -k → -ğ before a vowel — §8.2.3.3.
 *  - -(I)yor: stem-final a/e raised to a harmonising high vowel (bekliyor),
 *    -mA + -(I)yor → -mIyor (gitmiyor, görmüyor) — §8.2.2, §8.2.3.3.
 *  - Aorist allomorphs: -Ir on polysyllables, -Ir on al- bil- bul- dur- gel-
 *    gör- kal- ol- öl- var- ver- vur- san-, -Ar on other monosyllables; negative
 *    -mAz, 1sg -mAm / 1pl -mAyIz with no copula — §8.2.3.3 (table for bak-).
 *  - -(y)AcAK, -mIş, -mAlI: §8.2.3.3. Ability -(y)Abil / impossibility
 *    -(y)AmA + aorist — §8.2.3.1, §8.2.3.2, §21.4.2.1.
 *  - Imperative 2sg bare stem / 2pl -(y)In — §8.4 group 4, §21.4.4.2.
 *  - Optative 1sg -(y)AyIm / 1pl -(y)AlIm and their questions (edeyim mi,
 *    göstermeyelim mi) — §8.4 group 3, §21.4.4.3.
 *  - Past continuous -(I)yor + -(y)DI + group 1; 3pl -lAr between the position-3
 *    suffix and the copula (gidiyorlardı) — §8.3.2, §8.4 (iii).
 *  - Real conditional = aorist + -(y)sA + group 1 (gelirse, gelmezse); negative
 *    aorist keeps -z before a copular marker — §8.2.3.3 table, §8.3.2; 3pl -lAr
 *    before the copula (gelirlerse) — §8.4 (iii).
 *  - Question particle mI: a separate word harmonising with the last vowel; it
 *    PRECEDES group-2 person markers except 3pl (gidiyor musun, gidiyorlar mı)
 *    and precedes the copula -(y)DI (gidiyor muydum); it FOLLOWS group-1 and
 *    group-3 markers (gittin mi, gideyim mi) — §11.1.1.5, §19.1.1.1. Negative
 *    aorist + mI keeps -z (yetişmez miyiz, §27).
 *  - de- / ye- → di- / yi-. G&K attests the spelled raising only before
 *    -(y)AcAK (yiyecek), -(y)An (diyen), -(y)IncA and 1sg optative -(y)AyIm
 *    (§2.6); diyor / yiyor follow from the -(I)yor a/e-raising rule (§8.2.3.3).
 *    The raising before 1pl optative -(y)AlIm (diyelim, yiyelim), ability
 *    -(y)Abil (yiyebilir) and impossibility -(y)AmA (yiyemem) is NOT stated by
 *    G&K; those cells rest on standard usage / TDK spelling.
 */
import type { TrPerson, TrPolarity, TrSectionId, TrVerbLexeme } from './types';

export type TrFixtureCell = [TrSectionId, TrPerson, TrPolarity, boolean, string];

const ALL: readonly TrPerson[] = ['1sg', '2sg', '3sg', '1pl', '2pl', '3pl'];
const IMPERATIVE: readonly TrPerson[] = ['2sg', '2pl'];
const OPTATIVE: readonly TrPerson[] = ['1sg', '1pl'];

/** One row of forms, `/`-separated, in person order; `null` = left out. */
type Row = string;
type Cell = string | null;

interface VerbTable {
  pc: { pos: Row; posQ: Row; neg: Row; negQ: Row };
  past: { pos: Row; posQ: Row; neg: Row; negQ: Row };
  fut: { pos: Row; posQ: Row; neg: Row; negQ: Row };
  /** [2sg, 2pl] */
  imp: { pos: readonly [Cell, Cell]; neg: readonly [Cell, Cell] };
  aor: { pos: Row; posQ: Row; neg: Row; negQ: Row };
  rp: { pos: Row; posQ: Row; neg: Row; negQ: Row };
  /** [1sg, 1pl] */
  opt: { pos: Row; posQ: Row; neg: Row; negQ: Row };
  abil: { pos: Row; posQ: Row; neg: Row; negQ: Row };
  nec: { pos: Row; posQ: Row; neg: Row; negQ: Row };
  pcont: { pos: Row; posQ: Row; neg: Row; negQ: Row };
  rc: { pos: Row; neg: Row };
}

function expandRow(
  section: TrSectionId,
  persons: readonly TrPerson[],
  polarity: TrPolarity,
  question: boolean,
  forms: readonly Cell[],
): TrFixtureCell[] {
  if (forms.length !== persons.length) {
    throw new Error(`fixture ${section} ${polarity} q=${question}: ${forms.length} forms for ${persons.length} persons`);
  }
  const out: TrFixtureCell[] = [];
  forms.forEach((form, i) => {
    if (form !== null) out.push([section, persons[i]!, polarity, question, form]);
  });
  return out;
}

const split = (row: Row): string[] => row.split('/');

function quad(
  section: TrSectionId,
  persons: readonly TrPerson[],
  t: { pos: Row; posQ: Row; neg: Row; negQ: Row },
): TrFixtureCell[] {
  return [
    ...expandRow(section, persons, 'pos', false, split(t.pos)),
    ...expandRow(section, persons, 'pos', true, split(t.posQ)),
    ...expandRow(section, persons, 'neg', false, split(t.neg)),
    ...expandRow(section, persons, 'neg', true, split(t.negQ)),
  ];
}

function cellsOf(t: VerbTable): TrFixtureCell[] {
  return [
    ...quad('present-continuous', ALL, t.pc),
    ...quad('past', ALL, t.past),
    ...quad('future', ALL, t.fut),
    ...expandRow('imperative', IMPERATIVE, 'pos', false, t.imp.pos),
    ...expandRow('imperative', IMPERATIVE, 'neg', false, t.imp.neg),
    ...quad('aorist', ALL, t.aor),
    ...quad('reported-past', ALL, t.rp),
    ...quad('optative', OPTATIVE, t.opt),
    ...quad('ability', ALL, t.abil),
    ...quad('necessity', ALL, t.nec),
    ...quad('past-continuous', ALL, t.pcont),
    ...expandRow('real-conditional', ALL, 'pos', false, split(t.rc.pos)),
    ...expandRow('real-conditional', ALL, 'neg', false, split(t.rc.neg)),
  ];
}

const TABLES: Record<string, { lexeme: TrVerbLexeme; table: VerbTable }> = {
  // t→d before a vowel (gidiyor, gidecek, gider); -Ar aorist — §2.2 (voicing), §8.2.3.3.
  gitmek: {
    lexeme: { infinitive: 'gitmek', aorist: 'Ar', softens: true },
    table: {
      pc: {
        pos: 'gidiyorum/gidiyorsun/gidiyor/gidiyoruz/gidiyorsunuz/gidiyorlar',
        posQ: 'gidiyor muyum/gidiyor musun/gidiyor mu/gidiyor muyuz/gidiyor musunuz/gidiyorlar mı',
        neg: 'gitmiyorum/gitmiyorsun/gitmiyor/gitmiyoruz/gitmiyorsunuz/gitmiyorlar',
        negQ: 'gitmiyor muyum/gitmiyor musun/gitmiyor mu/gitmiyor muyuz/gitmiyor musunuz/gitmiyorlar mı',
      },
      past: {
        pos: 'gittim/gittin/gitti/gittik/gittiniz/gittiler',
        posQ: 'gittim mi/gittin mi/gitti mi/gittik mi/gittiniz mi/gittiler mi',
        neg: 'gitmedim/gitmedin/gitmedi/gitmedik/gitmediniz/gitmediler',
        negQ: 'gitmedim mi/gitmedin mi/gitmedi mi/gitmedik mi/gitmediniz mi/gitmediler mi',
      },
      fut: {
        pos: 'gideceğim/gideceksin/gidecek/gideceğiz/gideceksiniz/gidecekler',
        posQ: 'gidecek miyim/gidecek misin/gidecek mi/gidecek miyiz/gidecek misiniz/gidecekler mi',
        neg: 'gitmeyeceğim/gitmeyeceksin/gitmeyecek/gitmeyeceğiz/gitmeyeceksiniz/gitmeyecekler',
        negQ: 'gitmeyecek miyim/gitmeyecek misin/gitmeyecek mi/gitmeyecek miyiz/gitmeyecek misiniz/gitmeyecekler mi',
      },
      imp: { pos: ['git', 'gidin'], neg: ['gitme', 'gitmeyin'] },
      aor: {
        pos: 'giderim/gidersin/gider/gideriz/gidersiniz/giderler',
        posQ: 'gider miyim/gider misin/gider mi/gider miyiz/gider misiniz/giderler mi',
        neg: 'gitmem/gitmezsin/gitmez/gitmeyiz/gitmezsiniz/gitmezler',
        negQ: 'gitmez miyim/gitmez misin/gitmez mi/gitmez miyiz/gitmez misiniz/gitmezler mi',
      },
      rp: {
        pos: 'gitmişim/gitmişsin/gitmiş/gitmişiz/gitmişsiniz/gitmişler',
        posQ: 'gitmiş miyim/gitmiş misin/gitmiş mi/gitmiş miyiz/gitmiş misiniz/gitmişler mi',
        neg: 'gitmemişim/gitmemişsin/gitmemiş/gitmemişiz/gitmemişsiniz/gitmemişler',
        negQ: 'gitmemiş miyim/gitmemiş misin/gitmemiş mi/gitmemiş miyiz/gitmemiş misiniz/gitmemişler mi',
      },
      opt: {
        pos: 'gideyim/gidelim',
        posQ: 'gideyim mi/gidelim mi',
        neg: 'gitmeyeyim/gitmeyelim',
        negQ: 'gitmeyeyim mi/gitmeyelim mi',
      },
      abil: {
        pos: 'gidebilirim/gidebilirsin/gidebilir/gidebiliriz/gidebilirsiniz/gidebilirler',
        posQ: 'gidebilir miyim/gidebilir misin/gidebilir mi/gidebilir miyiz/gidebilir misiniz/gidebilirler mi',
        neg: 'gidemem/gidemezsin/gidemez/gidemeyiz/gidemezsiniz/gidemezler',
        negQ: 'gidemez miyim/gidemez misin/gidemez mi/gidemez miyiz/gidemez misiniz/gidemezler mi',
      },
      nec: {
        pos: 'gitmeliyim/gitmelisin/gitmeli/gitmeliyiz/gitmelisiniz/gitmeliler',
        posQ: 'gitmeli miyim/gitmeli misin/gitmeli mi/gitmeli miyiz/gitmeli misiniz/gitmeliler mi',
        neg: 'gitmemeliyim/gitmemelisin/gitmemeli/gitmemeliyiz/gitmemelisiniz/gitmemeliler',
        negQ: 'gitmemeli miyim/gitmemeli misin/gitmemeli mi/gitmemeli miyiz/gitmemeli misiniz/gitmemeliler mi',
      },
      pcont: {
        pos: 'gidiyordum/gidiyordun/gidiyordu/gidiyorduk/gidiyordunuz/gidiyorlardı',
        posQ: 'gidiyor muydum/gidiyor muydun/gidiyor muydu/gidiyor muyduk/gidiyor muydunuz/gidiyorlar mıydı',
        neg: 'gitmiyordum/gitmiyordun/gitmiyordu/gitmiyorduk/gitmiyordunuz/gitmiyorlardı',
        negQ: 'gitmiyor muydum/gitmiyor muydun/gitmiyor muydu/gitmiyor muyduk/gitmiyor muydunuz/gitmiyorlar mıydı',
      },
      rc: {
        pos: 'gidersem/gidersen/giderse/gidersek/giderseniz/giderlerse',
        neg: 'gitmezsem/gitmezsen/gitmezse/gitmezsek/gitmezseniz/gitmezlerse',
      },
    },
  },

  // -Ir aorist monosyllable (§8.2.3.3 list), front unrounded.
  gelmek: {
    lexeme: { infinitive: 'gelmek', aorist: 'r', softens: false },
    table: {
      pc: {
        pos: 'geliyorum/geliyorsun/geliyor/geliyoruz/geliyorsunuz/geliyorlar',
        posQ: 'geliyor muyum/geliyor musun/geliyor mu/geliyor muyuz/geliyor musunuz/geliyorlar mı',
        neg: 'gelmiyorum/gelmiyorsun/gelmiyor/gelmiyoruz/gelmiyorsunuz/gelmiyorlar',
        negQ: 'gelmiyor muyum/gelmiyor musun/gelmiyor mu/gelmiyor muyuz/gelmiyor musunuz/gelmiyorlar mı',
      },
      past: {
        pos: 'geldim/geldin/geldi/geldik/geldiniz/geldiler',
        posQ: 'geldim mi/geldin mi/geldi mi/geldik mi/geldiniz mi/geldiler mi',
        neg: 'gelmedim/gelmedin/gelmedi/gelmedik/gelmediniz/gelmediler',
        negQ: 'gelmedim mi/gelmedin mi/gelmedi mi/gelmedik mi/gelmediniz mi/gelmediler mi',
      },
      fut: {
        pos: 'geleceğim/geleceksin/gelecek/geleceğiz/geleceksiniz/gelecekler',
        posQ: 'gelecek miyim/gelecek misin/gelecek mi/gelecek miyiz/gelecek misiniz/gelecekler mi',
        neg: 'gelmeyeceğim/gelmeyeceksin/gelmeyecek/gelmeyeceğiz/gelmeyeceksiniz/gelmeyecekler',
        negQ: 'gelmeyecek miyim/gelmeyecek misin/gelmeyecek mi/gelmeyecek miyiz/gelmeyecek misiniz/gelmeyecekler mi',
      },
      imp: { pos: ['gel', 'gelin'], neg: ['gelme', 'gelmeyin'] },
      aor: {
        pos: 'gelirim/gelirsin/gelir/geliriz/gelirsiniz/gelirler',
        posQ: 'gelir miyim/gelir misin/gelir mi/gelir miyiz/gelir misiniz/gelirler mi',
        neg: 'gelmem/gelmezsin/gelmez/gelmeyiz/gelmezsiniz/gelmezler',
        negQ: 'gelmez miyim/gelmez misin/gelmez mi/gelmez miyiz/gelmez misiniz/gelmezler mi',
      },
      rp: {
        pos: 'gelmişim/gelmişsin/gelmiş/gelmişiz/gelmişsiniz/gelmişler',
        posQ: 'gelmiş miyim/gelmiş misin/gelmiş mi/gelmiş miyiz/gelmiş misiniz/gelmişler mi',
        neg: 'gelmemişim/gelmemişsin/gelmemiş/gelmemişiz/gelmemişsiniz/gelmemişler',
        negQ: 'gelmemiş miyim/gelmemiş misin/gelmemiş mi/gelmemiş miyiz/gelmemiş misiniz/gelmemişler mi',
      },
      opt: {
        pos: 'geleyim/gelelim',
        posQ: 'geleyim mi/gelelim mi',
        neg: 'gelmeyeyim/gelmeyelim',
        negQ: 'gelmeyeyim mi/gelmeyelim mi',
      },
      abil: {
        pos: 'gelebilirim/gelebilirsin/gelebilir/gelebiliriz/gelebilirsiniz/gelebilirler',
        posQ: 'gelebilir miyim/gelebilir misin/gelebilir mi/gelebilir miyiz/gelebilir misiniz/gelebilirler mi',
        neg: 'gelemem/gelemezsin/gelemez/gelemeyiz/gelemezsiniz/gelemezler',
        negQ: 'gelemez miyim/gelemez misin/gelemez mi/gelemez miyiz/gelemez misiniz/gelemezler mi',
      },
      nec: {
        pos: 'gelmeliyim/gelmelisin/gelmeli/gelmeliyiz/gelmelisiniz/gelmeliler',
        posQ: 'gelmeli miyim/gelmeli misin/gelmeli mi/gelmeli miyiz/gelmeli misiniz/gelmeliler mi',
        neg: 'gelmemeliyim/gelmemelisin/gelmemeli/gelmemeliyiz/gelmemelisiniz/gelmemeliler',
        negQ: 'gelmemeli miyim/gelmemeli misin/gelmemeli mi/gelmemeli miyiz/gelmemeli misiniz/gelmemeliler mi',
      },
      pcont: {
        pos: 'geliyordum/geliyordun/geliyordu/geliyorduk/geliyordunuz/geliyorlardı',
        posQ: 'geliyor muydum/geliyor muydun/geliyor muydu/geliyor muyduk/geliyor muydunuz/geliyorlar mıydı',
        neg: 'gelmiyordum/gelmiyordun/gelmiyordu/gelmiyorduk/gelmiyordunuz/gelmiyorlardı',
        negQ: 'gelmiyor muydum/gelmiyor muydun/gelmiyor muydu/gelmiyor muyduk/gelmiyor muydunuz/gelmiyorlar mıydı',
      },
      rc: {
        pos: 'gelirsem/gelirsen/gelirse/gelirsek/gelirseniz/gelirlerse',
        neg: 'gelmezsem/gelmezsen/gelmezse/gelmezsek/gelmezseniz/gelmezlerse',
      },
    },
  },

  // Back unrounded, -Ar aorist, p does not soften (yapıyor, yapar).
  yapmak: {
    lexeme: { infinitive: 'yapmak', aorist: 'Ar', softens: false },
    table: {
      pc: {
        pos: 'yapıyorum/yapıyorsun/yapıyor/yapıyoruz/yapıyorsunuz/yapıyorlar',
        posQ: 'yapıyor muyum/yapıyor musun/yapıyor mu/yapıyor muyuz/yapıyor musunuz/yapıyorlar mı',
        neg: 'yapmıyorum/yapmıyorsun/yapmıyor/yapmıyoruz/yapmıyorsunuz/yapmıyorlar',
        negQ: 'yapmıyor muyum/yapmıyor musun/yapmıyor mu/yapmıyor muyuz/yapmıyor musunuz/yapmıyorlar mı',
      },
      past: {
        pos: 'yaptım/yaptın/yaptı/yaptık/yaptınız/yaptılar',
        posQ: 'yaptım mı/yaptın mı/yaptı mı/yaptık mı/yaptınız mı/yaptılar mı',
        neg: 'yapmadım/yapmadın/yapmadı/yapmadık/yapmadınız/yapmadılar',
        negQ: 'yapmadım mı/yapmadın mı/yapmadı mı/yapmadık mı/yapmadınız mı/yapmadılar mı',
      },
      fut: {
        pos: 'yapacağım/yapacaksın/yapacak/yapacağız/yapacaksınız/yapacaklar',
        posQ: 'yapacak mıyım/yapacak mısın/yapacak mı/yapacak mıyız/yapacak mısınız/yapacaklar mı',
        neg: 'yapmayacağım/yapmayacaksın/yapmayacak/yapmayacağız/yapmayacaksınız/yapmayacaklar',
        negQ: 'yapmayacak mıyım/yapmayacak mısın/yapmayacak mı/yapmayacak mıyız/yapmayacak mısınız/yapmayacaklar mı',
      },
      imp: { pos: ['yap', 'yapın'], neg: ['yapma', 'yapmayın'] },
      aor: {
        pos: 'yaparım/yaparsın/yapar/yaparız/yaparsınız/yaparlar',
        posQ: 'yapar mıyım/yapar mısın/yapar mı/yapar mıyız/yapar mısınız/yaparlar mı',
        neg: 'yapmam/yapmazsın/yapmaz/yapmayız/yapmazsınız/yapmazlar',
        negQ: 'yapmaz mıyım/yapmaz mısın/yapmaz mı/yapmaz mıyız/yapmaz mısınız/yapmazlar mı',
      },
      rp: {
        pos: 'yapmışım/yapmışsın/yapmış/yapmışız/yapmışsınız/yapmışlar',
        posQ: 'yapmış mıyım/yapmış mısın/yapmış mı/yapmış mıyız/yapmış mısınız/yapmışlar mı',
        neg: 'yapmamışım/yapmamışsın/yapmamış/yapmamışız/yapmamışsınız/yapmamışlar',
        negQ: 'yapmamış mıyım/yapmamış mısın/yapmamış mı/yapmamış mıyız/yapmamış mısınız/yapmamışlar mı',
      },
      opt: {
        pos: 'yapayım/yapalım',
        posQ: 'yapayım mı/yapalım mı',
        neg: 'yapmayayım/yapmayalım',
        negQ: 'yapmayayım mı/yapmayalım mı',
      },
      abil: {
        pos: 'yapabilirim/yapabilirsin/yapabilir/yapabiliriz/yapabilirsiniz/yapabilirler',
        posQ: 'yapabilir miyim/yapabilir misin/yapabilir mi/yapabilir miyiz/yapabilir misiniz/yapabilirler mi',
        neg: 'yapamam/yapamazsın/yapamaz/yapamayız/yapamazsınız/yapamazlar',
        negQ: 'yapamaz mıyım/yapamaz mısın/yapamaz mı/yapamaz mıyız/yapamaz mısınız/yapamazlar mı',
      },
      nec: {
        pos: 'yapmalıyım/yapmalısın/yapmalı/yapmalıyız/yapmalısınız/yapmalılar',
        posQ: 'yapmalı mıyım/yapmalı mısın/yapmalı mı/yapmalı mıyız/yapmalı mısınız/yapmalılar mı',
        neg: 'yapmamalıyım/yapmamalısın/yapmamalı/yapmamalıyız/yapmamalısınız/yapmamalılar',
        negQ: 'yapmamalı mıyım/yapmamalı mısın/yapmamalı mı/yapmamalı mıyız/yapmamalı mısınız/yapmamalılar mı',
      },
      pcont: {
        pos: 'yapıyordum/yapıyordun/yapıyordu/yapıyorduk/yapıyordunuz/yapıyorlardı',
        posQ: 'yapıyor muydum/yapıyor muydun/yapıyor muydu/yapıyor muyduk/yapıyor muydunuz/yapıyorlar mıydı',
        neg: 'yapmıyordum/yapmıyordun/yapmıyordu/yapmıyorduk/yapmıyordunuz/yapmıyorlardı',
        negQ: 'yapmıyor muydum/yapmıyor muydun/yapmıyor muydu/yapmıyor muyduk/yapmıyor muydunuz/yapmıyorlar mıydı',
      },
      rc: {
        pos: 'yaparsam/yaparsan/yaparsa/yaparsak/yaparsanız/yaparlarsa',
        neg: 'yapmazsam/yapmazsan/yapmazsa/yapmazsak/yapmazsanız/yapmazlarsa',
      },
    },
  },

  // Polysyllabic → -Ir aorist (konuşur, §8.2.3.3 (i)); back rounded harmony.
  konuşmak: {
    lexeme: { infinitive: 'konuşmak', aorist: 'Ir', softens: false },
    table: {
      pc: {
        pos: 'konuşuyorum/konuşuyorsun/konuşuyor/konuşuyoruz/konuşuyorsunuz/konuşuyorlar',
        posQ: 'konuşuyor muyum/konuşuyor musun/konuşuyor mu/konuşuyor muyuz/konuşuyor musunuz/konuşuyorlar mı',
        neg: 'konuşmuyorum/konuşmuyorsun/konuşmuyor/konuşmuyoruz/konuşmuyorsunuz/konuşmuyorlar',
        negQ: 'konuşmuyor muyum/konuşmuyor musun/konuşmuyor mu/konuşmuyor muyuz/konuşmuyor musunuz/konuşmuyorlar mı',
      },
      past: {
        pos: 'konuştum/konuştun/konuştu/konuştuk/konuştunuz/konuştular',
        posQ: 'konuştum mu/konuştun mu/konuştu mu/konuştuk mu/konuştunuz mu/konuştular mı',
        neg: 'konuşmadım/konuşmadın/konuşmadı/konuşmadık/konuşmadınız/konuşmadılar',
        negQ: 'konuşmadım mı/konuşmadın mı/konuşmadı mı/konuşmadık mı/konuşmadınız mı/konuşmadılar mı',
      },
      fut: {
        pos: 'konuşacağım/konuşacaksın/konuşacak/konuşacağız/konuşacaksınız/konuşacaklar',
        posQ: 'konuşacak mıyım/konuşacak mısın/konuşacak mı/konuşacak mıyız/konuşacak mısınız/konuşacaklar mı',
        neg: 'konuşmayacağım/konuşmayacaksın/konuşmayacak/konuşmayacağız/konuşmayacaksınız/konuşmayacaklar',
        negQ: 'konuşmayacak mıyım/konuşmayacak mısın/konuşmayacak mı/konuşmayacak mıyız/konuşmayacak mısınız/konuşmayacaklar mı',
      },
      imp: { pos: ['konuş', 'konuşun'], neg: ['konuşma', 'konuşmayın'] },
      aor: {
        pos: 'konuşurum/konuşursun/konuşur/konuşuruz/konuşursunuz/konuşurlar',
        posQ: 'konuşur muyum/konuşur musun/konuşur mu/konuşur muyuz/konuşur musunuz/konuşurlar mı',
        neg: 'konuşmam/konuşmazsın/konuşmaz/konuşmayız/konuşmazsınız/konuşmazlar',
        negQ: 'konuşmaz mıyım/konuşmaz mısın/konuşmaz mı/konuşmaz mıyız/konuşmaz mısınız/konuşmazlar mı',
      },
      rp: {
        pos: 'konuşmuşum/konuşmuşsun/konuşmuş/konuşmuşuz/konuşmuşsunuz/konuşmuşlar',
        posQ: 'konuşmuş muyum/konuşmuş musun/konuşmuş mu/konuşmuş muyuz/konuşmuş musunuz/konuşmuşlar mı',
        neg: 'konuşmamışım/konuşmamışsın/konuşmamış/konuşmamışız/konuşmamışsınız/konuşmamışlar',
        negQ: 'konuşmamış mıyım/konuşmamış mısın/konuşmamış mı/konuşmamış mıyız/konuşmamış mısınız/konuşmamışlar mı',
      },
      opt: {
        pos: 'konuşayım/konuşalım',
        posQ: 'konuşayım mı/konuşalım mı',
        neg: 'konuşmayayım/konuşmayalım',
        negQ: 'konuşmayayım mı/konuşmayalım mı',
      },
      abil: {
        pos: 'konuşabilirim/konuşabilirsin/konuşabilir/konuşabiliriz/konuşabilirsiniz/konuşabilirler',
        posQ: 'konuşabilir miyim/konuşabilir misin/konuşabilir mi/konuşabilir miyiz/konuşabilir misiniz/konuşabilirler mi',
        neg: 'konuşamam/konuşamazsın/konuşamaz/konuşamayız/konuşamazsınız/konuşamazlar',
        negQ: 'konuşamaz mıyım/konuşamaz mısın/konuşamaz mı/konuşamaz mıyız/konuşamaz mısınız/konuşamazlar mı',
      },
      nec: {
        pos: 'konuşmalıyım/konuşmalısın/konuşmalı/konuşmalıyız/konuşmalısınız/konuşmalılar',
        posQ: 'konuşmalı mıyım/konuşmalı mısın/konuşmalı mı/konuşmalı mıyız/konuşmalı mısınız/konuşmalılar mı',
        neg: 'konuşmamalıyım/konuşmamalısın/konuşmamalı/konuşmamalıyız/konuşmamalısınız/konuşmamalılar',
        negQ: 'konuşmamalı mıyım/konuşmamalı mısın/konuşmamalı mı/konuşmamalı mıyız/konuşmamalı mısınız/konuşmamalılar mı',
      },
      pcont: {
        pos: 'konuşuyordum/konuşuyordun/konuşuyordu/konuşuyorduk/konuşuyordunuz/konuşuyorlardı',
        posQ: 'konuşuyor muydum/konuşuyor muydun/konuşuyor muydu/konuşuyor muyduk/konuşuyor muydunuz/konuşuyorlar mıydı',
        neg: 'konuşmuyordum/konuşmuyordun/konuşmuyordu/konuşmuyorduk/konuşmuyordunuz/konuşmuyorlardı',
        negQ: 'konuşmuyor muydum/konuşmuyor muydun/konuşmuyor muydu/konuşmuyor muyduk/konuşmuyor muydunuz/konuşmuyorlar mıydı',
      },
      rc: {
        pos: 'konuşursam/konuşursan/konuşursa/konuşursak/konuşursanız/konuşurlarsa',
        neg: 'konuşmazsam/konuşmazsan/konuşmazsa/konuşmazsak/konuşmazsanız/konuşmazlarsa',
      },
    },
  },

  // Vowel-final stem: -(I)yor raises e → i (bekliyor, §8.2.3.3); y-buffer elsewhere.
  beklemek: {
    lexeme: { infinitive: 'beklemek', aorist: 'Ir', softens: false },
    table: {
      pc: {
        pos: 'bekliyorum/bekliyorsun/bekliyor/bekliyoruz/bekliyorsunuz/bekliyorlar',
        posQ: 'bekliyor muyum/bekliyor musun/bekliyor mu/bekliyor muyuz/bekliyor musunuz/bekliyorlar mı',
        neg: 'beklemiyorum/beklemiyorsun/beklemiyor/beklemiyoruz/beklemiyorsunuz/beklemiyorlar',
        negQ: 'beklemiyor muyum/beklemiyor musun/beklemiyor mu/beklemiyor muyuz/beklemiyor musunuz/beklemiyorlar mı',
      },
      past: {
        pos: 'bekledim/bekledin/bekledi/bekledik/beklediniz/beklediler',
        posQ: 'bekledim mi/bekledin mi/bekledi mi/bekledik mi/beklediniz mi/beklediler mi',
        neg: 'beklemedim/beklemedin/beklemedi/beklemedik/beklemediniz/beklemediler',
        negQ: 'beklemedim mi/beklemedin mi/beklemedi mi/beklemedik mi/beklemediniz mi/beklemediler mi',
      },
      fut: {
        pos: 'bekleyeceğim/bekleyeceksin/bekleyecek/bekleyeceğiz/bekleyeceksiniz/bekleyecekler',
        posQ: 'bekleyecek miyim/bekleyecek misin/bekleyecek mi/bekleyecek miyiz/bekleyecek misiniz/bekleyecekler mi',
        neg: 'beklemeyeceğim/beklemeyeceksin/beklemeyecek/beklemeyeceğiz/beklemeyeceksiniz/beklemeyecekler',
        negQ: 'beklemeyecek miyim/beklemeyecek misin/beklemeyecek mi/beklemeyecek miyiz/beklemeyecek misiniz/beklemeyecekler mi',
      },
      imp: { pos: ['bekle', 'bekleyin'], neg: ['bekleme', 'beklemeyin'] },
      aor: {
        pos: 'beklerim/beklersin/bekler/bekleriz/beklersiniz/beklerler',
        posQ: 'bekler miyim/bekler misin/bekler mi/bekler miyiz/bekler misiniz/beklerler mi',
        neg: 'beklemem/beklemezsin/beklemez/beklemeyiz/beklemezsiniz/beklemezler',
        negQ: 'beklemez miyim/beklemez misin/beklemez mi/beklemez miyiz/beklemez misiniz/beklemezler mi',
      },
      rp: {
        pos: 'beklemişim/beklemişsin/beklemiş/beklemişiz/beklemişsiniz/beklemişler',
        posQ: 'beklemiş miyim/beklemiş misin/beklemiş mi/beklemiş miyiz/beklemiş misiniz/beklemişler mi',
        neg: 'beklememişim/beklememişsin/beklememiş/beklememişiz/beklememişsiniz/beklememişler',
        negQ: 'beklememiş miyim/beklememiş misin/beklememiş mi/beklememiş miyiz/beklememiş misiniz/beklememişler mi',
      },
      opt: {
        pos: 'bekleyeyim/bekleyelim',
        posQ: 'bekleyeyim mi/bekleyelim mi',
        neg: 'beklemeyeyim/beklemeyelim',
        negQ: 'beklemeyeyim mi/beklemeyelim mi',
      },
      abil: {
        pos: 'bekleyebilirim/bekleyebilirsin/bekleyebilir/bekleyebiliriz/bekleyebilirsiniz/bekleyebilirler',
        posQ: 'bekleyebilir miyim/bekleyebilir misin/bekleyebilir mi/bekleyebilir miyiz/bekleyebilir misiniz/bekleyebilirler mi',
        neg: 'bekleyemem/bekleyemezsin/bekleyemez/bekleyemeyiz/bekleyemezsiniz/bekleyemezler',
        negQ: 'bekleyemez miyim/bekleyemez misin/bekleyemez mi/bekleyemez miyiz/bekleyemez misiniz/bekleyemezler mi',
      },
      nec: {
        pos: 'beklemeliyim/beklemelisin/beklemeli/beklemeliyiz/beklemelisiniz/beklemeliler',
        posQ: 'beklemeli miyim/beklemeli misin/beklemeli mi/beklemeli miyiz/beklemeli misiniz/beklemeliler mi',
        neg: 'beklememeliyim/beklememelisin/beklememeli/beklememeliyiz/beklememelisiniz/beklememeliler',
        negQ: 'beklememeli miyim/beklememeli misin/beklememeli mi/beklememeli miyiz/beklememeli misiniz/beklememeliler mi',
      },
      pcont: {
        pos: 'bekliyordum/bekliyordun/bekliyordu/bekliyorduk/bekliyordunuz/bekliyorlardı',
        posQ: 'bekliyor muydum/bekliyor muydun/bekliyor muydu/bekliyor muyduk/bekliyor muydunuz/bekliyorlar mıydı',
        neg: 'beklemiyordum/beklemiyordun/beklemiyordu/beklemiyorduk/beklemiyordunuz/beklemiyorlardı',
        negQ: 'beklemiyor muydum/beklemiyor muydun/beklemiyor muydu/beklemiyor muyduk/beklemiyor muydunuz/beklemiyorlar mıydı',
      },
      rc: {
        pos: 'beklersem/beklersen/beklerse/beklersek/beklerseniz/beklerlerse',
        neg: 'beklemezsem/beklemezsen/beklemezse/beklemezsek/beklemezseniz/beklemezlerse',
      },
    },
  },

  // Stem ending in a high vowel: -(I)yor adds bare -yor (okuyor, cf. kuruyor §8.2.3.3).
  okumak: {
    lexeme: { infinitive: 'okumak', aorist: 'Ir', softens: false },
    table: {
      pc: {
        pos: 'okuyorum/okuyorsun/okuyor/okuyoruz/okuyorsunuz/okuyorlar',
        posQ: 'okuyor muyum/okuyor musun/okuyor mu/okuyor muyuz/okuyor musunuz/okuyorlar mı',
        neg: 'okumuyorum/okumuyorsun/okumuyor/okumuyoruz/okumuyorsunuz/okumuyorlar',
        negQ: 'okumuyor muyum/okumuyor musun/okumuyor mu/okumuyor muyuz/okumuyor musunuz/okumuyorlar mı',
      },
      past: {
        pos: 'okudum/okudun/okudu/okuduk/okudunuz/okudular',
        posQ: 'okudum mu/okudun mu/okudu mu/okuduk mu/okudunuz mu/okudular mı',
        neg: 'okumadım/okumadın/okumadı/okumadık/okumadınız/okumadılar',
        negQ: 'okumadım mı/okumadın mı/okumadı mı/okumadık mı/okumadınız mı/okumadılar mı',
      },
      fut: {
        pos: 'okuyacağım/okuyacaksın/okuyacak/okuyacağız/okuyacaksınız/okuyacaklar',
        posQ: 'okuyacak mıyım/okuyacak mısın/okuyacak mı/okuyacak mıyız/okuyacak mısınız/okuyacaklar mı',
        neg: 'okumayacağım/okumayacaksın/okumayacak/okumayacağız/okumayacaksınız/okumayacaklar',
        negQ: 'okumayacak mıyım/okumayacak mısın/okumayacak mı/okumayacak mıyız/okumayacak mısınız/okumayacaklar mı',
      },
      imp: { pos: ['oku', 'okuyun'], neg: ['okuma', 'okumayın'] },
      aor: {
        pos: 'okurum/okursun/okur/okuruz/okursunuz/okurlar',
        posQ: 'okur muyum/okur musun/okur mu/okur muyuz/okur musunuz/okurlar mı',
        neg: 'okumam/okumazsın/okumaz/okumayız/okumazsınız/okumazlar',
        negQ: 'okumaz mıyım/okumaz mısın/okumaz mı/okumaz mıyız/okumaz mısınız/okumazlar mı',
      },
      rp: {
        pos: 'okumuşum/okumuşsun/okumuş/okumuşuz/okumuşsunuz/okumuşlar',
        posQ: 'okumuş muyum/okumuş musun/okumuş mu/okumuş muyuz/okumuş musunuz/okumuşlar mı',
        neg: 'okumamışım/okumamışsın/okumamış/okumamışız/okumamışsınız/okumamışlar',
        negQ: 'okumamış mıyım/okumamış mısın/okumamış mı/okumamış mıyız/okumamış mısınız/okumamışlar mı',
      },
      opt: {
        pos: 'okuyayım/okuyalım',
        posQ: 'okuyayım mı/okuyalım mı',
        neg: 'okumayayım/okumayalım',
        negQ: 'okumayayım mı/okumayalım mı',
      },
      abil: {
        pos: 'okuyabilirim/okuyabilirsin/okuyabilir/okuyabiliriz/okuyabilirsiniz/okuyabilirler',
        posQ: 'okuyabilir miyim/okuyabilir misin/okuyabilir mi/okuyabilir miyiz/okuyabilir misiniz/okuyabilirler mi',
        neg: 'okuyamam/okuyamazsın/okuyamaz/okuyamayız/okuyamazsınız/okuyamazlar',
        negQ: 'okuyamaz mıyım/okuyamaz mısın/okuyamaz mı/okuyamaz mıyız/okuyamaz mısınız/okuyamazlar mı',
      },
      nec: {
        pos: 'okumalıyım/okumalısın/okumalı/okumalıyız/okumalısınız/okumalılar',
        posQ: 'okumalı mıyım/okumalı mısın/okumalı mı/okumalı mıyız/okumalı mısınız/okumalılar mı',
        neg: 'okumamalıyım/okumamalısın/okumamalı/okumamalıyız/okumamalısınız/okumamalılar',
        negQ: 'okumamalı mıyım/okumamalı mısın/okumamalı mı/okumamalı mıyız/okumamalı mısınız/okumamalılar mı',
      },
      pcont: {
        pos: 'okuyordum/okuyordun/okuyordu/okuyorduk/okuyordunuz/okuyorlardı',
        posQ: 'okuyor muydum/okuyor muydun/okuyor muydu/okuyor muyduk/okuyor muydunuz/okuyorlar mıydı',
        neg: 'okumuyordum/okumuyordun/okumuyordu/okumuyorduk/okumuyordunuz/okumuyorlardı',
        negQ: 'okumuyor muydum/okumuyor muydun/okumuyor muydu/okumuyor muyduk/okumuyor muydunuz/okumuyorlar mıydı',
      },
      rc: {
        pos: 'okursam/okursan/okursa/okursak/okursanız/okurlarsa',
        neg: 'okumazsam/okumazsan/okumazsa/okumazsak/okumazsanız/okumazlarsa',
      },
    },
  },

  // ç: voiceless → -DI as -tI (içti), no softening (içiyor); front i harmony; -Ar aorist.
  içmek: {
    lexeme: { infinitive: 'içmek', aorist: 'Ar', softens: false },
    table: {
      pc: {
        pos: 'içiyorum/içiyorsun/içiyor/içiyoruz/içiyorsunuz/içiyorlar',
        posQ: 'içiyor muyum/içiyor musun/içiyor mu/içiyor muyuz/içiyor musunuz/içiyorlar mı',
        neg: 'içmiyorum/içmiyorsun/içmiyor/içmiyoruz/içmiyorsunuz/içmiyorlar',
        negQ: 'içmiyor muyum/içmiyor musun/içmiyor mu/içmiyor muyuz/içmiyor musunuz/içmiyorlar mı',
      },
      past: {
        pos: 'içtim/içtin/içti/içtik/içtiniz/içtiler',
        posQ: 'içtim mi/içtin mi/içti mi/içtik mi/içtiniz mi/içtiler mi',
        neg: 'içmedim/içmedin/içmedi/içmedik/içmediniz/içmediler',
        negQ: 'içmedim mi/içmedin mi/içmedi mi/içmedik mi/içmediniz mi/içmediler mi',
      },
      fut: {
        pos: 'içeceğim/içeceksin/içecek/içeceğiz/içeceksiniz/içecekler',
        posQ: 'içecek miyim/içecek misin/içecek mi/içecek miyiz/içecek misiniz/içecekler mi',
        neg: 'içmeyeceğim/içmeyeceksin/içmeyecek/içmeyeceğiz/içmeyeceksiniz/içmeyecekler',
        negQ: 'içmeyecek miyim/içmeyecek misin/içmeyecek mi/içmeyecek miyiz/içmeyecek misiniz/içmeyecekler mi',
      },
      imp: { pos: ['iç', 'için'], neg: ['içme', 'içmeyin'] },
      aor: {
        pos: 'içerim/içersin/içer/içeriz/içersiniz/içerler',
        posQ: 'içer miyim/içer misin/içer mi/içer miyiz/içer misiniz/içerler mi',
        neg: 'içmem/içmezsin/içmez/içmeyiz/içmezsiniz/içmezler',
        negQ: 'içmez miyim/içmez misin/içmez mi/içmez miyiz/içmez misiniz/içmezler mi',
      },
      rp: {
        pos: 'içmişim/içmişsin/içmiş/içmişiz/içmişsiniz/içmişler',
        posQ: 'içmiş miyim/içmiş misin/içmiş mi/içmiş miyiz/içmiş misiniz/içmişler mi',
        neg: 'içmemişim/içmemişsin/içmemiş/içmemişiz/içmemişsiniz/içmemişler',
        negQ: 'içmemiş miyim/içmemiş misin/içmemiş mi/içmemiş miyiz/içmemiş misiniz/içmemişler mi',
      },
      opt: {
        pos: 'içeyim/içelim',
        posQ: 'içeyim mi/içelim mi',
        neg: 'içmeyeyim/içmeyelim',
        negQ: 'içmeyeyim mi/içmeyelim mi',
      },
      abil: {
        pos: 'içebilirim/içebilirsin/içebilir/içebiliriz/içebilirsiniz/içebilirler',
        posQ: 'içebilir miyim/içebilir misin/içebilir mi/içebilir miyiz/içebilir misiniz/içebilirler mi',
        neg: 'içemem/içemezsin/içemez/içemeyiz/içemezsiniz/içemezler',
        negQ: 'içemez miyim/içemez misin/içemez mi/içemez miyiz/içemez misiniz/içemezler mi',
      },
      nec: {
        pos: 'içmeliyim/içmelisin/içmeli/içmeliyiz/içmelisiniz/içmeliler',
        posQ: 'içmeli miyim/içmeli misin/içmeli mi/içmeli miyiz/içmeli misiniz/içmeliler mi',
        neg: 'içmemeliyim/içmemelisin/içmemeli/içmemeliyiz/içmemelisiniz/içmemeliler',
        negQ: 'içmemeli miyim/içmemeli misin/içmemeli mi/içmemeli miyiz/içmemeli misiniz/içmemeliler mi',
      },
      pcont: {
        pos: 'içiyordum/içiyordun/içiyordu/içiyorduk/içiyordunuz/içiyorlardı',
        posQ: 'içiyor muydum/içiyor muydun/içiyor muydu/içiyor muyduk/içiyor muydunuz/içiyorlar mıydı',
        neg: 'içmiyordum/içmiyordun/içmiyordu/içmiyorduk/içmiyordunuz/içmiyorlardı',
        negQ: 'içmiyor muydum/içmiyor muydun/içmiyor muydu/içmiyor muyduk/içmiyor muydunuz/içmiyorlar mıydı',
      },
      rc: {
        pos: 'içersem/içersen/içerse/içersek/içerseniz/içerlerse',
        neg: 'içmezsem/içmezsen/içmezse/içmezsek/içmezseniz/içmezlerse',
      },
    },
  },

  // Dotless ı harmony throughout; polysyllabic → -Ir aorist.
  ısınmak: {
    lexeme: { infinitive: 'ısınmak', aorist: 'Ir', softens: false },
    table: {
      pc: {
        pos: 'ısınıyorum/ısınıyorsun/ısınıyor/ısınıyoruz/ısınıyorsunuz/ısınıyorlar',
        posQ: 'ısınıyor muyum/ısınıyor musun/ısınıyor mu/ısınıyor muyuz/ısınıyor musunuz/ısınıyorlar mı',
        neg: 'ısınmıyorum/ısınmıyorsun/ısınmıyor/ısınmıyoruz/ısınmıyorsunuz/ısınmıyorlar',
        negQ: 'ısınmıyor muyum/ısınmıyor musun/ısınmıyor mu/ısınmıyor muyuz/ısınmıyor musunuz/ısınmıyorlar mı',
      },
      past: {
        pos: 'ısındım/ısındın/ısındı/ısındık/ısındınız/ısındılar',
        posQ: 'ısındım mı/ısındın mı/ısındı mı/ısındık mı/ısındınız mı/ısındılar mı',
        neg: 'ısınmadım/ısınmadın/ısınmadı/ısınmadık/ısınmadınız/ısınmadılar',
        negQ: 'ısınmadım mı/ısınmadın mı/ısınmadı mı/ısınmadık mı/ısınmadınız mı/ısınmadılar mı',
      },
      fut: {
        pos: 'ısınacağım/ısınacaksın/ısınacak/ısınacağız/ısınacaksınız/ısınacaklar',
        posQ: 'ısınacak mıyım/ısınacak mısın/ısınacak mı/ısınacak mıyız/ısınacak mısınız/ısınacaklar mı',
        neg: 'ısınmayacağım/ısınmayacaksın/ısınmayacak/ısınmayacağız/ısınmayacaksınız/ısınmayacaklar',
        negQ: 'ısınmayacak mıyım/ısınmayacak mısın/ısınmayacak mı/ısınmayacak mıyız/ısınmayacak mısınız/ısınmayacaklar mı',
      },
      imp: { pos: ['ısın', 'ısının'], neg: ['ısınma', 'ısınmayın'] },
      aor: {
        pos: 'ısınırım/ısınırsın/ısınır/ısınırız/ısınırsınız/ısınırlar',
        posQ: 'ısınır mıyım/ısınır mısın/ısınır mı/ısınır mıyız/ısınır mısınız/ısınırlar mı',
        neg: 'ısınmam/ısınmazsın/ısınmaz/ısınmayız/ısınmazsınız/ısınmazlar',
        negQ: 'ısınmaz mıyım/ısınmaz mısın/ısınmaz mı/ısınmaz mıyız/ısınmaz mısınız/ısınmazlar mı',
      },
      rp: {
        pos: 'ısınmışım/ısınmışsın/ısınmış/ısınmışız/ısınmışsınız/ısınmışlar',
        posQ: 'ısınmış mıyım/ısınmış mısın/ısınmış mı/ısınmış mıyız/ısınmış mısınız/ısınmışlar mı',
        neg: 'ısınmamışım/ısınmamışsın/ısınmamış/ısınmamışız/ısınmamışsınız/ısınmamışlar',
        negQ: 'ısınmamış mıyım/ısınmamış mısın/ısınmamış mı/ısınmamış mıyız/ısınmamış mısınız/ısınmamışlar mı',
      },
      opt: {
        pos: 'ısınayım/ısınalım',
        posQ: 'ısınayım mı/ısınalım mı',
        neg: 'ısınmayayım/ısınmayalım',
        negQ: 'ısınmayayım mı/ısınmayalım mı',
      },
      abil: {
        pos: 'ısınabilirim/ısınabilirsin/ısınabilir/ısınabiliriz/ısınabilirsiniz/ısınabilirler',
        posQ: 'ısınabilir miyim/ısınabilir misin/ısınabilir mi/ısınabilir miyiz/ısınabilir misiniz/ısınabilirler mi',
        neg: 'ısınamam/ısınamazsın/ısınamaz/ısınamayız/ısınamazsınız/ısınamazlar',
        negQ: 'ısınamaz mıyım/ısınamaz mısın/ısınamaz mı/ısınamaz mıyız/ısınamaz mısınız/ısınamazlar mı',
      },
      nec: {
        pos: 'ısınmalıyım/ısınmalısın/ısınmalı/ısınmalıyız/ısınmalısınız/ısınmalılar',
        posQ: 'ısınmalı mıyım/ısınmalı mısın/ısınmalı mı/ısınmalı mıyız/ısınmalı mısınız/ısınmalılar mı',
        neg: 'ısınmamalıyım/ısınmamalısın/ısınmamalı/ısınmamalıyız/ısınmamalısınız/ısınmamalılar',
        negQ: 'ısınmamalı mıyım/ısınmamalı mısın/ısınmamalı mı/ısınmamalı mıyız/ısınmamalı mısınız/ısınmamalılar mı',
      },
      pcont: {
        pos: 'ısınıyordum/ısınıyordun/ısınıyordu/ısınıyorduk/ısınıyordunuz/ısınıyorlardı',
        posQ: 'ısınıyor muydum/ısınıyor muydun/ısınıyor muydu/ısınıyor muyduk/ısınıyor muydunuz/ısınıyorlar mıydı',
        neg: 'ısınmıyordum/ısınmıyordun/ısınmıyordu/ısınmıyorduk/ısınmıyordunuz/ısınmıyorlardı',
        negQ: 'ısınmıyor muydum/ısınmıyor muydun/ısınmıyor muydu/ısınmıyor muyduk/ısınmıyor muydunuz/ısınmıyorlar mıydı',
      },
      rc: {
        pos: 'ısınırsam/ısınırsan/ısınırsa/ısınırsak/ısınırsanız/ısınırlarsa',
        neg: 'ısınmazsam/ısınmazsan/ısınmazsa/ısınmazsak/ısınmazsanız/ısınmazlarsa',
      },
    },
  },

  // Front rounded ü harmony; -Ir aorist monosyllable (görür, §8.2.3.3); görmüyor (§8.2.2).
  görmek: {
    lexeme: { infinitive: 'görmek', aorist: 'r', softens: false },
    table: {
      pc: {
        pos: 'görüyorum/görüyorsun/görüyor/görüyoruz/görüyorsunuz/görüyorlar',
        posQ: 'görüyor muyum/görüyor musun/görüyor mu/görüyor muyuz/görüyor musunuz/görüyorlar mı',
        neg: 'görmüyorum/görmüyorsun/görmüyor/görmüyoruz/görmüyorsunuz/görmüyorlar',
        negQ: 'görmüyor muyum/görmüyor musun/görmüyor mu/görmüyor muyuz/görmüyor musunuz/görmüyorlar mı',
      },
      past: {
        pos: 'gördüm/gördün/gördü/gördük/gördünüz/gördüler',
        posQ: 'gördüm mü/gördün mü/gördü mü/gördük mü/gördünüz mü/gördüler mi',
        neg: 'görmedim/görmedin/görmedi/görmedik/görmediniz/görmediler',
        negQ: 'görmedim mi/görmedin mi/görmedi mi/görmedik mi/görmediniz mi/görmediler mi',
      },
      fut: {
        pos: 'göreceğim/göreceksin/görecek/göreceğiz/göreceksiniz/görecekler',
        posQ: 'görecek miyim/görecek misin/görecek mi/görecek miyiz/görecek misiniz/görecekler mi',
        neg: 'görmeyeceğim/görmeyeceksin/görmeyecek/görmeyeceğiz/görmeyeceksiniz/görmeyecekler',
        negQ: 'görmeyecek miyim/görmeyecek misin/görmeyecek mi/görmeyecek miyiz/görmeyecek misiniz/görmeyecekler mi',
      },
      imp: { pos: ['gör', 'görün'], neg: ['görme', 'görmeyin'] },
      aor: {
        pos: 'görürüm/görürsün/görür/görürüz/görürsünüz/görürler',
        posQ: 'görür müyüm/görür müsün/görür mü/görür müyüz/görür müsünüz/görürler mi',
        neg: 'görmem/görmezsin/görmez/görmeyiz/görmezsiniz/görmezler',
        negQ: 'görmez miyim/görmez misin/görmez mi/görmez miyiz/görmez misiniz/görmezler mi',
      },
      rp: {
        pos: 'görmüşüm/görmüşsün/görmüş/görmüşüz/görmüşsünüz/görmüşler',
        posQ: 'görmüş müyüm/görmüş müsün/görmüş mü/görmüş müyüz/görmüş müsünüz/görmüşler mi',
        neg: 'görmemişim/görmemişsin/görmemiş/görmemişiz/görmemişsiniz/görmemişler',
        negQ: 'görmemiş miyim/görmemiş misin/görmemiş mi/görmemiş miyiz/görmemiş misiniz/görmemişler mi',
      },
      opt: {
        pos: 'göreyim/görelim',
        posQ: 'göreyim mi/görelim mi',
        neg: 'görmeyeyim/görmeyelim',
        negQ: 'görmeyeyim mi/görmeyelim mi',
      },
      abil: {
        pos: 'görebilirim/görebilirsin/görebilir/görebiliriz/görebilirsiniz/görebilirler',
        posQ: 'görebilir miyim/görebilir misin/görebilir mi/görebilir miyiz/görebilir misiniz/görebilirler mi',
        neg: 'göremem/göremezsin/göremez/göremeyiz/göremezsiniz/göremezler',
        negQ: 'göremez miyim/göremez misin/göremez mi/göremez miyiz/göremez misiniz/göremezler mi',
      },
      nec: {
        pos: 'görmeliyim/görmelisin/görmeli/görmeliyiz/görmelisiniz/görmeliler',
        posQ: 'görmeli miyim/görmeli misin/görmeli mi/görmeli miyiz/görmeli misiniz/görmeliler mi',
        neg: 'görmemeliyim/görmemelisin/görmemeli/görmemeliyiz/görmemelisiniz/görmemeliler',
        negQ: 'görmemeli miyim/görmemeli misin/görmemeli mi/görmemeli miyiz/görmemeli misiniz/görmemeliler mi',
      },
      pcont: {
        pos: 'görüyordum/görüyordun/görüyordu/görüyorduk/görüyordunuz/görüyorlardı',
        posQ: 'görüyor muydum/görüyor muydun/görüyor muydu/görüyor muyduk/görüyor muydunuz/görüyorlar mıydı',
        neg: 'görmüyordum/görmüyordun/görmüyordu/görmüyorduk/görmüyordunuz/görmüyorlardı',
        negQ: 'görmüyor muydum/görmüyor muydun/görmüyor muydu/görmüyor muyduk/görmüyor muydunuz/görmüyorlar mıydı',
      },
      rc: {
        pos: 'görürsem/görürsen/görürse/görürsek/görürseniz/görürlerse',
        neg: 'görmezsem/görmezsen/görmezse/görmezsek/görmezseniz/görmezlerse',
      },
    },
  },

  // ol-: -Ir aorist monosyllable (olur); back rounded.
  olmak: {
    lexeme: { infinitive: 'olmak', aorist: 'r', softens: false },
    table: {
      pc: {
        pos: 'oluyorum/oluyorsun/oluyor/oluyoruz/oluyorsunuz/oluyorlar',
        posQ: 'oluyor muyum/oluyor musun/oluyor mu/oluyor muyuz/oluyor musunuz/oluyorlar mı',
        neg: 'olmuyorum/olmuyorsun/olmuyor/olmuyoruz/olmuyorsunuz/olmuyorlar',
        negQ: 'olmuyor muyum/olmuyor musun/olmuyor mu/olmuyor muyuz/olmuyor musunuz/olmuyorlar mı',
      },
      past: {
        pos: 'oldum/oldun/oldu/olduk/oldunuz/oldular',
        posQ: 'oldum mu/oldun mu/oldu mu/olduk mu/oldunuz mu/oldular mı',
        neg: 'olmadım/olmadın/olmadı/olmadık/olmadınız/olmadılar',
        negQ: 'olmadım mı/olmadın mı/olmadı mı/olmadık mı/olmadınız mı/olmadılar mı',
      },
      fut: {
        pos: 'olacağım/olacaksın/olacak/olacağız/olacaksınız/olacaklar',
        posQ: 'olacak mıyım/olacak mısın/olacak mı/olacak mıyız/olacak mısınız/olacaklar mı',
        neg: 'olmayacağım/olmayacaksın/olmayacak/olmayacağız/olmayacaksınız/olmayacaklar',
        negQ: 'olmayacak mıyım/olmayacak mısın/olmayacak mı/olmayacak mıyız/olmayacak mısınız/olmayacaklar mı',
      },
      imp: { pos: ['ol', 'olun'], neg: ['olma', 'olmayın'] },
      aor: {
        pos: 'olurum/olursun/olur/oluruz/olursunuz/olurlar',
        posQ: 'olur muyum/olur musun/olur mu/olur muyuz/olur musunuz/olurlar mı',
        neg: 'olmam/olmazsın/olmaz/olmayız/olmazsınız/olmazlar',
        negQ: 'olmaz mıyım/olmaz mısın/olmaz mı/olmaz mıyız/olmaz mısınız/olmazlar mı',
      },
      rp: {
        pos: 'olmuşum/olmuşsun/olmuş/olmuşuz/olmuşsunuz/olmuşlar',
        posQ: 'olmuş muyum/olmuş musun/olmuş mu/olmuş muyuz/olmuş musunuz/olmuşlar mı',
        neg: 'olmamışım/olmamışsın/olmamış/olmamışız/olmamışsınız/olmamışlar',
        negQ: 'olmamış mıyım/olmamış mısın/olmamış mı/olmamış mıyız/olmamış mısınız/olmamışlar mı',
      },
      opt: {
        pos: 'olayım/olalım',
        posQ: 'olayım mı/olalım mı',
        neg: 'olmayayım/olmayalım',
        negQ: 'olmayayım mı/olmayalım mı',
      },
      abil: {
        pos: 'olabilirim/olabilirsin/olabilir/olabiliriz/olabilirsiniz/olabilirler',
        posQ: 'olabilir miyim/olabilir misin/olabilir mi/olabilir miyiz/olabilir misiniz/olabilirler mi',
        neg: 'olamam/olamazsın/olamaz/olamayız/olamazsınız/olamazlar',
        negQ: 'olamaz mıyım/olamaz mısın/olamaz mı/olamaz mıyız/olamaz mısınız/olamazlar mı',
      },
      nec: {
        pos: 'olmalıyım/olmalısın/olmalı/olmalıyız/olmalısınız/olmalılar',
        posQ: 'olmalı mıyım/olmalı mısın/olmalı mı/olmalı mıyız/olmalı mısınız/olmalılar mı',
        neg: 'olmamalıyım/olmamalısın/olmamalı/olmamalıyız/olmamalısınız/olmamalılar',
        negQ: 'olmamalı mıyım/olmamalı mısın/olmamalı mı/olmamalı mıyız/olmamalı mısınız/olmamalılar mı',
      },
      pcont: {
        pos: 'oluyordum/oluyordun/oluyordu/oluyorduk/oluyordunuz/oluyorlardı',
        posQ: 'oluyor muydum/oluyor muydun/oluyor muydu/oluyor muyduk/oluyor muydunuz/oluyorlar mıydı',
        neg: 'olmuyordum/olmuyordun/olmuyordu/olmuyorduk/olmuyordunuz/olmuyorlardı',
        negQ: 'olmuyor muydum/olmuyor muydun/olmuyor muydu/olmuyor muyduk/olmuyor muydunuz/olmuyorlar mıydı',
      },
      rc: {
        pos: 'olursam/olursan/olursa/olursak/olursanız/olurlarsa',
        neg: 'olmazsam/olmazsan/olmazsa/olmazsak/olmazsanız/olmazlarsa',
      },
    },
  },

  // ye- → yi-: G&K-attested before -(I)yor (§8.2.3.3), -(y)AcAK and 1sg -(y)AyIm (§2.6);
  // before -(y)AlIm, -(y)Abil, -(y)AmA (yiyelim, yiyebilir, yiyemem) per standard usage / TDK.
  // Negative forms keep ye- (yemiyor, yemeyecek): the raised vowel is -mA's, not the stem's.
  yemek: {
    lexeme: { infinitive: 'yemek', aorist: 'Ar', softens: false, special: 'ye' },
    table: {
      pc: {
        pos: 'yiyorum/yiyorsun/yiyor/yiyoruz/yiyorsunuz/yiyorlar',
        posQ: 'yiyor muyum/yiyor musun/yiyor mu/yiyor muyuz/yiyor musunuz/yiyorlar mı',
        neg: 'yemiyorum/yemiyorsun/yemiyor/yemiyoruz/yemiyorsunuz/yemiyorlar',
        negQ: 'yemiyor muyum/yemiyor musun/yemiyor mu/yemiyor muyuz/yemiyor musunuz/yemiyorlar mı',
      },
      past: {
        pos: 'yedim/yedin/yedi/yedik/yediniz/yediler',
        posQ: 'yedim mi/yedin mi/yedi mi/yedik mi/yediniz mi/yediler mi',
        neg: 'yemedim/yemedin/yemedi/yemedik/yemediniz/yemediler',
        negQ: 'yemedim mi/yemedin mi/yemedi mi/yemedik mi/yemediniz mi/yemediler mi',
      },
      fut: {
        pos: 'yiyeceğim/yiyeceksin/yiyecek/yiyeceğiz/yiyeceksiniz/yiyecekler',
        posQ: 'yiyecek miyim/yiyecek misin/yiyecek mi/yiyecek miyiz/yiyecek misiniz/yiyecekler mi',
        neg: 'yemeyeceğim/yemeyeceksin/yemeyecek/yemeyeceğiz/yemeyeceksiniz/yemeyecekler',
        negQ: 'yemeyecek miyim/yemeyecek misin/yemeyecek mi/yemeyecek miyiz/yemeyecek misiniz/yemeyecekler mi',
      },
      imp: {
        // unsettled: 2pl positive — G&K §2.6 lists the orthographic ye-→yi- change only for
        // -(y)AcAK, -(y)An, -(y)IncA and the optative, not imperative -(y)In; usage splits
        // between "yiyin" and "yeyin". Left out rather than guessed.
        pos: ['ye', null],
        neg: ['yeme', 'yemeyin'],
      },
      aor: {
        pos: 'yerim/yersin/yer/yeriz/yersiniz/yerler',
        posQ: 'yer miyim/yer misin/yer mi/yer miyiz/yer misiniz/yerler mi',
        neg: 'yemem/yemezsin/yemez/yemeyiz/yemezsiniz/yemezler',
        negQ: 'yemez miyim/yemez misin/yemez mi/yemez miyiz/yemez misiniz/yemezler mi',
      },
      rp: {
        pos: 'yemişim/yemişsin/yemiş/yemişiz/yemişsiniz/yemişler',
        posQ: 'yemiş miyim/yemiş misin/yemiş mi/yemiş miyiz/yemiş misiniz/yemişler mi',
        neg: 'yememişim/yememişsin/yememiş/yememişiz/yememişsiniz/yememişler',
        negQ: 'yememiş miyim/yememiş misin/yememiş mi/yememiş miyiz/yememiş misiniz/yememişler mi',
      },
      opt: {
        pos: 'yiyeyim/yiyelim',
        posQ: 'yiyeyim mi/yiyelim mi',
        neg: 'yemeyeyim/yemeyelim',
        negQ: 'yemeyeyim mi/yemeyelim mi',
      },
      abil: {
        pos: 'yiyebilirim/yiyebilirsin/yiyebilir/yiyebiliriz/yiyebilirsiniz/yiyebilirler',
        posQ: 'yiyebilir miyim/yiyebilir misin/yiyebilir mi/yiyebilir miyiz/yiyebilir misiniz/yiyebilirler mi',
        neg: 'yiyemem/yiyemezsin/yiyemez/yiyemeyiz/yiyemezsiniz/yiyemezler',
        negQ: 'yiyemez miyim/yiyemez misin/yiyemez mi/yiyemez miyiz/yiyemez misiniz/yiyemezler mi',
      },
      nec: {
        pos: 'yemeliyim/yemelisin/yemeli/yemeliyiz/yemelisiniz/yemeliler',
        posQ: 'yemeli miyim/yemeli misin/yemeli mi/yemeli miyiz/yemeli misiniz/yemeliler mi',
        neg: 'yememeliyim/yememelisin/yememeli/yememeliyiz/yememelisiniz/yememeliler',
        negQ: 'yememeli miyim/yememeli misin/yememeli mi/yememeli miyiz/yememeli misiniz/yememeliler mi',
      },
      pcont: {
        pos: 'yiyordum/yiyordun/yiyordu/yiyorduk/yiyordunuz/yiyorlardı',
        posQ: 'yiyor muydum/yiyor muydun/yiyor muydu/yiyor muyduk/yiyor muydunuz/yiyorlar mıydı',
        neg: 'yemiyordum/yemiyordun/yemiyordu/yemiyorduk/yemiyordunuz/yemiyorlardı',
        negQ: 'yemiyor muydum/yemiyor muydun/yemiyor muydu/yemiyor muyduk/yemiyor muydunuz/yemiyorlar mıydı',
      },
      rc: {
        pos: 'yersem/yersen/yerse/yersek/yerseniz/yerlerse',
        neg: 'yemezsem/yemezsen/yemezse/yemezsek/yemezseniz/yemezlerse',
      },
    },
  },

  // de- → di- exactly as ye- → yi- (diyor, diyecek, diyen — §2.6, §8.2.3.3; diyelim,
  // diyebilir, diyemem per standard usage / TDK, not G&K).
  demek: {
    lexeme: { infinitive: 'demek', aorist: 'Ar', softens: false, special: 'de' },
    table: {
      pc: {
        pos: 'diyorum/diyorsun/diyor/diyoruz/diyorsunuz/diyorlar',
        posQ: 'diyor muyum/diyor musun/diyor mu/diyor muyuz/diyor musunuz/diyorlar mı',
        neg: 'demiyorum/demiyorsun/demiyor/demiyoruz/demiyorsunuz/demiyorlar',
        negQ: 'demiyor muyum/demiyor musun/demiyor mu/demiyor muyuz/demiyor musunuz/demiyorlar mı',
      },
      past: {
        pos: 'dedim/dedin/dedi/dedik/dediniz/dediler',
        posQ: 'dedim mi/dedin mi/dedi mi/dedik mi/dediniz mi/dediler mi',
        neg: 'demedim/demedin/demedi/demedik/demediniz/demediler',
        negQ: 'demedim mi/demedin mi/demedi mi/demedik mi/demediniz mi/demediler mi',
      },
      fut: {
        pos: 'diyeceğim/diyeceksin/diyecek/diyeceğiz/diyeceksiniz/diyecekler',
        posQ: 'diyecek miyim/diyecek misin/diyecek mi/diyecek miyiz/diyecek misiniz/diyecekler mi',
        neg: 'demeyeceğim/demeyeceksin/demeyecek/demeyeceğiz/demeyeceksiniz/demeyecekler',
        negQ: 'demeyecek miyim/demeyecek misin/demeyecek mi/demeyecek miyiz/demeyecek misiniz/demeyecekler mi',
      },
      imp: {
        // unsettled: 2pl positive — as for yemek, G&K does not settle -(y)In after de-;
        // "deyin" and "diyin" both occur. G&K itself writes "deyip" (§27, unraised before
        // y-initial -(y)Ip), so the raising is not general. Left out rather than guessed.
        pos: ['de', null],
        neg: ['deme', 'demeyin'],
      },
      aor: {
        pos: 'derim/dersin/der/deriz/dersiniz/derler',
        posQ: 'der miyim/der misin/der mi/der miyiz/der misiniz/derler mi',
        neg: 'demem/demezsin/demez/demeyiz/demezsiniz/demezler',
        negQ: 'demez miyim/demez misin/demez mi/demez miyiz/demez misiniz/demezler mi',
      },
      rp: {
        pos: 'demişim/demişsin/demiş/demişiz/demişsiniz/demişler',
        posQ: 'demiş miyim/demiş misin/demiş mi/demiş miyiz/demiş misiniz/demişler mi',
        neg: 'dememişim/dememişsin/dememiş/dememişiz/dememişsiniz/dememişler',
        negQ: 'dememiş miyim/dememiş misin/dememiş mi/dememiş miyiz/dememiş misiniz/dememişler mi',
      },
      opt: {
        pos: 'diyeyim/diyelim',
        posQ: 'diyeyim mi/diyelim mi',
        neg: 'demeyeyim/demeyelim',
        negQ: 'demeyeyim mi/demeyelim mi',
      },
      abil: {
        pos: 'diyebilirim/diyebilirsin/diyebilir/diyebiliriz/diyebilirsiniz/diyebilirler',
        posQ: 'diyebilir miyim/diyebilir misin/diyebilir mi/diyebilir miyiz/diyebilir misiniz/diyebilirler mi',
        neg: 'diyemem/diyemezsin/diyemez/diyemeyiz/diyemezsiniz/diyemezler',
        negQ: 'diyemez miyim/diyemez misin/diyemez mi/diyemez miyiz/diyemez misiniz/diyemezler mi',
      },
      nec: {
        pos: 'demeliyim/demelisin/demeli/demeliyiz/demelisiniz/demeliler',
        posQ: 'demeli miyim/demeli misin/demeli mi/demeli miyiz/demeli misiniz/demeliler mi',
        neg: 'dememeliyim/dememelisin/dememeli/dememeliyiz/dememelisiniz/dememeliler',
        negQ: 'dememeli miyim/dememeli misin/dememeli mi/dememeli miyiz/dememeli misiniz/dememeliler mi',
      },
      pcont: {
        pos: 'diyordum/diyordun/diyordu/diyorduk/diyordunuz/diyorlardı',
        posQ: 'diyor muydum/diyor muydun/diyor muydu/diyor muyduk/diyor muydunuz/diyorlar mıydı',
        neg: 'demiyordum/demiyordun/demiyordu/demiyorduk/demiyordunuz/demiyorlardı',
        negQ: 'demiyor muydum/demiyor muydun/demiyor muydu/demiyor muyduk/demiyor muydunuz/demiyorlar mıydı',
      },
      rc: {
        pos: 'dersem/dersen/derse/dersek/derseniz/derlerse',
        neg: 'demezsem/demezsen/demezse/demezsek/demezseniz/demezlerse',
      },
    },
  },

  // Compound: the nominal part is carried unchanged in every cell; et- softens (ediyor,
  // edeyim — G&K §21.4.4.3 "yardım edeyim mi"); -Ar aorist (eder).
  'yardım etmek': {
    lexeme: { infinitive: 'yardım etmek', aorist: 'Ar', softens: true },
    table: {
      pc: {
        pos: 'yardım ediyorum/yardım ediyorsun/yardım ediyor/yardım ediyoruz/yardım ediyorsunuz/yardım ediyorlar',
        posQ: 'yardım ediyor muyum/yardım ediyor musun/yardım ediyor mu/yardım ediyor muyuz/yardım ediyor musunuz/yardım ediyorlar mı',
        neg: 'yardım etmiyorum/yardım etmiyorsun/yardım etmiyor/yardım etmiyoruz/yardım etmiyorsunuz/yardım etmiyorlar',
        negQ: 'yardım etmiyor muyum/yardım etmiyor musun/yardım etmiyor mu/yardım etmiyor muyuz/yardım etmiyor musunuz/yardım etmiyorlar mı',
      },
      past: {
        pos: 'yardım ettim/yardım ettin/yardım etti/yardım ettik/yardım ettiniz/yardım ettiler',
        posQ: 'yardım ettim mi/yardım ettin mi/yardım etti mi/yardım ettik mi/yardım ettiniz mi/yardım ettiler mi',
        neg: 'yardım etmedim/yardım etmedin/yardım etmedi/yardım etmedik/yardım etmediniz/yardım etmediler',
        negQ: 'yardım etmedim mi/yardım etmedin mi/yardım etmedi mi/yardım etmedik mi/yardım etmediniz mi/yardım etmediler mi',
      },
      fut: {
        pos: 'yardım edeceğim/yardım edeceksin/yardım edecek/yardım edeceğiz/yardım edeceksiniz/yardım edecekler',
        posQ: 'yardım edecek miyim/yardım edecek misin/yardım edecek mi/yardım edecek miyiz/yardım edecek misiniz/yardım edecekler mi',
        neg: 'yardım etmeyeceğim/yardım etmeyeceksin/yardım etmeyecek/yardım etmeyeceğiz/yardım etmeyeceksiniz/yardım etmeyecekler',
        negQ: 'yardım etmeyecek miyim/yardım etmeyecek misin/yardım etmeyecek mi/yardım etmeyecek miyiz/yardım etmeyecek misiniz/yardım etmeyecekler mi',
      },
      imp: { pos: ['yardım et', 'yardım edin'], neg: ['yardım etme', 'yardım etmeyin'] },
      aor: {
        pos: 'yardım ederim/yardım edersin/yardım eder/yardım ederiz/yardım edersiniz/yardım ederler',
        posQ: 'yardım eder miyim/yardım eder misin/yardım eder mi/yardım eder miyiz/yardım eder misiniz/yardım ederler mi',
        neg: 'yardım etmem/yardım etmezsin/yardım etmez/yardım etmeyiz/yardım etmezsiniz/yardım etmezler',
        negQ: 'yardım etmez miyim/yardım etmez misin/yardım etmez mi/yardım etmez miyiz/yardım etmez misiniz/yardım etmezler mi',
      },
      rp: {
        pos: 'yardım etmişim/yardım etmişsin/yardım etmiş/yardım etmişiz/yardım etmişsiniz/yardım etmişler',
        posQ: 'yardım etmiş miyim/yardım etmiş misin/yardım etmiş mi/yardım etmiş miyiz/yardım etmiş misiniz/yardım etmişler mi',
        neg: 'yardım etmemişim/yardım etmemişsin/yardım etmemiş/yardım etmemişiz/yardım etmemişsiniz/yardım etmemişler',
        negQ: 'yardım etmemiş miyim/yardım etmemiş misin/yardım etmemiş mi/yardım etmemiş miyiz/yardım etmemiş misiniz/yardım etmemişler mi',
      },
      opt: {
        pos: 'yardım edeyim/yardım edelim',
        posQ: 'yardım edeyim mi/yardım edelim mi',
        neg: 'yardım etmeyeyim/yardım etmeyelim',
        negQ: 'yardım etmeyeyim mi/yardım etmeyelim mi',
      },
      abil: {
        pos: 'yardım edebilirim/yardım edebilirsin/yardım edebilir/yardım edebiliriz/yardım edebilirsiniz/yardım edebilirler',
        posQ: 'yardım edebilir miyim/yardım edebilir misin/yardım edebilir mi/yardım edebilir miyiz/yardım edebilir misiniz/yardım edebilirler mi',
        neg: 'yardım edemem/yardım edemezsin/yardım edemez/yardım edemeyiz/yardım edemezsiniz/yardım edemezler',
        negQ: 'yardım edemez miyim/yardım edemez misin/yardım edemez mi/yardım edemez miyiz/yardım edemez misiniz/yardım edemezler mi',
      },
      nec: {
        pos: 'yardım etmeliyim/yardım etmelisin/yardım etmeli/yardım etmeliyiz/yardım etmelisiniz/yardım etmeliler',
        posQ: 'yardım etmeli miyim/yardım etmeli misin/yardım etmeli mi/yardım etmeli miyiz/yardım etmeli misiniz/yardım etmeliler mi',
        neg: 'yardım etmemeliyim/yardım etmemelisin/yardım etmemeli/yardım etmemeliyiz/yardım etmemelisiniz/yardım etmemeliler',
        negQ: 'yardım etmemeli miyim/yardım etmemeli misin/yardım etmemeli mi/yardım etmemeli miyiz/yardım etmemeli misiniz/yardım etmemeliler mi',
      },
      pcont: {
        pos: 'yardım ediyordum/yardım ediyordun/yardım ediyordu/yardım ediyorduk/yardım ediyordunuz/yardım ediyorlardı',
        posQ: 'yardım ediyor muydum/yardım ediyor muydun/yardım ediyor muydu/yardım ediyor muyduk/yardım ediyor muydunuz/yardım ediyorlar mıydı',
        neg: 'yardım etmiyordum/yardım etmiyordun/yardım etmiyordu/yardım etmiyorduk/yardım etmiyordunuz/yardım etmiyorlardı',
        negQ: 'yardım etmiyor muydum/yardım etmiyor muydun/yardım etmiyor muydu/yardım etmiyor muyduk/yardım etmiyor muydunuz/yardım etmiyorlar mıydı',
      },
      rc: {
        pos: 'yardım edersem/yardım edersen/yardım ederse/yardım edersek/yardım ederseniz/yardım ederlerse',
        neg: 'yardım etmezsem/yardım etmezsen/yardım etmezse/yardım etmezsek/yardım etmezseniz/yardım etmezlerse',
      },
    },
  },
};

export const TR_CONJUGATION_FIXTURE: Record<
  string,
  { lexeme: TrVerbLexeme; cells: TrFixtureCell[] }
> = Object.fromEntries(
  Object.entries(TABLES).map(([inf, { lexeme, table }]) => [inf, { lexeme, cells: cellsOf(table) }]),
);
