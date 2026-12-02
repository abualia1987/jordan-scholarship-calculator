import { loadMasterData } from "../src/lib/master-data/load";
import { validateMasterData } from "../src/lib/master-data/validate";
import { resolve } from "node:path";

const root = resolve(process.argv[2] ?? "data/master-data");
const { ctx, tables, corrections } = loadMasterData(root);
console.log(`Loaded ${Object.keys(tables).length} master tables from ${root}`);
console.log(`\nStructural corrections applied (${corrections.length}):`);
for (const c of corrections) console.log(`  [${c.id}] ${c.file.split("/").pop()}: ${c.description}`);
const issues = validateMasterData(ctx, tables);
console.log(`\nIntegrity issues (${issues.length}):`);
for (const i of issues) console.log(`  [${i.severity}] ${i.file}: ${i.message}`);
console.log(`\nCounts: institutions=${ctx.institutions.length} campuses=${ctx.campuses.length} districts=${ctx.districts.length} governorates=${ctx.governorates.length} regions=${ctx.regions.length}`);
process.exit(issues.some((i) => i.severity === "ERROR") ? 1 : 0);
