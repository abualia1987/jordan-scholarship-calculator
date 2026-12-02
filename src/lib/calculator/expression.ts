import { Rat } from "./decimal";

/**
 * Safe evaluator for the formulas stored in AcademicScoringRules.Formula,
 * e.g. "48 + 7.2 * (Average - 65)". Supports numbers, identifiers, + - * / and
 * parentheses, with exact rational arithmetic. NEVER uses eval/Function, because
 * formulas are editable from the admin panel.
 */
type Tok =
  | { t: "num"; v: Rat }
  | { t: "id"; v: string }
  | { t: "op"; v: "+" | "-" | "*" | "/" }
  | { t: "(" } | { t: ")" };

const MAX_LEN = 200;

function tokenize(src: string): Tok[] {
  if (src.length > MAX_LEN) throw new SyntaxError("Formula too long");
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i; while (j < src.length && /[0-9.]/.test(src[j]!)) j++;
      out.push({ t: "num", v: Rat.parse(src.slice(i, j)) }); i = j; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i; while (j < src.length && /[A-Za-z0-9_]/.test(src[j]!)) j++;
      out.push({ t: "id", v: src.slice(i, j) }); i = j; continue;
    }
    if (c === "×") { out.push({ t: "op", v: "*" }); i++; continue; }
    if ("+-*/".includes(c)) { out.push({ t: "op", v: c as "+" | "-" | "*" | "/" }); i++; continue; }
    if (c === "(") { out.push({ t: "(" }); i++; continue; }
    if (c === ")") { out.push({ t: ")" }); i++; continue; }
    throw new SyntaxError(`Unexpected character "${c}" in formula`);
  }
  return out;
}

export function evaluateFormula(src: string, vars: Record<string, Rat>): Rat {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];

  function parseExpr(): Rat {
    let v = parseTerm();
    for (let t = peek(); t && t.t === "op" && (t.v === "+" || t.v === "-"); t = peek()) {
      p++; const r = parseTerm(); v = t.v === "+" ? v.add(r) : v.sub(r);
    }
    return v;
  }
  function parseTerm(): Rat {
    let v = parseUnary();
    for (let t = peek(); t && t.t === "op" && (t.v === "*" || t.v === "/"); t = peek()) {
      p++; const r = parseUnary(); v = t.v === "*" ? v.mul(r) : v.div(r);
    }
    return v;
  }
  function parseUnary(): Rat {
    const t = peek();
    if (t && t.t === "op" && (t.v === "-" || t.v === "+")) { p++; const v = parseUnary(); return t.v === "-" ? v.neg() : v; }
    return parseAtom();
  }
  function parseAtom(): Rat {
    const t = toks[p++];
    if (!t) throw new SyntaxError("Unexpected end of formula");
    if (t.t === "num") return t.v;
    if (t.t === "id") {
      const v = vars[t.v];
      if (v === undefined) throw new ReferenceError(`Unknown variable "${t.v}" in formula`);
      return v;
    }
    if (t.t === "(") {
      const v = parseExpr();
      if (toks[p++]?.t !== ")") throw new SyntaxError("Missing closing parenthesis");
      return v;
    }
    throw new SyntaxError("Unexpected token in formula");
  }

  const result = parseExpr();
  if (p !== toks.length) throw new SyntaxError("Unexpected trailing tokens in formula");
  return result;
}
