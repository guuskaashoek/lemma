/** Browser side of `/api/progress`. */
import type { FinishResult } from "./record-progress";
import type { AttemptInput } from "./validation";

type Outcomes = Record<string, "again" | "hard" | "good">;
export type Finish = { kind: "lesson" | "test" | "review"; data: Record<string, unknown>; outcomes: Outcomes; finishId: string };

async function send(body: unknown): Promise<Response> {
  return fetch("/api/progress", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
}

/** Single answers are only statistics: a lost one never interrupts the lesson. */
export function saveAttempt(data: AttemptInput): void {
  send({ kind: "attempt", data }).catch(() => {});
}

export function saveFinalHints(contextId: string, generatorId: string, hintsUsed: number): void {
  send({ kind: "hints", data: { contextId, generatorId, hintsUsed } }).catch(() => {});
}

export type FinishAnswer = { ok: true; result: FinishResult } | { ok: false; signedOut: boolean };

/** Can be repeated safely: the server counts one `finishId` once. */
export async function saveFinish(finish: Finish): Promise<FinishAnswer> {
  try {
    const res = await send(finish);
    if (res.ok) return { ok: true, result: (await res.json()) as FinishResult };
    return { ok: false, signedOut: res.status === 401 };
  } catch {
    return { ok: false, signedOut: false };
  }
}

/** `crypto.randomUUID` only exists on https; this works everywhere. */
export function newFinishId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}
