import { resolve } from "node:path";
import { loadMasterData } from "../src/lib/master-data/load";
import { calculate } from "../src/lib/calculator/engine";
import type { CalculationResult, CalculatorContext, CalculatorInput } from "../src/lib/calculator/types";

export const master = loadMasterData(resolve(import.meta.dirname, "../data/master-data"));
export const ctx: CalculatorContext = master.ctx;

/** Baseline: Jordanian cert (Irbid Qasaba), new student at Yarmouk (percentage system), nothing else. */
export const base: CalculatorInput = {
  certificate: "JORDANIAN", schoolDistrictId: "DIS-020", studentStatus: "NEW",
  institutionId: "INST-002", average: 80,
  siblingsStudying: false, receivesAidOrSupport: false,
};

export function run(over: Partial<CalculatorInput>, c: CalculatorContext = ctx) { return calculate(c, { ...base, ...over }); }
export function okRun(over: Partial<CalculatorInput>, c: CalculatorContext = ctx): CalculationResult {
  const r = run(over, c);
  if (!r.ok) throw new Error("expected success, got: " + JSON.stringify(r.issues));
  return r;
}
export function codes(over: Partial<CalculatorInput>, c: CalculatorContext = ctx): string[] {
  const r = run(over, c); return r.ok ? [] : r.issues.map((i) => i.code);
}
