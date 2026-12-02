# حاسبة نقاط المنح والقروض الداخلية 2026–2027

أداة تقديرية مستقلة وغير رسمية. تحسب النقاط فقط: لا أهلية، لا ترتيب، لا توزيع، لا تنبؤ.

## الحالة الفعلية (آخر تحديث: 2026-12-02)

**مُنفَّذ ومُختبر محلياً (123 اختباراً ناجحاً + فحص أنواع نظيف):**
- محرك الحساب (دقة كسرية، المعادلات الأربع، 4.2→4، إخوة، معونة، جغرافيا، إنساني، مجموع جزئي للشهادة غير الأردنية مع تنويه).
- قارئ CSV ومدقق العلاقات (`npm run audit:data`) وتقرير التعارضات (`docs/DATA_AUDIT_REPORT.md`).
- قرارات اللجنة المطبّقة على البيانات: A-03 وA-06 وA-07 وA-08 وA-09 وA-13 وA-12 (مع نسخ احتياطية في `data/_backup-originals/`).
- مصفوفة الأدوار والصلاحيات (أقل صلاحية، منع افتراضي)، TOTP (متجهات RFC 6238)، تشفير سر TOTP، سياسة كلمة المرور، منطق إنشاء أول مدير والاستعادة اليدوية (بقاعدة بيانات وهمية)، بناء CSP.
- مولّد `prisma/schema.prisma` من الـmigration، ومولّد `prisma/seed/seed.sql`، واختبارات تثبت التطابق (الأعمدة والجداول وترتيب المفاتيح الأجنبية).

**مكتوب لكنه لم يُشغَّل بعد (بيئة البناء بلا شبكة ولا PostgreSQL) — شغّله أولاً في Codespaces وبلّغ عن أي خطأ:**
`migration.sql` على PostgreSQL، `prisma validate/generate`، تحميل `seed.sql`، `tools/create-first-admin.ts` و`tools/recover-admin.ts` (Argon2id حقيقي)، `src/lib/auth/hash.ts`، وفحص `npm run typecheck:full`.

**غير مُنفَّذ بعد:** تطبيق Next.js (صفحات الطالب، API، صفحة النتيجة وتحميل الصورة/PDF)، لوحة الإدارة بكل وحداتها (بما فيها تعديل حد الطلبات من الواجهة، إدارة الأدوار)، تسجيل الدخول والجلسات وCSRF وRate Limiting، التحليلات، PWA، سياسة الخصوصية، النسخ الاحتياطية، استيراد بقية ملفات الإعدادات القائمية (المحتوى، التنقل، الأسئلة…)، ونشر الإنتاج. تثبيت الخط IBM Plex Sans Arabic عبر `@fontsource` لم يُجرَّب.

## التشغيل في GitHub Codespaces
1. افتح المستودع في Codespaces؛ يشغّل `.devcontainer/setup.sh` تلقائياً (Node 22 + PostgreSQL 16، يثبّت الحزم ويشغّل الاختبارات).
2. `npm run db:setup` (يتحقق من schema ويطبّق الـmigration ويحمّل البيانات).
3. `MFA_ENCRYPTION_KEY=$(openssl rand -base64 32) npm run admin:create` ثم راجع `docs/ADMIN_RECOVERY.md`.

## أوامر مفيدة
    npm test                 # كل الاختبارات
    npm run typecheck        # الأجزاء النقية (بدون حزم خارجية)
    npm run typecheck:full   # كل الملفات (بعد التثبيت)
    npm run audit:data       # فحص CSV والعلاقات
    npm run audit:report     # يعيد توليد docs/DATA_AUDIT_REPORT.md
    npm run schema:gen       # يعيد توليد prisma/schema.prisma من migration.sql
    npm run seed:sql         # يعيد توليد prisma/seed/seed.sql من CSV

## ملاحظات تصميم
- ملفات CSV الأصلية لا تُحذف؛ التعديلات تتم بـ`tools/apply-decisions.py` (قابل لإعادة التشغيل) بعد نسخ احتياطي. بصمات الأصل: `data/SOURCE_CHECKSUMS.sha256`، والحالية: `data/CURRENT_CHECKSUMS.sha256`.
- الـmigration هي مصدر الحقيقة للقيود التي لا يعبّر عنها Prisma (CHECK، فهارس جزئية، محفزات منع التعديل). استخدم `prisma migrate deploy` وليس `migrate dev`.
- الشهادة غير الأردنية: لا نقاط جغرافية ولا مجموع نهائي (`partialNoticeAr` يجب عرضه بجانب المجموع الجزئي).
- لا أسرار في الكود أو CSV؛ كلها متغيرات بيئة (`.env.example`).

## البنود المفتوحة
A-05 (ترتيب الأسئلة)، A-10 (مزود الاستضافة)، A-11 (أسماء كليتين). التفاصيل في `docs/DATA_AUDIT_REPORT.md`.
