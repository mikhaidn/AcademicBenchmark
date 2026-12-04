import { describe, expect, it } from "vitest";
import { evaluate, namesIn } from "../src/expr.ts";

describe("evaluate", () => {
  it("respects precedence and associativity", () => {
    expect(evaluate("2 + 3 * 4", {})).toBe(14);
    expect(evaluate("2 ^ 3 ^ 2", {})).toBe(512);
    expect(evaluate("-2 ^ 2", {})).toBe(-4);
    expect(evaluate("(a + b) * c", { a: 1, b: 2, c: 3 })).toBe(9);
  });
  it("supports comparisons, logic and whitelisted functions", () => {
    expect(evaluate("a < b && b != 0", { a: 1, b: 2 })).toBe(1);
    expect(evaluate("gcd(12, 18) == 6", {})).toBe(1);
    expect(evaluate("max(1, abs(-5), 3)", {})).toBe(5);
  });
  it("rejects unknown names, functions and junk", () => {
    expect(() => evaluate("x + 1", {})).toThrow(/Unknown name/);
    expect(() => evaluate("eval(1)", {})).toThrow(/Unknown function/);
    expect(() => evaluate("process.exit", {})).toThrow();
    expect(() => evaluate("1 +", {})).toThrow();
    // inherited Object properties are not names or functions
    expect(() => evaluate("constructor(1)", {})).toThrow(/Unknown function/);
    expect(() => evaluate("toString + 1", {})).toThrow(/Unknown name/);
  });
  it("lists names but not functions", () => {
    expect(namesIn("gcd(a, b) + c")).toEqual(["a", "b", "c"]);
  });
});
