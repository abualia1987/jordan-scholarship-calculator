import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** AES-256-GCM envelope for the TOTP secret at rest. Key comes ONLY from the environment (MFA_ENCRYPTION_KEY, 32 bytes base64). */
export function keyFromEnv(env: NodeJS.ProcessEnv = process.env): Buffer {
  const b64 = env.MFA_ENCRYPTION_KEY;
  if (!b64) throw new Error("MFA_ENCRYPTION_KEY is not set");
  const key = Buffer.from(b64, "base64");
  if (key.length !== 32) throw new Error("MFA_ENCRYPTION_KEY must decode to exactly 32 bytes");
  return key;
}
export function seal(plain: string, key: Buffer): string {
  const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}
export function open(sealed: string, key: Buffer): string {
  const [v, iv, tag, ct] = sealed.split(":");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("bad envelope");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64")); d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}
