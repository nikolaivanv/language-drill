import { describe, expect, it } from "vitest";
import { Language } from "@language-drill/shared";
import type { LearningLanguage } from "@language-drill/shared";

import { locateUsedItems, type UsedItem } from "./topic-reading-ranges.js";

/** Locate and slice, so expectations read as words rather than offsets. */
function found(text: string, used: UsedItem[], language: LearningLanguage = Language.ES) {
  return locateUsedItems(text, used, language).map((i) => ({
    id: i.id,
    words: i.ranges.map((r) => text.slice(r.start, r.end)),
  }));
}

describe("locateUsedItems", () => {
  it("finds a contiguous item", () => {
    expect(found("Marta pidió la cuenta.", [{ id: "a", pieces: ["pidió la cuenta"] }])).toEqual([
      { id: "a", words: ["pidió la cuenta"] },
    ]);
  });

  it("finds a split item as several ranges", () => {
    expect(
      found("Er ruft seine Mutter an.", [{ id: "a", pieces: ["ruft", "an"] }], Language.DE),
    ).toEqual([{ id: "a", words: ["ruft", "an"] }]);
  });

  it("does not join pieces across a sentence boundary", () => {
    expect(
      found("Er ruft sie. Sie kommt an.", [{ id: "a", pieces: ["ruft", "an"] }], Language.DE),
    ).toEqual([]);
  });

  it("tries a later first piece when the earlier one cannot be completed", () => {
    const text = "Er ruft sie. Dann ruft er an.";
    const [item] = locateUsedItems(text, [{ id: "a", pieces: ["ruft", "an"] }], Language.DE);
    expect(item.ranges[0].start).toBe(text.lastIndexOf("ruft"));
  });

  it("does not accept pieces in the wrong order", () => {
    expect(found("La mesa es amplia.", [{ id: "a", pieces: ["es", "mesa"] }])).toEqual([]);
  });

  it("does not match inside a longer word", () => {
    expect(found("Comer en casa.", [{ id: "a", pieces: ["come"] }])).toEqual([]);
  });

  it("marks the first exact-case occurrence only", () => {
    expect(locateUsedItems("Sol y sol y sol", [{ id: "a", pieces: ["sol"] }], Language.ES)).toEqual([
      { id: "a", ranges: [{ start: 6, end: 9 }] },
    ]);
  });

  it("falls back to ignoring case at the start of a sentence", () => {
    expect(found("Por si fuera poco, llovió.", [{ id: "a", pieces: ["por si fuera poco"] }])).toEqual([
      { id: "a", words: ["Por si fuera poco"] },
    ]);
  });

  it("uses Turkish casing for Turkish text", () => {
    expect(found("Işık yandı.", [{ id: "a", pieces: ["ışık"] }], Language.TR)).toEqual([
      { id: "a", words: ["Işık"] },
    ]);
    expect(found("İyi ki geldin.", [{ id: "a", pieces: ["iyi ki"] }], Language.TR)).toEqual([
      { id: "a", words: ["İyi ki"] },
    ]);
  });

  it("drops an item that overlaps one already kept", () => {
    expect(
      found("Pidió la cuenta.", [
        { id: "a", pieces: ["Pidió la cuenta"] },
        { id: "b", pieces: ["cuenta"] },
      ]),
    ).toEqual([{ id: "a", words: ["Pidió la cuenta"] }]);
  });

  it("keeps punctuation that belongs to the item", () => {
    expect(
      found("¿En qué consiste el plato?", [{ id: "a", pieces: ["¿En qué consiste"] }]),
    ).toEqual([{ id: "a", words: ["¿En qué consiste"] }]);
  });

  it("ignores items that are not in the text or have no words", () => {
    expect(
      found("Hola, Marta.", [
        { id: "a", pieces: ["no está"] },
        { id: "b", pieces: [] },
        { id: "c", pieces: ["  "] },
      ]),
    ).toEqual([]);
  });

  it("keeps the first entry of a repeated id and returns items in text order", () => {
    expect(
      found("Uno, dos y tres.", [
        { id: "z", pieces: ["tres"] },
        { id: "a", pieces: ["Uno"] },
        { id: "a", pieces: ["dos"] },
      ]),
    ).toEqual([
      { id: "a", words: ["Uno"] },
      { id: "z", words: ["tres"] },
    ]);
  });
});
