import { checkPassword } from "../auth/password-policy";
import { verifyTotp, generateTotpSecret, otpauthUri } from "../auth/totp";
import { seal } from "../auth/secret-box";

/**
 * One-time creation of the FIRST super admin (decision A-13): no email service needed, no password in CSV/env,
 * TOTP mandatory. Pure logic with injected IO so it is unit-testable; tools/create-first-admin.ts wires real IO.
 */
export interface BootstrapDb {
  countActiveSuperAdmins(): Promise<number>;
  insertFirstAdmin(a: { fullName: string; email: string; username: string; passwordHash: string; mfaSecretSealed: string; mfaLastStep: number }): Promise<string>;
}
export interface BootstrapInput { fullName: string; email: string; username: string; password: string }
export type BootstrapPrep = { ok: true; secret: string; uri: string } | { ok: false; errors: string[] };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function validateBootstrapInput(i: BootstrapInput): string[] {
  const e: string[] = [];
  if (i.fullName.trim().length < 2) e.push("الاسم الكامل مطلوب.");
  if (!EMAIL_RE.test(i.email)) e.push("البريد الإلكتروني غير صالح.");
  if (!/^[A-Za-z0-9._-]{4,32}$/.test(i.username)) e.push("اسم المستخدم: 4–32 حرفاً (حروف إنجليزية وأرقام . _ -).");
  e.push(...checkPassword(i.password, { username: i.username, email: i.email }).map((x) => x.messageAr));
  return e;
}
export function prepareBootstrap(i: BootstrapInput): BootstrapPrep {
  const errors = validateBootstrapInput(i); if (errors.length) return { ok: false, errors };
  const secret = generateTotpSecret(); return { ok: true, secret, uri: otpauthUri(secret, i.email, "Scholarships Calculator Admin") };
}
export async function completeBootstrap(
  db: BootstrapDb, hash: (pw: string) => Promise<string>, key: Buffer, i: BootstrapInput, secret: string, totpCode: string, now = Date.now(),
): Promise<{ ok: true; id: string } | { ok: false; reason: "ALREADY_INITIALISED" | "INVALID_INPUT" | "BAD_TOTP" }> {
  if (validateBootstrapInput(i).length) return { ok: false, reason: "INVALID_INPUT" };
  if ((await db.countActiveSuperAdmins()) > 0) return { ok: false, reason: "ALREADY_INITIALISED" };   // one-time only
  const step = verifyTotp(secret, totpCode, now); if (step === null) return { ok: false, reason: "BAD_TOTP" };  // proves the authenticator works
  const id = await db.insertFirstAdmin({ fullName: i.fullName.trim(), email: i.email.trim().toLowerCase(), username: i.username, passwordHash: await hash(i.password), mfaSecretSealed: seal(secret, key), mfaLastStep: step });
  return { ok: true, id };
}

/**
 * Manual account recovery (decision A-13). Requires shell + database access on the server (that IS the authentication
 * factor, since e-mail recovery is out of scope in phase 1). Replaces password AND TOTP secret, revokes all sessions,
 * clears lockout, and writes an audit row. Never reveals the old password/secret.
 */
export interface RecoveryDb {
  findAdmin(usernameOrEmail: string): Promise<{ id: string; status: string } | null>;
  passwordWasUsedBefore(id: string, candidate: string): Promise<boolean>;
  applyRecovery(id: string, r: { passwordHash: string; mfaSecretSealed: string; mfaLastStep: number }): Promise<void>;
}
export async function completeRecovery(
  db: RecoveryDb, hash: (pw: string) => Promise<string>, key: Buffer,
  who: string, newPassword: string, secret: string, totpCode: string, now = Date.now(),
): Promise<{ ok: true } | { ok: false; reason: "NOT_FOUND" | "WEAK_PASSWORD" | "REUSED_PASSWORD" | "BAD_TOTP" }> {
  const a = await db.findAdmin(who); if (!a) return { ok: false, reason: "NOT_FOUND" };
  if (checkPassword(newPassword, { username: who }).length) return { ok: false, reason: "WEAK_PASSWORD" };
  if (await db.passwordWasUsedBefore(a.id, newPassword)) return { ok: false, reason: "REUSED_PASSWORD" };   // last-5 history (PasswordPolicy.csv)
  const step = verifyTotp(secret, totpCode, now); if (step === null) return { ok: false, reason: "BAD_TOTP" };
  await db.applyRecovery(a.id, { passwordHash: await hash(newPassword), mfaSecretSealed: seal(secret, key), mfaLastStep: step });
  return { ok: true };
}
export { generateTotpSecret, otpauthUri };
