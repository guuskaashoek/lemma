import { describe, expect, it } from "vitest";
import { oneAtATime } from "@/lib/one-at-a-time";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("oneAtATime", () => {
  it("runs work for one account in order, never at the same time", async () => {
    const log: string[] = [];
    const job = (name: string, ms: number) =>
      oneAtATime("a", async () => {
        log.push(`${name} start`);
        await wait(ms);
        log.push(`${name} end`);
        return name;
      });
    expect(await Promise.all([job("1", 20), job("2", 1), job("3", 1)])).toEqual(["1", "2", "3"]);
    expect(log).toEqual(["1 start", "1 end", "2 start", "2 end", "3 start", "3 end"]);
  });

  it("does not make another account wait, and goes on after a failure", async () => {
    let free = () => {};
    const stuck = oneAtATime("b", () => new Promise<void>((r) => (free = r)));
    expect(await oneAtATime("c", async () => "c")).toBe("c");
    free();
    await stuck;
    await expect(oneAtATime("b", async () => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect(await oneAtATime("b", async () => "b")).toBe("b");
  });
});
