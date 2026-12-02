/** Policy from PasswordPolicy.csv: length >= 12, block common/weak passwords; no composition rules (A-14, NIST-style). */
const COMMON = new Set(["password", "password1", "123456789012", "qwertyuiop12", "admin", "administrator", "letmein", "welcome", "iloveyou", "changeme"]);
export interface PolicyIssue { code: string; messageAr: string }

export function checkPassword(pw: string, ctx: { username?: string; email?: string; minLength?: number } = {}): PolicyIssue[] {
  const issues: PolicyIssue[] = []; const min = ctx.minLength ?? 12;
  if ([...pw].length < min) issues.push({ code: "TOO_SHORT", messageAr: `يجب ألا تقل كلمة المرور عن ${min} حرفاً.` });
  const lower = pw.toLowerCase();
  if ([...COMMON].some((c) => lower.includes(c))) issues.push({ code: "COMMON", messageAr: "كلمة المرور شائعة أو ضعيفة." });
  if (/^(.)\1+$/.test(pw)) issues.push({ code: "REPEATED", messageAr: "لا يجوز تكرار حرف واحد." });
  for (const part of [ctx.username, ctx.email?.split("@")[0]]) {
    if (part && part.length >= 4 && lower.includes(part.toLowerCase())) issues.push({ code: "CONTAINS_IDENTITY", messageAr: "لا تضمّن اسم المستخدم أو البريد في كلمة المرور." });
  }
  return issues;
}
