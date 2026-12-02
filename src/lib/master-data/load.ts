import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCsv } from "../csv/parse";
import type { CalculatorContext } from "../calculator/types";

export interface AppliedCorrection { id: string; file: string; description: string }
export interface Table { file: string; header: string[]; rows: Record<string, string>[]; corrections: AppliedCorrection[] }

/**
 * Documented, deterministic repairs for STRUCTURAL defects found in the source CSVs
 * (see docs/DATA_AUDIT_REPORT.md). Original files are never modified. Each repair is
 * reported by the loader so nothing is changed silently.
 */
export function readTable(root: string, file: string): Table {
  let text = readFileSync(join(root, file), "utf8");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const corrections: AppliedCorrection[] = [];
  const base = file.split("/").pop()!;

  // C-01: GradingSystems.csv = truncated first copy glued to a complete second copy.
  if (base === "GradingSystems.csv") {
    const header = text.split(/\r?\n/)[0]!;
    const last = text.lastIndexOf(header);
    if (last > 0) {
      text = text.slice(last);
      corrections.push({ id: "C-01", file, description: "الملف يحتوي نسخة مبتورة ملتصقة بنسخة كاملة؛ اعتُمدت النسخة الكاملة الأخيرة (GS-001..GS-003 دون تغيير في القيم)." });
    }
  }

  const raw = parseCsv(text);
  let header = raw[0]!;
  // C-06: ErrorHandling.csv header lacks the ID column that every data row carries.
  if (base === "ErrorHandling.csv" && raw[1] && raw[1].length === header.length + 1) {
    header = ["ErrorID", ...header];
    corrections.push({ id: "C-06", file, description: "رأس الملف ينقصه عمود المعرف ERR-xxx الموجود في كل الصفوف؛ أُضيف العمود ErrorID." });
  }
  const rows: Record<string, string>[] = [];
  raw.slice(1).forEach((r0, idx) => {
    let r = [...r0];
    const line = idx + 2;
    if (r.length > header.length) {
      // C-02 / C-05: one surplus EMPTY field (stray comma). Only repaired when exactly one surplus empty exists.
      const surplus = r.length - header.length;
      const emptyIdx = r.map((v, i) => (v === "" ? i : -1)).filter((i) => i >= 0);
      if (surplus === 1 && emptyIdx.length > 0 && base !== "ErrorHandling.csv") {
        const dropAt = base === "Districts.csv" ? 5 : base === "WebsiteContent.csv" ? 4 : base === "LocalizationSettings.csv" ? -1 : -2;
        if (base === "LocalizationSettings.csv") {
          // C-07: "ThousandsSeparator,,,desc" -> the separator itself is an unquoted comma.
          r = [r[0]!, ",", r[3]!];
          corrections.push({ id: "C-07", file, description: `السطر ${line}: فاصل الآلاف "," غير مقتبس فانقسم الحقل؛ أُعيدت القيمة إلى ",".` });
        } else if (dropAt >= 0 && r[dropAt] === "") {
          r.splice(dropAt, 1);
          corrections.push({ id: base === "Districts.csv" ? "C-02" : "C-05", file, description: `السطر ${line}: حقل فارغ زائد (فاصلة زائدة) حُذف دون تغيير أي قيمة.` });
        }
      } else if (base === "LocalizationSettings.csv" && r[0] === "ThousandsSeparator") {
        r = [r[0]!, ",", r[3]!];
        corrections.push({ id: "C-07", file, description: `السطر ${line}: فاصل الآلاف "," غير مقتبس؛ أُعيدت القيمة إلى ",".` });
      }
    } else if (r.length < header.length) {
      // C-03/C-04: only trailing (optional) fields missing -> pad with empty strings.
      while (r.length < header.length) r.push("");
      corrections.push({ id: "C-03", file, description: `السطر ${line}: حقول أخيرة ناقصة (Notes) أُكملت بقيم فارغة.` });
    }
    if (r.length !== header.length) throw new Error(`${file}:${line}: unrecoverable column count ${r.length} != ${header.length}`);
    rows.push(Object.fromEntries(header.map((h, i) => [h, r[i]!])));
  });
  return { file, header, rows, corrections };
}

const bool = (v: string | undefined) => (v ?? "").trim().toUpperCase() === "TRUE";
const nul = (v: string | undefined) => (v && v.trim() !== "" ? v.trim() : null);

export interface MasterDataLoad { ctx: CalculatorContext; tables: Record<string, Table>; corrections: AppliedCorrection[] }

const FILES = {
  regions: "01 MASTER DATABASE/GeographicData/Regions.csv",
  governorates: "01 MASTER DATABASE/GeographicData/Governorates.csv",
  districts: "01 MASTER DATABASE/GeographicData/Districts.csv",
  exceptions: "01 MASTER DATABASE/GeographicData/GeographicExceptions.csv",
  relationships: "01 MASTER DATABASE/GeographicData/GeographicRelationships.csv",
  institutions: "01 MASTER DATABASE/EducationalInstitutions/Institutions.csv",
  campuses: "01 MASTER DATABASE/EducationalInstitutions/Campuses.csv",
  gradingSystems: "01 MASTER DATABASE/EducationalInstitutions/GradingSystems.csv",
  gradingMappings: "01 MASTER DATABASE/EducationalInstitutions/InstitutionGradingSystems.csv",
  eligibility: "01 MASTER DATABASE/ScholarshipRules/EligibilityConditions.csv",
  categories: "01 MASTER DATABASE/ScholarshipRules/ScoringCategories.csv",
  academic: "01 MASTER DATABASE/ScholarshipRules/AcademicScoringRules.csv",
  siblings: "01 MASTER DATABASE/ScholarshipRules/SiblingScoringRules.csv",
  financial: "01 MASTER DATABASE/ScholarshipRules/FinancialSupportRules.csv",
  geographic: "01 MASTER DATABASE/ScholarshipRules/GeographicScoringRules.csv",
  humanitarian: "01 MASTER DATABASE/ScholarshipRules/HumanitarianCases.csv",
} as const;
export const MASTER_FILES = FILES;

/**
 * Default mapping from Institutions.InstitutionType to the academic-rule group.
 * ASSUMPTION A-01 (needs committee confirmation): the 21 non-university institutions are all
 * "College" for the purposes of ACD-002 (community-college freshman formula).
 */
export const DEFAULT_INSTITUTION_TYPE_GROUPS: Record<string, "University" | "College"> = {
  University: "University", College: "College", TechnicalCollege: "College", Academy: "College",
};

export function loadMasterData(root: string): MasterDataLoad {
  const tables: Record<string, Table> = {};
  for (const [k, f] of Object.entries(FILES)) tables[k] = readTable(root, f);
  const t = (k: keyof typeof FILES) => tables[k]!.rows;

  const ctx: CalculatorContext = {
    regions: t("regions").map((r) => ({ id: r.RegionID!, code: r.RegionCode!, nameAr: r.RegionNameAr!, isActive: bool(r.IsActive) })),
    governorates: t("governorates").map((r) => ({ id: r.GovernorateID!, code: r.GovernorateCode!, nameAr: r.GovernorateNameAr!, regionId: r.RegionID!, isActive: bool(r.IsActive) })),
    districts: t("districts").map((r) => ({ id: r.DistrictID!, code: r.DistrictCode!, nameAr: r.DistrictNameAr!, governorateId: nul(r.GovernorateID), isActive: bool(r.IsActive), isHonorary: bool(r.IsHonorary) })),
    exceptions: t("exceptions").map((r) => ({ id: r.ExceptionID!, code: r.ExceptionCode!, type: r.ExceptionType!, relatedDistrictId: nul(r.RelatedDistrictID), isActive: bool(r.IsActive) })),
    institutions: t("institutions").map((r) => ({ id: r.InstitutionID!, code: r.InstitutionCode!, nameAr: r.InstitutionNameAr!, type: r.InstitutionType!, parentInstitutionId: nul(r.ParentInstitutionID), isActive: bool(r.IsActive) })),
    campuses: t("campuses").map((r) => ({ id: r.CampusID!, code: r.CampusCode!, nameAr: r.CampusNameAr!, institutionId: r.InstitutionID!, governorateId: r.GovernorateID!, districtId: r.DistrictID!, isMainCampus: bool(r.IsMainCampus), isActive: bool(r.IsActive) })),
    gradingSystems: t("gradingSystems").map((r) => ({ id: r.GradingSystemID!, code: r.SystemCode!, nameAr: r.SystemNameAr!, scaleType: r.ScaleType!, min: r.MinimumValue!, max: r.MaximumValue!, passing: r.PassingValue!, isActive: bool(r.IsActive) })),
    gradingMappings: t("gradingMappings").map((r) => ({ id: r.MappingID!, institutionId: r.InstitutionID!, campusId: nul(r.CampusID), gradingSystemId: r.GradingSystemID!, isDefault: bool(r.IsDefault), effectiveFrom: nul(r.EffectiveFrom), effectiveTo: nul(r.EffectiveTo), isActive: bool(r.IsActive) })),
    academicRules: t("academic").map((r) => ({
      id: r.RuleID!, code: r.RuleCode!, studentStatus: r.StudentStatus as "Freshman" | "NonFreshman",
      institutionType: r.InstitutionType as "University" | "College" | "UniversityAndCollege", averageType: r.AverageType!,
      gradingSystemCode: r.GradingSystemCode as "Percentage" | "GPA_4", minAverage: r.MinimumAverage!, maxAverage: r.MaximumAverage!,
      minPoints: r.MinimumPoints!, maxPoints: r.MaximumPoints!, formula: r.Formula!, isActive: bool(r.IsActive),
    })),
    siblingRules: t("siblings").map((r) => ({ id: r.RuleID!, pointsPerSibling: Number(r.PointsPerSibling), maxSiblings: Number(r.MaximumSiblings), maxPoints: Number(r.MaximumPoints), isActive: bool(r.IsActive) })),
    financialRules: t("financial").map((r) => ({ id: r.RuleID!, code: r.RuleCode!, points: Number(r.Points), maxCategoryPoints: Number(r.MaximumCategoryPoints), isActive: bool(r.IsActive) })),
    geographicRules: t("geographic").map((r) => ({ id: r.RuleID!, code: r.RuleCode!, points: Number(r.Points), maxPoints: Number(r.MaximumPoints), isActive: bool(r.IsActive) })),
    humanitarianCases: t("humanitarian").map((r) => ({ id: r.CaseID!, code: r.CaseCode!, nameAr: r.CaseNameAr!, additionalPoints: Number(r.AdditionalPoints), maxCases: Number(r.MaximumCases), isActive: bool(r.IsActive) })),
    categories: t("categories").map((r) => ({ id: r.CategoryID!, code: r.CategoryCode!, maxPoints: Number(r.MaximumPoints), isAdditional: bool(r.IsAdditional), isActive: bool(r.IsActive) })),
    institutionTypeGroups: { ...DEFAULT_INSTITUTION_TYPE_GROUPS },
    honoraryDistrictPoints: null,
  };
  return { ctx, tables, corrections: Object.values(tables).flatMap((x) => x.corrections) };
}
