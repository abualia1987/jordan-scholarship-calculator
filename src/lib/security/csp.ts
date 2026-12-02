/**
 * Content-Security-Policy builder (decision A-08).
 * Production: strict, nonce-based; NO 'unsafe-inline' and NO 'unsafe-eval'.
 * Development only: 'unsafe-eval' is added because React/Next dev tooling (fast refresh, source maps) needs it;
 * it is never emitted when isDev === false. Inline style="" attributes are therefore blocked in production:
 * app code must use classes (Tailwind) instead of inline style attributes.
 * Template source of truth: data/master-data/06 SECURITY & PRIVACY/SecurityHeaders.csv ({NONCE} placeholder).
 */
export interface CspOptions { nonce: string; isDev?: boolean; template?: string }

export const DEFAULT_CSP_TEMPLATE =
  "default-src 'self'; script-src 'self' 'nonce-{NONCE}' 'strict-dynamic'; style-src 'self' 'nonce-{NONCE}'; " +
  "img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; " +
  "form-action 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; upgrade-insecure-requests";

const NONCE_RE = /^[A-Za-z0-9+/_-]{16,}={0,2}$/;

export function buildCsp({ nonce, isDev = false, template = DEFAULT_CSP_TEMPLATE }: CspOptions): string {
  if (!NONCE_RE.test(nonce)) throw new Error("invalid CSP nonce");           // never interpolate untrusted text
  let csp = template.replaceAll("{NONCE}", nonce);
  if (isDev) csp = csp.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'").replace("; upgrade-insecure-requests", "");
  return csp;
}
