/**
 * Fixed-window rate limiting for server actions (login, register, reset).
 *
 * Better Auth already limits its own HTTP endpoints. Our server actions call
 * Better Auth directly on the server, so they need their own limiter. The
 * counters live in SQLite, so they survive a restart.
 */
import "server-only";
import { eq, lt } from "drizzle-orm";
import { headers } from "next/headers";
import { db, schema } from "@/db";
import { visitorKey } from "./client-address";

/**
 * Registers one hit for `key` and returns whether it is still allowed.
 * @param max      allowed hits per window
 * @param windowMs window length in milliseconds
 */
export function hit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  return db.transaction((tx) => {
    const row = tx.select().from(schema.actionRateLimits).where(eq(schema.actionRateLimits.key, key)).get();
    if (!row || now - row.windowStart >= windowMs) {
      tx.insert(schema.actionRateLimits)
        .values({ key, windowStart: now, count: 1 })
        .onConflictDoUpdate({ target: schema.actionRateLimits.key, set: { windowStart: now, count: 1 } })
        .run();
      return true;
    }
    if (row.count >= max) return false;
    tx.update(schema.actionRateLimits)
      .set({ count: row.count + 1 })
      .where(eq(schema.actionRateLimits.key, key))
      .run();
    return true;
  });
}

/** Longest window in `allowAuthAttempt`; older counters are dead weight. */
const MAX_WINDOW_MS = 60 * 60_000;
let lastPrune = 0;

/**
 * Deletes counters whose window is long over. Made-up e-mail addresses each
 * create a row, so without this the table grows without bound.
 */
function pruneExpired(now = Date.now()) {
  if (now - lastPrune < 10 * 60_000) return;
  lastPrune = now;
  db.delete(schema.actionRateLimits).where(lt(schema.actionRateLimits.windowStart, now - MAX_WINDOW_MS)).run();
}

/** True if the current window of `key` has no hits left. Writes nothing. */
function isFull(key: string, max: number, windowMs: number): boolean {
  const row = db.select().from(schema.actionRateLimits).where(eq(schema.actionRateLimits.key, key)).get();
  return !!row && Date.now() - row.windowStart < windowMs && row.count >= max;
}

/** The visitor behind the current request, as one bounded key. */
export async function currentVisitor(): Promise<string> {
  return visitorKey((await headers()).get("x-real-ip"));
}

const QUARTER = 15 * 60_000;
const HOUR = 60 * 60_000;

/**
 * Hits allowed per window. `visitor` stays well below `all`, so one address
 * cannot use up everybody's allowance. `pair` (one visitor, one e-mail address)
 * stays below `email`, so one address cannot lock an owner out of their account.
 */
const RULES = {
  login: { windowMs: QUARTER, visitor: 30, pair: 5, email: 20, all: 300 },
  register: { windowMs: HOUR, visitor: 5, pair: 3, email: 6, all: 30 },
  reset: { windowMs: QUARTER, visitor: 10, pair: 5, email: 5, all: 50 },
} as const;

/** Limits per visitor, per e-mail address and in total; all must allow the request. */
export async function allowAuthAttempt(
  kind: "login" | "register" | "reset",
  email?: string,
  opts: { knownDevice?: boolean } = {},
): Promise<boolean> {
  pruneExpired();
  const address = email?.toLowerCase();
  // A browser that already logged in to this address (signed cookie, see
  // known-device.ts) gets its own allowance and skips the shared counters, so
  // strangers using those up can no longer lock the owner out. Rows here only
  // exist for addresses someone really logged in to.
  if (kind === "login" && address && opts.knownDevice) {
    return hit(`login:known:${address}`, 5, QUARTER);
  }
  const r = RULES[kind];
  // Refused before anything is written: made-up addresses cannot add rows once
  // the total is used up, so the table stays small however long a flood lasts.
  if (isFull(`${kind}:all`, r.all, r.windowMs)) return false;
  // Narrow limits first: a request they refuse does not count towards the
  // wider ones, which other people depend on.
  const visitor = await currentVisitor();
  if (!hit(`${kind}:visitor:${visitor}`, r.visitor, r.windowMs)) return false;
  if (address) {
    if (!hit(`${kind}:pair:${visitor}:${address}`, r.pair, r.windowMs)) return false;
    if (!hit(`${kind}:email:${address}`, r.email, r.windowMs)) return false;
  }
  return hit(`${kind}:all`, r.all, r.windowMs);
}
