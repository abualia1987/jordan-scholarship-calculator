import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s) — the profile every authenticator app supports. */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const b of buf) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Buffer {
  const clean = s.replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0, value = 0; const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch); if (i < 0) throw new Error("invalid base32");
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
export function generateTotpSecret(bytes = 20): string { return base32Encode(randomBytes(bytes)); }

export function hotp(secret: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", secret).update(msg).digest();
  const o = h[h.length - 1]! & 15;
  const code = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(code % 10 ** digits).padStart(digits, "0");
}
export function totp(secretB32: string, timeMs = Date.now(), step = 30, digits = 6): string {
  return hotp(base32Decode(secretB32), Math.floor(timeMs / 1000 / step), digits);
}
/** Accepts the current step ±window (clock drift). Constant-time compare. Returns the matched step or null (for replay protection). */
export function verifyTotp(secretB32: string, token: string, timeMs = Date.now(), window = 1, step = 30): number | null {
  if (!/^\d{6}$/.test(token)) return null;
  const secret = base32Decode(secretB32); const now = Math.floor(timeMs / 1000 / step);
  for (let w = -window; w <= window; w++) {
    const expect = Buffer.from(hotp(secret, now + w)); const got = Buffer.from(token);
    if (timingSafeEqual(expect, got)) return now + w;
  }
  return null;
}
export function otpauthUri(secretB32: string, account: string, issuer: string): string {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}
