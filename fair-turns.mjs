// Fair turns: how many pages of one visitor the server works on at the same time.
//
// Pages and database queries all run on the one Node thread, so requests are answered in order of arrival. One
// account that kept 200 pages open put everybody else behind those 200: up to 15 seconds for a login page.
// Here each visitor has a few requests in progress and the rest of theirs wait in their own line. Nobody is refused,
// and a single visitor is served just as fast, because the thread does one thing at a time anyway.
//
// Plain ESM on purpose: it runs as-is in the production image, next to the compiled server.
import { AsyncResource } from "node:async_hooks";
import { visitor } from "./body-budget.mjs";

// Next answers some server actions and redirects by sending itself a request, with the visitor's own headers. The outer
// request waits for that one, so it must not stand in line behind it. Only the server itself connects over loopback:
// visitors come in through Caddy, from another container.
const LOOPBACK = /^(::1$|(::ffff:)?127\.)/;

/** atOnce: requests in progress per visitor. holdMs: a slow sender or reader keeps a turn at most this long. */
export function createFairTurns({ atOnce = 4, holdMs = 2000 } = {}) {
  const lines = new Map(); // visitor -> { busy, waiting }

  function next(who, line) {
    while (line.busy < atOnce && line.waiting.size > 0) {
      const [start] = line.waiting;
      line.waiting.delete(start);
      start();
    }
    if (line.busy === 0 && line.waiting.size === 0) lines.delete(who);
  }

  /** Calls `work` when it is this visitor's turn; never if the visitor has left by then. */
  function run(req, res, work) {
    if (LOOPBACK.test(req.socket.remoteAddress ?? "")) return void work();
    const who = visitor(req.headers["x-real-ip"], req.socket.remoteAddress);
    let line = lines.get(who);
    if (!line) lines.set(who, (line = { busy: 0, waiting: new Set() }));

    let timer;
    let busy = false;
    const done = () => {
      if (!busy) return;
      busy = false;
      clearTimeout(timer);
      line.busy--;
      next(who, line);
    };
    // Bound to this request: a turn is handed on from inside the previous request, and Next keeps the current
    // visitor's cookies in the async context. Without this the next request would start with those of the previous one.
    const start = AsyncResource.bind(() => {
      line.busy++;
      busy = true;
      timer = setTimeout(done, holdMs);
      timer.unref();
      // The turn ends when the answer is complete, not when the visitor has read it.
      const end = res.end;
      res.end = function (...args) {
        const out = end.apply(this, args);
        setImmediate(done);
        return out;
      };
      work();
    });
    res.once("close", () => {
      if (line.waiting.delete(start)) next(who, line);
      else done();
    });
    line.waiting.add(start);
    next(who, line);
  }

  return { run, size: () => lines.size };
}
