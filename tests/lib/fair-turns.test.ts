import { AsyncLocalStorage } from "node:async_hooks";
import { EventEmitter } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import { createFairTurns } from "../../fair-turns.mjs";

const request = (ip: string, remoteAddress = "172.18.0.2") => ({ headers: { "x-real-ip": ip }, socket: { remoteAddress } }) as unknown as IncomingMessage;
const response = () => Object.assign(new EventEmitter(), { end: () => undefined, write: () => true, getHeader: () => undefined }) as unknown as ServerResponse;
const tick = () => new Promise((r) => setImmediate(() => setImmediate(r)));

describe("createFairTurns", () => {
  it("works on a few requests per visitor and keeps the order", async () => {
    const turns = createFairTurns({ atOnce: 2 });
    const started: number[] = [];
    const answers = Array.from({ length: 5 }, response);
    answers.forEach((res, i) => turns.run(request("192.0.2.1"), res, () => started.push(i)));
    expect(started).toEqual([0, 1]);
    answers[0].end();
    await tick();
    expect(started).toEqual([0, 1, 2]);
    for (const res of answers) {
      res.end();
      await tick();
    }
    expect(started).toEqual([0, 1, 2, 3, 4]);
    expect(turns.size()).toBe(0);
  });

  it("does not let one visitor's line delay another visitor", () => {
    const turns = createFairTurns({ atOnce: 1 });
    let other = false;
    for (let i = 0; i < 10; i++) turns.run(request("192.0.2.1"), response(), () => {});
    turns.run(request("192.0.2.2"), response(), () => (other = true));
    expect(other).toBe(true);
  });

  it("skips a visitor who left while waiting, and frees the turn of one who left while busy", async () => {
    const turns = createFairTurns({ atOnce: 1 });
    const started: string[] = [];
    const [a, b, c] = [response(), response(), response()];
    turns.run(request("192.0.2.1"), a, () => started.push("a"));
    turns.run(request("192.0.2.1"), b, () => started.push("b"));
    turns.run(request("192.0.2.1"), c, () => started.push("c"));
    b.emit("close");
    a.emit("close");
    await tick();
    expect(started).toEqual(["a", "c"]);
    c.emit("close");
    await tick();
    expect(turns.size()).toBe(0);
  });

  it("ends a turn after holdMs, so a stalled answer does not block the rest", async () => {
    const turns = createFairTurns({ atOnce: 1, holdMs: 20 });
    let second = false;
    turns.run(request("192.0.2.1"), response(), () => {});
    turns.run(request("192.0.2.1"), response(), () => (second = true));
    expect(second).toBe(false);
    await new Promise((r) => setTimeout(r, 60));
    expect(second).toBe(true);
  });

  it("starts a waiting request in its own async context, not in that of the request before it", async () => {
    const turns = createFairTurns({ atOnce: 1 });
    const context = new AsyncLocalStorage<string>();
    const seen: Array<string | undefined> = [];
    const [a, b] = [response(), response()];
    turns.run(request("192.0.2.1"), a, () => context.run("a", () => setImmediate(() => a.end())));
    turns.run(request("192.0.2.1"), b, () => seen.push(context.getStore()));
    await tick();
    await tick();
    expect(seen).toEqual([undefined]);
  });

  it("never makes a request from the server to itself wait: the outer request depends on it", () => {
    const turns = createFairTurns({ atOnce: 1 });
    const started: string[] = [];
    turns.run(request("192.0.2.1"), response(), () => started.push("outer"));
    turns.run(request("192.0.2.1", "::ffff:127.0.0.1"), response(), () => started.push("inner"));
    turns.run(request("192.0.2.1"), response(), () => started.push("next"));
    expect(started).toEqual(["outer", "inner"]);
  });

  it("starts nothing for a visitor who leaves with a full line", async () => {
    const turns = createFairTurns({ atOnce: 2 });
    const started: number[] = [];
    const answers = Array.from({ length: 20 }, response);
    answers.forEach((res, i) => turns.run(request("192.0.2.1"), res, () => started.push(i)));
    for (const res of answers) res.emit("close");
    await tick();
    expect(started).toEqual([0, 1]);
    expect(turns.size()).toBe(0);
  });

  it("a visitor with a line lets the request of somebody else finish first, for a moment", async () => {
    const turns = createFairTurns({ atOnce: 1, yieldMs: 40 });
    const started: string[] = [];
    const [a, b, c, other] = Array.from({ length: 4 }, response);
    turns.run(request("192.0.2.1"), a, () => started.push("a"));
    turns.run(request("192.0.2.1"), b, () => started.push("b"));
    turns.run(request("192.0.2.1"), c, () => started.push("c"));
    turns.run(request("192.0.2.2"), other, () => started.push("other"));
    a.end();
    await tick();
    expect(started).toEqual(["a", "other"]);
    await new Promise((r) => setTimeout(r, 90));
    expect(started).toEqual(["a", "other", "b"]); // not longer than yieldMs
    other.end();
    b.end();
    await new Promise((r) => setTimeout(r, 20));
    expect(started).toEqual(["a", "other", "b", "c"]);
  });

  it("a file or live stream gives its turn back once it has started, a page only when it is complete", async () => {
    const turns = createFairTurns({ atOnce: 1 });
    let second = false;
    const live = Object.assign(response(), { getHeader: () => "text/event-stream" }) as unknown as ServerResponse;
    turns.run(request("192.0.2.1"), live, () => {});
    turns.run(request("192.0.2.1"), response(), () => (second = true));
    live.write("event: connected");
    await tick();
    expect(second).toBe(true);
    const pages = createFairTurns({ atOnce: 1 });
    let third = false;
    const page = Object.assign(response(), { getHeader: () => "text/html; charset=utf-8" }) as unknown as ServerResponse;
    pages.run(request("192.0.2.3"), page, () => {});
    pages.run(request("192.0.2.3"), response(), () => (third = true));
    page.write("<!DOCTYPE html>");
    await tick();
    expect(third).toBe(false);
    page.end();
    await tick();
    expect(third).toBe(true);
  });
});
