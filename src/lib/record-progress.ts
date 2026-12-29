/**
 * Stores learning progress. Called by `/api/progress`, which passes the user id
 * from the session, never from the client.
 */
import "server-only";
import { z } from "zod";
import { db } from "@/db";
import { getLessonEntry, getUnit } from "@/content/curriculum";
import {
  addActivity,
  completeLesson,
  getRoadmap,
  recordAttempt,
  recordFinalHints,
  recordTest,
  scheduleSkills,
} from "@/lib/progress";
import { currentVisitor, hit } from "@/lib/rate-limit";
import { lessonXp, REVIEW_XP_PER_EXERCISE, TEST_XP, testPassed } from "@/lib/progress-logic";
import {
  attemptSchema,
  completeLessonSchema,
  completeReviewSchema,
  completeTestSchema,
  finishIdSchema,
} from "@/lib/validation";

// A session touches a handful of skills. The size check runs before the record
// is parsed, so a huge object is refused without validating every entry.
const MAX_OUTCOMES = 500;
const outcomesSchema = z
  .unknown()
  .refine((v) => !!v && typeof v === "object" && Object.keys(v).length <= MAX_OUTCOMES, "too many outcomes")
  .pipe(z.record(z.string().max(100), z.enum(["again", "hard", "good"])));

/**
 * Finishing a session rewrites up to every skill card of the user, and SQLite
 * runs on the only Node thread, so a loop of these calls made the site slow for
 * everyone. Nobody finishes 300 sessions in an hour.
 */
function limitFinished(userId: string): void {
  if (!hit(`finish:user:${userId}`, 300, 60 * 60_000)) throw new Error("Too many finished sessions");
}

async function saveAttempt(userId: string, input: unknown): Promise<void> {
  const a = attemptSchema.parse(input);
  // Every call adds a row. Far above honest use, but stops one account from
  // filling the disk by calling the action in a loop. Registration is open, so
  // the total cap stops many fresh accounts from doing the same together.
  if (!hit(`attempt:user:${userId}`, 1500, 60 * 60_000)) return;
  // Per visitor first: a few accounts behind one address could otherwise use up
  // the total, and then nobody's answers are saved.
  if (!hit(`attempt:visitor:${await currentVisitor()}`, 4000, 60 * 60_000)) return;
  if (!hit("attempt:all", 10_000, 60 * 60_000)) return;
  recordAttempt(userId, {
    mode: a.mode,
    contextId: a.contextId,
    generatorId: a.generatorId,
    skillId: a.skillId,
    correct: a.correct,
    hintsUsed: a.hintsUsed,
    durationMs: a.durationMs,
    mistakeId: a.mistakeId,
  });
}

function saveFinalHints(userId: string, raw: unknown): void {
  const input = z
    .object({ contextId: z.string().max(100), generatorId: z.string().max(100), hintsUsed: z.number().int().min(0).max(3) })
    .parse(raw);
  // Each call searches the user's history; same bound as recording answers.
  if (!hit(`hints:user:${userId}`, 1500, 60 * 60_000)) return;
  recordFinalHints(userId, input.contextId, input.generatorId, input.hintsUsed);
}

export type FinishResult = { xp: number; passed?: boolean };

/**
 * Finished sessions that were stored, by the id the browser gave them. When the
 * answer gets lost on the way back the browser asks again, and that must not
 * count the lesson twice. One Node process, so memory is enough.
 */
const FINISHED_KEPT = 5000;
const globalForFinished = globalThis as unknown as { lemmaFinished?: Map<string, FinishResult> };
const finished = (globalForFinished.lemmaFinished ??= new Map());

/** Everything of one finished session is stored, or nothing. No `await` in here. */
function finishOnce(userId: string, rawId: unknown, store: () => FinishResult): FinishResult {
  const key = `${userId}:${finishIdSchema.parse(rawId)}`;
  const earlier = finished.get(key);
  if (earlier) return earlier;
  limitFinished(userId);
  const result = db.transaction(store);
  finished.set(key, result);
  if (finished.size > FINISHED_KEPT) finished.delete(finished.keys().next().value!);
  return result;
}

function finishLesson(userId: string, input: unknown, outcomes: unknown): FinishResult {
  const data = completeLessonSchema.parse(input);
  const skillOutcomes = outcomesSchema.parse(outcomes);
  const entry = getLessonEntry(data.lessonId);
  if (!entry) throw new Error("Unknown lesson");
  // Same rule as the lesson page: a locked lesson cannot be completed.
  const unitState = getRoadmap(userId).find((r) => r.unit.id === entry.unit.id);
  const state = unitState?.lessons.find((l) => l.id === data.lessonId)?.state;
  if (!state || state === "locked") throw new Error("Lesson is locked");
  const xp = lessonXp(data.correctFirstTry, data.total);
  completeLesson(userId, data.lessonId, data.correctFirstTry / data.total, xp);
  addActivity(userId, xp, data.seconds);
  scheduleSkills(userId, skillOutcomes);
  return { xp };
}

function finishTest(userId: string, input: unknown, outcomes: unknown): FinishResult {
  const data = completeTestSchema.parse(input);
  const skillOutcomes = outcomesSchema.parse(outcomes);
  if (!getUnit(data.unitId)) throw new Error("Unknown unit");
  // Same rules as the test page: no tests for locked units, and the final
  // test only once it is open.
  const state = getRoadmap(userId).find((r) => r.unit.id === data.unitId);
  if (!state || state.state === "locked" || state.state === "planned") throw new Error("Unit is locked");
  if (data.mode === "final" && !state.finalTestOpen) throw new Error("Final test is not open");
  const score = data.correct / data.total;
  const passed = testPassed(data.mode, score);
  recordTest(userId, data.unitId, data.mode, score, passed);
  const xp = passed ? TEST_XP : 5;
  addActivity(userId, xp, data.seconds);
  scheduleSkills(userId, skillOutcomes);
  return { passed, xp };
}

function finishReview(userId: string, input: unknown, outcomes: unknown): FinishResult {
  const data = completeReviewSchema.parse(input);
  const skillOutcomes = outcomesSchema.parse(outcomes);
  const xp = data.total * REVIEW_XP_PER_EXERCISE;
  addActivity(userId, xp, data.seconds);
  scheduleSkills(userId, skillOutcomes);
  return { xp };
}

const requestSchema = z.object({
  kind: z.enum(["attempt", "hints", "lesson", "test", "review"]),
  data: z.unknown().optional(),
  outcomes: z.unknown().optional(),
  finishId: z.unknown().optional(),
});

/** Stores one request of the lesson player. Throws on input that makes no sense. */
export async function saveProgress(userId: string, body: unknown): Promise<FinishResult | null> {
  const { kind, data, outcomes, finishId } = requestSchema.parse(body);
  if (kind === "attempt") return (await saveAttempt(userId, data), null);
  if (kind === "hints") return (saveFinalHints(userId, data), null);
  const store = { lesson: finishLesson, test: finishTest, review: finishReview }[kind];
  return finishOnce(userId, finishId, () => store(userId, data, outcomes));
}
