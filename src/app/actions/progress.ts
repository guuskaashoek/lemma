"use server";
/**
 * Server actions that store learning progress. The user id always comes from
 * the session, never from the client.
 */
import { z } from "zod";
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
import { requireUser } from "@/lib/session";
import {
  attemptSchema,
  completeLessonSchema,
  completeReviewSchema,
  completeTestSchema,
  type AttemptInput,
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

export async function recordAttemptAction(input: AttemptInput): Promise<void> {
  const user = await requireUser();
  const a = attemptSchema.parse(input);
  // Every call adds a row. Far above honest use, but stops one account from
  // filling the disk by calling the action in a loop. Registration is open, so
  // the total cap stops many fresh accounts from doing the same together.
  if (!hit(`attempt:user:${user.id}`, 1500, 60 * 60_000)) return;
  // Per visitor first: a few accounts behind one address could otherwise use up
  // the total, and then nobody's answers are saved.
  if (!hit(`attempt:visitor:${await currentVisitor()}`, 4000, 60 * 60_000)) return;
  if (!hit("attempt:all", 10_000, 60 * 60_000)) return;
  recordAttempt(user.id, {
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

export async function recordFinalHintsAction(contextId: string, generatorId: string, hintsUsed: number): Promise<void> {
  const user = await requireUser();
  const input = z
    .object({ contextId: z.string().max(100), generatorId: z.string().max(100), hintsUsed: z.number().int().min(0).max(3) })
    .parse({ contextId, generatorId, hintsUsed });
  // Each call searches the user's history; same bound as recording answers.
  if (!hit(`hints:user:${user.id}`, 1500, 60 * 60_000)) return;
  recordFinalHints(user.id, input.contextId, input.generatorId, input.hintsUsed);
}

export async function completeLessonAction(
  input: z.infer<typeof completeLessonSchema>,
  outcomes: Record<string, "again" | "hard" | "good">,
): Promise<{ xp: number }> {
  const user = await requireUser();
  const data = completeLessonSchema.parse(input);
  const skillOutcomes = outcomesSchema.parse(outcomes);
  limitFinished(user.id);
  const entry = getLessonEntry(data.lessonId);
  if (!entry) throw new Error("Unknown lesson");
  // Same rule as the lesson page: a locked lesson cannot be completed.
  const unitState = getRoadmap(user.id).find((r) => r.unit.id === entry.unit.id);
  const state = unitState?.lessons.find((l) => l.id === data.lessonId)?.state;
  if (!state || state === "locked") throw new Error("Lesson is locked");
  const xp = lessonXp(data.correctFirstTry, data.total);
  completeLesson(user.id, data.lessonId, data.correctFirstTry / data.total, xp);
  addActivity(user.id, xp, data.seconds);
  scheduleSkills(user.id, skillOutcomes);
  return { xp };
}

export async function completeTestAction(
  input: z.infer<typeof completeTestSchema>,
  outcomes: Record<string, "again" | "hard" | "good">,
): Promise<{ passed: boolean; score: number; xp: number }> {
  const user = await requireUser();
  const data = completeTestSchema.parse(input);
  const skillOutcomes = outcomesSchema.parse(outcomes);
  limitFinished(user.id);
  if (!getUnit(data.unitId)) throw new Error("Unknown unit");
  // Same rules as the test page: no tests for locked units, and the final
  // test only once it is open.
  const state = getRoadmap(user.id).find((r) => r.unit.id === data.unitId);
  if (!state || state.state === "locked" || state.state === "planned") throw new Error("Unit is locked");
  if (data.mode === "final" && !state.finalTestOpen) throw new Error("Final test is not open");
  const score = data.correct / data.total;
  const passed = testPassed(data.mode, score);
  recordTest(user.id, data.unitId, data.mode, score, passed);
  const xp = passed ? TEST_XP : 5;
  addActivity(user.id, xp, data.seconds);
  scheduleSkills(user.id, skillOutcomes);
  return { passed, score, xp };
}

export async function completeReviewAction(
  input: z.infer<typeof completeReviewSchema>,
  outcomes: Record<string, "again" | "hard" | "good">,
): Promise<{ xp: number }> {
  const user = await requireUser();
  const data = completeReviewSchema.parse(input);
  const skillOutcomes = outcomesSchema.parse(outcomes);
  limitFinished(user.id);
  const xp = data.total * REVIEW_XP_PER_EXERCISE;
  addActivity(user.id, xp, data.seconds);
  scheduleSkills(user.id, skillOutcomes);
  return { xp };
}
