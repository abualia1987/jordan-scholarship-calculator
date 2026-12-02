import type { Table } from "./load";
import type { CalculatorContext } from "../calculator/types";

export type Severity = "ERROR" | "WARNING" | "INFO";
export interface DataIssue { id: string; severity: Severity; file: string; message: string }

/** Cross-file integrity checks (spec §2 and §18). Reports problems; never "fixes" data. */
export function validateMasterData(ctx: CalculatorContext, tables: Record<string, Table>): DataIssue[] {
  const out: DataIssue[] = [];
  const add = (severity: Severity, file: string, message: string) => out.push({ id: `V-${String(out.length + 1).padStart(3, "0")}`, severity, file, message });

  // unique primary keys
  const dup = (name: string, ids: string[]) => { const seen = new Set<string>(); for (const i of ids) { if (seen.has(i)) add("ERROR", name, `معرف مكرر: ${i}`); seen.add(i); } };
  dup("Regions", ctx.regions.map((x) => x.id)); dup("Governorates", ctx.governorates.map((x) => x.id)); dup("Districts", ctx.districts.map((x) => x.id));
  dup("Institutions", ctx.institutions.map((x) => x.id)); dup("Campuses", ctx.campuses.map((x) => x.id)); dup("GradingSystems", ctx.gradingSystems.map((x) => x.id));
  dup("InstitutionGradingSystems", ctx.gradingMappings.map((x) => x.id));

  const regionIds = new Set(ctx.regions.map((r) => r.id));
  const govs = new Map(ctx.governorates.map((g) => [g.id, g]));
  const dists = new Map(ctx.districts.map((d) => [d.id, d]));
  const insts = new Map(ctx.institutions.map((i) => [i.id, i]));
  const gsIds = new Set(ctx.gradingSystems.map((g) => g.id));

  for (const g of ctx.governorates) if (!regionIds.has(g.regionId)) add("ERROR", "Governorates", `${g.id} يشير إلى إقليم غير موجود ${g.regionId}`);
  for (const d of ctx.districts) {
    if (d.isHonorary) { if (d.governorateId) add("ERROR", "Districts", `${d.id}: اللواء الاعتباري يجب ألا يتبع محافظة`); continue; }
    if (!d.governorateId || !govs.has(d.governorateId)) add("ERROR", "Districts", `${d.id} يشير إلى محافظة غير موجودة (${d.governorateId})`);
  }
  const honorary = ctx.districts.filter((d) => d.isHonorary);
  if (honorary.length !== 1) add("ERROR", "Districts", `يجب وجود لواء اعتباري واحد بالضبط؛ الموجود ${honorary.length}`);
  for (const e of ctx.exceptions) if (e.relatedDistrictId && !dists.has(e.relatedDistrictId)) add("ERROR", "GeographicExceptions", `${e.id} يشير إلى لواء غير موجود`);

  // institutions
  const active = ctx.institutions.filter((i) => i.isActive);
  if (active.length !== 31) add("ERROR", "Institutions", `القائمة المعتمدة 31 مؤسسة؛ الموجود النشط ${active.length}`);
  for (const i of ctx.institutions) if (i.parentInstitutionId && !insts.has(i.parentInstitutionId)) add("ERROR", "Institutions", `${i.id}: المؤسسة الأم غير موجودة`);
  const types = new Set(ctx.institutions.map((i) => i.type));
  for (const ty of types) if (!ctx.institutionTypeGroups[ty]) add("ERROR", "Institutions", `نوع المؤسسة "${ty}" غير مربوط بمجموعة قواعد أكاديمية`);

  // campuses
  for (const c of ctx.campuses) {
    const inst = insts.get(c.institutionId); const d = dists.get(c.districtId);
    if (!inst) add("ERROR", "Campuses", `${c.id}: مؤسسة غير موجودة ${c.institutionId}`);
    if (!d) add("ERROR", "Campuses", `${c.id}: لواء غير موجود ${c.districtId}`);
    else if (d.governorateId !== c.governorateId) add("ERROR", "Campuses", `${c.id}: المحافظة المسجلة ${c.governorateId} لا تطابق محافظة اللواء ${c.districtId} (${d.governorateId})`);
    if (!govs.has(c.governorateId)) add("ERROR", "Campuses", `${c.id}: محافظة غير موجودة ${c.governorateId}`);
  }
  for (const i of active) {
    const cs = ctx.campuses.filter((c) => c.institutionId === i.id && c.isActive);
    if (cs.length === 0) add("ERROR", "Campuses", `${i.id} لا يملك أي حرم نشط`);
    if (cs.filter((c) => c.isMainCampus).length !== 1 && cs.length > 0) add("WARNING", "Campuses", `${i.id}: عدد الأحرم الرئيسية ≠ 1 (${cs.filter((c) => c.isMainCampus).length})`);
  }

  // grading mappings
  for (const m of ctx.gradingMappings) {
    if (!insts.has(m.institutionId)) add("ERROR", "InstitutionGradingSystems", `${m.id}: مؤسسة غير موجودة`);
    if (!gsIds.has(m.gradingSystemId)) add("ERROR", "InstitutionGradingSystems", `${m.id}: نظام علامات غير موجود`);
    if (m.campusId) { const c = ctx.campuses.find((x) => x.id === m.campusId); if (!c) add("ERROR", "InstitutionGradingSystems", `${m.id}: حرم غير موجود`); else if (c.institutionId !== m.institutionId) add("ERROR", "InstitutionGradingSystems", `${m.id}: الحرم لا يتبع المؤسسة`); }
  }
  for (const i of active) if (!ctx.gradingMappings.some((m) => m.institutionId === i.id && !m.campusId && m.isDefault && m.isActive)) add("ERROR", "InstitutionGradingSystems", `${i.id} بلا نظام علامات افتراضي`);

  // relationships file vs. Districts/Governorates (two sources of truth)
  const rel = tables["relationships"]?.rows ?? [];
  const relDG = rel.filter((r) => r.SourceEntityType === "District" && r.RelationshipType === "BelongsTo");
  for (const r of relDG) { const d = dists.get(r.SourceEntityID!); if (d && d.governorateId !== r.TargetEntityID) add("ERROR", "GeographicRelationships", `${r.RelationshipID}: تعارض مع Districts.csv`); }
  const covered = new Set(relDG.map((r) => r.SourceEntityID));
  const missing = ctx.districts.filter((d) => !d.isHonorary && !covered.has(d.id)).length;
  if (missing > 0) add("WARNING", "GeographicRelationships", `الملف يغطي ${covered.size} لواءً فقط من أصل ${ctx.districts.length - 1} لواء عادياً (${missing} ألوية بلا علاقة مسجلة)؛ Districts.csv هو المصدر الفعلي.`);
  for (const r of rel.filter((x) => x.SourceEntityType === "Governorate")) { const g = govs.get(r.SourceEntityID!); if (g && g.regionId !== r.TargetEntityID) add("ERROR", "GeographicRelationships", `${r.RelationshipID}: تعارض مع Governorates.csv`); }

  // rules
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const base = ctx.categories.filter((c) => !c.isAdditional && c.isActive);
  if (sum(base.map((c) => c.maxPoints)) !== 1000) add("ERROR", "ScoringCategories", "مجموع الفئات الأساسية ≠ 1000");
  if (ctx.categories.filter((c) => c.isAdditional && c.isActive).reduce((s, c) => s + c.maxPoints, 0) !== 100) add("ERROR", "ScoringCategories", "النقاط الإضافية ≠ 100");
  for (const code of ["SAME_DISTRICT", "SAME_GOVERNORATE", "SAME_REGION", "DIFFERENT_REGION"]) if (!ctx.geographicRules.some((r) => r.code === code && r.isActive)) add("ERROR", "GeographicScoringRules", `قاعدة ${code} مفقودة`);
  return out;
}
