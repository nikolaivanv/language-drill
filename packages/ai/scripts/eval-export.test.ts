/**
 * Unit tests for `eval-export.ts` (Phase 2 Tasks 22 + 23).
 *
 * Stubs both ports (`LangfuseDatasetApi` + `DbExerciseLookup`) so neither
 * the Langfuse SDK nor the Drizzle pool spins up. Covers the documented
 * Task-23 scenarios:
 *
 *   (a) 5 fixture traces, fresh dataset → 5 items created
 *   (b) 3 of 5 already in the dataset → 2 items created
 *   (c) one trace missing in Neon → logged + skipped, 4 items created
 *   (d) Langfuse outage on createDataset → orchestrator throws (CLI exits 1)
 *
 * Plus targeted coverage of the Task-22 primitives (tag construction,
 * mulberry32, uniformSample, pagination) and the dataset helpers
 * introduced in Task 23.
 */

import { describe, expect, it, vi } from "vitest";

import {
  buildExistingSubmissionIdSet,
  buildTagFilter,
  extractTraceMetadata,
  fetchAllEvaluateTraces,
  getOrCreateDataset,
  mulberry32,
  normalizeFromTimestamp,
  normalizeToTimestamp,
  parseEvalExportArgs,
  runEvalExport,
  runEvalExportSampling,
  OBSERVATIONS_PAGE_SIZE,
  uniformSample,
  writeSampledTracesToDataset,
  type DbExerciseLookup,
  type EvalExportArgs,
  type FetchedTrace,
  type LangfuseDatasetApi,
  type LangfuseTraceApi,
} from "./eval-export";

// ---------------------------------------------------------------------------
// Tag construction (Task 22 primitive)
// ---------------------------------------------------------------------------

describe("buildTagFilter", () => {
  it("always pins feature:evaluate", () => {
    expect(buildTagFilter({})).toEqual(["feature:evaluate"]);
  });

  it("matches the casing buildTraceTags emits (lowercase language, uppercase CEFR)", () => {
    expect(buildTagFilter({ language: "es", cefr: "b1" })).toEqual([
      "feature:evaluate",
      "language:es",
      "cefrLevel:B1",
    ]);
  });

  it("ignores empty-string filters (e.g. parseArgs default)", () => {
    expect(buildTagFilter({ language: "", cefr: "" })).toEqual([
      "feature:evaluate",
    ]);
  });
});

// ---------------------------------------------------------------------------
// mulberry32 (Task 22 primitive)
// ---------------------------------------------------------------------------

describe("mulberry32", () => {
  it("is deterministic for a given seed", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = Array.from({ length: 5 }, () => a());
    const seqB = Array.from({ length: 5 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it("returns values in [0, 1)", () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 50; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

// ---------------------------------------------------------------------------
// uniformSample (Task 22 primitive)
// ---------------------------------------------------------------------------

describe("uniformSample", () => {
  it("returns min(n, items.length) elements", () => {
    const items = [1, 2, 3, 4, 5];
    expect(uniformSample(items, 3, mulberry32(1))).toHaveLength(3);
    expect(uniformSample(items, 99, mulberry32(1))).toHaveLength(5);
    expect(uniformSample(items, 0, mulberry32(1))).toHaveLength(0);
  });

  it("does not mutate the input array", () => {
    const items = [1, 2, 3, 4, 5];
    const frozen = items.slice();
    uniformSample(items, 3, mulberry32(1));
    expect(items).toEqual(frozen);
  });

  it("reproduces the same sample for the same seed", () => {
    const items = ["a", "b", "c", "d", "e", "f"];
    const s1 = uniformSample(items, 3, mulberry32(123));
    const s2 = uniformSample(items, 3, mulberry32(123));
    expect(s1).toEqual(s2);
  });

  it("produces a different ordering for different seeds (smoke)", () => {
    // Smoke check — adjacent seeds shouldn't produce identical orderings
    // for a 6-item slice. (Not a statistical test of uniformity.)
    const items = ["a", "b", "c", "d", "e", "f"];
    const s1 = uniformSample(items, 6, mulberry32(1));
    const s2 = uniformSample(items, 6, mulberry32(2));
    expect(s1).not.toEqual(s2);
  });
});

// ---------------------------------------------------------------------------
// fetchAllEvaluateTraces — pagination
// ---------------------------------------------------------------------------

/** Observation rows as the API returns them: output is a raw string. */
function rowsFor(traces: ReadonlyArray<FetchedTrace>) {
  return traces.map((t) => ({
    id: `gen-${t.id}`,
    traceId: t.id,
    metadata: t.metadata,
    output: t.output === undefined ? undefined : JSON.stringify(t.output),
  }));
}

describe("fetchAllEvaluateTraces", () => {
  const window = {
    tags: ["feature:evaluate", "language:es"],
    fromTimestamp: "2026-05-10",
    toTimestamp: "2026-05-17",
  };

  it("follows the cursor, including past an empty page", async () => {
    const getMany = vi
      .fn()
      .mockResolvedValueOnce({
        data: rowsFor([{ id: "t1" }]),
        meta: { cursor: "c1" },
      })
      .mockResolvedValueOnce({ data: [], meta: { cursor: "c2" } })
      .mockResolvedValueOnce({ data: rowsFor([{ id: "t2" }]), meta: {} });

    const all = await fetchAllEvaluateTraces({
      langfuse: { api: { observations: { getMany } } },
      ...window,
    });

    expect(all.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(getMany).toHaveBeenCalledTimes(3);
    const first = getMany.mock.calls[0][0];
    expect(first).toMatchObject({
      type: "GENERATION",
      fromStartTime: "2026-05-10",
      toStartTime: "2026-05-17",
      limit: OBSERVATIONS_PAGE_SIZE,
    });
    expect(first).not.toHaveProperty("cursor");
    expect(JSON.parse(first.filter)).toEqual([
      {
        type: "arrayOptions",
        column: "traceTags",
        operator: "all of",
        value: ["feature:evaluate", "language:es"],
      },
    ]);
    expect(getMany.mock.calls[2][0]).toMatchObject({ cursor: "c2" });
  });

  it("decodes JSON output, keeps plain text, and drops rows without a trace", async () => {
    const getMany = vi.fn().mockResolvedValue({
      data: [
        { id: "g1", traceId: "t1", output: '{"score":0.8}' },
        { id: "g2", traceId: "t2", output: "plain text" },
        { id: "g3", traceId: null, output: "{}" },
      ],
      meta: {},
    });

    const all = await fetchAllEvaluateTraces({
      langfuse: { api: { observations: { getMany } } },
      ...window,
    });

    expect(all.map((t) => [t.id, t.output])).toEqual([
      ["t1", { score: 0.8 }],
      ["t2", "plain text"],
    ]);
  });
});

// ---------------------------------------------------------------------------
// parseEvalExportArgs
// ---------------------------------------------------------------------------

describe("parseEvalExportArgs", () => {
  it("parses every required arg + optional language/cefr/seed and normalizes date-only inputs to ISO datetimes", () => {
    const parsed = parseEvalExportArgs([
      "--from",
      "2026-05-10",
      "--to",
      "2026-05-17",
      "--sample",
      "10",
      "--dataset",
      "eval-smoke",
      "--language",
      "es",
      "--cefr",
      "B1",
      "--seed",
      "42",
    ]);
    expect(parsed).toEqual({
      // Date-only inputs get padded to UTC start/end-of-day so Langfuse's
      // `format: date-time` API doesn't reject them with a 400.
      from: "2026-05-10T00:00:00.000Z",
      to: "2026-05-17T23:59:59.999Z",
      sample: 10,
      dataset: "eval-smoke",
      language: "es",
      cefr: "B1",
      seed: 42,
    });
  });

  it("throws when --from is missing", () => {
    expect(() =>
      parseEvalExportArgs([
        "--to",
        "2026-05-17",
        "--sample",
        "10",
        "--dataset",
        "eval-smoke",
      ]),
    ).toThrow(/--from/);
  });

  it("throws when --sample is non-numeric", () => {
    expect(() =>
      parseEvalExportArgs([
        "--from",
        "2026-05-10",
        "--to",
        "2026-05-17",
        "--sample",
        "abc",
        "--dataset",
        "eval-smoke",
      ]),
    ).toThrow(/--sample/);
  });

  it("throws when --seed is not an integer", () => {
    expect(() =>
      parseEvalExportArgs([
        "--from",
        "2026-05-10",
        "--to",
        "2026-05-17",
        "--sample",
        "10",
        "--dataset",
        "eval-smoke",
        "--seed",
        "1.5",
      ]),
    ).toThrow(/--seed/);
  });

  it("throws with a clear message when --from is unparseable", () => {
    expect(() =>
      parseEvalExportArgs([
        "--from",
        "yesterday",
        "--to",
        "2026-05-17",
        "--sample",
        "10",
        "--dataset",
        "eval-smoke",
      ]),
    ).toThrow(/--from.*yesterday/);
  });
});

// ---------------------------------------------------------------------------
// normalizeFromTimestamp / normalizeToTimestamp — bare date → ISO datetime
// ---------------------------------------------------------------------------

describe("normalizeFromTimestamp", () => {
  it("pads YYYY-MM-DD to UTC start-of-day so Langfuse's date-time API accepts it", () => {
    expect(normalizeFromTimestamp("2026-05-17")).toBe("2026-05-17T00:00:00.000Z");
  });

  it("passes full ISO-8601 datetimes through (re-emitted as canonical UTC)", () => {
    expect(normalizeFromTimestamp("2026-05-17T08:30:00Z")).toBe(
      "2026-05-17T08:30:00.000Z",
    );
  });

  it("converts non-UTC offsets to UTC", () => {
    // +02:00 means the local moment is 2 hours ahead of UTC.
    expect(normalizeFromTimestamp("2026-05-17T10:00:00+02:00")).toBe(
      "2026-05-17T08:00:00.000Z",
    );
  });

  it("throws on garbage input with a message that names the flag and the bad value", () => {
    expect(() => normalizeFromTimestamp("not-a-date")).toThrow(
      /--from.*not-a-date/,
    );
  });
});

describe("normalizeToTimestamp", () => {
  it("pads YYYY-MM-DD to UTC end-of-day so '--to <day>' is inclusive of that day", () => {
    expect(normalizeToTimestamp("2026-05-17")).toBe("2026-05-17T23:59:59.999Z");
  });

  it("passes full ISO-8601 datetimes through unchanged (canonical UTC)", () => {
    expect(normalizeToTimestamp("2026-05-17T08:30:00Z")).toBe(
      "2026-05-17T08:30:00.000Z",
    );
  });

  it("throws on garbage input with a message that names the flag and the bad value", () => {
    expect(() => normalizeToTimestamp("yesterday")).toThrow(
      /--to.*yesterday/,
    );
  });
});

// ---------------------------------------------------------------------------
// runEvalExportSampling — fetch + sample together
// ---------------------------------------------------------------------------

describe("runEvalExportSampling", () => {
  it("logs `fetched=N sampled=M tags=...` after sampling", async () => {
    const fetched: FetchedTrace[] = Array.from(
      { length: 8 },
      (_, i) => ({ id: `t${i}` }),
    );
    const getMany = vi
      .fn()
      .mockResolvedValue({ data: rowsFor(fetched), meta: {} });
    const log = vi.fn();
    const args: EvalExportArgs = {
      from: "2026-05-10",
      to: "2026-05-17",
      sample: 3,
      dataset: "eval-smoke",
      seed: 42,
    };

    const result = await runEvalExportSampling(
      { api: { observations: { getMany } } },
      args,
      log,
    );

    expect(result.fetchedCount).toBe(8);
    expect(result.sampled).toHaveLength(3);
    expect(result.tags).toEqual(["feature:evaluate"]);
    const summaryLog = log.mock.calls.find(
      (a) =>
        typeof a[0] === "string" && a[0].startsWith("[eval-export] fetched="),
    );
    expect(summaryLog).toBeDefined();
    expect(String(summaryLog![0])).toContain("fetched=8");
    expect(String(summaryLog![0])).toContain("sampled=3");
  });
});

// ---------------------------------------------------------------------------
// Task-23 helpers — metadata extraction, dedupe set, get-or-create dataset
// ---------------------------------------------------------------------------

describe("extractTraceMetadata", () => {
  it("returns empty when metadata is null/missing", () => {
    expect(extractTraceMetadata({ id: "t1" })).toEqual({});
    expect(extractTraceMetadata({ id: "t2", metadata: null })).toEqual({});
  });

  it("picks the five known fields and ignores non-strings", () => {
    expect(
      extractTraceMetadata({
        id: "t1",
        metadata: {
          submissionId: "sub-1",
          language: "ES",
          cefrLevel: "B1",
          exerciseType: "cloze",
          localPromptVersion: "evaluate@2026-05-12",
          // Junk that should be ignored:
          unrelated: 42,
          numericFieldSlot: 99,
        },
      }),
    ).toEqual({
      submissionId: "sub-1",
      language: "ES",
      cefrLevel: "B1",
      exerciseType: "cloze",
      localPromptVersion: "evaluate@2026-05-12",
    });
  });
});

describe("buildExistingSubmissionIdSet", () => {
  it("collects string submissionIds and skips malformed items", () => {
    const set = buildExistingSubmissionIdSet([
      { metadata: { submissionId: "a" } },
      { metadata: { submissionId: "b" } },
      { metadata: {} },
      { metadata: null },
      { metadata: { submissionId: 42 } },
      { metadata: { submissionId: "" } },
      {},
    ]);
    expect(Array.from(set).sort()).toEqual(["a", "b"]);
  });
});

function makeDatasetApi(fns: {
  getMany?: ReturnType<typeof vi.fn>;
  createDataset?: ReturnType<typeof vi.fn>;
  createDatasetItem?: ReturnType<typeof vi.fn>;
  listItems?: ReturnType<typeof vi.fn>;
}): LangfuseDatasetApi {
  return {
    api: {
      observations: { getMany: fns.getMany ?? vi.fn() },
      datasets: { create: fns.createDataset ?? vi.fn() },
      datasetItems: {
        create: fns.createDatasetItem ?? vi.fn(),
        list: fns.listItems ?? vi.fn(),
      },
    },
  };
}

describe("getOrCreateDataset", () => {
  it("upserts the dataset and returns the items from the paginated list endpoint", async () => {
    // Existing dataset case: createDataset returns the existing row (the
    // Langfuse endpoint is documented as an upsert), datasetItemsList
    // returns the rows.
    const createDataset = vi.fn().mockResolvedValue({ id: "ds-1" });
    const stub = makeDatasetApi({
      createDataset,
      listItems: vi.fn().mockResolvedValue({
          data: [{ metadata: { submissionId: "x" } }],
          meta: { totalPages: 1, page: 1, limit: 100, totalItems: 1 },
        }),
    });
    const { existingItems } = await getOrCreateDataset(stub, "eval-smoke");
    expect(existingItems).toEqual([{ metadata: { submissionId: "x" } }]);
    // createDataset is always called now — it upserts.
    expect(createDataset).toHaveBeenCalledWith({ name: "eval-smoke" });
  });

  it("returns an empty item list when the dataset was freshly created", async () => {
    const createDataset = vi.fn().mockResolvedValue({ id: "ds-1" });
    const stub = makeDatasetApi({
      createDataset,
      listItems: vi.fn().mockResolvedValue({
          data: [],
          meta: { totalPages: 1, page: 1, limit: 100, totalItems: 0 },
        }),
    });
    const { existingItems } = await getOrCreateDataset(stub, "eval-smoke");
    expect(existingItems).toEqual([]);
    expect(createDataset).toHaveBeenCalledWith({ name: "eval-smoke" });
  });

  it("propagates createDataset failures (unknown SDK state is fatal — Scenario d)", async () => {
    const outage = new Error("ECONNRESET");
    const datasetItemsList = vi.fn();
    const stub = makeDatasetApi({
      createDataset: vi.fn().mockRejectedValue(outage),
      listItems: datasetItemsList,
    });
    await expect(getOrCreateDataset(stub, "eval-smoke")).rejects.toBe(outage);
    // We refuse to list items against a dataset we couldn't upsert.
    expect(datasetItemsList).not.toHaveBeenCalled();
  });

  it("paginates the items list until totalPages is reached", async () => {
    const datasetItemsList = vi
      .fn()
      .mockResolvedValueOnce({
        data: [{ metadata: { submissionId: "a" } }],
        meta: { totalPages: 2, page: 1, limit: 100, totalItems: 2 },
      })
      .mockResolvedValueOnce({
        data: [{ metadata: { submissionId: "b" } }],
        meta: { totalPages: 2, page: 2, limit: 100, totalItems: 2 },
      });
    const stub = makeDatasetApi({
      createDataset: vi.fn().mockResolvedValue({ id: "ds-1" }),
      listItems: datasetItemsList,
    });
    const { existingItems } = await getOrCreateDataset(stub, "eval-smoke");
    expect(existingItems).toHaveLength(2);
    expect(datasetItemsList).toHaveBeenCalledTimes(2);
    expect(datasetItemsList).toHaveBeenNthCalledWith(1, {
      datasetName: "eval-smoke",
      limit: 100,
      page: 1,
    });
    expect(datasetItemsList).toHaveBeenNthCalledWith(2, {
      datasetName: "eval-smoke",
      limit: 100,
      page: 2,
    });
  });
});

// ---------------------------------------------------------------------------
// Test fixtures for the Task-23 write paths
// ---------------------------------------------------------------------------

function makeTrace(
  submissionId: string,
  overrides: Partial<FetchedTrace> = {},
): FetchedTrace {
  return {
    id: `trace-${submissionId}`,
    output: { score: 0.8, feedback: `eval for ${submissionId}` },
    metadata: {
      submissionId,
      language: "ES",
      cefrLevel: "B1",
      exerciseType: "cloze",
      localPromptVersion: "evaluate@2026-05-12",
    },
    ...overrides,
  };
}

function makeDbStub(
  knownSubmissions: ReadonlyArray<string>,
): DbExerciseLookup {
  const set = new Set(knownSubmissions);
  return {
    lookupExerciseSubmission: vi.fn(async (id: string) => {
      if (!set.has(id)) return null;
      return {
        userAnswer: `answer-${id}`,
        exerciseContent: { type: "cloze", sentence: `Q for ${id}` },
        language: "ES",
        cefrLevel: "B1",
        exerciseType: "cloze",
      };
    }),
  };
}

function makeLangfuseStub(opts: {
  existingItems?: ReadonlyArray<{ metadata?: unknown }>;
  createDatasetThrows?: unknown;
  createDatasetItemThrows?: unknown;
  fetched?: ReadonlyArray<FetchedTrace>;
}): {
  langfuse: LangfuseDatasetApi;
  createDatasetItem: ReturnType<typeof vi.fn>;
  createDataset: ReturnType<typeof vi.fn>;
} {
  const getMany = vi
    .fn()
    .mockResolvedValue({ data: rowsFor(opts.fetched ?? []), meta: {} });
  const existingItems = opts.existingItems ?? [];
  // Single-page response — every existing-items test below fits well under
  // 100 items; the pagination path is exercised explicitly in
  // `getOrCreateDataset > paginates the items list`.
  const datasetItemsList = vi.fn().mockResolvedValue({
    data: existingItems,
    meta: {
      totalPages: 1,
      page: 1,
      limit: 100,
      totalItems: existingItems.length,
    },
  });
  const createDataset = vi.fn(async () => {
    if (opts.createDatasetThrows) throw opts.createDatasetThrows;
    return { id: "ds-1" };
  });
  const createDatasetItem = vi.fn(async () => {
    if (opts.createDatasetItemThrows) throw opts.createDatasetItemThrows;
    return { id: "item-1" };
  });
  return {
    langfuse: makeDatasetApi({
      getMany,
      createDataset,
      createDatasetItem,
      listItems: datasetItemsList,
    }),
    createDatasetItem,
    createDataset,
  };
}

const baseArgs: EvalExportArgs = {
  from: "2026-05-10",
  to: "2026-05-17",
  sample: 5,
  dataset: "eval-smoke",
  seed: 42,
};

const FIXED_NOW = new Date("2026-05-17T12:00:00.000Z");
const silentLog = (): void => {
  /* suppress */
};

// ---------------------------------------------------------------------------
// (a) 5 fixture traces, fresh project → 5 items created
// ---------------------------------------------------------------------------

describe("runEvalExport — case (a) fresh project", () => {
  it("creates one dataset item per sampled trace", async () => {
    const fetched = Array.from({ length: 5 }, (_, i) =>
      makeTrace(`sub-${i + 1}`),
    );
    const { langfuse, createDatasetItem } = makeLangfuseStub({ fetched });
    const db = makeDbStub(fetched.map((t) => extractTraceMetadata(t).submissionId!));

    const result = await runEvalExport({
      langfuse,
      db,
      args: baseArgs,
      now: () => FIXED_NOW,
      log: silentLog,
    });

    expect(result.fetchedCount).toBe(5);
    expect(result.sampled).toHaveLength(5);
    expect(result.created).toHaveLength(5);
    expect(result.skippedDedupe).toEqual([]);
    expect(result.missingInDb).toEqual([]);
    expect(result.errors).toEqual([]);
    expect(createDatasetItem).toHaveBeenCalledTimes(5);

    // Spot-check the body shape of one item — guards against drift in the
    // input/expectedOutput/metadata schema callers downstream depend on.
    const firstCall = createDatasetItem.mock.calls[0][0] as {
      datasetName: string;
      input: { exercise: unknown; userAnswer: string; language: string; difficulty: string };
      expectedOutput: unknown;
      metadata: Record<string, unknown>;
    };
    expect(firstCall.datasetName).toBe("eval-smoke");
    expect(firstCall.input.userAnswer).toMatch(/^answer-sub-/);
    expect(firstCall.input.language).toBe("ES");
    expect(firstCall.input.difficulty).toBe("B1");
    expect(firstCall.metadata.exportedAt).toBe(FIXED_NOW.toISOString());
    expect(firstCall.metadata.localPromptVersion).toBe(
      "evaluate@2026-05-12",
    );
  });
});

// ---------------------------------------------------------------------------
// (b) 3 of 5 already in the dataset → 2 items created
// ---------------------------------------------------------------------------

describe("runEvalExport — case (b) dedupe", () => {
  it("skips submissionIds already present in the dataset", async () => {
    const fetched = Array.from({ length: 5 }, (_, i) =>
      makeTrace(`sub-${i + 1}`),
    );
    const existingItems = [
      { metadata: { submissionId: "sub-1" } },
      { metadata: { submissionId: "sub-2" } },
      { metadata: { submissionId: "sub-3" } },
    ];
    const { langfuse, createDatasetItem } = makeLangfuseStub({
      fetched,
      existingItems,
    });
    const db = makeDbStub(["sub-4", "sub-5"]);

    const result = await runEvalExport({
      langfuse,
      db,
      args: baseArgs,
      now: () => FIXED_NOW,
      log: silentLog,
    });

    expect(result.skippedDedupe.sort()).toEqual(["sub-1", "sub-2", "sub-3"]);
    expect(result.created.sort()).toEqual(["sub-4", "sub-5"]);
    expect(createDatasetItem).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// (c) one trace missing user answer in Neon → logged + skipped, 4 created
// ---------------------------------------------------------------------------

describe("runEvalExport — case (c) DB row missing", () => {
  it("logs + skips a sampled trace whose submission has no DB row", async () => {
    const fetched = Array.from({ length: 5 }, (_, i) =>
      makeTrace(`sub-${i + 1}`),
    );
    // DB only knows about 4 of the 5 submissions — sub-3 was deleted or
    // the trace metadata points at a row that never existed.
    const db = makeDbStub(["sub-1", "sub-2", "sub-4", "sub-5"]);
    const { langfuse, createDatasetItem } = makeLangfuseStub({ fetched });
    const log = vi.fn();

    const result = await runEvalExport({
      langfuse,
      db,
      args: baseArgs,
      now: () => FIXED_NOW,
      log,
    });

    expect(result.created.sort()).toEqual([
      "sub-1",
      "sub-2",
      "sub-4",
      "sub-5",
    ]);
    expect(result.missingInDb).toEqual(["sub-3"]);
    expect(result.errors).toEqual([]);
    expect(createDatasetItem).toHaveBeenCalledTimes(4);
    // Log surface: operator should see WHICH submissionId was dropped.
    expect(
      log.mock.calls.some(
        (a) => typeof a[0] === "string" && a[0].includes("sub-3"),
      ),
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// (d) Langfuse outage on createDataset → orchestrator throws
// ---------------------------------------------------------------------------

describe("runEvalExport — case (d) createDataset outage", () => {
  it("propagates the createDataset error (so the CLI exits non-zero)", async () => {
    const fetched = Array.from({ length: 5 }, (_, i) =>
      makeTrace(`sub-${i + 1}`),
    );
    const outage = new Error("ECONNRESET");
    const { langfuse, createDatasetItem } = makeLangfuseStub({
      fetched,
      createDatasetThrows: outage,
    });
    const db = makeDbStub(["sub-1", "sub-2", "sub-3", "sub-4", "sub-5"]);

    await expect(
      runEvalExport({
        langfuse,
        db,
        args: baseArgs,
        now: () => FIXED_NOW,
        log: silentLog,
      }),
    ).rejects.toBe(outage);
    expect(createDatasetItem).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Bonus — per-item createDatasetItem failure is recorded, not fatal
// ---------------------------------------------------------------------------

describe("writeSampledTracesToDataset — per-item failure", () => {
  it("records the error and continues with subsequent traces", async () => {
    const fetched = [makeTrace("sub-1"), makeTrace("sub-2")];
    const failOnce = vi
      .fn()
      .mockRejectedValueOnce(new Error("transient"))
      .mockResolvedValueOnce({ id: "ok" });
    const langfuse = makeDatasetApi({ createDatasetItem: failOnce });
    const db = makeDbStub(["sub-1", "sub-2"]);

    const result = await writeSampledTracesToDataset({
      langfuse,
      db,
      datasetName: "eval-smoke",
      sampled: fetched,
      existingSubmissionIds: new Set(),
      now: () => FIXED_NOW,
      log: silentLog,
    });

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].submissionId).toBe("sub-1");
    expect(result.created).toEqual(["sub-2"]);
  });

  it("skips traces whose metadata lacks submissionId/language/cefrLevel/exerciseType", async () => {
    const orphan: FetchedTrace = {
      id: "trace-orphan",
      metadata: { language: "ES" /* submissionId missing */ },
    };
    const createDatasetItem = vi.fn();
    const langfuse = makeDatasetApi({ createDatasetItem });

    const result = await writeSampledTracesToDataset({
      langfuse,
      db: { lookupExerciseSubmission: vi.fn() },
      datasetName: "eval-smoke",
      sampled: [orphan],
      existingSubmissionIds: new Set(),
      now: () => FIXED_NOW,
      log: silentLog,
    });

    expect(result.missingMetadata).toEqual(["trace-orphan"]);
    expect(result.created).toEqual([]);
    expect(createDatasetItem).not.toHaveBeenCalled();
  });
});
