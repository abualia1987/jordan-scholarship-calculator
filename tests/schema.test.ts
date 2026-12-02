import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseTables, generate } from "../tools/sql-to-prisma";
import { buildSeed } from "../tools/generate-seed-sql";

const ROOT = resolve(import.meta.dirname, "..");
const sql = readFileSync(resolve(ROOT, "prisma/migrations/20261202000000_init/migration.sql"), "utf8");
const tables = parseTables(sql);
const T = new Map(tables.map((t) => [t.name, t]));

describe("prisma schema <-> migration", () => {
  test("46 tables parsed, each with a primary key", () => { assert.equal(tables.length, 46); for (const t of tables) assert.ok(t.pk.length > 0, t.name); });
  test("prisma/schema.prisma is exactly what the generator produces (no drift)", () => assert.equal(readFileSync(resolve(ROOT, "prisma/schema.prisma"), "utf8"), generate(ROOT)));
  test("one model per table, one field per column", () => {
    const s = readFileSync(resolve(ROOT, "prisma/schema.prisma"), "utf8");
    assert.equal((s.match(/^model /gm) ?? []).length, tables.length);
    for (const t of tables) assert.ok(s.includes(`@@map("${t.name}")`), t.name);
    const cols = tables.reduce((n, t) => n + t.cols.length, 0); const fields = (s.match(/^  [a-z]\w* [A-Z]/gm) ?? []).length; assert.equal(fields, cols);
  });
});

describe("seed.sql <-> migration", () => {
  const seed = buildSeed();
  test("committed seed.sql is current", () => assert.equal(readFileSync(resolve(ROOT, "prisma/seed/seed.sql"), "utf8"), seed));
  test("every INSERT targets an existing table with existing columns and covers all required columns", () => {
    const re = /^INSERT INTO (\w+) \(([^)]*)\) VALUES/gm; let m: RegExpExecArray | null; let n = 0;
    while ((m = re.exec(seed))) {
      n++; const t = T.get(m[1]!); assert.ok(t, "unknown table " + m[1]); const cols = m[2]!.split(",").map((c) => c.trim());
      for (const c of cols) assert.ok(t.cols.some((x) => x.name === c), `${t.name}.${c} does not exist`);
      for (const c of t.cols) if (c.notNull && c.def === null && !cols.includes(c.name)) assert.fail(`${t.name}.${c.name} is NOT NULL without default but not provided`);
    }
    assert.equal(n, 24);
  });
  test("foreign-key-ordered: parents inserted before children", () => {
    const order = [...seed.matchAll(/^INSERT INTO (\w+)/gm)].map((x) => x[1]!);
    const before = (a: string, b: string) => assert.ok(order.indexOf(a) < order.indexOf(b), `${a} before ${b}`);
    before("regions", "governorates"); before("governorates", "districts"); before("districts", "campuses"); before("institutions", "campuses");
    before("grading_systems", "institution_grading_systems"); before("campuses", "institution_grading_systems"); before("academic_years", "scoring_categories");
    before("admin_roles", "admin_role_permissions"); before("admin_permissions", "admin_role_permissions");
  });
  test("seed contains the corrected campus, the NULL honorary rule, no secrets and no password hashes", () => {
    assert.match(seed, /'CAMP-001', 'UJ_MAIN'[^\n]*'INST-001', 'GOV-001', 'DIS-004'/);
    assert.match(seed, /honorary_district_rule[\s\S]*?\('AY-2026-2027', NULL,/);
    assert.ok(!/\$argon2(id)?\$|PRIVATE KEY|SECRET\s*=|\bpassword\s*=\s*['"]/i.test(seed));
    assert.equal((seed.match(/\('INST-\d{3}'/g) ?? []).length, 31); assert.equal((seed.match(/\('CAMP-\d{3}', '/g) ?? []).length, 33);
  });
});
