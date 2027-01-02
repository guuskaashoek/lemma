/**
 * The question is never its own answer: typing the formula on the screen back
 * once counted as correct (`2x+4x`, `7.4+1.8`, `x-9>-12`), also in a test.
 */
import { expect, it } from "vitest";
import { GENERATORS, makeExercise } from "@/content/generators";
import { checkAnswer } from "@/math/check";

it("the question typed back does not count", () => {
  const accepted: string[] = [];
  let tried = 0;
  for (const g of GENERATORS) {
    for (const difficulty of [1, 2, 3] as const) {
      for (let i = 0; i < 4; i++) {
        const { latex, answer, mistakes } = makeExercise(g.id, difficulty, `echo${i}`);
        if (!latex || (answer.kind !== "expr" && answer.kind !== "relation")) continue;
        tried++;
        if (checkAnswer(answer, { kind: answer.kind, latex }, mistakes).correct) accepted.push(`${g.id}: ${latex}`);
      }
    }
  }
  expect(tried).toBeGreaterThan(200);
  expect(accepted).toEqual([]);
}, 60_000);
