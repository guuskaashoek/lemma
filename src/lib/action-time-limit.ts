/**
 * Next sends server actions without a time limit, one after the other. On a
 * connection that went silent the first one never ends, so its button stays
 * grey and every later action waits behind it. With a limit the form gets an
 * error it can show, and the next try is really sent.
 *
 * Longer than the slowest honest answer: a login can wait for its turn.
 */
const LIMIT_MS = 30_000;

export function installActionTimeLimit(): void {
  const send = window.fetch;
  window.fetch = (input, init) =>
    init && !init.signal && new Headers(init.headers).has("next-action")
      ? send(input, { ...init, signal: AbortSignal.timeout(LIMIT_MS) })
      : send(input, init);
}
