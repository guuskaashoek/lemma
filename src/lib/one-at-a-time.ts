/**
 * Runs the steps that change one account's password one after the other.
 *
 * Changing a password takes a few tenths of a second (hashing), and what was
 * checked at the start may no longer be true at the end. Two changes at the same
 * moment both saw the old password as correct, and the last one to finish won:
 * someone who knew the old password could overwrite the owner's new one.
 *
 * Lemma is one Node process, so a promise per account is enough. The map lives
 * on globalThis because Next may load this module once per page bundle.
 */
const globalForLock = globalThis as unknown as { lemmaAccountQueue?: Map<string, Promise<unknown>> };

export async function oneAtATime<T>(userId: string, work: () => Promise<T>): Promise<T> {
  const queue = (globalForLock.lemmaAccountQueue ??= new Map());
  const before = queue.get(userId) ?? Promise.resolve();
  const mine = before.then(work, work);
  queue.set(userId, mine);
  try {
    return await mine;
  } finally {
    if (queue.get(userId) === mine) queue.delete(userId);
  }
}
