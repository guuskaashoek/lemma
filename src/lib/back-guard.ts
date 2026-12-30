/**
 * The browser's Back button inside the site does not unload the page, so
 * `beforeunload` stays silent and a half-finished lesson was gone. Listeners on
 * window run in the order they were added, and this one is added by
 * `instrumentation-client.ts`, before the router starts: only then can it keep
 * the router from leaving the page.
 */
type Guard = { href: string; state: unknown; mayLeave: () => boolean };

let guard: Guard | null = null;

/** Asks `mayLeave` before Back leaves this page. Returns the way to stop asking. */
export function guardBack(mayLeave: () => boolean): () => void {
  const mine: Guard = { href: window.location.href, state: window.history.state, mayLeave };
  guard = mine;
  return () => {
    if (guard === mine) guard = null;
  };
}

export function installBackGuard(): void {
  window.addEventListener("popstate", (e) => {
    if (!guard || window.location.href === guard.href) return;
    const { href, state, mayLeave } = guard;
    if (mayLeave()) return;
    e.stopImmediatePropagation();
    window.history.pushState(state, "", href);
  });
}
