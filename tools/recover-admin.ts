/**
 * Manual admin recovery CLI (decision A-13, phase 1 — no e-mail needed). See docs/ADMIN_RECOVERY.md.
 *   MFA_ENCRYPTION_KEY=... DATABASE_URL=... npx tsx tools/recover-admin.ts
 * NOT executed in the offline build sandbox (needs argon2 + PostgreSQL).
 */
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { completeRecovery, generateTotpSecret, otpauthUri, type RecoveryDb } from "../src/lib/admin/bootstrap";
import { hashPassword, verifyPassword } from "../src/lib/auth/hash";
import { keyFromEnv } from "../src/lib/auth/secret-box";

async function ask(q: string, hidden = false): Promise<string> {
  let muted = false; const out = new Writable({ write(c, _e, cb) { if (!muted) process.stdout.write(c); cb(); } });
  const rl = createInterface({ input: process.stdin, output: out, terminal: true }); const p = rl.question(q); muted = hidden; const a = await p; rl.close(); if (hidden) process.stdout.write("\n"); return a;
}
async function main() {
  const key = keyFromEnv(); const { PrismaClient } = await import("@prisma/client"); const prisma = new PrismaClient();
  const db: RecoveryDb = {
    async findAdmin(w) { const r = await prisma.$queryRaw<{ id: string; status: string }[]>`SELECT id::text, account_status AS status FROM admin_users WHERE lower(username) = lower(${w}) OR lower(email) = lower(${w})`; return r[0] ?? null; },
    async passwordWasUsedBefore(id, pw) { const rows = await prisma.$queryRaw<{ password_hash: string }[]>`SELECT password_hash FROM admin_password_history WHERE user_id = ${id}::uuid ORDER BY created_at DESC LIMIT 5`; for (const r of rows) if (await verifyPassword(r.password_hash, pw)) return true; return false; },
    async applyRecovery(id, r) {
      await prisma.$transaction([
        prisma.$executeRaw`UPDATE admin_users SET password_hash = ${r.passwordHash}, mfa_enabled = TRUE, mfa_secret_encrypted = ${r.mfaSecretSealed}, mfa_last_step = ${r.mfaLastStep}, failed_login_count = 0, locked_until = NULL, account_status = 'ACTIVE', password_changed_at = now(), updated_at = now() WHERE id = ${id}::uuid`,
        prisma.$executeRaw`INSERT INTO admin_password_history (user_id, password_hash) VALUES (${id}::uuid, ${r.passwordHash})`,
        prisma.$executeRaw`UPDATE admin_sessions SET revoked_at = now() WHERE user_id = ${id}::uuid AND revoked_at IS NULL`,
        prisma.$executeRaw`INSERT INTO admin_activity_logs (user_id, action_type, module, target_id, description, result) VALUES (NULL, 'MANUAL_ACCOUNT_RECOVERY', 'Users', ${id}, 'Password and TOTP replaced via server CLI; sessions revoked', 'SUCCESS')`,
      ]);
    },
  };
  const who = await ask("اسم المستخدم أو البريد للحساب المراد استعادته: ");
  if ((await ask(`اكتب RECOVER ${who} للتأكيد: `)) !== `RECOVER ${who}`) { console.error("أُلغي."); process.exit(1); }
  const pw = await ask("كلمة المرور الجديدة: ", true); if (pw !== (await ask("أعد كتابتها: ", true))) { console.error("غير متطابقتين."); process.exit(1); }
  const secret = generateTotpSecret(); console.log("\nأضف الحساب إلى تطبيق المصادقة (جديد، يُعرض مرة واحدة):\n" + otpauthUri(secret, who, "Scholarships Calculator Admin") + "\nالمفتاح: " + secret + "\n");
  const res = await completeRecovery(db, hashPassword, key, who, pw, secret, (await ask("الرمز المكوّن من 6 أرقام: ")).trim());
  if (!res.ok) { console.error("فشلت الاستعادة: " + res.reason); process.exit(1); }
  console.log("تمت الاستعادة. أُبطلت كل الجلسات القديمة وسُجّلت العملية في سجل النشاط."); await prisma.$disconnect();
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
