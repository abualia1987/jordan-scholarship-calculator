import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { okRun, codes, ctx } from "./helpers";
import { Rat } from "../src/lib/calculator/decimal";
import { evaluateFormula } from "../src/lib/calculator/expression";

describe("exact decimal + safe evaluator", () => {
  test("no floating point drift", () => {
    assert.equal(evaluateFormula("48 + 5.04 * (Average - 50)", { Average: Rat.of(60n) }).toFixed(2), "98.40");
    assert.equal(evaluateFormula("48 + 6.3 * (Average - 60)", { Average: Rat.parse("68") }).toFixed(2), "98.40");
    assert.equal(Rat.fromNumber(2.4).toString(), "12/5");
  });
  test("rejects code injection / unknown vars", () => {
    assert.throws(() => evaluateFormula("process.exit(1)", {}));
    assert.throws(() => evaluateFormula("Average + Foo", { Average: Rat.of(1n) }), ReferenceError);
    assert.throws(() => evaluateFormula("1 +", {}));
    assert.throws(() => evaluateFormula("(1", {}));
  });
  test("rounding is half away from zero, only at output", () => {
    assert.equal(Rat.of(1n, 8n).toFixed(2), "0.13");
    assert.equal(Rat.of(10n, 3n).toFixed(4), "3.3333");
  });
});

// Reference tables from DEVELOPMENT SPECIFICATION §5 / master instruction §16
const UNI_NEW: [number, number][] = [[65, 48], [70, 84], [75, 120], [80, 156], [85, 192], [90, 228], [95, 264], [100, 300]];
const COL_NEW: [number, number][] = [[50, 48], [60, 98.4], [70, 148.8], [80, 199.2], [90, 249.6], [100, 300]];
const PCT: [number, number][] = [[60, 48], [68, 98.4], [76, 148.8], [84, 199.2], [92, 249.6], [100, 300]];
const GPA4: [number, number][] = [[2, 48], [2.4, 98.4], [2.8, 148.8], [3.2, 199.2], [3.6, 249.6], [4, 300]];

describe("academic: University freshmen (ACD-001) — Yarmouk", () => {
  for (const [avg, pts] of UNI_NEW) test(`${avg} -> ${pts}`, () => {
    const r = okRun({ institutionId: "INST-002", studentStatus: "NEW", average: avg });
    assert.equal(r.academic.points, pts); assert.equal(r.resolved.academicRuleId, "ACD-001");
  });
  test("below 65 rejected, above 100 rejected", () => {
    assert.ok(codes({ average: 64.99 }).includes("AVERAGE_OUT_OF_RANGE"));
    assert.ok(codes({ average: 100.01 }).includes("AVERAGE_OUT_OF_SCALE"));
  });
});

describe("academic: College freshmen (ACD-002) — Irbid University College (GPA-4 institution, Tawjihi still %)", () => {
  for (const [avg, pts] of COL_NEW) test(`${avg} -> ${pts}`, () => {
    const r = okRun({ institutionId: "INST-011", studentStatus: "NEW", average: avg });
    assert.equal(r.academic.points, pts); assert.equal(r.resolved.academicRuleId, "ACD-002");
  });
  test("below 50 rejected", () => assert.ok(codes({ institutionId: "INST-011", average: 49.9 }).includes("AVERAGE_OUT_OF_RANGE")));
  test("technical college & academy use the college freshman rule (assumption A-01)", () => {
    for (const id of ["INST-028", "INST-029", "INST-030", "INST-031"]) assert.equal(okRun({ institutionId: id, average: 70 }).resolved.academicRuleId, "ACD-002");
  });
});

describe("academic: non-freshman percentage (ACD-003) — Yarmouk / Mutah / GJU", () => {
  for (const [avg, pts] of PCT) test(`${avg} -> ${pts}`, () => {
    const r = okRun({ institutionId: "INST-002", studentStatus: "NON_NEW", specialtyCategory: "OTHER_SPECIALTY", average: avg });
    assert.equal(r.academic.points, pts); assert.equal(r.resolved.academicRuleId, "ACD-003");
  });
  test("range", () => {
    assert.ok(codes({ studentStatus: "NON_NEW", specialtyCategory: "OTHER_SPECIALTY", average: 59.9 }).includes("AVERAGE_OUT_OF_RANGE"));
    assert.ok(codes({ studentStatus: "NON_NEW", specialtyCategory: "OTHER_SPECIALTY", average: 100.5 }).includes("AVERAGE_OUT_OF_SCALE"));
  });
  test("college percentage institution (Tafila technical college) also uses ACD-003, no specialty needed", () => {
    const r = okRun({ institutionId: "INST-029", studentStatus: "NON_NEW", average: 76 });
    assert.equal(r.academic.points, 148.8); assert.equal(r.resolved.academicRuleId, "ACD-003");
  });
});

describe("academic: non-freshman GPA 4 (ACD-004) — Jordan University / college", () => {
  for (const [avg, pts] of GPA4) test(`${avg} -> ${pts}`, () => {
    const r = okRun({ institutionId: "INST-001", campusId: "CAMP-001", studentStatus: "NON_NEW", specialtyCategory: "OTHER_SPECIALTY", average: avg });
    assert.equal(r.academic.points, pts); assert.equal(r.resolved.academicRuleId, "ACD-004");
  });
  test("college GPA-4 institution supports ACD-004 (spec §5.5: not university-only)", () => {
    assert.equal(okRun({ institutionId: "INST-012", studentStatus: "NON_NEW", average: 3.2 }).academic.points, 199.2);
  });
  test("range: <2 and >4 rejected", () => {
    const o = { institutionId: "INST-005", studentStatus: "NON_NEW" as const, specialtyCategory: "OTHER_SPECIALTY" as const };
    assert.ok(codes({ ...o, average: 1.99 }).includes("AVERAGE_OUT_OF_RANGE"));
    assert.ok(codes({ ...o, average: 4.01 }).includes("AVERAGE_OUT_OF_SCALE"));
  });
});

describe("academic: 4.2 system (JUST) converts to 4 exactly, then ACD-004", () => {
  const o = { institutionId: "INST-004", studentStatus: "NON_NEW" as const, specialtyCategory: "OTHER_SPECIALTY" as const };
  test("4.2 -> 4 -> 300", () => { const r = okRun({ ...o, average: 4.2 }); assert.equal(r.academic.points, 300); assert.equal(r.academic.details.converted, true); });
  test("2.1 -> 2.0 -> 48", () => assert.equal(okRun({ ...o, average: 2.1 }).academic.points, 48));
  test("3.15 -> 3.0 -> 174", () => assert.equal(okRun({ ...o, average: 3.15 }).academic.points, 174));
  test("3.5 -> 10/3 exactly: 48 + 126*(10/3 - 2) = 216", () => { const r = okRun({ ...o, average: 3.5 }); assert.equal(r.academic.points, 216); assert.equal(r.academic.exactPoints, "216"); });
  test("no early rounding: 3.3 -> 3.142857.. -> 193.14", () => {
    const r = okRun({ ...o, average: 3.3 });
    // 48 + 126 * (3.3/4.2*4 - 2) = 48 + 126*(22/7 - 2) = 48 + 126*8/7 = 192
    assert.equal(r.academic.points, 192);
  });
  test("above 4.2 rejected; below 2.1 (converted <2) rejected", () => {
    assert.ok(codes({ ...o, average: 4.21 }).includes("AVERAGE_OUT_OF_SCALE"));
    assert.ok(codes({ ...o, average: 2.09 }).includes("AVERAGE_OUT_OF_RANGE"));
  });
  test("freshman at JUST uses Tawjihi % (ACD-001), not GPA", () => assert.equal(okRun({ institutionId: "INST-004", average: 90 }).academic.points, 228));
});

describe("academic input handling", () => {
  test("Arabic-Indic digits and decimal mark", () => assert.equal(okRun({ average: "٨٠" }).academic.points, 156));
  test("rejects junk", () => { for (const v of ["abc", "", "1e2", "-5", "80.1234567", NaN, Infinity]) assert.ok(codes({ average: v as never }).includes("AVERAGE_INVALID"), String(v)); });
  test("medicine/dentistry flag required for non-new university, ignored for colleges", () => {
    assert.ok(codes({ studentStatus: "NON_NEW", average: 80 }).includes("SPECIALTY_REQUIRED"));
    assert.equal(okRun({ institutionId: "INST-011", studentStatus: "NON_NEW", average: 3 }).ok, true);
    assert.equal(okRun({ studentStatus: "NON_NEW", specialtyCategory: "MEDICINE_OR_DENTISTRY", average: 80 }).academic.details.gradingSystem, "PERCENTAGE_100");
  });
  test("formula is read from the rule table (admin-editable), not hard-coded", () => {
    const c = structuredClone(ctx); c.academicRules.find((r) => r.id === "ACD-001")!.formula = "10 + Average";
    assert.equal(okRun({ average: 80 }, c).academic.points, 90);
  });
});
