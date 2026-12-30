import { afterEach, describe, expect, it, vi } from "vitest";
import { installActionTimeLimit } from "@/lib/action-time-limit";
import { guardBack, installBackGuard } from "@/lib/back-guard";

afterEach(() => vi.unstubAllGlobals());

describe("time limit on server actions", () => {
  it("adds one to server actions only, and keeps one that is there", () => {
    const calls: Array<RequestInit | undefined> = [];
    const w = { fetch: (_: unknown, init?: RequestInit) => (calls.push(init), Promise.resolve(new Response())) };
    vi.stubGlobal("window", w);
    installActionTimeLimit();
    const own = new AbortController().signal;
    void w.fetch("/login", { method: "POST", headers: { "Next-Action": "x" } });
    void w.fetch("/login", { headers: { "next-action": "x" }, signal: own });
    void w.fetch("/learn", { headers: { rsc: "1" } });
    void w.fetch("/learn");
    expect(calls[0]?.method).toBe("POST");
    expect(calls[0]?.signal).toBeInstanceOf(AbortSignal);
    expect(calls[1]?.signal).toBe(own);
    expect(calls[2]?.signal).toBeUndefined();
    expect(calls[3]).toBeUndefined();
  });
});

describe("Back button", () => {
  it("stays when asked to, and lets go afterwards", () => {
    let pop: (e: unknown) => void = () => {};
    const location = { href: "/lesson" };
    const pushState = vi.fn();
    vi.stubGlobal("window", { location, history: { state: { a: 1 }, pushState }, addEventListener: (_: string, f: typeof pop) => (pop = f) });
    installBackGuard();
    const back = () => {
      const stop = vi.fn();
      location.href = "/learn";
      pop({ stopImmediatePropagation: stop });
      location.href = "/lesson";
      return stop.mock.calls.length;
    };
    expect(back()).toBe(0);
    let may = false;
    const release = guardBack(() => may);
    expect(back()).toBe(1);
    expect(pushState).toHaveBeenCalledWith({ a: 1 }, "", "/lesson");
    may = true;
    expect(back()).toBe(0);
    may = false;
    release();
    expect(back()).toBe(0);
  });
});
