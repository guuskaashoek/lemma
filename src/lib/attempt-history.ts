/**
 * Keeps each account's answer history bounded.
 *
 * Recording answers is limited per hour, but not in total, so an account could
 * keep growing its history for weeks. Statistics and final hints read a user's
 * whole history, and better-sqlite3 runs those queries on the only Node thread:
 * a history of a million rows took about half a second per statistics page,
 * which an account could repeat to stall the app for everyone.
 */
import "server-only";
import { and, desc, eq, lte } from "drizzle-orm";
import { db, schema } from "@/db";

/** Most answers one account keeps: years of daily practice for a busy learner. */
export const MAX_ATTEMPTS_PER_USER = 100_000;
/** Inserts per user between two trims; the first insert after a restart trims too. */
const TRIM_EVERY = 500;
// One small number per account that answered since the last restart;
// registrations are capped, so the map stays small.
const insertsSinceTrim = new Map<string, number>();

/** Deletes everything older than the newest MAX_ATTEMPTS_PER_USER answers of a user. */
export function trimAttempts(userId: string): void {
  const a = schema.attempts;
  const cutoff = db
    .select({ createdAt: a.createdAt })
    .from(a)
    .where(eq(a.userId, userId))
    .orderBy(desc(a.createdAt))
    .limit(1)
    .offset(MAX_ATTEMPTS_PER_USER)
    .get();
  if (!cutoff) return;
  db.delete(a).where(and(eq(a.userId, userId), lte(a.createdAt, cutoff.createdAt))).run();
}

/** Call after inserting an answer; trims that user's history every TRIM_EVERY inserts. */
export function noteAttemptInserted(userId: string): void {
  const n = insertsSinceTrim.get(userId) ?? 0;
  if (n === 0) trimAttempts(userId);
  insertsSinceTrim.set(userId, (n + 1) % TRIM_EVERY);
}
