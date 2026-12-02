/** Domain types shared by the calculator engine, the CSV loader and (later) the DB layer. */

export interface Region { id: string; code: string; nameAr: string; isActive: boolean }
export interface Governorate { id: string; code: string; nameAr: string; regionId: string; isActive: boolean }
export interface District {
  id: string; code: string; nameAr: string;
  governorateId: string | null;          // null only for the honorary district
  isActive: boolean; isHonorary: boolean;
}
export interface GeographicException {
  id: string; code: string; type: string; relatedDistrictId: string | null; isActive: boolean;
}
export interface Institution {
  id: string; code: string; nameAr: string; type: string;
  parentInstitutionId: string | null; isActive: boolean;
}
export interface Campus {
  id: string; code: string; nameAr: string; institutionId: string;
  governorateId: string; districtId: string; isMainCampus: boolean; isActive: boolean;
}
export interface GradingSystem {
  id: string; code: string; nameAr: string; scaleType: string;
  min: string; max: string; passing: string; isActive: boolean;
}
export interface InstitutionGradingMapping {
  id: string; institutionId: string; campusId: string | null; gradingSystemId: string;
  isDefault: boolean; effectiveFrom: string | null; effectiveTo: string | null; isActive: boolean;
}
export interface AcademicRule {
  id: string; code: string; studentStatus: "Freshman" | "NonFreshman";
  institutionType: "University" | "College" | "UniversityAndCollege";
  averageType: string; gradingSystemCode: "Percentage" | "GPA_4";
  minAverage: string; maxAverage: string; minPoints: string; maxPoints: string;
  formula: string; isActive: boolean;
}
export interface SiblingRule { id: string; pointsPerSibling: number; maxSiblings: number; maxPoints: number; isActive: boolean }
export interface FinancialRule { id: string; code: string; points: number; maxCategoryPoints: number; isActive: boolean }
export interface GeographicRule { id: string; code: string; points: number; maxPoints: number; isActive: boolean }
export interface HumanitarianCase {
  id: string; code: string; nameAr: string; additionalPoints: number; maxCases: number; isActive: boolean;
}
export interface ScoringCategory { id: string; code: string; maxPoints: number; isAdditional: boolean; isActive: boolean }

/** Everything the engine needs. Produced from CSV (tools) or from the database (app). */
export interface CalculatorContext {
  regions: Region[]; governorates: Governorate[]; districts: District[];
  exceptions: GeographicException[];
  institutions: Institution[]; campuses: Campus[];
  gradingSystems: GradingSystem[]; gradingMappings: InstitutionGradingMapping[];
  academicRules: AcademicRule[]; siblingRules: SiblingRule[]; financialRules: FinancialRule[];
  geographicRules: GeographicRule[]; humanitarianCases: HumanitarianCase[]; categories: ScoringCategory[];
  /**
   * Maps Institutions.InstitutionType to the academic-rule group ("University" | "College").
   * Configurable data (see docs/DATA_AUDIT_REPORT.md item A-01), not hard-coded in the engine.
   */
  institutionTypeGroups: Record<string, "University" | "College">;
  /**
   * Geographic treatment of the honorary district (foreign Tawjihi). Unresolved in the
   * source data (spec §24.1): leave `null` until the committee approves a rule.
   */
  honoraryDistrictPoints: number | null;
}

export type CertificateType = "JORDANIAN" | "NON_JORDANIAN";
export type StudentStatus = "NEW" | "NON_NEW";
export type SpecialtyCategory = "MEDICINE_OR_DENTISTRY" | "OTHER_SPECIALTY";

export interface CalculatorInput {
  certificate: CertificateType;
  schoolDistrictId?: string | null;       // required when certificate = JORDANIAN
  studentStatus: StudentStatus;
  institutionId: string;
  campusId?: string | null;               // required when the institution has >1 active campus
  specialtyCategory?: SpecialtyCategory | null; // required for NON_NEW at a University
  average: number | string;               // percentage / GPA as entered, in the institution's own scale
  siblingsStudying: boolean;
  siblingsCount?: number | null;          // required when siblingsStudying = true
  receivesAidOrSupport: boolean;
  humanitarianCaseIds?: string[];         // at most one is counted
  humanitarianAcknowledged?: boolean;     // required when a case is selected
  /** Evaluate grading-system effective dates against this date (default: now). */
  asOf?: Date;
}

export type FieldCode =
  | "CERTIFICATE" | "SCHOOL_DISTRICT" | "STUDENT_STATUS" | "INSTITUTION" | "CAMPUS"
  | "SPECIALTY" | "AVERAGE" | "SIBLINGS" | "AID" | "HUMANITARIAN" | "SYSTEM_DATA";

export interface ValidationIssue { field: FieldCode; code: string; messageAr: string }

export type CategoryStatus = "OK" | "PENDING";
export interface CategoryResult {
  category: "ACADEMIC" | "SIBLINGS" | "FINANCIAL_SUPPORT" | "GEOGRAPHIC" | "HUMANITARIAN";
  status: CategoryStatus;
  /** Rounded (2 dp, half away from zero) for display; null when PENDING. */
  points: number | null;
  /** Exact value as a fraction string, e.g. "1190/3"; null when PENDING. */
  exactPoints: string | null;
  maxPoints: number;
  explanationAr: string;
  details: Record<string, string | number | boolean | null>;
}

export interface CalculationResult {
  ok: true;
  /** false when a category is PENDING (e.g. foreign certificate geography) -> no official-looking total. */
  isComplete: boolean;
  academic: CategoryResult; siblings: CategoryResult; financialSupport: CategoryResult;
  geographic: CategoryResult; humanitarian: CategoryResult;
  /** Basic total out of 1000; null when incomplete. */
  basicTotal: number | null;
  /** Sum of the categories that ARE resolved, shown only as a partial figure when incomplete. */
  partialBasicTotal: number;
  humanitarianAdditional: number;
  /** Basic + humanitarian (max 1100); null when incomplete. */
  finalTotal: number | null;
  pending: { category: CategoryResult["category"]; reasonAr: string }[];
  /**
   * Decision A-02: shown whenever the result is partial. Non-null <=> isComplete === false.
   * The UI/image export MUST display it next to partialBasicTotal and must never label that figure "final".
   */
  partialNoticeAr: string | null;
  resolved: {
    institutionId: string; campusId: string; campusDistrictId: string;
    gradingSystemCode: string; academicRuleId: string; academicRuleCode: string;
    schoolDistrictId: string | null;
  };
}

export interface CalculationFailure { ok: false; issues: ValidationIssue[] }
