import { describe, expect, it, vi } from "vitest";

const rows: unknown[] = [];
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: { transaction: (f: () => unknown) => f() }, schema: {} }));
vi.mock("@/lib/rate-limit", () => ({ hit: () => true, currentVisitor: async () => "v" }));
vi.mock("@/lib/progress", () => ({
  addActivity: (...a: unknown[]) => rows.push(["activity", ...a]),
  recordAttempt: (...a: unknown[]) => rows.push(["attempt", ...a]),
  recordFinalHints: (...a: unknown[]) => rows.push(["hints", ...a]),
  scheduleSkills: () => {},
  completeLesson: () => {},
  recordTest: () => {},
  getRoadmap: () => [],
}));

const { saveProgress } = await import("@/lib/record-progress");
const review = (finishId?: string) => ({ kind: "review", data: { correct: 1, total: 2, seconds: 3 }, outcomes: {}, finishId });

describe("saveProgress", () => {
  it("stores a single answer, which has no outcomes and no finish id", async () => {
    rows.length = 0;
    const data = { mode: "lesson", contextId: "c", generatorId: "g", skillId: "s", correct: true, hintsUsed: 0, durationMs: 1, mistakeId: null, firstTry: true };
    await saveProgress("u", { kind: "attempt", data });
    await saveProgress("u", { kind: "hints", data: { contextId: "c", generatorId: "g", hintsUsed: 2 } });
    expect(rows.map((r) => (r as string[])[0])).toEqual(["attempt", "hints"]);
  });

  it("counts a finished session once when it is sent again", async () => {
    rows.length = 0;
    const first = await saveProgress("u", review("finish-0001"));
    expect(await saveProgress("u", review("finish-0001"))).toEqual(first);
    expect(rows).toHaveLength(1);
    await saveProgress("other", review("finish-0001"));
    expect(rows).toHaveLength(2);
  });

  it("refuses a finished session without an id", async () => {
    await expect(saveProgress("u", review())).rejects.toThrow();
  });
});
