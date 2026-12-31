/**
 * eval:transcription — does speech recognition hide or invent learner
 * mistakes? The gate before building the timed monologue drill.
 *
 * The learner records the ten texts of `fixtures/transcription-es.json` (60
 * planted mistakes) as `01.m4a` … `10.m4a`, plus up to three free talks as
 * `free-1.m4a` …. Each file goes through Amazon Transcribe's one-request API;
 * the transcript is aligned with what was read, then goes through the
 * production conversation debrief (a stand-in until the drill has its own
 * feedback prompt) and every correction is checked against the planted list.
 * The debrief also runs on the exact text, without transcription, so a false
 * correction can be blamed on the right step.
 *
 *   pnpm eval:transcription --audio-dir <abs path> [--out <name>]
 *     [--misread 03-2,07-5]   leave out mistakes the learner did not read as written
 *     [--no-feedback]         transcribe and score only; needs no ANTHROPIC_API_KEY
 *     [--region eu-central-1]
 *
 * Free talks: the transcript is written to `<out>/free-1.txt`. Listen back,
 * save what was really said as `free-1.said.txt` in the audio dir, rerun, and
 * the report lists every word the transcript changed.
 *
 * Writes ./eval-runs/<out>/ (gitignored). Transcripts are cached there: a
 * rerun with the same --out pays for no audio twice; delete a transcript after
 * re-recording. Uses the normal AWS credential chain; the identity needs
 * transcribe:TranscribeAudio. A full run costs under a dollar. Keep recordings
 * out of this public repo. Exits 1 unless all ten texts ran and every limit held.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { TranscribeClient, TranscribeAudioCommand } from "@aws-sdk/client-transcribe";
import { grammarPointsAtOrBelow, requireEnv } from "@language-drill/db";
import { CefrLevel, Language, type ConversationScenario } from "@language-drill/shared";

import {
  CONVERSATION_DEBRIEF_MODEL,
  CONVERSATION_DEBRIEF_PROMPT_VERSION,
  ZERO_USAGE,
  addUsage,
  createClaudeClient,
  estimateCostUsdFor,
  generateDebriefAnalysis,
} from "../src/index.js";
import { EVAL_RUNS_DIR } from "./eval-run.js";
import {
  computeGates,
  judgeCorrection,
  normalizeWords,
  parseText,
  scoreText,
  validateText,
  type Correction,
  type CorrectionVerdict,
  type FixtureText,
  type TextScore,
  type Transcript,
} from "./transcription-score.js";

export const FIXTURE = fileURLToPath(new URL("./fixtures/transcription-es.json", import.meta.url));
const AUDIO_EXT = /\.(m4a|mp4|mp3|wav|webm|ogg|flac)$/i;
/** Inline request limit of TranscribeAudio. */
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const TRANSCRIBE_USD_PER_MIN = 0.007;

export type CliOptions = { audioDir: string; out: string; region: string; feedback: boolean; misread: Set<string> };

export function parseCliArgs(argv: string[]): CliOptions {
  const { values } = parseArgs({
    args: argv,
    options: {
      "audio-dir": { type: "string" },
      out: { type: "string" },
      region: { type: "string", default: "eu-central-1" },
      misread: { type: "string", default: "" },
      "no-feedback": { type: "boolean", default: false },
    },
  });
  if (!values["audio-dir"]) throw new Error("--audio-dir is required");
  // pnpm --filter runs from packages/ai, so a relative path would point there.
  if (!path.isAbsolute(values["audio-dir"])) throw new Error("--audio-dir must be an absolute path");
  return {
    audioDir: values["audio-dir"],
    out: values.out || `transcription-${new Date().toISOString().slice(0, 10)}`,
    region: values.region,
    feedback: !values["no-feedback"],
    misread: new Set(values.misread.split(",").map((s) => s.trim()).filter(Boolean)),
  };
}

type SyncItemLike = { Content?: string; StartTime?: number };

/** Punctuation items carry no time and hold no letters, so scoring drops them on its own. */
export function toTranscript(text: string, items: SyncItemLike[]): Transcript {
  return {
    text,
    words: items.filter((i) => i.Content).map((i) => ({ text: i.Content!, start: i.StartTime ?? null })),
  };
}

type StoredTranscript = Transcript & { service: string; seconds: number };

async function transcribe(client: TranscribeClient, file: string): Promise<StoredTranscript> {
  const bytes = readFileSync(file);
  if (bytes.byteLength > MAX_AUDIO_BYTES) throw new Error(`${path.basename(file)} is over 25 MB; export it as m4a`);
  const res = await client.send(new TranscribeAudioCommand({ Media: { MediaBytes: bytes }, Language: "es" }));
  const results = res.TranscriptResponse?.Results;
  if (!results?.Transcript) throw new Error(`${path.basename(file)}: empty transcript`);
  const items = results.Items ?? [];
  return {
    ...toTranscript(results.Transcript, items),
    service: "amazon-transcribe-sync",
    seconds: Math.max(0, ...items.map((i) => i.EndTime ?? 0)),
  };
}

/** The debrief takes a scenario; a talk is one learner turn with nobody answering. */
export function talkScenario(t: Pick<FixtureText, "id" | "cefr" | "title">): ConversationScenario {
  return {
    key: `monologue-test-${t.id}`,
    version: 1,
    language: Language.ES,
    cefr: t.cefr === "B1" ? CefrLevel.B1 : CefrLevel.B2,
    title: t.title,
    settingEn: `The learner gives a short talk in one turn. Topic: ${t.title}. Nobody replies.`,
    learnerRoleEn: "a speaker giving their view or describing a picture",
    interlocutor: { roleEn: "a silent listener", name: "Oyente", register: "tú", mannerEn: "silent" },
    goals: [{ id: "talk", descriptionEn: "Give the talk", doneWhenEn: "the learner has spoken on the topic" }],
    variants: [],
    warmupVocab: [],
    targetGrammarPoints: [],
    opener: "learner",
    maxLearnerTurns: 1,
  };
}

function audioFor(dir: string, stem: string): string | null {
  const name = readdirSync(dir).find((f) => AUDIO_EXT.test(f) && f.replace(AUDIO_EXT, "") === stem);
  return name ? path.join(dir, name) : null;
}

const time = (s: number | null) => (s === null ? "?" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);

async function main(): Promise<void> {
  const opts = parseCliArgs(process.argv.slice(2));
  // Measure the in-repo debrief prompt and keep test runs out of Langfuse.
  delete process.env.LANGFUSE_PUBLIC_KEY;
  delete process.env.LANGFUSE_SECRET_KEY;

  const texts = (JSON.parse(readFileSync(FIXTURE, "utf8")) as { texts: FixtureText[] }).texts;
  const errors = texts.flatMap(validateText);
  if (errors.length > 0) throw new Error(`invalid fixture:\n${errors.join("\n")}`);
  const plantedIds = new Set(texts.flatMap((t) => parseText(t).planted.map((p) => p.id)));
  for (const id of opts.misread) if (!plantedIds.has(id)) throw new Error(`--misread: no planted mistake ${id}`);

  const claude = opts.feedback ? createClaudeClient(requireEnv("ANTHROPIC_API_KEY")) : null;
  const aws = new TranscribeClient({ region: opts.region });
  const outDir = path.join(EVAL_RUNS_DIR, opts.out);
  mkdirSync(outDir, { recursive: true });

  let newSeconds = 0;
  const transcriptOf = async (stem: string): Promise<Transcript | null> => {
    const cached = path.join(outDir, `${stem}.transcript.json`);
    if (existsSync(cached)) return JSON.parse(readFileSync(cached, "utf8")) as StoredTranscript;
    const audio = audioFor(opts.audioDir, stem);
    if (!audio) return null;
    const started = performance.now();
    const t = await transcribe(aws, audio);
    newSeconds += t.seconds;
    console.log(`transcribed ${path.basename(audio)}: ${Math.round(t.seconds)} s of audio in ${((performance.now() - started) / 1000).toFixed(1)} s`);
    writeFileSync(cached, JSON.stringify(t, null, 2));
    return t;
  };

  let usage = ZERO_USAGE;
  const corrections = async (t: FixtureText, spoken: string): Promise<Correction[]> => {
    const level = t.cefr === "B1" ? CefrLevel.B1 : CefrLevel.B2;
    const { result, tokenUsage } = await generateDebriefAnalysis(claude!, {
      scenario: talkScenario(t),
      transcript: [{ idx: 0, role: "learner", text: spoken }],
      grammarPointHints: grammarPointsAtOrBelow(Language.ES, level).map((p) => ({ key: p.key, name: p.name })),
    });
    usage = addUsage(usage, tokenUsage);
    return result.issues.map(({ learnerText, better, explanationEn }) => ({ learnerText, better, explanationEn }));
  };

  const scores: TextScore[] = [];
  const verdicts = new Map<string, CorrectionVerdict[]>();
  const report: unknown[] = [];
  let baselineFalse = 0;
  let baselineRuns = 0;

  for (const t of texts) {
    const transcript = await transcriptOf(t.id);
    if (!transcript) {
      console.log(`\n## ${t.id} ${t.title}: no recording found`);
      continue;
    }
    const parsed = parseText(t);
    const score = scoreText(parsed, transcript);
    scores.push(score);
    const count = (o: string) => score.planted.filter((p) => p.outcome === o && !opts.misread.has(p.id)).length;
    console.log(`\n## ${t.id} ${t.title}: kept ${count("kept")}, hidden ${count("hidden")}, garbled ${count("garbled")}`);
    for (const p of score.planted) {
      if (opts.misread.has(p.id)) console.log(`  ${p.id} left out (misread)`);
      else if (p.outcome !== "kept") {
        console.log(`  ${p.id} ${p.outcome} at ${time(p.atSec)}: read "${p.said}", transcript "${p.heard}" [${p.category}]`);
      }
    }
    for (const m of score.misheard) console.log(`  misheard at ${time(m.atSec)}: said "${m.said}", transcript "${m.heard}"`);

    const entry: Record<string, unknown> = { id: t.id, planted: score.planted, misheard: score.misheard, transcript: transcript.text };
    if (claude) {
      try {
        const found = await corrections(t, transcript.text);
        const judged = found.map((c) => ({ ...c, ...judgeCorrection(score, c) }));
        verdicts.set(t.id, judged);
        for (const c of judged) {
          console.log(`  correction ${c.verdict}${c.cause ? ` (${c.cause})` : ""}: "${c.learnerText}" -> "${c.better}"`);
        }
        entry.corrections = judged;
        // Same feedback on a perfect transcript: what it gets wrong by itself.
        const exact = scoreText(parsed, { text: parsed.said, words: parsed.said.split(/\s+/).map((w) => ({ text: w, start: null })) });
        const baseline = (await corrections(t, parsed.said)).map((c) => ({ ...c, ...judgeCorrection(exact, c) }));
        baselineRuns++;
        baselineFalse += baseline.filter((c) => c.verdict !== "planted").length;
        entry.baselineCorrections = baseline;
      } catch (e) {
        // The text then stays without a verdict (unless its own call succeeded), so the run reports as incomplete.
        entry.error = (e as Error).message;
        console.log(`  feedback failed: ${(e as Error).message}`);
      }
    }
    report.push(entry);
  }

  const free: unknown[] = [];
  for (const stem of ["free-1", "free-2", "free-3"]) {
    const transcript = await transcriptOf(stem);
    if (!transcript) continue;
    writeFileSync(path.join(outDir, `${stem}.txt`), `${transcript.text}\n`);
    const saidPath = path.join(opts.audioDir, `${stem}.said.txt`);
    if (!existsSync(saidPath)) {
      console.log(`\n## ${stem}: transcript in ${path.join(outDir, `${stem}.txt`)}; save what was really said as ${saidPath}`);
      continue;
    }
    const said = readFileSync(saidPath, "utf8");
    const score = scoreText({ id: stem, said, words: normalizeWords(said), planted: [] }, transcript);
    console.log(`\n## ${stem}: ${score.misheard.length} differences in ${normalizeWords(said).length} words`);
    for (const m of score.misheard) console.log(`  at ${time(m.atSec)}: said "${m.said}", transcript "${m.heard}"`);
    free.push({ id: stem, misheard: score.misheard });
  }

  const { gates, complete } = computeGates(scores, claude ? verdicts : null, opts.misread);
  const passed = complete && gates.every((g) => g.pass);
  const byCategory: Record<string, { hidden: number; total: number }> = {};
  for (const p of scores.flatMap((s) => s.planted).filter((p) => !opts.misread.has(p.id))) {
    const c = (byCategory[p.category] ??= { hidden: 0, total: 0 });
    c.total++;
    if (p.outcome === "hidden") c.hidden++;
  }
  const costUsd = (newSeconds / 60) * TRANSCRIBE_USD_PER_MIN + estimateCostUsdFor(CONVERSATION_DEBRIEF_MODEL, usage);
  const outPath = path.join(outDir, "report.json");
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        runName: opts.out, startedAt: new Date().toISOString(), service: "amazon-transcribe-sync",
        feedbackModel: claude ? CONVERSATION_DEBRIEF_MODEL : null,
        feedbackPromptVersion: claude ? CONVERSATION_DEBRIEF_PROMPT_VERSION : null,
        complete, passed, gates, byCategory, misread: [...opts.misread],
        baseline: { texts: baselineRuns, falseCorrections: baselineFalse }, costUsd, texts: report, free,
      },
      null,
      2,
    ),
  );

  console.log("\n# Result");
  for (const g of gates) console.log(`${g.pass ? "PASS" : "FAIL"} ${g.name}: ${g.value} (limit ${g.limit})`);
  for (const [c, n] of Object.entries(byCategory)) console.log(`  ${c}: ${n.hidden} of ${n.total} hidden`);
  if (claude) console.log(`false corrections on the exact text, without transcription: ${baselineFalse} over ${baselineRuns} texts`);
  if (!complete) console.log("INCOMPLETE: a verdict needs all ten recordings and their feedback.");
  console.log(`cost about $${costUsd.toFixed(2)} -> ${outPath}`);
  if (!passed) process.exit(1);
}

const isMain = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  main().catch((err) => {
    console.error("[eval:transcription] failed:", err);
    process.exit(1);
  });
}
