import { Rat } from "./decimal";
import { evaluateFormula } from "./expression";
import type {
  AcademicRule, CalculationFailure, CalculationResult, CalculatorContext, CalculatorInput,
  CategoryResult, Campus, District, GradingSystem, Institution, ValidationIssue,
} from "./types";

/**
 * Points-only calculator (spec §1.1): it never evaluates eligibility, never ranks or predicts.
 * All numbers come from the rule tables in `ctx`; nothing is hard-coded except the
 * *structure* of the geographic comparison and the 4.2 -> 4 conversion formula given in the spec.
 */
export function calculate(ctx: CalculatorContext, input: CalculatorInput): CalculationResult | CalculationFailure {
  const issues: ValidationIssue[] = [];
  const fail = (field: ValidationIssue["field"], code: string, messageAr: string) => { issues.push({ field, code, messageAr }); };

  const asOf = input.asOf ?? new Date();
  const catMax = (code: string, fallback: number) => ctx.categories.find((c) => c.code === code && c.isActive)?.maxPoints ?? fallback;

  // ---------- basic enum validation ----------
  if (input.certificate !== "JORDANIAN" && input.certificate !== "NON_JORDANIAN") fail("CERTIFICATE", "CERT_INVALID", "يرجى اختيار نوع شهادة الثانوية العامة.");
  if (input.studentStatus !== "NEW" && input.studentStatus !== "NON_NEW") fail("STUDENT_STATUS", "STATUS_INVALID", "يرجى تحديد ما إذا كنت طالباً مستجداً أم غير مستجد.");
  if (typeof input.siblingsStudying !== "boolean") fail("SIBLINGS", "SIBLINGS_FLAG_INVALID", "يرجى الإجابة عن سؤال الإخوة (نعم / لا).");
  if (typeof input.receivesAidOrSupport !== "boolean") fail("AID", "AID_FLAG_INVALID", "يرجى الإجابة عن سؤال المعونة الوطنية أو الدعم التكميلي (نعم / لا).");

  // ---------- institution & campus ----------
  const institution = ctx.institutions.find((i) => i.id === input.institutionId && i.isActive);
  if (!institution) fail("INSTITUTION", "INSTITUTION_NOT_FOUND", "المؤسسة التعليمية المختارة غير موجودة أو غير مفعلة.");

  let campus: Campus | undefined;
  if (institution) {
    const campuses = ctx.campuses.filter((c) => c.institutionId === institution.id && c.isActive);
    if (campuses.length === 0) fail("SYSTEM_DATA", "NO_CAMPUS", "لا يوجد حرم أو فرع مسجل لهذه المؤسسة. يرجى إبلاغ إدارة الموقع.");
    else if (input.campusId) {
      campus = campuses.find((c) => c.id === input.campusId);
      if (!campus) fail("CAMPUS", "CAMPUS_MISMATCH", "الفرع المختار لا يتبع المؤسسة التعليمية المحددة.");
    } else if (campuses.length === 1) campus = campuses[0];
    else fail("CAMPUS", "CAMPUS_REQUIRED", "يرجى اختيار الفرع أو الحرم الجامعي.");
  }

  // ---------- grading system (campus-level rule wins over institution default) ----------
  let grading: GradingSystem | undefined;
  if (institution && campus) {
    const inDate = (m: { effectiveFrom: string | null; effectiveTo: string | null }) =>
      (!m.effectiveFrom || new Date(m.effectiveFrom) <= asOf) && (!m.effectiveTo || new Date(m.effectiveTo) >= asOf);
    const active = ctx.gradingMappings.filter((m) => m.isActive && m.institutionId === institution.id && inDate(m));
    const mapping = active.find((m) => m.campusId === campus!.id) ?? active.find((m) => !m.campusId && m.isDefault);
    grading = mapping ? ctx.gradingSystems.find((g) => g.id === mapping.gradingSystemId && g.isActive) : undefined;
    if (!grading) fail("SYSTEM_DATA", "NO_GRADING_SYSTEM", "تعذر تحديد نظام العلامات لهذه المؤسسة. يرجى إبلاغ إدارة الموقع.");
  }

  // ---------- specialty (only NON_NEW at a University) ----------
  const group = institution ? ctx.institutionTypeGroups[institution.type] : undefined;
  if (institution && !group) fail("SYSTEM_DATA", "UNMAPPED_INSTITUTION_TYPE", "نوع المؤسسة غير معرّف ضمن قواعد الاحتساب. يرجى إبلاغ إدارة الموقع.");
  if (input.studentStatus === "NON_NEW" && group === "University") {
    if (input.specialtyCategory !== "MEDICINE_OR_DENTISTRY" && input.specialtyCategory !== "OTHER_SPECIALTY")
      fail("SPECIALTY", "SPECIALTY_REQUIRED", "يرجى اختيار نوع التخصص (طب بشري أو طب أسنان / تخصص آخر).");
  }

  // ---------- average ----------
  const avg = parseDecimalInput(input.average);
  if (!avg) fail("AVERAGE", "AVERAGE_INVALID", "يرجى إدخال معدل صحيح ضمن المجال المحدد لنظامك الدراسي.");

  // ---------- academic ----------
  let academic: CategoryResult | undefined;
  let academicRule: AcademicRule | undefined;
  let gradingCode = "";
  if (institution && campus && grading && group && avg) {
    gradingCode = grading.code;
    const r = scoreAcademic(ctx, input, group, grading, avg, issues);
    academic = r?.result; academicRule = r?.rule;
  }

  // ---------- geographic ----------
  let geographic: CategoryResult | undefined;
  let campusDistrict: District | undefined;
  let schoolDistrictId: string | null = null;
  if (campus) {
    campusDistrict = ctx.districts.find((d) => d.id === campus!.districtId && d.isActive);
    if (!campusDistrict || campusDistrict.isHonorary) fail("SYSTEM_DATA", "CAMPUS_DISTRICT_INVALID", "موقع الحرم الجغرافي غير معرّف بصورة صحيحة. يرجى إبلاغ إدارة الموقع.");
  }
  if (input.certificate === "NON_JORDANIAN") {
    const exc = ctx.exceptions.find((e) => e.isActive && e.type === "EducationCertificate" && e.code === "FOREIGN_TAWJIH");
    const hd = exc?.relatedDistrictId ? ctx.districts.find((d) => d.id === exc.relatedDistrictId && d.isHonorary) : undefined;
    if (!hd) fail("SYSTEM_DATA", "HONORARY_DISTRICT_MISSING", "اللواء الاعتباري للشهادات غير الأردنية غير معرّف. يرجى إبلاغ إدارة الموقع.");
    else {
      schoolDistrictId = hd.id;
      geographic = foreignGeographic(ctx, hd, campusDistrict, catMax("GEOGRAPHIC", 100));
    }
  } else if (input.certificate === "JORDANIAN") {
    if (!input.schoolDistrictId) fail("SCHOOL_DISTRICT", "SCHOOL_DISTRICT_REQUIRED", "يرجى اختيار لواء المدرسة الثانوية المثبت على شهادة الثانوية العامة.");
    else {
      const sd = ctx.districts.find((d) => d.id === input.schoolDistrictId && d.isActive && !d.isHonorary);
      if (!sd) fail("SCHOOL_DISTRICT", "SCHOOL_DISTRICT_INVALID", "لواء المدرسة الثانوية المختار غير صالح.");
      else if (campusDistrict && !campusDistrict.isHonorary) {
        schoolDistrictId = sd.id;
        geographic = scoreGeographic(ctx, sd, campusDistrict, catMax("GEOGRAPHIC", 100), issues);
      }
    }
  }

  // ---------- siblings ----------
  let siblings: CategoryResult | undefined;
  {
    const rule = ctx.siblingRules.find((r) => r.isActive);
    if (!rule) fail("SYSTEM_DATA", "NO_SIBLING_RULE", "قاعدة نقاط الإخوة غير معرّفة. يرجى إبلاغ إدارة الموقع.");
    else if (typeof input.siblingsStudying === "boolean") {
      const max = Math.min(rule.maxPoints, catMax("SIBLINGS", rule.maxPoints));
      if (!input.siblingsStudying) {
        siblings = ok("SIBLINGS", Rat.of(0n), max, "لا يوجد إخوة على مقاعد الدراسة: 0 نقطة.", { siblingsCounted: 0 });
      } else {
        const n = input.siblingsCount;
        if (typeof n !== "number" || !Number.isInteger(n) || n < 1)
          fail("SIBLINGS", "SIBLINGS_COUNT_INVALID", "يرجى إدخال عدد الإخوة الذين يدرسون حالياً (عدد صحيح لا يقل عن 1).");
        else {
          const counted = Math.min(n, rule.maxSiblings);
          const pts = Rat.of(BigInt(counted) * BigInt(rule.pointsPerSibling)).min(Rat.of(BigInt(max)));
          siblings = ok("SIBLINGS", pts, max,
            `عدد الإخوة المُدخل ${n}، والمحتسب منهم ${counted} (الحد الأقصى ${rule.maxSiblings}) × ${rule.pointsPerSibling} نقطة = ${pts.toNumber()} نقطة.`,
            { siblingsEntered: n, siblingsCounted: counted, pointsPerSibling: rule.pointsPerSibling });
        }
      }
    }
  }

  // ---------- national aid / complementary support ----------
  let financial: CategoryResult | undefined;
  {
    const rules = ctx.financialRules.filter((r) => r.isActive);
    if (rules.length === 0) fail("SYSTEM_DATA", "NO_FINANCIAL_RULE", "قاعدة المعونة الوطنية غير معرّفة. يرجى إبلاغ إدارة الموقع.");
    else if (typeof input.receivesAidOrSupport === "boolean") {
      const max = Math.min(Math.max(...rules.map((r) => r.maxCategoryPoints)), catMax("FINANCIAL_SUPPORT", 400));
      // The two support types are alternatives (never summed): take the best single rule, capped at the category max.
      const best = Math.max(...rules.map((r) => r.points));
      const pts = input.receivesAidOrSupport ? Math.min(best, max) : 0;
      financial = ok("FINANCIAL_SUPPORT", Rat.of(BigInt(pts)), max,
        input.receivesAidOrSupport ? `الاستفادة من المعونة الوطنية أو الدعم التكميلي: ${pts} نقطة (تُحتسب مرة واحدة فقط ولا تُجمع الفئتان).` : "لا توجد استفادة من المعونة الوطنية أو الدعم التكميلي: 0 نقطة.",
        { beneficiary: input.receivesAidOrSupport });
    }
  }

  // ---------- humanitarian (additional, separate from the 1000) ----------
  let humanitarian: CategoryResult | undefined;
  {
    const ids = [...new Set(input.humanitarianCaseIds ?? [])];
    const max = catMax("HUMANITARIAN", 100);
    const unknown = ids.filter((id) => !ctx.humanitarianCases.some((c) => c.id === id && c.isActive));
    if (unknown.length) fail("HUMANITARIAN", "HUMANITARIAN_CASE_INVALID", "الحالة الإنسانية المختارة غير صالحة.");
    else if (ids.length > 0 && input.humanitarianAcknowledged !== true)
      fail("HUMANITARIAN", "HUMANITARIAN_ACK_REQUIRED", "يرجى الإقرار بأن إضافة النقاط الإنسانية تقديرية ولا تعني اعتماد الحالة رسمياً.");
    else {
      if (ids.length === 0) humanitarian = ok("HUMANITARIAN", Rat.of(0n), max, "لم تُحدد حالة إنسانية: 0 نقطة إضافية.", { selectedCases: 0 });
      else {
        const c = ctx.humanitarianCases.find((x) => x.id === ids[0])!;
        const pts = Rat.of(BigInt(c.additionalPoints)).min(Rat.of(BigInt(max)));
        humanitarian = ok("HUMANITARIAN", pts, max,
          `حالة إنسانية واحدة فقط تُحتسب (${c.nameAr}): ${pts.toNumber()} نقطة إضافية خارج المجموع الأساسي. الإضافة تقديرية وتخضع لاعتماد اللجنة المختصة.`,
          { selectedCases: ids.length, countedCase: c.id });
      }
    }
  }

  if (issues.length > 0 || !academic || !geographic || !siblings || !financial || !humanitarian || !campus || !institution || !academicRule || !campusDistrict) {
    return { ok: false, issues: issues.length ? issues : [{ field: "SYSTEM_DATA", code: "INCOMPLETE", messageAr: "تعذر احتساب النقاط حالياً. يرجى مراجعة البيانات والمحاولة مجدداً." }] };
  }

  // ---------- totals (exact; rounded only for output) ----------
  const resolvedCats = [academic, siblings, financial, geographic].filter((c) => c.status === "OK");
  const partial = resolvedCats.reduce((s, c) => s.add(Rat.fromExact(c.exactPoints!)), Rat.of(0n));
  const complete = geographic.status === "OK";
  const human = Rat.fromExact(humanitarian.exactPoints!);
  const pending = [academic, siblings, financial, geographic, humanitarian]
    .filter((c) => c.status === "PENDING").map((c) => ({ category: c.category, reasonAr: c.explanationAr }));

  return {
    ok: true, isComplete: complete,
    academic, siblings, financialSupport: financial, geographic, humanitarian,
    basicTotal: complete ? partial.toNumber() : null,
    partialBasicTotal: partial.toNumber(),
    humanitarianAdditional: human.toNumber(),
    finalTotal: complete ? partial.add(human).toNumber() : null,
    pending,
    partialNoticeAr: complete ? null
      : "تنبيه: هذا مجموع جزئي وليس مجموعاً نهائياً مكتملاً؛ النقاط الجغرافية غير محتسبة للشهادات الثانوية غير الأردنية لعدم اعتماد قاعدة لها بعد. لا تعتمد على هذا الرقم كنتيجة نهائية.",
    resolved: {
      institutionId: institution.id, campusId: campus.id, campusDistrictId: campusDistrict.id,
      gradingSystemCode: gradingCode, academicRuleId: academicRule.id, academicRuleCode: academicRule.code, schoolDistrictId,
    },
  };
}

// ------------------------------------------------------------------ helpers

function ok(category: CategoryResult["category"], pts: Rat, max: number, explanationAr: string, details: CategoryResult["details"]): CategoryResult {
  return { category, status: "OK", points: pts.toNumber(), exactPoints: pts.toString(), maxPoints: max, explanationAr, details };
}

/** Accepts numbers or strings (incl. Arabic-Indic digits and ٫ or , as decimal mark). Rejects NaN, exponents, signs, >6 decimals. */
export function parseDecimalInput(v: number | string | undefined | null): Rat | null {
  if (v === undefined || v === null) return null;
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v < 0) return null;
    try { return Rat.fromNumber(v); } catch { return null; }
  }
  let s = String(v).trim()
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace("٫", ".");
  if ((s.match(/,/g) ?? []).length === 1 && !s.includes(".")) s = s.replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,6})?$/.test(s)) return null;
  return Rat.parse(s);
}

const n2 = (r: Rat) => r.toFixed(2);
const trimNum = (r: Rat) => r.toFixed(4).replace(/\.?0+$/, "");

function scoreAcademic(
  ctx: CalculatorContext, input: CalculatorInput, group: "University" | "College",
  grading: GradingSystem, avg: Rat, issues: ValidationIssue[],
): { result: CategoryResult; rule: AcademicRule } | undefined {
  const bad = (code: string, msg: string) => { issues.push({ field: "AVERAGE", code, messageAr: msg }); return undefined; };
  const sysErr = (code: string, msg: string) => { issues.push({ field: "SYSTEM_DATA", code, messageAr: msg }); return undefined; };
  const rules = ctx.academicRules.filter((r) => r.isActive);

  let value = avg;                 // value fed to the formula
  let rule: AcademicRule | undefined;
  let sourceAr: string;
  let conversionAr = "";

  if (input.studentStatus === "NEW") {
    const m = rules.filter((r) => r.studentStatus === "Freshman" && r.institutionType === group);
    if (m.length !== 1) return sysErr("ACADEMIC_RULE_AMBIGUOUS", "تعذر تحديد معادلة النقاط الأكاديمية لهذه الحالة. يرجى إبلاغ إدارة الموقع.");
    rule = m[0]!;
    sourceAr = "معدل الثانوية العامة (نسبة مئوية)";
    if (avg.gt(Rat.of(100n))) return bad("AVERAGE_OUT_OF_SCALE", "معدل الثانوية العامة لا يمكن أن يتجاوز 100.");
  } else {
    let ruleScale: "Percentage" | "GPA_4";
    const max = Rat.parse(grading.max);
    if (grading.code === "PERCENTAGE_100") ruleScale = "Percentage";
    else if (grading.code === "GPA_4") ruleScale = "GPA_4";
    else if (grading.code === "GPA_4_2") ruleScale = "GPA_4";
    else return sysErr("UNSUPPORTED_GRADING_SYSTEM", "نظام العلامات لهذه المؤسسة غير مدعوم في قواعد الاحتساب. يرجى إبلاغ إدارة الموقع.");
    if (avg.gt(max)) return bad("AVERAGE_OUT_OF_SCALE", `المعدل المُدخل يتجاوز الحد الأعلى لنظامك الدراسي (${grading.max}).`);
    const m = rules.filter((r) => r.studentStatus === "NonFreshman" && (r.institutionType === group || r.institutionType === "UniversityAndCollege") && r.gradingSystemCode === ruleScale);
    if (m.length !== 1) return sysErr("ACADEMIC_RULE_AMBIGUOUS", "تعذر تحديد معادلة النقاط الأكاديمية لهذه الحالة. يرجى إبلاغ إدارة الموقع.");
    rule = m[0]!;
    if (grading.code === "GPA_4_2") {
      value = avg.div(Rat.parse("4.2")).mul(Rat.of(4n));    // spec §7: (GPA / 4.2) x 4 — exact, no early rounding
      conversionAr = `تحويل نظام 4.2 إلى نظام 4: (${n2(avg)} ÷ 4.2) × 4 = ${value.toFixed(4)}. `;
    }
    const isUni = group === "University";
    sourceAr = !isUni ? "المعدل التراكمي"
      : input.specialtyCategory === "MEDICINE_OR_DENTISTRY" ? "المعدل السنوي (طب بشري / طب أسنان)" : "المعدل التراكمي";
  }

  const lo = Rat.parse(rule.minAverage), hi = Rat.parse(rule.maxAverage);
  if (value.lt(lo) || value.gt(hi)) {
    const shown = conversionAr ? `بعد التحويل ${value.toFixed(4)}` : n2(avg);
    return bad("AVERAGE_OUT_OF_RANGE", `المعدل (${shown}) خارج مجال معادلة الاحتساب المعتمدة (من ${rule.minAverage} إلى ${rule.maxAverage}). يرجى إدخال معدل صحيح ضمن المجال المحدد لنظامك الدراسي.`);
  }

  let pts: Rat;
  try { pts = evaluateFormula(rule.formula, { Average: value }); }
  catch { return sysErr("FORMULA_INVALID", "معادلة النقاط الأكاديمية غير صالحة. يرجى إبلاغ إدارة الموقع."); }
  const maxPts = Rat.parse(rule.maxPoints), minPts = Rat.parse(rule.minPoints);
  if (pts.gt(maxPts)) pts = maxPts;
  if (pts.lt(minPts)) return sysErr("FORMULA_BELOW_MIN", "نتيجة المعادلة أقل من الحد الأدنى المعتمد. يرجى إبلاغ إدارة الموقع.");

  const substituted = rule.formula.replace(/\bAverage\b/g, trimNum(value)).replace(/\*/g, "×");
  const explanationAr = `${sourceAr}: ${n2(avg)}. ${conversionAr}المعادلة المعتمدة (${rule.code}): ${rule.formula.replace(/\*/g, "×")} ⟹ ${substituted} = ${pts.toFixed(2)} نقطة من ${rule.maxPoints}.`;
  return {
    rule,
    result: {
      category: "ACADEMIC", status: "OK", points: pts.toNumber(), exactPoints: pts.toString(), maxPoints: Number(rule.maxPoints), explanationAr,
      details: { ruleId: rule.id, ruleCode: rule.code, formula: rule.formula, enteredAverage: n2(avg), formulaInput: value.toFixed(4), gradingSystem: grading.code, converted: conversionAr !== "" },
    },
  };
}

function scoreGeographic(ctx: CalculatorContext, school: District, campus: District, max: number, issues: ValidationIssue[]): CategoryResult | undefined {
  const rule = (code: string) => ctx.geographicRules.find((r) => r.isActive && r.code === code);
  const sg = ctx.governorates.find((g) => g.id === school.governorateId);
  const cg = ctx.governorates.find((g) => g.id === campus.governorateId);
  if (!sg || !cg) { issues.push({ field: "SYSTEM_DATA", code: "GEO_CHAIN_BROKEN", messageAr: "تعذر تحديد المحافظة أو الإقليم للواء. يرجى إبلاغ إدارة الموقع." }); return undefined; }
  let code: string, label: string;
  if (school.id === campus.id) { code = "SAME_DISTRICT"; label = "نفس اللواء"; }
  else if (sg.id === cg.id) { code = "SAME_GOVERNORATE"; label = "لواء آخر في نفس المحافظة"; }
  else if (sg.regionId === cg.regionId) { code = "SAME_REGION"; label = "محافظة أخرى في نفس الإقليم"; }
  else { code = "DIFFERENT_REGION"; label = "إقليم آخر"; }
  const r = rule(code);
  if (!r) { issues.push({ field: "SYSTEM_DATA", code: "GEO_RULE_MISSING", messageAr: "قاعدة النقاط الجغرافية غير معرّفة. يرجى إبلاغ إدارة الموقع." }); return undefined; }
  const pts = Rat.of(BigInt(r.points)).min(Rat.of(BigInt(max)));
  const reg = (id: string) => ctx.regions.find((x) => x.id === id)?.nameAr ?? id;
  return ok("GEOGRAPHIC", pts, max,
    `لواء المدرسة الثانوية: ${school.nameAr} (${sg.nameAr} / إقليم ${reg(sg.regionId)}) مقابل لواء المؤسسة: ${campus.nameAr} (${cg.nameAr} / إقليم ${reg(cg.regionId)}) ⟹ ${label} = ${pts.toNumber()} نقطة.`,
    { rule: r.id, comparison: code, schoolDistrict: school.id, campusDistrict: campus.id });
}

function foreignGeographic(ctx: CalculatorContext, honorary: District, campus: District | undefined, max: number): CategoryResult {
  if (ctx.honoraryDistrictPoints === null) {
    return {
      category: "GEOGRAPHIC", status: "PENDING", points: null, exactPoints: null, maxPoints: max,
      explanationAr: "لم تُعتمد بعد قاعدة احتساب النقاط الجغرافية للشهادات الثانوية غير الأردنية، لذلك لا تُعرض نتيجة جغرافية ولا مجموع نهائي. سيُحدَّث الاحتساب عند اعتماد القاعدة من اللجنة.",
      details: { honoraryDistrict: honorary.id, campusDistrict: campus?.id ?? null, ruleApproved: false },
    };
  }
  const pts = Rat.of(BigInt(ctx.honoraryDistrictPoints)).min(Rat.of(BigInt(max)));
  return ok("GEOGRAPHIC", pts, max, `شهادة ثانوية غير أردنية: تُطبّق القاعدة المعتمدة للّواء الاعتباري = ${pts.toNumber()} نقطة.`,
    { honoraryDistrict: honorary.id, ruleApproved: true });
}
