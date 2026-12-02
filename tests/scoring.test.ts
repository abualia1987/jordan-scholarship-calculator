import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { okRun, run, codes, ctx } from "./helpers";

describe("siblings", () => {
  test("no siblings -> 0", () => assert.equal(okRun({ siblingsStudying: false }).siblings.points, 0));
  test("count ignored when answer is No", () => assert.equal(okRun({ siblingsStudying: false, siblingsCount: 5 }).siblings.points, 0));
  test("1 -> 100, 2 -> 200", () => {
    assert.equal(okRun({ siblingsStudying: true, siblingsCount: 1 }).siblings.points, 100);
    assert.equal(okRun({ siblingsStudying: true, siblingsCount: 2 }).siblings.points, 200);
  });
  test("3 and 10 are capped at 200", () => {
    assert.equal(okRun({ siblingsStudying: true, siblingsCount: 3 }).siblings.points, 200);
    assert.equal(okRun({ siblingsStudying: true, siblingsCount: 10 }).siblings.points, 200);
  });
  test("Yes requires a valid positive integer", () => {
    for (const n of [undefined, null, 0, -1, 1.5, NaN]) assert.ok(codes({ siblingsStudying: true, siblingsCount: n as never }).includes("SIBLINGS_COUNT_INVALID"), String(n));
  });
});

describe("national aid / complementary support", () => {
  test("no -> 0, yes -> 400 (never 800)", () => {
    assert.equal(okRun({ receivesAidOrSupport: false }).financialSupport.points, 0);
    assert.equal(okRun({ receivesAidOrSupport: true }).financialSupport.points, 400);
  });
  test("non-boolean rejected", () => assert.ok(codes({ receivesAidOrSupport: "yes" as never }).includes("AID_FLAG_INVALID")));
});

describe("humanitarian (additional, separate)", () => {
  test("none -> 0", () => assert.equal(okRun({}).humanitarianAdditional, 0));
  test("each of the 4 cases -> 100, requires acknowledgement", () => {
    for (const id of ["HUM-001", "HUM-002", "HUM-003", "HUM-004"]) {
      assert.equal(okRun({ humanitarianCaseIds: [id], humanitarianAcknowledged: true }).humanitarianAdditional, 100);
      assert.ok(codes({ humanitarianCaseIds: [id] }).includes("HUMANITARIAN_ACK_REQUIRED"));
    }
  });
  test("multiple selected cases still 100 (never exceeds 100)", () => {
    const r = okRun({ humanitarianCaseIds: ["HUM-001", "HUM-002", "HUM-004"], humanitarianAcknowledged: true });
    assert.equal(r.humanitarianAdditional, 100); assert.equal(r.humanitarian.details.selectedCases, 3);
  });
  test("unknown case rejected", () => assert.ok(codes({ humanitarianCaseIds: ["HUM-999"], humanitarianAcknowledged: true }).includes("HUMANITARIAN_CASE_INVALID")));
  test("kept separate from basic total", () => {
    const r = okRun({ humanitarianCaseIds: ["HUM-001"], humanitarianAcknowledged: true });
    assert.equal(r.finalTotal! - r.basicTotal!, 100);
  });
});

describe("geographic comparison (school district vs campus district)", () => {
  // Yarmouk campus = DIS-020 (Irbid Qasaba)
  test("same district -> 25", () => assert.equal(okRun({ schoolDistrictId: "DIS-020" }).geographic.points, 25));
  test("other district, same governorate -> 50", () => assert.equal(okRun({ schoolDistrictId: "DIS-021" }).geographic.points, 50));
  test("other governorate, same region -> 75", () => assert.equal(okRun({ schoolDistrictId: "DIS-030" }).geographic.points, 75));
  test("other region -> 100", () => {
    assert.equal(okRun({ schoolDistrictId: "DIS-001" }).geographic.points, 100);
    assert.equal(okRun({ schoolDistrictId: "DIS-055" }).geographic.points, 100);
  });
  test("campus (not institution HQ) decides: UJ Aqaba branch vs UJ main", () => {
    // school in Aqaba Qasaba (DIS-055): same district at the Aqaba branch, other region at the main campus
    assert.equal(okRun({ institutionId: "INST-001", campusId: "CAMP-003", schoolDistrictId: "DIS-055" }).geographic.points, 25);
    assert.equal(okRun({ institutionId: "INST-001", campusId: "CAMP-001", schoolDistrictId: "DIS-055" }).geographic.points, 100);
  });
  test("school district required for Jordanian certificate; honorary/unknown rejected", () => {
    assert.ok(codes({ schoolDistrictId: null }).includes("SCHOOL_DISTRICT_REQUIRED"));
    assert.ok(codes({ schoolDistrictId: "DIS-057" }).includes("SCHOOL_DISTRICT_INVALID"));
    assert.ok(codes({ schoolDistrictId: "DIS-999" }).includes("SCHOOL_DISTRICT_INVALID"));
  });
});

describe("foreign certificate: honorary district (spec §24.1 unresolved) -> PENDING, never guessed", () => {
  test("no geographic score, no total, explicit pending reason", () => {
    const r = okRun({ certificate: "NON_JORDANIAN", schoolDistrictId: null, receivesAidOrSupport: true });
    assert.equal(r.isComplete, false); assert.equal(r.geographic.status, "PENDING"); assert.equal(r.geographic.points, null);
    assert.equal(r.basicTotal, null); assert.equal(r.finalTotal, null);
    assert.equal(r.partialBasicTotal, 156 + 400);
    assert.equal(r.pending[0]!.category, "GEOGRAPHIC"); assert.equal(r.resolved.schoolDistrictId, "DIS-057");
  });
  test("a student-supplied district is ignored for foreign certificates (assigned automatically)", () =>
    assert.equal(okRun({ certificate: "NON_JORDANIAN", schoolDistrictId: "DIS-001" }).resolved.schoolDistrictId, "DIS-057"));
  test("once the committee approves a value it flows from configuration (synthetic context, NOT real data)", () => {
    const c = structuredClone(ctx); c.honoraryDistrictPoints = 60;
    const r = okRun({ certificate: "NON_JORDANIAN" }, c); assert.equal(r.geographic.points, 60); assert.equal(r.isComplete, true);
  });
});

describe("institution / campus resolution", () => {
  test("campus required only when the institution has >1 active campus", () => {
    assert.ok(codes({ institutionId: "INST-001" }).includes("CAMPUS_REQUIRED"));
    assert.ok(codes({ institutionId: "INST-010" }).includes("CAMPUS_REQUIRED"));
    assert.equal(okRun({ institutionId: "INST-002" }).resolved.campusId, "CAMP-004");
  });
  test("campus must belong to institution", () => assert.ok(codes({ institutionId: "INST-002", campusId: "CAMP-001" }).includes("CAMPUS_MISMATCH")));
  test("GJU architecture faculty belongs to GJU (INST-010), percentage system; not to UJ", () => {
    const camp = ctx.campuses.find((c) => c.id === "CAMP-002")!; assert.equal(camp.institutionId, "INST-010");
    const r = okRun({ institutionId: "INST-010", campusId: "CAMP-002", studentStatus: "NON_NEW", specialtyCategory: "OTHER_SPECIALTY", average: 84 });
    assert.equal(r.academic.details.gradingSystem, "PERCENTAGE_100"); assert.equal(r.academic.points, 199.2);
    assert.ok(codes({ institutionId: "INST-001", campusId: "CAMP-002" }).includes("CAMPUS_MISMATCH"));
  });
  test("inactive / unknown institution rejected", () => {
    assert.ok(codes({ institutionId: "INST-999" }).includes("INSTITUTION_NOT_FOUND"));
    const c = structuredClone(ctx); c.institutions.find((i) => i.id === "INST-002")!.isActive = false;
    assert.ok(codes({ institutionId: "INST-002" }, c).includes("INSTITUTION_NOT_FOUND"));
  });
  test("campus-level grading mapping overrides the institution default", () => {
    const c = structuredClone(ctx);
    c.gradingMappings.push({ id: "MAP-X", institutionId: "INST-002", campusId: "CAMP-004", gradingSystemId: "GS-001", isDefault: false, effectiveFrom: null, effectiveTo: null, isActive: true });
    assert.equal(okRun({ studentStatus: "NON_NEW", specialtyCategory: "OTHER_SPECIALTY", average: 3 }, c).academic.details.gradingSystem, "GPA_4");
  });
  test("missing grading mapping is reported, never guessed", () => {
    const c = structuredClone(ctx); c.gradingMappings = c.gradingMappings.filter((m) => m.institutionId !== "INST-002");
    assert.ok(codes({}, c).includes("NO_GRADING_SYSTEM"));
  });
  test("every active institution has exactly the system the spec lists", () => {
    const expected: Record<string, string> = { "INST-001": "GPA_4", "INST-002": "PERCENTAGE_100", "INST-003": "PERCENTAGE_100", "INST-004": "GPA_4_2", "INST-005": "GPA_4", "INST-006": "GPA_4", "INST-007": "GPA_4", "INST-008": "PERCENTAGE_100", "INST-009": "PERCENTAGE_100", "INST-010": "PERCENTAGE_100", "INST-028": "GPA_4", "INST-029": "PERCENTAGE_100", "INST-030": "PERCENTAGE_100", "INST-031": "GPA_4" };
    for (let i = 11; i <= 27; i++) expected[`INST-0${i}`] = "GPA_4";
    for (const inst of ctx.institutions) {
      const r = okRun({ institutionId: inst.id, campusId: ctx.campuses.find((c) => c.institutionId === inst.id && c.isMainCampus)!.id, studentStatus: "NON_NEW", specialtyCategory: "OTHER_SPECIALTY", average: inst.id === "INST-004" ? 3.5 : expected[inst.id] === "PERCENTAGE_100" ? 80 : 3 });
      assert.equal(r.academic.details.gradingSystem, expected[inst.id], inst.id);
    }
  });
});

describe("totals", () => {
  test("maximum: 300 + 200 + 400 + 100 = 1000; +100 humanitarian = 1100", () => {
    const r = okRun({ average: 100, schoolDistrictId: "DIS-055", siblingsStudying: true, siblingsCount: 9, receivesAidOrSupport: true, humanitarianCaseIds: ["HUM-002"], humanitarianAcknowledged: true });
    assert.deepEqual([r.academic.points, r.siblings.points, r.financialSupport.points, r.geographic.points], [300, 200, 400, 100]);
    assert.equal(r.basicTotal, 1000); assert.equal(r.humanitarianAdditional, 100); assert.equal(r.finalTotal, 1100);
  });
  test("minimum realistic: 48 + 0 + 0 + 25", () => assert.equal(okRun({ average: 65, schoolDistrictId: "DIS-020" }).basicTotal, 73));
  test("total is summed exactly, rounded only once (UJ non-new via 4.2 style fractions)", () => {
    const r = okRun({ institutionId: "INST-004", studentStatus: "NON_NEW", specialtyCategory: "OTHER_SPECIALTY", average: 3.4, schoolDistrictId: "DIS-020" });
    // 3.4/4.2*4 = 68/21 ; 48 + 126*(68/21 - 2) = 48 + 126*26/21 = 204 ; JUST campus DIS-021 vs DIS-020 -> 50
    assert.equal(r.academic.points, 204); assert.equal(r.basicTotal, 254);
  });
  test("invalid input never produces a total", () => {
    const r = run({ average: 10 }); assert.equal(r.ok, false);
  });
  test("calculator never inspects eligibility data", () => assert.equal(Object.keys(ctx).some((k) => /eligib/i.test(k)), false));
});
