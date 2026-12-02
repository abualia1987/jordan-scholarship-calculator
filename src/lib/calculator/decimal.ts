/**
 * Exact rational arithmetic on BigInt.
 * The spec forbids early rounding (e.g. 4.2 -> 4 conversion, 48 + 5.04*(x-50)),
 * so every intermediate value is kept exact and only the final display is rounded.
 */
export class Rat {
  readonly n: bigint;
  readonly d: bigint;

  private constructor(n: bigint, d: bigint) {
    if (d === 0n) throw new RangeError("Division by zero");
    if (d < 0n) { n = -n; d = -d; }
    const g = gcd(n < 0n ? -n : n, d);
    this.n = n / g;
    this.d = d / g;
  }

  static of(n: bigint, d: bigint = 1n): Rat { return new Rat(n, d); }

  /** Parse a plain decimal literal such as "7.2", "-3", "0.05". No exponents. */
  static parse(text: string): Rat {
    const m = /^([+-])?(\d+)(?:\.(\d+))?$/.exec(text.trim());
    if (!m) throw new SyntaxError(`Invalid decimal literal: "${text}"`);
    const sign = m[1] === "-" ? -1n : 1n;
    const frac = m[3] ?? "";
    return new Rat(sign * BigInt(m[2]! + frac), 10n ** BigInt(frac.length));
  }

  /** Parse either a decimal ("7.2") or an exact fraction string produced by toString() ("1190/3"). */
  static fromExact(text: string): Rat {
    const m = /^(-?\d+)\/(\d+)$/.exec(text.trim());
    return m ? new Rat(BigInt(m[1]!), BigInt(m[2]!)) : Rat.parse(text);
  }

  /** Convert a JS number via its shortest round-trip decimal string (2.4 -> 2.4, not 2.3999999...). */
  static fromNumber(x: number): Rat {
    if (!Number.isFinite(x)) throw new RangeError("Non-finite number");
    const s = String(x);
    if (/e/i.test(s)) {
      // expand exponent form
      const [mant, exp] = s.toLowerCase().split("e") as [string, string];
      const e = parseInt(exp, 10);
      const base = Rat.parse(mant);
      return e >= 0 ? base.mul(Rat.of(10n ** BigInt(e))) : base.div(Rat.of(10n ** BigInt(-e)));
    }
    return Rat.parse(s);
  }

  add(o: Rat): Rat { return new Rat(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o: Rat): Rat { return new Rat(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o: Rat): Rat { return new Rat(this.n * o.n, this.d * o.d); }
  div(o: Rat): Rat { return new Rat(this.n * o.d, this.d * o.n); }
  neg(): Rat { return new Rat(-this.n, this.d); }

  cmp(o: Rat): -1 | 0 | 1 {
    const l = this.n * o.d, r = o.n * this.d;
    return l < r ? -1 : l > r ? 1 : 0;
  }
  lt(o: Rat) { return this.cmp(o) < 0; }
  lte(o: Rat) { return this.cmp(o) <= 0; }
  gt(o: Rat) { return this.cmp(o) > 0; }
  gte(o: Rat) { return this.cmp(o) >= 0; }
  eq(o: Rat) { return this.cmp(o) === 0; }
  min(o: Rat) { return this.lte(o) ? this : o; }
  max(o: Rat) { return this.gte(o) ? this : o; }

  /** Round half away from zero to `places` decimals; returns a decimal string. */
  toFixed(places: number): string {
    const scale = 10n ** BigInt(places);
    const num = this.n * scale;
    const neg = num < 0n;
    const abs = neg ? -num : num;
    let q = abs / this.d;
    const r = abs % this.d;
    if (r * 2n >= this.d) q += 1n;
    const s = q.toString().padStart(places + 1, "0");
    const intPart = s.slice(0, s.length - places) || "0";
    const frac = places > 0 ? "." + s.slice(s.length - places) : "";
    return (neg && q !== 0n ? "-" : "") + intPart + frac;
  }

  /** Rounded number for display/JSON (default 2 decimals, half away from zero). */
  toNumber(places = 2): number { return Number(this.toFixed(places)); }

  toString(): string { return this.d === 1n ? this.n.toString() : `${this.n}/${this.d}`; }
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) { [a, b] = [b, a % b]; }
  return a === 0n ? 1n : a;
}
