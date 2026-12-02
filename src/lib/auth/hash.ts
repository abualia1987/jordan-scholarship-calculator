/** Argon2id only. The `argon2` package is installed in Codespaces (see .devcontainer/setup.sh); it is NOT available in the offline build sandbox. */
const OPTS = { type: 2 /* argon2id */, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const; // OWASP minimum profile
export async function hashPassword(pw: string): Promise<string> {
  const argon2 = await import("argon2"); return argon2.hash(pw, OPTS);
}
export async function verifyPassword(hash: string, pw: string): Promise<boolean> {
  if (!hash.startsWith("$argon2id$")) return false;
  const argon2 = await import("argon2"); return argon2.verify(hash, pw);
}
