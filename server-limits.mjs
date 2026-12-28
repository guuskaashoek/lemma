// Loaded before Next.js (node --import ./server-limits.mjs …/next start, see package.json): Next makes its own HTTP server
// there, and the body has to be limited before Next starts reading it (see body-budget.mjs).
import http from "node:http";
import { createBodyBudget } from "./body-budget.mjs";
import { createFairTurns } from "./fair-turns.mjs";
import { createOpenAnswers } from "./open-answers.mjs";

const MB = 1024 * 1024;
// Nothing in Lemma takes more than the 1 MB server-action limit (next.config.ts).
const budget = createBodyBudget({ maxBody: MB, perVisitor: 16 * MB, total: 128 * MB });
// A browser has up to 250 requests open at once (HTTP/2); room for a few people behind one address.
const answers = createOpenAnswers({ perVisitor: 400 });
// Built files cost no thinking time and a page loads many at once, so they do not wait for a turn.
// No "..": /_next/static/../../login is the login page.
const turns = createFairTurns();
const BUILT_FILE = /^\/_next\/static\/(?!.*\.\.)[\w./~-]+(\?|$)/;

const createServer = http.createServer;
http.createServer = function (...args) {
  const at = args.findIndex((a) => typeof a === "function");
  if (at >= 0) {
    const listener = args[at];
    args[at] = function (req, res) {
      res.setMaxListeners(20); // ours come on top of what Next adds; the default of 10 logs a warning
      if (!answers.admit(req, res) || !budget.admit(req, res)) return budget.refuse(res);
      if (BUILT_FILE.test(req.url)) return listener.call(this, req, res);
      turns.run(req, res, () => listener.call(this, req, res));
    };
  }
  // Lemma has no websockets. Next leaves a request for one on an unknown path open without ever answering, and those
  // never reach the listener above, so no limit counted them. Now they are ordinary requests.
  const options = typeof args[0] === "object" ? args.shift() : {};
  return createServer.call(this, { ...options, shouldUpgradeCallback: () => false }, ...args);
};
