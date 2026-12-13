/**
 * sample:topic-reading — writes real topic reading texts for a human to read.
 *
 * The automated checks prove that a marked item's words are in the text, not
 * that they carry the item's meaning or that the text reads naturally. Run this
 * after changing the topic prompt or the item counts, then read the passages.
 * Calls the model; never touches a database.
 *
 *   pnpm sample:topic-reading --file <abs.json> --out <abs.json> [--max-cost-usd 1]
 *
 * Input: [{ "umbrellaKey": "...", "length": "short|medium|long",
 *           "items": [{ id, displayForm, gloss, variants, avoid }] }]
 * in the order they should be offered. Level, name and description come from
 * the curriculum.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { getGrammarPoint } from "@language-drill/db";
import {
  READING_TOPIC_ITEM_COUNTS,
  type CefrLevel,
  type LearningLanguage,
  type ReadingTextLength,
} from "@language-drill/shared";

import {
  READING_GENERATION_MODEL,
  ZERO_USAGE,
  addUsage,
  createClaudeClient,
  estimateCostUsdFor,
  generateTopicReadingText,
  type ClaudeUsageBreakdown,
  type LocatedItem,
  type TopicReadingItem,
} from "../src/index.js";
import { wrapForUsageCapture } from "./eval-run.js";

type Cell = { umbrellaKey: string; length: ReadingTextLength; items: TopicReadingItem[] };

type Result = {
  umbrellaKey: string;
  length: ReadingTextLength;
  target: number;
  seconds: number;
  kept?: number;
  attempts?: number;
  runsHard?: boolean;
  category?: string;
  title?: string;
  passage?: string;
  error?: string;
};

/** The text with each marked piece as [words|displayForm]. */
function markUp(
  text: string,
  located: readonly LocatedItem[],
  items: readonly TopicReadingItem[],
): string {
  const forms = new Map(items.map((i) => [i.id, i.displayForm]));
  const marks = located
    .flatMap((l) => l.ranges.map((r) => ({ ...r, form: forms.get(l.id) })))
    .sort((a, b) => b.start - a.start);
  return marks.reduce(
    (out, m) =>
      `${out.slice(0, m.start)}[${out.slice(m.start, m.end)}|${m.form}]${out.slice(m.end)}`,
    text,
  );
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      file: { type: "string" },
      out: { type: "string" },
      "max-cost-usd": { type: "string", default: "1" },
    },
  });
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!values.file || !values.out || !apiKey) {
    throw new Error("--file, --out and ANTHROPIC_API_KEY are required");
  }
  const maxCost = Number(values["max-cost-usd"]);
  const cells = JSON.parse(readFileSync(values.file, "utf8")) as Cell[];

  // The wrapper assigns each call's usage; a text can take two calls, so add up.
  let usage: ClaudeUsageBreakdown = ZERO_USAGE;
  const sink = {
    get current(): ClaudeUsageBreakdown | undefined {
      return usage;
    },
    set current(u: ClaudeUsageBreakdown | undefined) {
      if (u) usage = addUsage(usage, u);
    },
  };
  const client = wrapForUsageCapture(createClaudeClient(apiKey), sink);
  const spent = () => estimateCostUsdFor(READING_GENERATION_MODEL, usage);

  const results: Result[] = [];
  for (const cell of cells) {
    if (spent() >= maxCost) {
      console.log(`stopped at $${spent()}: --max-cost-usd reached`);
      break;
    }
    const point = getGrammarPoint(cell.umbrellaKey);
    if (!point) throw new Error(`unknown topic ${cell.umbrellaKey}`);
    const { aim, offered } = READING_TOPIC_ITEM_COUNTS[cell.length];
    const items = cell.items.slice(0, offered);
    const base = {
      umbrellaKey: cell.umbrellaKey,
      length: cell.length,
      target: Math.min(aim, items.length),
    };
    const startedAt = Date.now();
    const elapsed = () => (Date.now() - startedAt) / 1000;
    try {
      const r = await generateTopicReadingText(client, {
        language: point.language as LearningLanguage,
        cefr: point.cefrLevel as CefrLevel,
        length: cell.length,
        topicName: point.name,
        topicDescription: point.description,
        items,
        aim,
      });
      const seconds = elapsed();
      const passage = markUp(r.text, r.located, items);
      results.push({
        ...base,
        seconds,
        kept: r.located.length,
        attempts: r.attempts,
        runsHard: r.runsHard,
        category: r.category,
        title: r.title,
        passage,
      });
      console.log(
        `\n## ${cell.umbrellaKey} (${cell.length}) kept ${r.located.length}/${base.target}, ` +
          `attempts ${r.attempts}, ${seconds.toFixed(1)}s${r.runsHard ? ", RUNS HARD" : ""}\n` +
          `${r.title}\n${passage}`,
      );
    } catch (err) {
      const seconds = elapsed();
      results.push({ ...base, seconds, error: String(err) });
      console.log(
        `\n## ${cell.umbrellaKey} (${cell.length}) FAILED after ${seconds.toFixed(1)}s: ${err}`,
      );
    }
  }

  const shares = results
    .flatMap((r) => (r.kept === undefined ? [] : [r.kept / r.target]))
    .sort((a, b) => a - b);
  const totals = {
    texts: results.length,
    failed: results.filter((r) => r.error !== undefined).length,
    medianKeptShare: shares[Math.floor(shares.length / 2)],
    retried: results.filter((r) => r.attempts === 2).length,
    runsHard: results.filter((r) => r.runsHard).length,
    slowestSeconds: Math.max(...results.map((r) => r.seconds)),
    costUsd: spent(),
  };
  writeFileSync(values.out, JSON.stringify({ totals, results }, null, 2));
  console.log(`\n${JSON.stringify(totals, null, 2)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
