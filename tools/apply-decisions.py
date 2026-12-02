#!/usr/bin/env python3
"""Applies the committee decisions of 2026-12-02 to data/master-data (idempotent).
Every touched file is first copied to data/_backup-originals/<date>/ (only if no backup exists yet).
Each edit asserts the exact old text, so nothing is changed silently or twice."""
import os, shutil, sys
ROOT = "data/master-data"; BK = "data/_backup-originals/2026-12-02"
CSP = ("default-src 'self'; script-src 'self' 'nonce-{NONCE}' 'strict-dynamic'; style-src 'self' 'nonce-{NONCE}'; "
       "img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; "
       "form-action 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; upgrade-insecure-requests")
EDITS = [
 # (file, old, new, decision)
 ("01 MASTER DATABASE/EducationalInstitutions/Campuses.csv",
  "CAMP-001,UJ_MAIN,الحرم الرئيسي للجامعة الأردنية,University of Jordan Main Campus,INST-001,GOV-001,DIS-006,MainCampus,TRUE,TRUE,موقع الحرم الرئيسي في ناعور",
  "CAMP-001,UJ_MAIN,الحرم الرئيسي للجامعة الأردنية,University of Jordan Main Campus,INST-001,GOV-001,DIS-004,MainCampus,TRUE,TRUE,الحرم الرئيسي في الجبيهة ويتبع إدارياً للواء الجامعة (قرار A-03)", "A-03"),
 ("03 ANALYTICS/DataRetentionSettings.csv", "RawEventRetentionDays,90,الاحتفاظ بالأحداث التفصيلية لمدة 90 يوما",
  "RawEventRetentionDays,365,الاحتفاظ بالأحداث التفصيلية لمدة 365 يوما", "A-06"),
 ("03 ANALYTICS/DataRetentionSettings.csv", "AggregatedDataRetentionDays,730,الاحتفاظ بالإحصائيات المجمعة لمدة سنتين",
  "AggregatedDataRetentionDays,365,الاحتفاظ بالإحصائيات المجمعة لمدة 365 يوما", "A-06"),
 ("06 SECURITY & PRIVACY/DataRetentionPolicy.csv", "VisitorAnalytics,90_DAYS,AGGREGATED,AUTOMATED,الاحتفاظ ببيانات التحليلات المجمعة لمدة 90 يوما",
  "VisitorAnalytics,365_DAYS,AGGREGATED,AUTOMATED,الاحتفاظ ببيانات التحليلات المجمعة لمدة 365 يوما", "A-06"),
 ("06 SECURITY & PRIVACY/DataRetentionPolicy.csv", "SessionAnalytics,90_DAYS,", "SessionAnalytics,365_DAYS,", "A-06"),
 ("06 SECURITY & PRIVACY/DataRetentionPolicy.csv", "TrafficAnalytics,180_DAYS,", "TrafficAnalytics,365_DAYS,", "A-06"),
 ("06 SECURITY & PRIVACY/DataRetentionPolicy.csv", "CalculatorEvents,180_DAYS,", "CalculatorEvents,365_DAYS,", "A-06"),
 ("06 SECURITY & PRIVACY/RateLimiting.csv", "PublicRequestsPerMinute,120,", "PublicRequestsPerMinute,100,", "A-07"),
 ("02 WEBSITE CONFIGURATION/DesignSettings.csv", "ArabicFont,Bukra LT 29,الخط العربي",
  "ArabicFont,IBM Plex Sans Arabic,الخط العربي (بديل مرخص OFL لخط Bukra غير المتاح؛ قابل للتغيير من الإعدادات)", "A-09"),
 ("06 SECURITY & PRIVACY/SecurityHeaders.csv",
  "Content-Security-Policy,default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none',TRUE,تقييد مصادر المحتوى",
  "Content-Security-Policy," + CSP + ",TRUE,سياسة صارمة بـ nonce لكل طلب؛ بلا unsafe-inline أو unsafe-eval في الإنتاج (قرار A-08)", "A-08"),
 ("06 SECURITY & PRIVACY/AuthenticationSettings.csv", "EmailVerificationRequired,TRUE,", "EmailVerificationRequired,FALSE,", "A-13"),
 ("06 SECURITY & PRIVACY/AuthenticationSettings.csv", "AdminAccountRecovery,SECURE_EMAIL,استعادة حساب الإدارة عبر إجراء آمن",
  "AdminAccountRecovery,MANUAL_CLI,استعادة حساب الإدارة يدوياً عبر أمر CLI آمن (docs/ADMIN_RECOVERY.md) في المرحلة الأولى", "A-13"),
]
APPEND = [
 ("06 SECURITY & PRIVACY/AuthenticationSettings.csv", [
   "AdminMultiFactorMethod,TOTP,المصادقة الثنائية عبر تطبيق TOTP",
   "AdminBootstrapMethod,CLI_ONE_TIME,إنشاء أول مدير عبر أمر CLI لمرة واحدة ويُعطَّل بعد وجود مدير نظام",
   "EmailRequiredForOperation,FALSE,لا يشترط البريد الإلكتروني لتشغيل النظام في المرحلة الأولى"]),
 ("02 WEBSITE CONFIGURATION/DesignSettings.csv", [
   "ArabicFontFallback,\"Tahoma, system-ui, sans-serif\",خطوط احتياطية عند تعذر تحميل الخط العربي",
   "ArabicFontSource,SELF_HOSTED_FONTSOURCE,الخط يُستضاف ذاتياً عبر حزمة @fontsource دون خدمات خارجية"]),
]
def rd(p): return open(os.path.join(ROOT,p),"rb").read().decode("utf-8")
def wr(p,t): open(os.path.join(ROOT,p),"wb").write(t.encode("utf-8"))
def backup(p):
    dst=os.path.join(BK,p)
    if not os.path.exists(dst):
        os.makedirs(os.path.dirname(dst),exist_ok=True); shutil.copy2(os.path.join(ROOT,p),dst)
for f in sorted({e[0] for e in EDITS}|{a[0] for a in APPEND}): backup(f)
for f,old,new,d in EDITS:
    t=rd(f)
    if new in t and old not in t: print("already applied",d,f); continue
    assert t.count(old)==1,(f,d,"old text not found exactly once")
    wr(f,t.replace(old,new)); print("applied",d,f)
for f,rows in APPEND:
    t=rd(f); nl="\r\n" if "\r\n" in t else "\n"
    for r in rows:
        key=r.split(",")[0]+","
        if ("\n"+key) in ("\n"+t.replace("\r\n","\n")): print("exists",key); continue
        t=t.rstrip("\r\n")+nl+r
    wr(f,t)
# new file: role-permission matrix (A-12)
M={
 "ROLE-001":[f"PER-{i:03d}" for i in range(1,24)],
 "ROLE-002":["PER-001","PER-005","PER-006","PER-007","PER-008","PER-009","PER-010","PER-011","PER-012","PER-013","PER-014","PER-015","PER-019","PER-020","PER-021","PER-022","PER-023"],
 "ROLE-003":["PER-001","PER-005","PER-006","PER-007","PER-008","PER-009","PER-022"],
 "ROLE-004":["PER-001","PER-010","PER-011","PER-012","PER-022"],
 "ROLE-005":["PER-001","PER-013","PER-014"],
 "ROLE-006":["PER-001","PER-005","PER-006","PER-022"],
 "ROLE-007":["PER-001","PER-005"],
}
out=["RoleID,PermissionID,Notes"]+[f"{r},{p}," for r,ps in M.items() for p in ps]
p="04 ADMIN MANAGEMENT/RolePermissions.csv"
if not os.path.exists(os.path.join(ROOT,p)):
    wr(p,"\n".join(out)+"\n"); print("created",p,len(out)-1,"rows")
