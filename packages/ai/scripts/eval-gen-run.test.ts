/**
 * Unit tests for `eval-gen-run.ts` — the generation-quality eval harness.
 *
 * Mirrors `eval-run.test.ts`: port-style DI (`LangfusePromptFetcher`, an
 * injected `readFile`) so neither the Langfuse SDK nor Anthropic spin up.
 *
 * This file (Task 14) covers prompt-source resolution + render:
 *   - `repo` / `file:` / `langfuse:<name>@<label>` resolution
 *   - the default `candidate` label
 *   - unsupported-prefix and empty-name throws
 *   - `renderSystemPrompt` succeeds on the real template and throws on a
 *     missing `{{var}}`
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { readFileSync } from "node:fs";

import {
  CefrLevel,
  ExerciseType,
  GenerationReasonCode,
  Language,
} from "@language-drill/shared";
import { getGrammarPoint } from "@language-drill/db";

import {
  GENERATION_SYSTEM_PROMPT_TEMPLATE,
  ZERO_USAGE,
  addUsage,
  estimateCostUsd,
  generateBatch,
  validateDraft,
  type ClaudeUsageBreakdown,
  type ExerciseDraft,
  type GenerateBatchResult,
  type GenerationPromptInputs,
  type ValidateDraftResult,
  type ValidationResult,
} from "../src/index.js";
import { sha8 } from "../src/prompts-registry.js";
import {
  computeArmStats,
  computeGenDiff,
  datasetSeedsFor,
  isCellResolutionError,
  loadCellDataset,
  makeRealArmExecutor,
  parseEvalGenArgs,
  renderMarkdownSummary,
  renderSystemPrompt,
  resolveCell,
  resolveGenerationPromptSource,
  runGenEval,
  seedWordsForArm,
  type ArmResult,
  type CellDescriptor,
  type DraftOutcome,
  type EvalGenArgs,
  type GenCellArmExecutor,
  type GenCellArmExecutorParams,
  type GenEvalRunResult,
  type LangfusePromptFetcher,
  type PoolContextLoader,
  type ResolvedGenerationPromptSource,
} from "./eval-gen-run";

// `generateBatch` / `validateDraft` are mocked so the classification test runs
// without live Claude; `...actual` keeps every other export (addUsage,
// estimateCostUsd, GENERATION_SYSTEM_PROMPT_TEMPLATE, applyTemplate, …) real,
// and `routeValidationResult` (from @language-drill/db) is untouched, so drafts
// route through the genuine routing logic.
vi.mock("../src/index.js", async () => {
  const actual =
    await vi.importActual<typeof import("../src/index.js")>("../src/index.js");
  return { ...actual, generateBatch: vi.fn(), validateDraft: vi.fn() };
});

// ---------------------------------------------------------------------------
// resolveGenerationPromptSource
// ---------------------------------------------------------------------------

describe("resolveGenerationPromptSource", () => {
  it("resolves `repo` to the in-repo template with its sha8", async () => {
    const resolved = await resolveGenerationPromptSource("repo", {
      prompt: { get: vi.fn() },
    });
    expect(resolved).toEqual({
      templateBody: GENERATION_SYSTEM_PROMPT_TEMPLATE,
      source: "repo",
      sha: sha8(GENERATION_SYSTEM_PROMPT_TEMPLATE),
    });
  });

  it("reads a file: source via the injected readFile", async () => {
    const readFile = vi.fn().mockReturnValue("FILE TEMPLATE BODY");
    const stub: LangfusePromptFetcher = { prompt: { get: vi.fn() } };
    const resolved = await resolveGenerationPromptSource(
      "file:./fixtures/candidate.txt",
      stub,
      { readFile },
    );
    expect(resolved).toEqual({
      templateBody: "FILE TEMPLATE BODY",
      source: "file:./fixtures/candidate.txt",
      sha: sha8("FILE TEMPLATE BODY"),
    });
    expect(readFile).toHaveBeenCalledWith("./fixtures/candidate.txt");
  });

  it("fetches a langfuse:<name>@<label> source via getPrompt", async () => {
    const getPrompt = vi.fn().mockResolvedValue({ prompt: "LANGFUSE BODY" });
    const stub: LangfusePromptFetcher = { prompt: { get: getPrompt } };
    const resolved = await resolveGenerationPromptSource(
      "langfuse:generation-system-prompt@candidate-2026-06-02",
      stub,
    );
    expect(resolved.templateBody).toBe("LANGFUSE BODY");
    expect(resolved.source).toBe(
      "langfuse:generation-system-prompt@candidate-2026-06-02",
    );
    expect(resolved.sha).toBe(sha8("LANGFUSE BODY"));
    expect(getPrompt).toHaveBeenCalledWith(
      "generation-system-prompt", { label: "candidate-2026-06-02" },
    );
  });

  it("defaults the langfuse label to `candidate` when omitted", async () => {
    const getPrompt = vi.fn().mockResolvedValue({ prompt: "x" });
    await resolveGenerationPromptSource(
      "langfuse:generation-system-prompt",
      { prompt: { get: getPrompt } },
    );
    expect(getPrompt).toHaveBeenCalledWith(
      "generation-system-prompt", { label: "candidate" },
    );
  });

  it("throws on an unsupported source prefix", async () => {
    await expect(
      resolveGenerationPromptSource("http://oops", { prompt: { get: vi.fn() } }),
    ).rejects.toThrow(/unsupported prompt source/);
  });

  it("throws when the langfuse: name part is empty", async () => {
    await expect(
      resolveGenerationPromptSource("langfuse:@candidate", {
        prompt: { get: vi.fn() },
      }),
    ).rejects.toThrow(/empty name/);
  });
});

// ---------------------------------------------------------------------------
// renderSystemPrompt
// ---------------------------------------------------------------------------

const sampleInputs = (): GenerationPromptInputs => {
  const grammarPoint = getGrammarPoint("tr-a1-locative");
  if (!grammarPoint) throw new Error("test fixture key missing from curriculum");
  return {
    language: Language.TR,
    cefrLevel: CefrLevel.A1,
    exerciseType: ExerciseType.CLOZE,
    grammarPoint,
  };
};

describe("renderSystemPrompt", () => {
  it("renders the real GENERATION_SYSTEM_PROMPT_TEMPLATE with no unresolved vars", () => {
    const text = renderSystemPrompt(
      GENERATION_SYSTEM_PROMPT_TEMPLATE,
      sampleInputs(),
    );
    expect(text.length).toBeGreaterThan(0);
    // A fully-rendered prompt has no leftover `{{placeholder}}` tokens.
    expect(text).not.toMatch(/\{\{[a-zA-Z0-9_]+\}\}/);
  });

  it("throws when the template references a variable not in the computed map", () => {
    expect(() =>
      renderSystemPrompt(
        "Generate for {{definitely_not_a_real_var}}.",
        sampleInputs(),
      ),
    ).toThrow(/unresolved variables: definitely_not_a_real_var/);
  });
});

// ---------------------------------------------------------------------------
// loadCellDataset + resolveCell — dataset ingestion with per-cell isolation
// ---------------------------------------------------------------------------

describe("loadCellDataset", () => {
  it("parses the smoke fixture into an array", () => {
    const raw = readFileSync(
      new URL("./fixtures/cells-smoke.json", import.meta.url),
      "utf8",
    );
    const parsed = loadCellDataset(raw);
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBe(4);
  });

  it("throws (file-level) on non-JSON input", () => {
    expect(() => loadCellDataset("{ not json")).toThrow(/not valid JSON/);
  });

  it("throws (file-level) when the top-level value is not an array", () => {
    expect(() => loadCellDataset('{"language":"TR"}')).toThrow(
      /must be a JSON array/,
    );
  });
});

describe("resolveCell", () => {
  it("resolves every descriptor in the smoke fixture to a grammar point", () => {
    const raw = readFileSync(
      new URL("./fixtures/cells-smoke.json", import.meta.url),
      "utf8",
    );
    const dataset = loadCellDataset(raw);
    const resolutions = dataset.map(resolveCell);

    expect(resolutions.every((r) => !isCellResolutionError(r))).toBe(true);
    for (const r of resolutions) {
      if (isCellResolutionError(r)) continue; // narrow for TS
      expect(r.grammarPoint.key).toBe(r.cell.grammarPointKey);
    }
  });

  it("resolves a single valid descriptor to its grammar point", () => {
    const resolution = resolveCell({
      language: "TR",
      cefrLevel: "A1",
      exerciseType: "cloze",
      grammarPointKey: "tr-a1-locative",
    });
    expect(isCellResolutionError(resolution)).toBe(false);
    if (isCellResolutionError(resolution)) throw new Error("unexpected error");
    expect(resolution.grammarPoint).toBe(getGrammarPoint("tr-a1-locative"));
    expect(resolution.cell.language).toBe(Language.TR);
  });

  it("carries dataset seedWords through and spreads them one per ordinal", () => {
    const resolution = resolveCell({
      language: "DE",
      cefrLevel: "A1",
      exerciseType: "vocab_recall",
      grammarPointKey: "de-a1-vocab-everyday-verbs",
      seedWords: ["kaufen", "lesen"],
    });
    if (isCellResolutionError(resolution)) throw new Error(resolution.error);
    expect(resolution.cell.seedWords).toEqual(["kaufen", "lesen"]);
    expect(datasetSeedsFor(resolution.cell, 3)).toEqual({ seedWords: ["kaufen", "lesen", null] });
  });

  it("leaves a cell without seedWords unseeded, and rejects non-string seeds", () => {
    const plain = resolveCell({
      language: "TR",
      cefrLevel: "A1",
      exerciseType: "cloze",
      grammarPointKey: "tr-a1-locative",
    });
    if (isCellResolutionError(plain)) throw new Error(plain.error);
    expect(datasetSeedsFor(plain.cell, 3)).toBeUndefined();
    const bad = resolveCell({
      language: "TR",
      cefrLevel: "A1",
      exerciseType: "cloze",
      grammarPointKey: "tr-a1-locative",
      seedWords: ["ev", 3],
    });
    expect(isCellResolutionError(bad)).toBe(true);
  });

  it("records a per-cell error (no throw) for a malformed shape", () => {
    const resolution = resolveCell({
      language: "TR",
      cefrLevel: "A1",
      // missing exerciseType + grammarPointKey
    });
    expect(isCellResolutionError(resolution)).toBe(true);
    if (!isCellResolutionError(resolution)) throw new Error("expected error");
    expect(resolution.error).toMatch(/malformed cell descriptor/);
  });

  it("records a per-cell error for an unknown grammarPointKey", () => {
    const resolution = resolveCell({
      language: "TR",
      cefrLevel: "A1",
      exerciseType: "cloze",
      grammarPointKey: "tr-a1-does-not-exist",
    });
    expect(isCellResolutionError(resolution)).toBe(true);
    if (!isCellResolutionError(resolution)) throw new Error("expected error");
    expect(resolution.error).toMatch(/unknown grammarPointKey/);
  });

  it("records a per-cell error for an EN cell (not a generation language)", () => {
    const resolution = resolveCell({
      language: "EN",
      cefrLevel: "A1",
      exerciseType: "cloze",
      grammarPointKey: "tr-a1-locative",
    });
    expect(isCellResolutionError(resolution)).toBe(true);
    if (!isCellResolutionError(resolution)) throw new Error("expected error");
    expect(resolution.error).toMatch(/EN is not a generation language/);
  });

  it("records a per-cell error (no throw) for a non-object entry", () => {
    expect(isCellResolutionError(resolveCell(null))).toBe(true);
    expect(isCellResolutionError(resolveCell("nope"))).toBe(true);
    expect(isCellResolutionError(resolveCell(42))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// parseEvalGenArgs — argv parsing + the no-dataset guard (Req 3.4)
// ---------------------------------------------------------------------------

describe("parseEvalGenArgs", () => {
  it("parses all fields and defaults baseline=repo, drafts-per-cell=5", () => {
    const args = parseEvalGenArgs([
      "--candidate",
      "file:./candidate.txt",
      "--dataset-file",
      "cells.json",
      "--run-name",
      "demo",
      "--allow-prod",
      "--limit",
      "3",
      "--max-cost-usd",
      "1.5",
    ]);
    expect(args).toEqual({
      baseline: "repo",
      candidate: "file:./candidate.txt",
      datasetFile: "cells.json",
      draftsPerCell: 5,
      runName: "demo",
      allowProd: true,
      limit: 3,
      maxCostUsd: 1.5,
      poolHistory: false,
    });
  });

  it("throws a usage error when --dataset-file is omitted (Req 3.4)", () => {
    expect(() => parseEvalGenArgs(["--candidate", "repo"])).toThrow(
      /--dataset-file/,
    );
  });

  it("throws when --candidate is omitted", () => {
    expect(() =>
      parseEvalGenArgs(["--dataset-file", "cells.json"]),
    ).toThrow(/--candidate/);
  });

  it("rejects --drafts-per-cell outside 1..200", () => {
    const base = ["--candidate", "repo", "--dataset-file", "cells.json"];
    expect(() =>
      parseEvalGenArgs([...base, "--drafts-per-cell", "0"]),
    ).toThrow(/drafts-per-cell/);
    expect(() =>
      parseEvalGenArgs([...base, "--drafts-per-cell", "201"]),
    ).toThrow(/drafts-per-cell/);
  });

  it("rejects a non-positive --max-cost-usd", () => {
    expect(() =>
      parseEvalGenArgs([
        "--candidate",
        "repo",
        "--dataset-file",
        "cells.json",
        "--max-cost-usd",
        "0",
      ]),
    ).toThrow(/max-cost-usd/);
  });
});

// ---------------------------------------------------------------------------
// runGenEval — orchestration with a stub executor (no live Claude)
// ---------------------------------------------------------------------------

/** A resolved prompt source backed by the real (renderable) template. */
const STUB_SOURCE = (source: string): ResolvedGenerationPromptSource => ({
  templateBody: GENERATION_SYSTEM_PROMPT_TEMPLATE,
  source,
  sha: sha8(source),
});

const argsFor = (over: Partial<EvalGenArgs> = {}): EvalGenArgs => ({
  baseline: "repo",
  candidate: "cand",
  datasetFile: "cells.json",
  draftsPerCell: 2,
  allowProd: false,
  ...over,
});

const cellEntry = (
  grammarPointKey: string,
  language = "TR",
  cefrLevel = "A1",
  exerciseType = "cloze",
): Record<string, string> => ({
  language,
  cefrLevel,
  exerciseType,
  grammarPointKey,
});

/** A fixed arm result; `outputTokens` drives `estimateCostUsd` for cap tests. */
const armResult = (outputTokens = 0): ArmResult => ({
  outcomes: [
    { bucket: "auto-approved", reasons: [] },
    { bucket: "rejected", reasons: ["off-topic"] },
  ],
  usage: { ...ZERO_USAGE, outputTokens },
});

const TR_CELLS = [
  cellEntry("tr-a1-locative"),
  cellEntry("tr-a1-present-continuous"),
  cellEntry("tr-a1-accusative-definite-object"),
];

const runOpts = (over: {
  executor: GenCellArmExecutor;
  dataset: unknown[];
  args?: Partial<EvalGenArgs>;
}) => ({
  executor: over.executor,
  dataset: over.dataset,
  baseline: STUB_SOURCE("repo"),
  candidate: STUB_SOURCE("cand"),
  args: argsFor(over.args),
  runName: "test-run",
  datasetName: "cells.json",
  log: () => {}, // silence orchestrator logging in tests
});

describe("runGenEval", () => {
  it("runs both arms per resolved cell and renders a non-empty prompt", async () => {
    const seen: GenCellArmExecutorParams[] = [];
    const executor: GenCellArmExecutor = vi.fn(async (p) => {
      seen.push(p);
      return armResult();
    });

    const result = await runGenEval(
      runOpts({ executor, dataset: TR_CELLS.slice(0, 2) }),
    );

    // 2 cells × 2 arms = 4 executor calls, all with a rendered override.
    expect(executor).toHaveBeenCalledTimes(4);
    expect(
      seen.every(
        (p) =>
          typeof p.systemPromptOverride === "string" &&
          p.systemPromptOverride.length > 0,
      ),
    ).toBe(true);
    expect(seen.every((p) => p.draftsPerCell === 2)).toBe(true);
    expect(result.cells).toHaveLength(2);
    for (const c of result.cells) {
      expect(c.baseline.outcomes).toHaveLength(2);
      expect(c.candidate.outcomes).toHaveLength(2);
    }
    expect(result.errors).toHaveLength(0);
    expect(result.costCapped).toBe(false);
  });

  it("isolates a cell whose executor throws; other cells still complete", async () => {
    const executor: GenCellArmExecutor = vi.fn(async (p) => {
      if (p.cell.grammarPointKey === "tr-a1-present-continuous") {
        throw new Error("boom on cell 2");
      }
      return armResult();
    });

    const result = await runGenEval(
      runOpts({ executor, dataset: TR_CELLS }),
    );

    // Cells 1 and 3 compared; cell 2 surfaced as a per-cell error.
    expect(result.cells.map((c) => c.cellKey)).toHaveLength(2);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].error).toMatch(/boom on cell 2/);
    expect(result.errors[0].cellKey).toContain("tr-a1-present-continuous");
  });

  it("records resolution failures without invoking the executor", async () => {
    const executor: GenCellArmExecutor = vi.fn(async () => armResult());

    const result = await runGenEval(
      runOpts({
        executor,
        dataset: [
          cellEntry("tr-a1-locative"),
          cellEntry("tr-a1-nope-unknown"), // unknown key → resolution error
        ],
      }),
    );

    expect(result.cells).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].error).toMatch(/unknown grammarPointKey/);
    // Only the valid cell ran (2 arms); the unresolved cell never reached it.
    expect(executor).toHaveBeenCalledTimes(2);
  });

  it("stops at a cell boundary when --max-cost-usd is reached (coherent partial)", async () => {
    // Each arm bills 100k output tokens = $1.50; a full cell = $3.00.
    const executor: GenCellArmExecutor = vi.fn(async () => armResult(100_000));

    const result = await runGenEval(
      runOpts({
        executor,
        dataset: TR_CELLS, // 3 cells available
        args: { maxCostUsd: 2 }, // tripped after the first full cell ($3 ≥ $2)
      }),
    );

    expect(result.costCapped).toBe(true);
    // Exactly one fully-compared cell — no half-compared cell in the summary.
    expect(result.cells).toHaveLength(1);
    expect(result.cells[0].baseline.outcomes).toHaveLength(2);
    expect(result.cells[0].candidate.outcomes).toHaveLength(2);
    expect(result.errors).toHaveLength(0);
    // 1 cell × 2 arms — the loop broke before dispatching cell 2.
    expect(executor).toHaveBeenCalledTimes(2);
  });

  it("caps the number of cells processed with --limit", async () => {
    const executor: GenCellArmExecutor = vi.fn(async () => armResult());

    const result = await runGenEval(
      runOpts({ executor, dataset: TR_CELLS, args: { limit: 1 } }),
    );

    expect(result.cells).toHaveLength(1);
    expect(executor).toHaveBeenCalledTimes(2);
    expect(result.costCapped).toBe(false);
  });

  it("passes seedConstructionVariants: false to the baseline call and true to the candidate call", async () => {
    // The baseline arm must reproduce today's real unseeded behaviour and the
    // candidate arm the new variant-seeded one — otherwise both arms render
    // the identical prompt and the A/B reports a zero delta by construction
    // (ruling, 2026-08-08; see seedWordsForArm's doc comment).
    const seen: GenCellArmExecutorParams[] = [];
    const executor: GenCellArmExecutor = vi.fn(async (p) => {
      seen.push(p);
      return armResult();
    });

    await runGenEval(runOpts({ executor, dataset: TR_CELLS.slice(0, 1) }));

    // One cell → [baseline call, candidate call], in that order (see the
    // executor calls in runGenEval).
    expect(seen).toHaveLength(2);
    expect(seen[0].seedConstructionVariants).toBe(false);
    expect(seen[1].seedConstructionVariants).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// makeRealArmExecutor — draft classification + cost folding (mocked Claude)
// ---------------------------------------------------------------------------

const mockGenerateBatch = vi.mocked(generateBatch);
const mockValidateDraft = vi.mocked(validateDraft);

/** A ValidationResult that `routeValidationResult` auto-approves. */
const approveResult = (): ValidationResult => ({
  qualityScore: 0.9,
  ambiguous: false,
  contextSpoilsAnswer: false,
  levelMatch: true,
  grammarPointMatch: true,
  culturalIssues: [],
  flaggedReasons: [],
});

/** Quality ≥ floors but `ambiguous` → routes to `flagged` with `["ambiguous"]`. */
const flaggedResult = (): ValidationResult => ({
  qualityScore: 0.8,
  ambiguous: true,
  contextSpoilsAnswer: false,
  levelMatch: true,
  grammarPointMatch: true,
  culturalIssues: [],
  flaggedReasons: [],
});

/** qualityScore < flagQualityFloor (0.5) → hard reject. */
const rejectedResult = (): ValidationResult => ({
  qualityScore: 0.3,
  ambiguous: false,
  contextSpoilsAnswer: false,
  levelMatch: true,
  grammarPointMatch: true,
  culturalIssues: [],
  flaggedReasons: [],
});

const usage = (over: Partial<ClaudeUsageBreakdown>): ClaudeUsageBreakdown => ({
  ...ZERO_USAGE,
  ...over,
});

describe("makeRealArmExecutor — classification + cost folding", () => {
  beforeEach(() => {
    mockGenerateBatch.mockReset();
    mockValidateDraft.mockReset();
  });

  it("labels model-level malformed drafts by kind so tool skips are not confused with truncation", async () => {
    const grammarPoint = getGrammarPoint("tr-a1-locative");
    if (!grammarPoint) throw new Error("fixture key missing");
    mockGenerateBatch.mockResolvedValue({
      drafts: [] as ExerciseDraft[],
      tokenUsage: usage({ inputTokens: 10, outputTokens: 5 }),
      malformedDrafts: [
        { ordinal: 0, errorMessage: "m", errorKind: "no_tool_call:max_tokens" },
        { ordinal: 1, errorMessage: "m", errorKind: "no_tool_call:end_turn" },
        { ordinal: 2, errorMessage: "m", errorKind: "refusal" },
        { ordinal: 3, errorMessage: "m", errorKind: "other" },
      ],
    } satisfies GenerateBatchResult);

    const executor = makeRealArmExecutor({} as never);
    const arm = await executor({
      cell: {
        language: Language.TR,
        cefrLevel: CefrLevel.A1,
        exerciseType: ExerciseType.CLOZE,
        grammarPointKey: "tr-a1-locative",
      },
      grammarPoint,
      systemPromptOverride: "SYSTEM PROMPT BODY",
      draftsPerCell: 4,
      batchSeed: "eval-gen",
      seedConstructionVariants: false,
    });

    expect(arm.outcomes.map((o) => o.bucket)).toEqual(Array(4).fill("parser-failure"));
    expect(arm.outcomes.map((o) => o.reasons)).toEqual([
      ["no_tool_call:max_tokens"],
      ["no_tool_call:end_turn"],
      ["refusal"],
      ["parser-failure"],
    ]);
  });

  it("routes drafts via real routeValidationResult, buckets malformed, folds usage", async () => {
    const grammarPoint = getGrammarPoint("tr-a1-locative");
    if (!grammarPoint) throw new Error("fixture key missing");
    const cell: CellDescriptor = {
      language: Language.TR,
      cefrLevel: CefrLevel.A1,
      exerciseType: ExerciseType.CLOZE,
      grammarPointKey: "tr-a1-locative",
    };

    // generation usage already folds the malformed draft's tokens (per
    // GenerateBatchResult contract); 3 well-formed drafts + 1 malformed.
    const GEN_USAGE = usage({ inputTokens: 1000, outputTokens: 500 });
    const VAL_USAGE = usage({ inputTokens: 100, outputTokens: 50 });

    mockGenerateBatch.mockResolvedValue({
      drafts: [{ id: "d1" }, { id: "d2" }, { id: "d3" }] as ExerciseDraft[],
      tokenUsage: GEN_USAGE,
      malformedDrafts: [
        { ordinal: 4, errorMessage: "Draft ordinal=4 malformed: bad json", errorKind: "other" },
      ],
    } satisfies GenerateBatchResult);

    const wrap = (result: ValidationResult): ValidateDraftResult => ({
      result,
      tokenUsage: VAL_USAGE,
    });
    mockValidateDraft
      .mockResolvedValueOnce(wrap(approveResult()))
      .mockResolvedValueOnce(wrap(flaggedResult()))
      .mockResolvedValueOnce(wrap(rejectedResult()));

    const executor = makeRealArmExecutor({} as never);
    const arm = await executor({
      cell,
      grammarPoint,
      systemPromptOverride: "SYSTEM PROMPT BODY",
      draftsPerCell: 3,
      batchSeed: "eval-gen",
      seedConstructionVariants: false,
    });

    // --- Classification: one of each bucket, in draft order then malformed.
    expect(arm.outcomes.map((o) => o.bucket)).toEqual([
      "auto-approved",
      "flagged",
      "rejected",
      "parser-failure",
    ]);
    // Reasons are the canonical `GenerationReasonCode` strings (bounded keys),
    // not the free-form prose.
    const byBucket = (b: string) => arm.outcomes.find((o) => o.bucket === b)!;
    expect(byBucket("flagged").reasons).toEqual([GenerationReasonCode.Ambiguous]);
    expect(byBucket("rejected").reasons).toEqual([
      GenerationReasonCode.LowQualityReject,
    ]);
    expect(byBucket("parser-failure").reasons).toEqual(["parser-failure"]);

    // --- Spec passed to generateBatch carries the override + cell config.
    const spec = mockGenerateBatch.mock.calls[0][1];
    expect(spec.systemPromptOverride).toBe("SYSTEM PROMPT BODY");
    expect(spec.count).toBe(3);
    expect(spec.topicDomain).toBeNull();
    expect(spec.grammarPoint).toBe(grammarPoint);

    // --- Cost folding: generation usage (incl. the malformed draft's tokens,
    // baked into GEN_USAGE) + every validateDraft usage. 1000+3×100 input,
    // 500+3×50 output.
    const expected = addUsage(
      GEN_USAGE,
      addUsage(addUsage(VAL_USAGE, VAL_USAGE), VAL_USAGE),
    );
    expect(arm.usage).toEqual(expected);
    expect(arm.usage.inputTokens).toBe(1300);
    expect(arm.usage.outputTokens).toBe(650);
    // Folding validation usage strictly increases cost over generation alone.
    expect(estimateCostUsd(arm.usage)).toBeGreaterThan(
      estimateCostUsd(GEN_USAGE),
    );
  });

  it("seeds construction-variant ids into the GenerationSpec only when seedConstructionVariants is true, and stamps variantId per draft", async () => {
    const grammarPoint = {
      key: "es-b1-impersonal-plural",
      kind: "grammar" as const,
      name: "Impersonal third-person plural",
      description: "Agentless third-person plural.",
      cefrLevel: "B1",
      language: "ES",
      examplesPositive: ["Dicen que llueve.", "Me robaron la cartera."],
      examplesNegative: ["*Mi cartera fue robada."],
      commonErrors: ["Forcing a ser-passive."],
      constructionVariants: [
        { id: "hearsay", directive: "hearsay — dicen que" },
        { id: "adversity", directive: "adversity — me robaron" },
      ],
    };
    const cell: CellDescriptor = {
      language: Language.ES,
      cefrLevel: CefrLevel.B1,
      exerciseType: ExerciseType.CLOZE,
      grammarPointKey: grammarPoint.key,
    };

    mockGenerateBatch.mockResolvedValue({
      drafts: [{ id: "d1" }, { id: "d2" }] as ExerciseDraft[],
      tokenUsage: ZERO_USAGE,
      malformedDrafts: [],
    } satisfies GenerateBatchResult);
    mockValidateDraft.mockResolvedValue({
      result: approveResult(),
      tokenUsage: ZERO_USAGE,
    });

    const executor = makeRealArmExecutor({} as never);

    // Baseline (seeding disabled): today's real unseeded behaviour — no
    // seedWords on the spec, no variantId on any outcome.
    const baseline = await executor({
      cell,
      grammarPoint,
      systemPromptOverride: "SYSTEM",
      draftsPerCell: 2,
      batchSeed: "eval-gen",
      seedConstructionVariants: false,
    });
    expect(mockGenerateBatch.mock.calls[0][1].seedWords).toBeUndefined();
    expect(baseline.outcomes.every((o) => o.variantId === undefined)).toBe(
      true,
    );

    mockGenerateBatch.mockClear();

    // Candidate (seeding enabled): seedWords carries one variant id per
    // ordinal, and each outcome is stamped with the variant that produced it.
    const candidate = await executor({
      cell,
      grammarPoint,
      systemPromptOverride: "SYSTEM",
      draftsPerCell: 2,
      batchSeed: "eval-gen",
      seedConstructionVariants: true,
    });
    const spec = mockGenerateBatch.mock.calls[0][1];
    expect(spec.seedWords).toHaveLength(2);
    expect(new Set(spec.seedWords)).toEqual(new Set(["hearsay", "adversity"]));
    expect(candidate.outcomes.map((o) => o.variantId)).toEqual(
      spec.seedWords,
    );
  });

  it("attributes variantId by the TRUE ordinal, not the malformed-compacted array index (interleaved malformed draft)", async () => {
    const grammarPoint = {
      key: "es-b1-impersonal-plural",
      kind: "grammar" as const,
      name: "Impersonal third-person plural",
      description: "Agentless third-person plural.",
      cefrLevel: "B1",
      language: "ES",
      examplesPositive: ["Dicen que llueve.", "Me robaron la cartera."],
      examplesNegative: ["*Mi cartera fue robada."],
      commonErrors: ["Forcing a ser-passive."],
      constructionVariants: [
        { id: "hearsay", directive: "hearsay — dicen que" },
        { id: "adversity", directive: "adversity — me robaron" },
      ],
    };
    const cell: CellDescriptor = {
      language: Language.ES,
      cefrLevel: CefrLevel.B1,
      exerciseType: ExerciseType.CLOZE,
      grammarPointKey: grammarPoint.key,
    };

    // `pickVariantSeeds` is real (unmocked) and deterministic: for these two
    // equal-share variants and count=3 it returns
    // ['hearsay', 'adversity', 'hearsay'] for ordinals 0, 1, 2 respectively
    // (deficit-ranked round robin — see construction-variant-seed.ts).
    // Ordinal 0 ('hearsay') is malformed, so `batch.drafts` holds only the
    // successful ordinals 1 ('adversity') and 2 ('hearsay'), compacted to
    // array indices 0 and 1. A naive array-index lookup would swap these.
    mockGenerateBatch.mockResolvedValue({
      drafts: [{ id: "d-ord1" }, { id: "d-ord2" }] as ExerciseDraft[],
      tokenUsage: ZERO_USAGE,
      malformedDrafts: [
        { ordinal: 0, errorMessage: "Draft ordinal=0 malformed: bad json", errorKind: "other" },
      ],
    } satisfies GenerateBatchResult);
    mockValidateDraft.mockResolvedValue({
      result: approveResult(),
      tokenUsage: ZERO_USAGE,
    });

    const executor = makeRealArmExecutor({} as never);
    const arm = await executor({
      cell,
      grammarPoint,
      systemPromptOverride: "SYSTEM",
      draftsPerCell: 3,
      batchSeed: "eval-gen",
      seedConstructionVariants: true,
    });

    const [ord1Outcome, ord2Outcome] = arm.outcomes.filter(
      (o) => o.bucket !== "parser-failure",
    );
    // True ordinals: d-ord1 is ordinal 1 ('adversity'), d-ord2 is ordinal 2
    // ('hearsay'). The compacted array indices (0, 1) would instead yield
    // ('hearsay', 'adversity') — the bug this test catches.
    expect(ord1Outcome.variantId).toBe("adversity");
    expect(ord2Outcome.variantId).toBe("hearsay");
  });

  it("stamps variantId on a malformed-draft outcome, so a variant whose every draft fails to parse still appears in variantCounts", async () => {
    const grammarPoint = {
      key: "es-b1-impersonal-plural",
      kind: "grammar" as const,
      name: "Impersonal third-person plural",
      description: "Agentless third-person plural.",
      cefrLevel: "B1",
      language: "ES",
      examplesPositive: ["Dicen que llueve.", "Me robaron la cartera."],
      examplesNegative: ["*Mi cartera fue robada."],
      commonErrors: ["Forcing a ser-passive."],
      constructionVariants: [
        { id: "hearsay", directive: "hearsay — dicen que" },
        { id: "adversity", directive: "adversity — me robaron" },
      ],
    };
    const cell: CellDescriptor = {
      language: Language.ES,
      cefrLevel: CefrLevel.B1,
      exerciseType: ExerciseType.CLOZE,
      grammarPointKey: grammarPoint.key,
    };

    // count=2, 2 equal-share variants → deterministic ['hearsay', 'adversity']
    // for ordinals 0, 1. Ordinal 0 ('hearsay') is the ONLY draft seeded with
    // that variant, and it's malformed — so 'hearsay' has zero well-formed
    // outcomes. Without variantId on the parser-failure outcome, 'hearsay'
    // would be indistinguishable from a variant that was never seeded.
    mockGenerateBatch.mockResolvedValue({
      drafts: [{ id: "d-ord1" }] as ExerciseDraft[],
      tokenUsage: ZERO_USAGE,
      malformedDrafts: [
        { ordinal: 0, errorMessage: "Draft ordinal=0 malformed: bad json", errorKind: "other" },
      ],
    } satisfies GenerateBatchResult);
    mockValidateDraft.mockResolvedValue({
      result: approveResult(),
      tokenUsage: ZERO_USAGE,
    });

    const executor = makeRealArmExecutor({} as never);
    const arm = await executor({
      cell,
      grammarPoint,
      systemPromptOverride: "SYSTEM",
      draftsPerCell: 2,
      batchSeed: "eval-gen",
      seedConstructionVariants: true,
    });

    const parserFailure = arm.outcomes.find(
      (o) => o.bucket === "parser-failure",
    );
    expect(parserFailure?.variantId).toBe("hearsay");

    const stats = computeArmStats([arm]);
    expect(stats.variantCounts).toEqual({ hearsay: 1, adversity: 1 });
  });
});

// ---------------------------------------------------------------------------
// computeGenDiff + renderMarkdownSummary — pure rollup + decision-grade output
// ---------------------------------------------------------------------------

const AO: DraftOutcome = { bucket: "auto-approved", reasons: [] };
const REJ: DraftOutcome = {
  bucket: "rejected",
  reasons: [GenerationReasonCode.LowQualityReject],
};
const FL: DraftOutcome = {
  bucket: "flagged",
  reasons: [GenerationReasonCode.Ambiguous],
};
const PF: DraftOutcome = { bucket: "parser-failure", reasons: ["parser-failure"] };

const armOf = (
  outcomes: DraftOutcome[],
  outputTokens: number,
): ArmResult => ({ outcomes, usage: usage({ outputTokens }) });

/**
 * A 2-cell run with hand-picked outcomes so every rolled-up stat is exactly
 * predictable:
 *   baseline  → 4 drafts: 2 auto-approved, 1 flagged(ambiguous), 1 rejected
 *               → approvalRate 0.5; 200 output tokens total
 *   candidate → 4 drafts: 3 auto-approved, 1 parser-failure
 *               → approvalRate 0.75; 400 output tokens total
 */
const sampleRun = (costCapped = false): GenEvalRunResult => ({
  runName: "diff-run",
  baseline: { source: "repo", sha: "base1234" },
  candidate: { source: "cand", sha: "cand5678" },
  datasetName: "cells.json",
  startedAt: "2026-06-02T00:00:00.000Z",
  draftsPerCell: 2,
  costCapped,
  cells: [
    {
      cellKey: "TR|A1|cloze|tr-a1-locative",
      baseline: armOf([AO, REJ], 100),
      candidate: armOf([AO, AO], 200),
    },
    {
      cellKey: "TR|A1|vocab_recall|tr-a1-present-continuous",
      baseline: armOf([FL, AO], 100),
      candidate: armOf([AO, PF], 200),
    },
  ],
  errors: [
    {
      cellKey: "ES|B1|cloze|es-b1-bad",
      error: "unknown grammarPointKey 'es-b1-bad'",
    },
  ],
});

describe("computeGenDiff", () => {
  it("rolls per-cell arm results into exact aggregate stats + deltas", () => {
    const summary = computeGenDiff(sampleRun());

    expect(summary.cellCount).toBe(2);
    expect(summary.draftsPerCell).toBe(2);

    // Baseline arm
    expect(summary.baselineStats).toMatchObject({
      totalDrafts: 4,
      autoApproved: 2,
      flagged: 1,
      rejected: 1,
      parserFailure: 0,
      approvalRate: 0.5,
      rejectionReasonCounts: { [GenerationReasonCode.LowQualityReject]: 1 },
      flagTagCounts: { [GenerationReasonCode.Ambiguous]: 1 },
    });

    // Candidate arm
    expect(summary.candidateStats).toMatchObject({
      totalDrafts: 4,
      autoApproved: 3,
      flagged: 0,
      rejected: 0,
      parserFailure: 1,
      approvalRate: 0.75,
      rejectionReasonCounts: {},
      flagTagCounts: { "parser-failure": 1 },
    });

    // Deltas
    expect(summary.approvalRateDelta).toBeCloseTo(0.25, 10);
    expect(summary.reasonDeltas).toEqual({
      [GenerationReasonCode.LowQualityReject]: { baseline: 1, candidate: 0 },
    });
    expect(summary.flagDeltas).toEqual({
      [GenerationReasonCode.Ambiguous]: { baseline: 1, candidate: 0 },
      "parser-failure": { baseline: 0, candidate: 1 },
    });

    // Per-arm cost from the folded usage (200 vs 400 output tokens).
    expect(summary.costUsd.baseline).toBe(
      estimateCostUsd(usage({ outputTokens: 200 })),
    );
    expect(summary.costUsd.candidate).toBe(
      estimateCostUsd(usage({ outputTokens: 400 })),
    );
    expect(summary.costUsd.candidate).toBeGreaterThan(summary.costUsd.baseline);

    // perCell is retained for the JSON file (one entry per compared cell).
    expect(summary.perCell).toHaveLength(2);
    expect(summary.errors).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Dictation flow — a dictation cell flows through the gate against the repo
// dictation prompt, NOT the cloze `systemPromptOverride` (Task 11).
//
// Limitation (follow-up): `eval:gen` cannot yet A/B the dictation *generation*
// prompt — `--baseline/--candidate repo` always resolves the cloze
// `GENERATION_SYSTEM_PROMPT_TEMPLATE`, and `file:`/`langfuse:` sources are still
// cloze-shaped. For a dictation cell the harness deliberately leaves
// `systemPromptOverride` UNSET so `generateOneDraft` calls the repo dictation
// builder; it does not compare two dictation prompt bodies. Full A/B would need
// a `--surface dictation-generate` switch + dictation-shaped sources.
// ---------------------------------------------------------------------------

describe("dictation flow (Task 11)", () => {
  it("resolveCell resolves a dictation cell to a kind:'dictation' grammar point", () => {
    const resolution = resolveCell({
      language: "ES",
      cefrLevel: "B1",
      exerciseType: "dictation",
      grammarPointKey: "es-b1-dictation",
    });
    expect(isCellResolutionError(resolution)).toBe(false);
    if (isCellResolutionError(resolution)) throw new Error("unexpected error");
    expect(resolution.grammarPoint.kind).toBe("dictation");
    expect(resolution.cell.exerciseType).toBe(ExerciseType.DICTATION);
  });

  it("leaves systemPromptOverride UNSET for a dictation cell (repo dictation prompt drives generation)", async () => {
    const seen: GenCellArmExecutorParams[] = [];
    const executor: GenCellArmExecutor = vi.fn(async (p) => {
      seen.push(p);
      return armResult();
    });

    const result = await runGenEval(
      runOpts({
        executor,
        dataset: [cellEntry("es-b1-dictation", "ES", "B1", "dictation")],
      }),
    );

    // The dictation cell ran (both arms) without a render throw — a cloze
    // `renderSystemPrompt` would have thrown (computeGenerationPromptVars
    // rejects dictation), surfacing the cell as an error instead.
    expect(result.errors).toHaveLength(0);
    expect(result.cells).toHaveLength(1);
    expect(executor).toHaveBeenCalledTimes(2);
    // Both arms get NO override → generateOneDraft uses the dictation builder.
    expect(seen.every((p) => p.systemPromptOverride === undefined)).toBe(true);
  });

  it("still injects the rendered override for non-dictation (cloze) cells", async () => {
    const seen: GenCellArmExecutorParams[] = [];
    const executor: GenCellArmExecutor = vi.fn(async (p) => {
      seen.push(p);
      return armResult();
    });

    await runGenEval(
      runOpts({ executor, dataset: [cellEntry("tr-a1-locative")] }),
    );

    expect(
      seen.every(
        (p) =>
          typeof p.systemPromptOverride === "string" &&
          p.systemPromptOverride.length > 0,
      ),
    ).toBe(true);
  });
});

describe("renderMarkdownSummary", () => {
  it("renders the documented headers, rows, deltas, and errors section", () => {
    const md = renderMarkdownSummary(computeGenDiff(sampleRun()));

    // Header block
    expect(md).toContain("# Generation eval run `diff-run`");
    expect(md).toContain("**baseline:** repo (sha base1234)");
    expect(md).toContain("**candidate:** cand (sha cand5678)");
    expect(md).toContain("**dataset:** cells.json");

    // Approval-rate table: baseline | candidate | Δ
    expect(md).toContain("## Approval rate & buckets");
    expect(md).toMatch(/\| approval rate \| 50\.0% \| 75\.0% \| \+25pp \|/);
    expect(md).toContain("| parser-failure | 0 | 1 |");

    // Reason + flag delta tables (keyed by canonical GenerationReasonCode)
    expect(md).toContain("## Rejection reasons");
    expect(md).toContain("| low-quality-reject | 1 | 0 |");
    expect(md).toContain("## Flag tags");
    expect(md).toContain("| ambiguous | 1 | 0 |");

    // Cost row (200 → $0.0030, 400 → $0.0060)
    expect(md).toContain("## Cost");
    expect(md).toContain("| cost USD | $0.0030 | $0.0060 |");

    // Errors section
    expect(md).toContain("## Errors (1)");
    expect(md).toContain(
      "- `ES|B1|cloze|es-b1-bad`: unknown grammarPointKey 'es-b1-bad'",
    );
  });

  it("includes the cost-cap note only when the run is cost-capped", () => {
    const capped = renderMarkdownSummary(computeGenDiff(sampleRun(true)));
    const normal = renderMarkdownSummary(computeGenDiff(sampleRun(false)));
    expect(capped).toContain("cost cap reached");
    expect(normal).not.toContain("cost cap reached");
  });
});

// ---------------------------------------------------------------------------
// Construction-variant seeding (Task 7) — seedWordsForArm, ArmStats.variantCounts,
// GenEvalSummary.variantDeltas, and the markdown block that surfaces them.
//
// The arm-level `seedConstructionVariants` flag exists because seeding BOTH
// arms would make the A/B degenerate (same prompt source, same seeding, zero
// delta by construction). Baseline reproduces today's real unseeded
// behaviour; candidate seeds from the point's declared variants — see
// `seedWordsForArm`'s doc comment in eval-gen-run.ts.
// ---------------------------------------------------------------------------

describe("eval-gen construction-variant seeding", () => {
  const variantGrammarPoint = {
    key: "es-b1-impersonal-plural",
    kind: "grammar" as const,
    name: "Impersonal third-person plural",
    description: "Agentless third-person plural.",
    cefrLevel: "B1",
    language: "ES",
    examplesPositive: ["Dicen que llueve.", "Me robaron la cartera."],
    examplesNegative: ["*Mi cartera fue robada."],
    commonErrors: ["Forcing a ser-passive."],
    constructionVariants: [
      { id: "hearsay", directive: "hearsay — dicen que" },
      { id: "adversity", directive: "adversity — me robaron" },
    ],
  };

  it("seeds a variant per ordinal when the arm has seeding enabled", () => {
    const seeds = seedWordsForArm(variantGrammarPoint, ExerciseType.CLOZE, 5, true);
    expect(seeds).toHaveLength(5);
    expect(new Set(seeds)).toEqual(new Set(["hearsay", "adversity"]));
  });

  it("seeds nothing when the arm has seeding disabled (baseline arm)", () => {
    expect(
      seedWordsForArm(variantGrammarPoint, ExerciseType.CLOZE, 5, false),
    ).toBeUndefined();
  });

  it("seeds nothing for a point without variants", () => {
    expect(
      seedWordsForArm(
        { ...variantGrammarPoint, constructionVariants: undefined },
        ExerciseType.CLOZE,
        5,
        true,
      ),
    ).toBeUndefined();
  });

  // `appliesTo` (prod 2026-08-25): the A/B must seed exactly what production
  // would seed for this cell type, or its approval delta describes drafts the
  // real pipeline never generates.
  it("skips a variant scoped out of the arm's exercise type", () => {
    const scoped = {
      ...variantGrammarPoint,
      constructionVariants: [
        { id: "hearsay", directive: "hearsay — dicen que" },
        {
          id: "adversity",
          directive: "adversity — me robaron",
          appliesTo: [ExerciseType.TRANSLATION],
        },
      ],
    };
    expect(new Set(seedWordsForArm(scoped, ExerciseType.CLOZE, 5, true))).toEqual(
      new Set(["hearsay"]),
    );
    expect(
      new Set(seedWordsForArm(scoped, ExerciseType.TRANSLATION, 5, true)),
    ).toEqual(new Set(["hearsay", "adversity"]));
  });

  it("seeds nothing when every variant is scoped out of the arm's type", () => {
    const scoped = {
      ...variantGrammarPoint,
      constructionVariants: variantGrammarPoint.constructionVariants.map((v) => ({
        ...v,
        appliesTo: [ExerciseType.TRANSLATION],
      })),
    };
    expect(seedWordsForArm(scoped, ExerciseType.CLOZE, 5, true)).toBeUndefined();
  });

  it("counts realized variants per arm", () => {
    const stats = computeArmStats([
      armOf(
        [
          { bucket: "auto-approved", reasons: [], variantId: "hearsay" },
          { bucket: "auto-approved", reasons: [], variantId: "adversity" },
          {
            bucket: "flagged",
            reasons: ["ambiguous"],
            variantId: "adversity",
          },
        ],
        0,
      ),
    ]);
    expect(stats.variantCounts).toEqual({ hearsay: 1, adversity: 2 });
  });

  it("rolls per-arm variantCounts into GenEvalSummary.variantDeltas", () => {
    const run: GenEvalRunResult = {
      runName: "variant-run",
      baseline: { source: "repo", sha: "base1234" },
      candidate: { source: "cand", sha: "cand5678" },
      datasetName: "cells.json",
      startedAt: "2026-08-08T00:00:00.000Z",
      draftsPerCell: 2,
      costCapped: false,
      cells: [
        {
          cellKey: "ES|B1|cloze|es-b1-impersonal-plural",
          // Baseline is unseeded — no variantId on any outcome.
          baseline: armOf([AO, AO], 0),
          candidate: armOf(
            [
              { bucket: "auto-approved", reasons: [], variantId: "hearsay" },
              {
                bucket: "auto-approved",
                reasons: [],
                variantId: "adversity",
              },
            ],
            0,
          ),
        },
      ],
      errors: [],
    };

    const summary = computeGenDiff(run);
    expect(summary.baselineStats.variantCounts).toEqual({});
    expect(summary.candidateStats.variantCounts).toEqual({
      hearsay: 1,
      adversity: 1,
    });
    expect(summary.variantDeltas).toEqual({
      hearsay: { baseline: 0, candidate: 1 },
      adversity: { baseline: 0, candidate: 1 },
    });

    const md = renderMarkdownSummary(summary);
    expect(md).toContain("## Construction variants");
    expect(md).toContain("| hearsay | 0 | 1 |");
    expect(md).toContain("| adversity | 0 | 1 |");
  });

  it("renders an empty construction-variants section when no draft carries a variantId", () => {
    const md = renderMarkdownSummary(computeGenDiff(sampleRun()));
    expect(md).toContain("## Construction variants");
    expect(md).toContain("_(none)_");
  });
});

describe("parseEvalGenArgs — --pool-history", () => {
  it("defaults poolHistory to false and sets it with the flag", () => {
    const base = ["--candidate", "repo", "--dataset-file", "cells.json"];
    expect(parseEvalGenArgs(base).poolHistory).toBe(false);
    expect(parseEvalGenArgs([...base, "--pool-history"]).poolHistory).toBe(true);
  });
});

describe("runGenEval — --pool-history", () => {
  const STEM = "Mi hermana ___ en casa.";
  const loaderReturning = (seedWords: readonly (string | null)[] | undefined): PoolContextLoader =>
    vi.fn(async () => ({ stems: [STEM], seedWords }));

  it("gives both arms the loader's seeds and only the candidate the history", async () => {
    const seen: GenCellArmExecutorParams[] = [];
    const executor: GenCellArmExecutor = vi.fn(async (p) => {
      seen.push(p);
      return armResult();
    });
    const result = await runGenEval({
      ...runOpts({ executor, dataset: [cellEntry("tr-a1-locative")], args: { poolHistory: true } }),
      poolContextLoader: loaderReturning(["ev", null]),
    });

    expect(seen).toHaveLength(2);
    const [base, cand] = seen;
    expect(base.explicitSeeds).toEqual({ seedWords: ["ev", null] });
    expect(cand.explicitSeeds).toEqual({ seedWords: ["ev", null] });
    expect(cand.systemPromptOverride).toContain(`  - ${STEM}`);
    expect(cand.systemPromptOverride).toContain("## Already in this cell");
    expect(base.systemPromptOverride).not.toContain(STEM);
    expect(result.cells[0].poolStems).toEqual([STEM]);
  });

  it("records a non-sentence cell as a per-cell error without loading or generating", async () => {
    const executor: GenCellArmExecutor = vi.fn(async () => armResult());
    const loader = loaderReturning(undefined);
    const result = await runGenEval({
      ...runOpts({
        executor,
        dataset: [cellEntry("tr-a1-present-continuous", "TR", "A1", "vocab_recall")],
        args: { poolHistory: true },
      }),
      poolContextLoader: loader,
    });
    expect(executor).not.toHaveBeenCalled();
    expect(loader).not.toHaveBeenCalled();
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].error).toMatch(/--pool-history supports cloze, translation and sentence_construction only/);
  });

  it("throws up front when --pool-history is set without a loader", async () => {
    const executor: GenCellArmExecutor = vi.fn(async () => armResult());
    await expect(
      runGenEval(runOpts({ executor, dataset: [cellEntry("tr-a1-locative")], args: { poolHistory: true } })),
    ).rejects.toThrow(/pool context loader/);
  });

  it("leaves non-pool runs untouched: no explicitSeeds, no poolStems", async () => {
    const seen: GenCellArmExecutorParams[] = [];
    const executor: GenCellArmExecutor = vi.fn(async (p) => {
      seen.push(p);
      return armResult();
    });
    const result = await runGenEval(runOpts({ executor, dataset: [cellEntry("tr-a1-locative")] }));
    expect(seen.every((p) => p.explicitSeeds === undefined)).toBe(true);
    expect(result.cells[0].poolStems).toBeUndefined();
  });
});

describe("makeRealArmExecutor — explicit seeds and stems", () => {
  beforeEach(() => {
    mockGenerateBatch.mockReset();
    mockValidateDraft.mockReset();
  });

  it("uses explicitSeeds verbatim, stamps variantId only for variant ids, and records each draft's stem", async () => {
    const grammarPoint = getGrammarPoint("tr-a1-locative");
    if (!grammarPoint) throw new Error("fixture key missing");
    const cell: CellDescriptor = {
      language: Language.TR,
      cefrLevel: CefrLevel.A1,
      exerciseType: ExerciseType.CLOZE,
      grammarPointKey: "tr-a1-locative",
    };
    mockGenerateBatch.mockResolvedValue({
      drafts: [
        { id: "d1", contentJson: { type: ExerciseType.CLOZE, instructions: "x", sentence: "Kedi ___ uyuyor.", correctAnswer: "evde" } },
        { id: "d2" },
      ] as ExerciseDraft[],
      tokenUsage: ZERO_USAGE,
      malformedDrafts: [],
    } satisfies GenerateBatchResult);
    mockValidateDraft.mockResolvedValue({ result: approveResult(), tokenUsage: ZERO_USAGE });

    const arm = await makeRealArmExecutor({} as never)({
      cell,
      grammarPoint,
      systemPromptOverride: "SYSTEM",
      draftsPerCell: 2,
      batchSeed: "eval-gen",
      seedConstructionVariants: true,
      explicitSeeds: { seedWords: ["ev", null] },
    });

    expect(mockGenerateBatch.mock.calls[0][1].seedWords).toEqual(["ev", null]);
    // "ev" is a frequency seed, not one of the point's variant ids.
    expect(arm.outcomes.map((o) => o.variantId)).toEqual([undefined, undefined]);
    expect(arm.outcomes[0].stem).toBe("Kedi ___ uyuyor.");
    expect(arm.outcomes[0].content).toEqual({
      type: ExerciseType.CLOZE,
      instructions: "x",
      sentence: "Kedi ___ uyuyor.",
      correctAnswer: "evde",
    });
    expect(arm.outcomes[0].details).toEqual([]);
    expect(arm.outcomes[1].stem).toBeUndefined();
  });
});

describe("computeGenDiff + renderMarkdownSummary — pool reuse", () => {
  const POOL = ["Mi hermana ___ en casa.", "Mi hermana ___ médica.", "Mi hermana ___ aquí.", "El tren ___ tarde."];
  const outcome = (stem: string): DraftOutcome => ({ bucket: "auto-approved", reasons: [], stem });
  const run = (poolStems?: readonly string[]): GenEvalRunResult => ({
    runName: "pool-run",
    baseline: { source: "repo", sha: "aaaa1111" },
    candidate: { source: "repo", sha: "aaaa1111" },
    datasetName: "cells.json",
    startedAt: "2026-10-07T00:00:00.000Z",
    draftsPerCell: 2,
    costCapped: false,
    cells: [
      {
        cellKey: "ES:B1:cloze:es-b1-nominalizers",
        baseline: { outcomes: [outcome("Tu hermana ___ cansada."), outcome("Mi hermana ___ lista.")], usage: ZERO_USAGE },
        candidate: { outcomes: [outcome("El vecino ___ ruidoso."), outcome("La jefa ___ ocupada.")], usage: ZERO_USAGE },
        ...(poolStems ? { poolStems } : {}),
      },
    ],
    errors: [],
  });

  it("computes per-arm reuse and the verdict when cells carry poolStems", () => {
    const summary = computeGenDiff(run(POOL));
    expect(summary.poolReuse?.baseline.hotReuseRate).toBe(1);
    expect(summary.poolReuse?.candidate.hotReuseRate).toBe(0);
    expect(summary.poolReuse?.verdict).toBe("ship-ready");
    expect(summary.poolReuse?.perCell[0].hot.map((h) => h.token)).toEqual(["herma"]);

    const md = renderMarkdownSummary(summary);
    expect(md).toContain("## Pool reuse (--pool-history)");
    expect(md).toMatch(/\| hot-token reuse rate \| 100\.0% \| 0\.0% \|/);
    expect(md).toContain("**Verdict:** ship-ready");
    expect(md).toContain("herma (75%)");
  });

  it("measures SC cells on the model answer only, so task-prompt boilerplate is not reuse", () => {
    // Task prompts vary across rows (as in the 2026-10-07 run, 30–76% shares),
    // so their words sit below the 80% structural cutoff and WOULD be hot if
    // the prompt were measured.
    const PROMPT = "Write a sentence using four words below about your friend.";
    const OTHER = "Describe your morning.";
    const scPool = [
      `${PROMPT} → Ich habe Brot gekauft.`,
      `${PROMPT} → Wir haben Tee getrunken.`,
      `${PROMPT} → Sie hat Musik gehört.`,
      `${OTHER} → Er hat Brot gegessen.`,
      `${OTHER} → Du hast Brot gebacken.`,
    ];
    const summary = computeGenDiff({
      ...run(),
      cells: [
        {
          cellKey: "DE:A2:sentence_construction:de-a2-perfekt-with-haben",
          baseline: { outcomes: [outcome(`${PROMPT} → Ich habe Brot geholt.`)], usage: ZERO_USAGE },
          candidate: { outcomes: [outcome(`${PROMPT} → Wir haben Fußball gespielt.`)], usage: ZERO_USAGE },
          poolStems: scPool,
        },
      ],
    });
    const cell = summary.poolReuse!.perCell[0];
    // "brot" is in 3 of 5 answers (60%); none of the prompt words are hot.
    expect(cell.hot.map((h) => h.token)).toEqual(["brot"]);
    expect(cell.baseline.hotReuseRate).toBe(1);
    expect(cell.candidate.hotReuseRate).toBe(0);
  });

  it("keeps each draft's content, bucket and validator details per cell for inspection", () => {
    const content = { type: "cloze", sentence: "Tu hermana ___ cansada.", correctAnswer: "está" };
    const summary = computeGenDiff({
      ...run(POOL),
      cells: [
        {
          cellKey: "ES:B1:cloze:es-b1-nominalizers",
          baseline: {
            outcomes: [
              {
                bucket: "rejected",
                reasons: ["low-quality-reject"],
                details: ["low-quality-reject: two answers fit"],
                stem: "Tu hermana ___ cansada.",
                content,
              },
            ],
            usage: ZERO_USAGE,
          },
          candidate: { outcomes: [outcome("El vecino ___ ruidoso.")], usage: ZERO_USAGE },
          poolStems: POOL,
        },
      ],
    });
    const drafts = summary.poolReuse!.perCell[0].drafts;
    expect(drafts.baseline).toEqual([
      {
        bucket: "rejected",
        reasons: ["low-quality-reject"],
        details: ["low-quality-reject: two answers fit"],
        content,
      },
    ]);
    expect(drafts.candidate).toHaveLength(1);
    expect(renderMarkdownSummary(summary)).not.toContain("two answers fit");
  });

  it("omits poolReuse and its section for ordinary runs", () => {
    const summary = computeGenDiff(run());
    expect(summary.poolReuse).toBeUndefined();
    expect(renderMarkdownSummary(summary)).not.toContain("Pool reuse");
  });
});

describe("eval-gen candidate model/effort (Task 6)", () => {
  const required = ["--candidate", "repo", "--dataset-file", "cells.json"];

  it("parses --candidate-model and --candidate-effort", () => {
    const args = parseEvalGenArgs([
      ...required,
      "--candidate-model",
      "claude-sonnet-5-5",
      "--candidate-effort",
      "low",
    ]);
    expect(args.candidateModel).toBe("claude-sonnet-5-5");
    expect(args.candidateEffort).toBe("low");
  });

  it("rejects an unknown --candidate-effort", () => {
    expect(() =>
      parseEvalGenArgs([...required, "--candidate-effort", "bogus"]),
    ).toThrow(/effort/);
  });

  it("passes the candidate model/effort to the candidate arm only", async () => {
    const seen: GenCellArmExecutorParams[] = [];
    const executor: GenCellArmExecutor = vi.fn(async (p) => {
      seen.push(p);
      return armResult();
    });
    await runGenEval(
      runOpts({
        executor,
        dataset: TR_CELLS.slice(0, 1),
        args: { candidateModel: "claude-sonnet-5-5", candidateEffort: "low" },
      }),
    );
    expect(seen).toHaveLength(2);
    // baseline is called first, candidate second
    expect(seen[0].generatorModel).toBeUndefined();
    expect(seen[0].generatorEffort).toBeUndefined();
    expect(seen[1].generatorModel).toBe("claude-sonnet-5-5");
    expect(seen[1].generatorEffort).toBe("low");
  });

  it("seeds BOTH arms in a model A/B, so the generator model is the only variable", async () => {
    const seen: GenCellArmExecutorParams[] = [];
    const executor: GenCellArmExecutor = vi.fn(async (p) => {
      seen.push(p);
      return armResult();
    });
    await runGenEval(
      runOpts({ executor, dataset: TR_CELLS.slice(0, 1), args: { candidateModel: "claude-haiku-5-5" } }),
    );
    expect(seen.map((p) => p.seedConstructionVariants)).toEqual([true, true]);
  });

  it("keeps the baseline unseeded in a prompt A/B (no --candidate-model)", async () => {
    const seen: GenCellArmExecutorParams[] = [];
    const executor: GenCellArmExecutor = vi.fn(async (p) => {
      seen.push(p);
      return armResult();
    });
    await runGenEval(runOpts({ executor, dataset: TR_CELLS.slice(0, 1) }));
    expect(seen.map((p) => p.seedConstructionVariants)).toEqual([false, true]);
  });

  it("computeArmStats prefers an ArmResult's own costUsd", () => {
    const stats = computeArmStats([
      { outcomes: [], usage: ZERO_USAGE, costUsd: 1.25 },
    ]);
    expect(stats.costUsd).toBe(1.25);
  });

  it("computeArmStats falls back to estimateCostUsd(usage) without costUsd", () => {
    const usage = { ...ZERO_USAGE, outputTokens: 1000 };
    const stats = computeArmStats([{ outcomes: [], usage }]);
    expect(stats.costUsd).toBe(estimateCostUsd(usage));
  });

  it("the cost cap uses the per-arm costUsd", async () => {
    const executor: GenCellArmExecutor = vi.fn(async () => ({
      outcomes: [],
      usage: ZERO_USAGE,
      costUsd: 1,
    }));
    const result = await runGenEval(
      runOpts({ executor, dataset: TR_CELLS, args: { maxCostUsd: 1.5 } }),
    );
    expect(result.costCapped).toBe(true);
    expect(result.cells).toHaveLength(1);
  });
});
