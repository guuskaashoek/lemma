/**
 * Tests for answer checking: equivalence via the CAS plus form checks.
 */
import { describe, expect, it } from "vitest";
import { checkAnswer, checkExpr, roundHalfAwayFromZero } from "@/math/check";
import { equivalent } from "@/math/cas";

const ok = (expected: Parameters<typeof checkExpr>[0], input: string) =>
  checkExpr(expected, input).correct;

describe("equivalence", () => {
  it.each([
    ["\\frac{1}{2}", "0.5"],
    ["\\frac{1}{2}", "0{,}5"],
    ["\\frac{1}{2}", "0,5"],
    ["\\frac{1}{2}", "\\frac{2}{4}"],
    ["x(x+2)", "x^2+2x"],
    ["(x+1)^2", "x^2+2x+1"],
    ["\\sqrt{8}", "2\\sqrt{2}"],
    ["12:4", "3"],
    ["3\\times4", "12"],
    ["\\frac{x}{2}", "0.5x"],
    ["\\log(100)", "2"],
    ["\\frac{x^2-1}{x-1}", "x+1"],
    ["\\sin(x)^2+\\cos(x)^2", "1"],
    ["1\\frac{1}{2}", "1.5"],
  ])("%s ≡ %s", (a, b) => {
    expect(equivalent(a, b)).toBe(true);
  });

  it.each([
    ["\\frac{1}{2}", "0.51"],
    ["x(x+2)", "x^2+2"],
    ["(x+1)^2", "x^2+1"],
    ["2x", "2y"],
    ["\\sqrt{x^2}", "x"],
    ["2,5", "25"],
  ])("%s ≢ %s", (a, b) => {
    expect(equivalent(a, b)).toBe(false);
  });
});

describe("forms", () => {
  it("any form accepts every equivalent answer", () => {
    for (const input of ["\\frac{1}{2}", "0.5", "\\frac{2}{4}", "0{,}5"]) {
      expect(ok({ latex: "\\frac12" }, input)).toBe(true);
    }
  });

  it("fraction form wants lowest terms", () => {
    expect(ok({ latex: "\\frac12", form: "fraction" }, "\\frac{1}{2}")).toBe(true);
    expect(ok({ latex: "\\frac12", form: "fraction" }, "\\frac{2}{4}")).toBe(false);
    expect(ok({ latex: "\\frac12", form: "fraction" }, "0.5")).toBe(false);
    expect(ok({ latex: "-\\frac34", form: "fraction" }, "-\\frac{3}{4}")).toBe(true);
    expect(ok({ latex: "2", form: "fraction" }, "\\frac{4}{2}")).toBe(false);
    expect(ok({ latex: "2", form: "fraction" }, "2")).toBe(true);
    // Mixed numbers, also simplified.
    expect(ok({ latex: "\\frac32", form: "fraction" }, "1\\frac{1}{2}")).toBe(true);
    expect(ok({ latex: "-\\frac32", form: "fraction" }, "-1\\frac12")).toBe(true);
    for (const input of ["1\\frac{2}{4}", "0\\frac{3}{2}", "3\\cdot\\frac12"]) expect(ok({ latex: "\\frac32", form: "fraction" }, input)).toBe(false);
  });

  it("factored form rejects the expanded version", () => {
    const spec = { latex: "x(x+2)", form: "factored" as const, minFactors: 2 };
    expect(ok(spec, "x(x+2)")).toBe(true);
    expect(ok(spec, "(x+2)x")).toBe(true);
    expect(ok(spec, "x^2+2x")).toBe(false);
    expect(ok(spec, "(x^2+2x)")).toBe(false);
    const sq = { latex: "(x+1)^2", form: "factored" as const, minFactors: 2 };
    expect(ok(sq, "(x+1)^2")).toBe(true);
    expect(ok(sq, "(x+1)(x+1)")).toBe(true);
    expect(ok(sq, "x^2+2x+1")).toBe(false);
  });

  it("factored form wants the largest common factor taken out", () => {
    const spec = { latex: "3x(2x+3)", form: "factored" as const, minFactors: 2 };
    expect(ok(spec, "3x(2x+3)")).toBe(true);
    expect(ok(spec, "x(6x+9)")).toBe(false);
    const numeric = { latex: "3(x+2)", form: "factored" as const, minFactors: 1 };
    expect(ok(numeric, "3(x+2)")).toBe(true);
    expect(ok(numeric, "3x+6")).toBe(false);
  });

  it("expanded form rejects brackets around sums", () => {
    const spec = { latex: "x^2+2x", form: "expanded" as const };
    expect(ok(spec, "x^2+2x")).toBe(true);
    expect(ok(spec, "x(x+2)")).toBe(false);
  });

  it("integer form", () => {
    expect(ok({ latex: "3", form: "integer" }, "3")).toBe(true);
    expect(ok({ latex: "3", form: "integer" }, "\\frac{6}{2}")).toBe(false);
    expect(ok({ latex: "-3", form: "integer" }, "-3")).toBe(true);
  });

  it("decimal form compares with the correctly rounded value", () => {
    const spec = { latex: "\\frac{2}{3}", form: "decimal" as const, decimals: 2 };
    expect(ok(spec, "0,67")).toBe(true);
    expect(ok(spec, "0.67")).toBe(true);
    expect(ok(spec, "0.66")).toBe(false);
    const tooMany = checkExpr(spec, "0.6667");
    expect(tooMany).toMatchObject({ correct: false, note: "too-many-decimals" });
  });

  it("answers like 'x = 3' are accepted", () => {
    expect(checkExpr({ latex: "3" }, "x=3", "x").correct).toBe(true);
  });

  it("empty and broken input are reported as such", () => {
    expect(checkExpr({ latex: "3" }, "")).toMatchObject({ reason: "empty" });
    expect(checkExpr({ latex: "3" }, "2x-")).toMatchObject({ reason: "invalid" });
  });
});

describe("rounding", () => {
  it("rounds half away from zero", () => {
    expect(roundHalfAwayFromZero(2.345, 2)).toBe(2.35);
    expect(roundHalfAwayFromZero(-2.345, 2)).toBe(-2.35);
    expect(roundHalfAwayFromZero(1.005, 2)).toBe(1.01);
    expect(roundHalfAwayFromZero(0.6666, 2)).toBe(0.67);
  });
});

describe("solutions and mistakes", () => {
  const spec = { kind: "solutions" as const, variable: "x", values: ["2", "-3"] };

  it("accepts solutions in any order", () => {
    expect(checkAnswer(spec, { kind: "solutions", latex: ["-3", "2"] }).correct).toBe(true);
    expect(checkAnswer(spec, { kind: "solutions", latex: ["x=2", "x=-3"] }).correct).toBe(true);
  });

  it("reports missing and extra solutions", () => {
    expect(checkAnswer(spec, { kind: "solutions", latex: ["2"] })).toMatchObject({ note: "missing-solution" });
    expect(checkAnswer(spec, { kind: "solutions", latex: ["2", "3"] })).toMatchObject({ note: "extra-solution" });
  });

  it("recognises a typical mistake", () => {
    const mistake = { id: "sign", latex: "-11", explain: { nl: "Let op het minteken.", en: "Mind the minus sign." } };
    const r = checkAnswer({ kind: "expr", latex: "11" }, { kind: "expr", latex: "-11" }, [mistake]);
    expect(r).toMatchObject({ correct: false, reason: "mistake" });
  });

  it("handles 'no solution'", () => {
    const none = { kind: "solutions" as const, variable: "x", values: [] };
    expect(checkAnswer(none, { kind: "solutions", latex: [], noSolution: true }).correct).toBe(true);
    expect(checkAnswer(spec, { kind: "solutions", latex: [], noSolution: true }).correct).toBe(false);
  });
});

describe("multiple choice", () => {
  const spec = { kind: "choice" as const, options: [{ latex: "1" }, { latex: "2" }], correctIndex: 1 };
  it("counts nothing until an option is chosen", () => {
    expect(checkAnswer(spec, { kind: "choice", index: -1 })).toMatchObject({ reason: "empty" });
    expect(checkAnswer(spec, { kind: "choice", index: 0 })).toMatchObject({ reason: "value" });
    expect(checkAnswer(spec, { kind: "choice", index: 1 }).correct).toBe(true);
  });
});

describe("relation and multi answers", () => {
  it("accepts equivalent inequalities and rejects the wrong boundary", () => {
    const spec = { kind: "relation" as const, latex: "x<3", points: [{ x: 3 }] };
    expect(checkAnswer(spec, { kind: "relation", latex: "3>x" }).correct).toBe(true);
    expect(checkAnswer(spec, { kind: "relation", latex: "x\\le 3" }).correct).toBe(false);
    expect(checkAnswer(spec, { kind: "relation", latex: "x>3" }).correct).toBe(false);
    expect(checkAnswer(spec, { kind: "relation", latex: "3" })).toMatchObject({ reason: "invalid" });
  });

  it("recognises a typical inequality mistake", () => {
    const spec = { kind: "relation" as const, latex: "x>-3", points: [{ x: -3 }] };
    const noFlip = { id: "no-flip", latex: "x<-3", explain: { nl: "Teken omklappen!", en: "Flip the sign!" } };
    const r = checkAnswer(spec, { kind: "relation", latex: "-3>x" }, [noFlip]);
    expect(r).toMatchObject({ correct: false, reason: "mistake", mistake: { id: "no-flip" } });
  });

  it("accepts an equivalent equation of a line", () => {
    const spec = { kind: "relation" as const, latex: "y=2x+1" };
    expect(checkAnswer(spec, { kind: "relation", latex: "y-1=2x" }).correct).toBe(true);
    expect(checkAnswer(spec, { kind: "relation", latex: "y=2x-1" }).correct).toBe(false);
  });

  it("checks every part of a multi answer", () => {
    const spec = {
      kind: "multi" as const,
      parts: [
        { label: "x=", answer: { latex: "2" } },
        { label: "y=", answer: { latex: "\\frac{1}{2}" } },
      ],
    };
    expect(checkAnswer(spec, { kind: "multi", latex: ["2", "0,5"] }).correct).toBe(true);
    expect(checkAnswer(spec, { kind: "multi", latex: ["2", "3"] })).toMatchObject({ wrongParts: [1] });
    expect(checkAnswer(spec, { kind: "multi", latex: ["", ""] })).toMatchObject({ reason: "empty" });
    // Enter after the first box: not an attempt yet, also not in a test.
    expect(checkAnswer(spec, { kind: "multi", latex: ["2", ""] })).toMatchObject({ reason: "empty" });
    expect(checkAnswer(spec, { kind: "multi", latex: ["2", "\\frac{1}{"] })).toMatchObject({ reason: "invalid" });
  });
});

describe("finished answers", () => {
  const expr = (latex: string, input: string, more = {}) => checkAnswer({ kind: "expr", latex, ...more }, { kind: "expr", latex: input });

  it("a sum that is not worked out yet is not an answer", () => {
    for (const input of ["7{,}4+1{,}8", "4{,}6\\cdot2", "\\sqrt{84{,}64}"]) {
      expect(expr("9.2", input)).toMatchObject({ correct: false, reason: "form", note: "not-worked-out" });
    }
    expect(expr("600", "6\\cdot10^2", { form: "integer" }).correct).toBe(false);
    for (const input of ["1\\frac{1}{2}", "1{,}5", "\\frac{6}{4}", "3/2", "(1{,}5)", "150\\%"]) expect(expr("\\frac{3}{2}", input).correct).toBe(true);
    // An answer that is a calculation itself may be written in any way.
    expect(expr("2\\sqrt{2}", "\\sqrt{2}\\cdot2").correct).toBe(true);
  });

  it("like terms are put together", () => {
    for (const input of ["2x+4x", "3x\\cdot2", "x+x+4x"]) expect(expr("6x", input, { form: "expanded" })).toMatchObject({ note: "like-terms" });
    expect(expr("x^2+5x+6", "x^2+3x+2x+6", { form: "expanded" }).correct).toBe(false);
    for (const input of ["6+5x+x^2", "x^2+5\\cdot x+6"]) expect(expr("x^2+5x+6", input, { form: "expanded" }).correct).toBe(true);
    for (const input of ["-3a+2b-1", "2b-3a-1"]) expect(expr("-3a+2b-1", input, { form: "expanded" }).correct).toBe(true);
  });

  it("an inequality is solved", () => {
    const check = (latex: string) => checkAnswer({ kind: "relation", latex: "x<3", points: [{ x: 3 }] }, { kind: "relation", latex });
    for (const latex of ["2x<6", "x-3<0"]) expect(check(latex)).toMatchObject({ reason: "form", note: "not-isolated" });
    expect(check("x<9-6")).toMatchObject({ note: "not-worked-out" });
    for (const latex of ["x<3", "3>x", "x<\\frac{6}{2}"]) expect(check(latex).correct).toBe(true);
    expect(check("2x<8")).toMatchObject({ reason: "value" });
  });

  it("the unit next to the box may be typed too", () => {
    for (const [unit, input] of [["cm", "25cm"], ["cm", "25\\,\\mathrm{cm}"], ["cm²", "25cm^2"], ["%", "25\\%"], ["%", "25%"], ["euro", "25 euro"]]) {
      expect(expr("25", input, { unit }).correct, input).toBe(true);
    }
    expect(expr("25", "25m", { unit: "cm" }).correct).toBe(false);
  });

  it("a comma without the zero, and a letter on the right", () => {
    for (const input of [",5", "{,}5"]) expect(expr("0.5", input).correct).toBe(true);
    expect(expr("-0.5", "-{,}5").correct).toBe(true);
    expect(expr("1500", "1\\,500").correct).toBe(true);
    expect(expr("2x+1", "2x+1=y").correct).toBe(true);
  });

  it("solutions: two in one box, and unreadable input is no attempt", () => {
    const check = (values: string[], ...latex: string[]) => checkAnswer({ kind: "solutions", variable: "x", values }, { kind: "solutions", latex });
    for (const latex of ["3;-5", "x=3\\lor x=-5"]) expect(check(["3", "-5"], latex).correct, latex).toBe(true);
    expect(check(["3"], "3=x").correct).toBe(true);
    expect(check(["3"], "7", "(")).toMatchObject({ reason: "invalid" });
    expect(check([], "(")).toMatchObject({ reason: "invalid" });
  });
});
