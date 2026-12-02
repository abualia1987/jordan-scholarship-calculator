/**
 * One-time CLI: creates the first SUPER_ADMIN with Argon2id password + TOTP.
 *   MFA_ENCRYPTION_KEY=$(openssl rand -base64 32) DATABASE_URL=... npx tsx tools/create-first-admin.ts
 * Refuses to run once an active super admin exists. Password is read from the TTY (never argv / env / files).
 * NOT executed in the offline build sandbox (needs argon2 + PostgreSQL) — see README "Status".
 */
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { prepareBootstrap, completeBootstrap, type BootstrapDb } from "../src/lib/admin/bootstrap";
import { hashPassword } from "../src/lib/auth/hash";
import { keyFromEnv } from "../src/lib/auth/secret-box";

async function ask(q: string, hidden = false): Promise<string> {
  let muted = false;
  const out = new Writable({ write(c, _e, cb) { if (!muted) process.stdout.write(c); cb(); } });
  const rl = createInterface({ input: process.stdin, output: out, terminal: true });
  const p = rl.question(q); muted = hidden; const a = await p; rl.close(); if (hidden) process.stdout.write("\n"); return a;
}

async function main() {
  const key = keyFromEnv();
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  const db: BootstrapDb = {
    async countActiveSuperAdmins() {
      const r = await prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM admin_users WHERE role_id = 'ROLE-001' AND account_status = 'ACTIVE'`;
      return Number(r[0]?.n ?? 0);
    },
    async insertFirstAdmin(a) {
      return prisma.$transaction(async (tx) => {
        const r = await tx.$queryRaw<{ id: string }[]>`
          INSERT INTO admin_users (full_name, email, username, password_hash, account_status, role_id, mfa_enabled, mfa_secret_encrypted, mfa_last_step, password_changed_at)
          VALUES (${a.fullName}, ${a.email}, ${a.username}, ${a.passwordHash}, 'ACTIVE', 'ROLE-001', TRUE, ${a.mfaSecretSealed}, ${a.mfaLastStep}, now()) RETURNING id::text`;
        const id = r[0]!.id;
        await tx.$executeRaw`INSERT INTO admin_password_history (user_id, password_hash) VALUES (${id}::uuid, ${a.passwordHash})`;
        await tx.$executeRaw`INSERT INTO admin_activity_logs (user_id, action_type, module, target_id, description, result) VALUES (${id}::uuid, 'BOOTSTRAP_FIRST_ADMIN', 'Users', ${id}, 'First super admin created via CLI', 'SUCCESS')`;
        return id;
      });
    },
  };
  if ((await db.countActiveSuperAdmins()) > 0) { console.error("يوجد مدير نظام فعّال بالفعل. هذا الأمر يعمل لمرة واحدة فقط. للاستعادة راجع docs/ADMIN_RECOVERY.md"); process.exit(2); }
  const input = { fullName: await ask("الاسم الكامل: "), email: await ask("البريد الإلكتروني: "), username: await ask("اسم المستخدم: "), password: await ask("كلمة المرور (12 حرفاً فأكثر): ", true) };
  if (input.password !== (await ask("أعد كتابة كلمة المرور: ", true))) { console.error("كلمتا المرور غير متطابقتين."); process.exit(1); }
  const prep = prepareBootstrap(input);
  if (!prep.ok) { console.error(prep.errors.join("\n")); process.exit(1); }
  console.log("\nأضف هذا الحساب إلى تطبيق المصادقة (يُعرض مرة واحدة فقط):\n" + prep.uri + "\nالمفتاح: " + prep.secret + "\n");
  const res = await completeBootstrap(db, hashPassword, key, input, prep.secret, (await ask("أدخل الرمز المكوّن من 6 أرقام: ")).trim());
  if (!res.ok) { console.error("فشل الإنشاء: " + res.reason); process.exit(1); }
  console.log("تم إنشاء مدير النظام: " + res.id);
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
