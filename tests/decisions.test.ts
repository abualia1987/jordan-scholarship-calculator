import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { okRun, codes, ctx, master } from "./helpers";
import { parseCsv } from "../src/lib/csv/parse";
import { loadMatrix, can, checkLeastPrivilege } from "../src/lib/admin/permissions";
import { buildCsp, DEFAULT_CSP_TEMPLATE } from "../src/lib/security/csp";
import { hotp, totp, verifyTotp, base32Decode, base32Encode, generateTotpSecret } from "../src/lib/auth/totp";
import { seal, open } from "../src/lib/auth/secret-box";
import { checkPassword } from "../src/lib/auth/password-policy";
import { prepareBootstrap, completeBootstrap, completeRecovery, type BootstrapDb, type RecoveryDb } from "../src/lib/admin/bootstrap";

const ROOT = resolve(import.meta.dirname, "../data/master-data");
const csv = (f: string) => { const [h, ...r] = parseCsv(readFileSync(resolve(ROOT, f), "utf8")); return r.map((x) => Object.fromEntries(h!.map((k, i) => [k, x[i] ?? ""]))); };
const kv = (f: string) => Object.fromEntries(csv(f).map((r) => [r.SettingKey, r.Value]));
const UJ = { institutionId: "INST-001", campusId: "CAMP-001", studentStatus: "NEW" as const, average: 80 };

describe("A-03 University of Jordan main campus = Jubeiha / University district (DIS-004)", () => {
  const camp = ctx.campuses.find((c) => c.id === "CAMP-001")!;
  test("campus record corrected", () => { assert.equal(camp.districtId, "DIS-004"); assert.equal(camp.governorateId, "GOV-001"); assert.equal(camp.institutionId, "INST-001"); });
  test("no other UJ-related record still points to Naour", () => {
    const ujCampuses = ctx.campuses.filter((c) => c.institutionId === "INST-001" && c.id !== "CAMP-003");
    assert.deepEqual(ujCampuses.map((c) => c.districtId), ["DIS-004"]);
    for (const m of ctx.gradingMappings.filter((x) => x.institutionId === "INST-001")) assert.ok(m.campusId === null || ["CAMP-003"].includes(m.campusId));
    assert.equal(ctx.campuses.find((c) => c.id === "CAMP-003")!.districtId, "DIS-055");   // Aqaba branch untouched
  });
  test("geographic points follow the new district: 25 / 50 / 75 / 100", () => {
    assert.equal(okRun({ ...UJ, schoolDistrictId: "DIS-004" }).geographic.points, 25);   // same district
    assert.equal(okRun({ ...UJ, schoolDistrictId: "DIS-006" }).geographic.points, 50);   // Naour: other district, same governorate (was 25 before)
    assert.equal(okRun({ ...UJ, schoolDistrictId: "DIS-015" }).geographic.points, 75);   // Zarqa: other governorate, same region
    assert.equal(okRun({ ...UJ, schoolDistrictId: "DIS-020" }).geographic.points, 100);  // Irbid: other region
  });
  test("old backup value is preserved for traceability", () => {
    const bk = readFileSync(resolve(import.meta.dirname, "../data/_backup-originals/2026-12-02/01 MASTER DATABASE/EducationalInstitutions/Campuses.csv"), "utf8");
    assert.match(bk, /CAMP-001,UJ_MAIN,[^\n]*DIS-006/);
  });
});

describe("A-04 German Jordanian University unchanged", () => {
  const by = (id: string) => ctx.campuses.find((c) => c.id === id)!;
  test("main campus stays in Naour DIS-006 / Amman governorate GOV-001 (not Madaba)", () => {
    assert.equal(by("CAMP-012").districtId, "DIS-006"); assert.equal(by("CAMP-012").governorateId, "GOV-001"); assert.equal(by("CAMP-012").institutionId, "INST-010");
  });
  test("Jabal Amman architecture faculty is a separate branch in Amman Qasaba DIS-001 under INST-010", () => {
    const c = by("CAMP-002"); assert.equal(c.districtId, "DIS-001"); assert.equal(c.institutionId, "INST-010"); assert.equal(c.isMainCampus, false);
    assert.equal(ctx.institutions.filter((i) => i.nameAr.includes("هندسة العمارة")).length, 0);   // not an independent institution
  });
  test("geographic scoring for both GJU campuses", () => {
    const g = { institutionId: "INST-010", studentStatus: "NEW" as const, average: 80 };
    assert.equal(okRun({ ...g, campusId: "CAMP-012", schoolDistrictId: "DIS-006" }).geographic.points, 25);
    assert.equal(okRun({ ...g, campusId: "CAMP-012", schoolDistrictId: "DIS-001" }).geographic.points, 50);
    assert.equal(okRun({ ...g, campusId: "CAMP-002", schoolDistrictId: "DIS-001" }).geographic.points, 25);
    assert.equal(okRun({ ...g, campusId: "CAMP-002", schoolDistrictId: "DIS-018" }).geographic.points, 75);   // Madaba (central): other governorate
  });
});

describe("A-02 foreign certificate: partial total only, never final", () => {
  const r = okRun({ certificate: "NON_JORDANIAN", schoolDistrictId: null, receivesAidOrSupport: true, siblingsStudying: true, siblingsCount: 1 });
  test("DIS-057 assigned automatically; no geographic points; no 100 assumed", () => {
    assert.equal(r.resolved.schoolDistrictId, "DIS-057"); assert.equal(r.geographic.points, null); assert.equal(r.geographic.status, "PENDING");
    assert.equal(ctx.honoraryDistrictPoints, null);
  });
  test("partial total shown, final/basic totals null, explicit notice present", () => {
    assert.equal(r.isComplete, false); assert.equal(r.partialBasicTotal, 156 + 100 + 400);
    assert.equal(r.basicTotal, null); assert.equal(r.finalTotal, null);
    assert.ok(r.partialNoticeAr && r.partialNoticeAr.includes("مجموع جزئي") && r.partialNoticeAr.includes("غير محتسبة"));
  });
  test("humanitarian addition is still reported separately but does not create a final total", () => {
    const h = okRun({ certificate: "NON_JORDANIAN", humanitarianCaseIds: ["HUM-002"], humanitarianAcknowledged: true });
    assert.equal(h.humanitarianAdditional, 100); assert.equal(h.finalTotal, null);
  });
  test("complete Jordanian results carry no partial notice", () => assert.equal(okRun({}).partialNoticeAr, null));
});

describe("A-01 unchanged: 21 non-university institutions use college rules", () => {
  test("classification and formulas untouched", () => {
    const non = ctx.institutions.filter((i) => i.type !== "University"); assert.equal(non.length, 21);
    for (const i of non) assert.equal(ctx.institutionTypeGroups[i.type], "College", i.id);
    assert.equal(okRun({ institutionId: "INST-031", average: 80 }).academic.points, 199.2);
    assert.equal(okRun({ institutionId: "INST-002", average: 80 }).academic.points, 156);   // university rule
  });
});

describe("A-15 two-decimal display, exact calculation", () => {
  test("149.41992 is displayed 149.42 while the exact value is retained", () => {
    const r = okRun({ institutionId: "INST-031", average: 70.123 });
    assert.equal(r.academic.points, 149.42); assert.match(r.academic.exactPoints!, /^(\d+\/\d+|149\.\d+)$/);
    assert.ok(r.academic.explanationAr.includes("149.42"));
  });
  test("totals are summed from exact values and rounded once", () => {
    const r = okRun({ institutionId: "INST-031", average: 70.123, siblingsStudying: true, siblingsCount: 2 });
    assert.equal(r.geographic.points, 100);
    assert.equal(r.basicTotal, 449.42);   // 149.41992 + 200 + 100 summed exactly, rounded once
  });
});

describe("data decisions A-06 / A-07 / A-09 / A-08 / A-13", () => {
  test("A-06 analytics retention unified at 365 days everywhere", () => {
    const a = kv("03 ANALYTICS/DataRetentionSettings.csv");
    for (const k of ["AnalyticsDataRetentionDays", "RawEventRetentionDays", "AggregatedDataRetentionDays"]) assert.equal(a[k], "365", k);
    const p = Object.fromEntries(csv("06 SECURITY & PRIVACY/DataRetentionPolicy.csv").map((r) => [r.DataCategory, r.RetentionPeriod]));
    for (const k of ["VisitorAnalytics", "SessionAnalytics", "TrafficAnalytics", "CalculatorEvents"]) assert.equal(p[k], "365_DAYS", k);
    assert.equal(p.AdminActivityLogs, "365_DAYS"); assert.equal(p.SecurityLogs, "180_DAYS"); assert.equal(p.PersonalStudentData, "NONE");   // unrelated rows untouched
  });
  test("A-07 default rate limit 100/min in both files; calculator limit untouched", () => {
    const r = kv("06 SECURITY & PRIVACY/RateLimiting.csv"); const api = kv("05 SYSTEM MANAGEMENT/APISettings.csv");
    assert.equal(r.PublicRequestsPerMinute, "100"); assert.equal(api.DefaultRateLimit, "100"); assert.equal(api.RateLimitWindowSeconds, "60");
    assert.equal(r.CalculatorRequestsPerMinute, "20");
  });
  test("A-09 licensed replacement font is configurable and has fallbacks", () => {
    const d = kv("02 WEBSITE CONFIGURATION/DesignSettings.csv");
    assert.equal(d.ArabicFont, "IBM Plex Sans Arabic"); assert.ok(d.ArabicFontFallback!.includes("system-ui")); assert.ok(!JSON.stringify(d).includes("Bukra"));
  });
  test("A-08 CSP in CSV equals the code template; strict in production", () => {
    const row = csv("06 SECURITY & PRIVACY/SecurityHeaders.csv").find((r) => r.HeaderName === "Content-Security-Policy")!;
    assert.equal(row.HeaderValue, DEFAULT_CSP_TEMPLATE);
    const prod = buildCsp({ nonce: "dGVzdG5vbmNlMTIzNDU2" });
    assert.ok(!prod.includes("unsafe-inline") && !prod.includes("unsafe-eval")); assert.ok(prod.includes("'nonce-dGVzdG5vbmNlMTIzNDU2'")); assert.ok(prod.includes("frame-ancestors 'none'"));
    assert.ok(prod.includes("object-src 'none'") && prod.includes("img-src 'self' data: blob:") && !/https?:\/\//.test(prod));
    const dev = buildCsp({ nonce: "dGVzdG5vbmNlMTIzNDU2", isDev: true }); assert.ok(dev.includes("'unsafe-eval'") && !dev.includes("unsafe-inline"));
    assert.throws(() => buildCsp({ nonce: "x'; script-src *" }));
  });
  test("A-13 email is not required; manual CLI recovery; TOTP required; no password material in CSVs", () => {
    const a = kv("06 SECURITY & PRIVACY/AuthenticationSettings.csv");
    assert.equal(a.EmailVerificationRequired, "FALSE"); assert.equal(a.AdminAccountRecovery, "MANUAL_CLI"); assert.equal(a.AdminMultiFactorAuthentication, "REQUIRED"); assert.equal(a.AdminMultiFactorMethod, "TOTP");
    assert.equal(a.PasswordStorageMethod, "ARGON2ID"); assert.equal(a.PasswordPlainTextStorage, "FALSE");
    for (const f of ["04 ADMIN MANAGEMENT/AdminUsers.csv"]) assert.ok(!/\$argon2/.test(readFileSync(resolve(ROOT, f), "utf8")));
  });
  test("master data still loads with the same corrections as before", () => assert.equal(master.corrections.length, 4));
});

describe("A-12 role/permission matrix (least privilege)", () => {
  const m = loadMatrix(ROOT);
  test("matrix is consistent with roles and permissions files; no violations", () => assert.deepEqual(checkLeastPrivilege(m), []));
  test("super admin holds all 23; others do not", () => {
    assert.equal(m.grants.get("ROLE-001")!.size, 23);
    for (const id of ["ROLE-002", "ROLE-003", "ROLE-004", "ROLE-005", "ROLE-006", "ROLE-007"]) assert.ok(m.grants.get(id)!.size < 23);
  });
  test("sensitive permissions are super-admin only", () => {
    for (const p of ["MANAGE_USERS", "MANAGE_ROLES", "MANAGE_PERMISSIONS", "MANAGE_SECURITY", "MANAGE_BACKUPS", "MANAGE_SYSTEM_SETTINGS"]) {
      assert.ok(can(m, "SUPER_ADMIN", p)); for (const r of ["ADMIN", "CONTENT_MANAGER", "DATA_MANAGER", "ANALYTICS_MANAGER", "EDITOR", "VIEWER"]) assert.ok(!can(m, r, p), `${r} ${p}`);
    }
  });
  test("role scoping examples + deny by default", () => {
    assert.ok(can(m, "EDITOR", "EDIT_CONTENT") && !can(m, "EDITOR", "PUBLISH_CONTENT"));
    assert.ok(can(m, "CONTENT_MANAGER", "PUBLISH_CONTENT") && !can(m, "CONTENT_MANAGER", "MANAGE_SCORING_RULES"));
    assert.ok(can(m, "DATA_MANAGER", "MANAGE_SCORING_RULES") && !can(m, "DATA_MANAGER", "PUBLISH_CONTENT"));
    assert.ok(can(m, "ANALYTICS_MANAGER", "EXPORT_ANALYTICS") && !can(m, "ANALYTICS_MANAGER", "EDIT_CONTENT"));
    assert.ok(!can(m, "NOBODY", "VIEW_DASHBOARD") && !can(m, "VIEWER", "NOT_A_PERMISSION"));
  });
  test("a violation is detected when a matrix is loosened (checker is not vacuous)", () => {
    const bad = structuredClone(m); bad.grants.get("ROLE-007")!.add("MANAGE_USERS");
    assert.ok(checkLeastPrivilege(bad).length >= 2);
  });
});

describe("TOTP (RFC 6238 vectors) / secret box / password policy", () => {
  const key20 = Buffer.from("12345678901234567890");
  test("RFC 6238 SHA-1 vectors (8 digits)", () => {
    assert.equal(hotp(key20, Math.floor(59 / 30), 8), "94287082");
    assert.equal(hotp(key20, Math.floor(1111111109 / 30), 8), "07081804");
    assert.equal(hotp(key20, Math.floor(20000000000 / 30), 8), "65353130");
  });
  test("base32 round trip, 6-digit verify with drift window and rejection", () => {
    const s = base32Encode(key20); assert.deepEqual(base32Decode(s), key20);
    const t0 = 1_700_000_000_000; const code = totp(s, t0);
    assert.notEqual(verifyTotp(s, code, t0), null); assert.notEqual(verifyTotp(s, code, t0 + 30_000), null);
    assert.equal(verifyTotp(s, code, t0 + 120_000), null); assert.equal(verifyTotp(s, "12345", t0), null); assert.equal(verifyTotp(s, "abcdef", t0), null);
  });
  test("secret box: round trip, tamper and wrong key fail", () => {
    const k = Buffer.alloc(32, 7), k2 = Buffer.alloc(32, 8); const s = seal("JBSWY3DPEHPK3PXP", k);
    assert.equal(open(s, k), "JBSWY3DPEHPK3PXP"); assert.ok(!s.includes("JBSWY"));
    assert.throws(() => open(s, k2)); const p = s.split(":"); p[3] = Buffer.from("x" + Buffer.from(p[3]!, "base64").toString("latin1").slice(1), "latin1").toString("base64"); assert.throws(() => open(p.join(":"), k));
  });
  test("password policy", () => {
    assert.ok(checkPassword("short").some((i) => i.code === "TOO_SHORT"));
    assert.ok(checkPassword("Password1234567").some((i) => i.code === "COMMON"));
    assert.ok(checkPassword("aaaaaaaaaaaaaaaa").some((i) => i.code === "REPEATED"));
    assert.ok(checkPassword("xx-committee-admin-xx", { username: "committee" }).some((i) => i.code === "CONTAINS_IDENTITY"));
    assert.deepEqual(checkPassword("correct horse battery staple"), []);
  });
});

describe("first-admin bootstrap (one-time, TOTP mandatory)", () => {
  const key = Buffer.alloc(32, 3); const good = { fullName: "مدير النظام", email: "Admin@Example.org", username: "sysadmin", password: "correct horse battery staple" };
  const mkDb = (existing = 0) => { const inserted: unknown[] = []; const db: BootstrapDb = { countActiveSuperAdmins: async () => existing, insertFirstAdmin: async (a) => { inserted.push(a); return "uuid-1"; } }; return { db, inserted }; };
  const fakeHash = async (pw: string) => "$argon2id$fake$" + pw.length;
  test("success stores hash + sealed secret only, normalised email", async () => {
    const prep = prepareBootstrap(good); assert.ok(prep.ok); if (!prep.ok) return;
    const { db, inserted } = mkDb(); const now = 1_700_000_000_000;
    const r = await completeBootstrap(db, fakeHash, key, good, prep.secret, totp(prep.secret, now), now); assert.deepEqual(r, { ok: true, id: "uuid-1" });
    const row = inserted[0] as Record<string, unknown>; assert.equal(row.email, "admin@example.org"); assert.match(String(row.passwordHash), /^\$argon2id\$/);
    assert.ok(!JSON.stringify(row).includes(good.password)); assert.ok(!JSON.stringify(row).includes(prep.secret)); assert.equal(open(String(row.mfaSecretSealed), key), prep.secret);
  });
  test("refuses when a super admin already exists (one-time)", async () => {
    const prep = prepareBootstrap(good); if (!prep.ok) throw new Error("x"); const { db, inserted } = mkDb(1);
    assert.deepEqual(await completeBootstrap(db, fakeHash, key, good, prep.secret, totp(prep.secret), Date.now()), { ok: false, reason: "ALREADY_INITIALISED" }); assert.equal(inserted.length, 0);
  });
  test("wrong TOTP code => nothing inserted", async () => {
    const prep = prepareBootstrap(good); if (!prep.ok) throw new Error("x"); const { db, inserted } = mkDb();
    assert.deepEqual(await completeBootstrap(db, fakeHash, key, good, prep.secret, "000000", 1_700_000_000_000), { ok: false, reason: "BAD_TOTP" }); assert.equal(inserted.length, 0);
  });
  test("weak password / bad email / bad username rejected before anything is generated", () => {
    for (const bad of [{ ...good, password: "short" }, { ...good, email: "nope" }, { ...good, username: "a b" }, { ...good, fullName: "" }]) assert.equal(prepareBootstrap(bad).ok, false);
  });
  test("RolePermissions file exists and migration forbids ACTIVE admins without MFA", () => {
    assert.ok(existsSync(resolve(ROOT, "04 ADMIN MANAGEMENT/RolePermissions.csv")));
    const sql = readFileSync(resolve(import.meta.dirname, "../prisma/migrations/20261202000000_init/migration.sql"), "utf8");
    assert.match(sql, /CHECK \(account_status <> 'ACTIVE' OR mfa_enabled\)/); assert.match(sql, /password_hash LIKE '\$argon2id\$%'/);
  });
});

describe("manual recovery (A-13)", () => {
  const key = Buffer.alloc(32, 5); const secret = generateTotpSecret(); const now = 1_700_000_000_000; const fakeHash = async (pw: string) => "$argon2id$fake$" + pw.length;
  const mk = (over: Partial<RecoveryDb> = {}) => { const applied: unknown[] = []; const db: RecoveryDb = { findAdmin: async (w) => (w === "sysadmin" ? { id: "u1", status: "ACTIVE" } : null), passwordWasUsedBefore: async () => false, applyRecovery: async (_id, r) => { applied.push(r); }, ...over }; return { db, applied }; };
  test("replaces password hash + sealed TOTP secret", async () => {
    const { db, applied } = mk(); const r = await completeRecovery(db, fakeHash, key, "sysadmin", "another long passphrase here", secret, totp(secret, now), now);
    assert.deepEqual(r, { ok: true }); const a = applied[0] as { passwordHash: string; mfaSecretSealed: string }; assert.match(a.passwordHash, /^\$argon2id\$/); assert.equal(open(a.mfaSecretSealed, key), secret);
  });
  test("unknown account, weak/reused password, bad TOTP => nothing applied", async () => {
    for (const [who, pw, code, over, why] of [["ghost", "another long passphrase here", totp(secret, now), {}, "NOT_FOUND"], ["sysadmin", "short", totp(secret, now), {}, "WEAK_PASSWORD"], ["sysadmin", "another long passphrase here", totp(secret, now), { passwordWasUsedBefore: async () => true }, "REUSED_PASSWORD"], ["sysadmin", "another long passphrase here", "000000", {}, "BAD_TOTP"]] as const) {
      const { db, applied } = mk(over as Partial<RecoveryDb>); assert.deepEqual(await completeRecovery(db, fakeHash, key, who, pw, secret, code, now), { ok: false, reason: why }); assert.equal(applied.length, 0, why);
    }
  });
});
