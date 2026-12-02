import { writeFileSync } from "node:fs";
import { FINDINGS } from "./audit-findings";

const label = { CORRECTED: "صُحّح في الاستيراد (الأصل لم يُعدَّل)", DECISION_NEEDED: "⛔ ما زال يحتاج قراراً", RESOLVED: "✅ قرار معتمد ومطبَّق", INFO: "معلومة" } as const;
const sev = { ERROR: "خطأ", WARNING: "تحذير", INFO: "معلومة" } as const;
const by = (s: string) => FINDINGS.filter((f) => f.status === s);

let md = `# تقرير فحص البيانات والتعارضات الداخلي\n\nآخر تحديث: 2026-12-02 (بعد اعتماد قرارات اللجنة). مولَّد آلياً من \`tools/audit-findings.ts\` — عدد البنود: ${FINDINGS.length}.\nلم تُحذف أو تُستبدل أي ملفات أصلية: كل ملف عُدّل له نسخة في \`data/_backup-originals/2026-12-02/\` (مطابقة لبصمات \`data/SOURCE_CHECKSUMS.sha256\`)، والبصمات الحالية في \`data/CURRENT_CHECKSUMS.sha256\`. التعديلات مطبّقة بسكربت قابل لإعادة التشغيل: \`tools/apply-decisions.py\`.\n\n`;
md += `## ملخص\n\n- قرارات معتمدة ومطبَّقة: **${by("RESOLVED").length}**\n- بنود ما زالت تحتاج قراراً: **${by("DECISION_NEEDED").length}** (${by("DECISION_NEEDED").map((f) => f.id).join("، ")})\n- إصلاحات هيكلية عند الاستيراد: **${by("CORRECTED").length}**\n- معلومات: **${by("INFO").length}**\n\n`;
md += `## القرارات المطبَّقة\n\n| # | الموضوع | ما نُفّذ فعلاً |\n|---|---|---|\n` + by("RESOLVED").map((f) => `| ${f.id} | ${f.titleAr} | ${f.appliedInAr} |`).join("\n") + "\n\n";
md += `## بنود ما زالت مفتوحة\n\n| # | الخطورة | الموضوع | المطلوب |\n|---|---|---|---|\n` + by("DECISION_NEEDED").map((f) => `| ${f.id} | ${sev[f.severity]} | ${f.titleAr} | ${f.neededAr ?? ""} |`).join("\n") + "\n\n";
md += `## التفاصيل\n\n`;
for (const f of FINDINGS) {
  md += `### ${f.id} — ${f.titleAr}\n\n- **الملف/المجال:** ${f.area}\n- **الخطورة:** ${sev[f.severity]}\n- **الحالة:** ${label[f.status]}\n- **التفصيل:** ${f.detailAr}\n- **المتأثر:** ${f.affectsAr}\n${f.resolutionAr ? `- **القرار:** ${f.resolutionAr}\n- **ما طُبّق:** ${f.appliedInAr}\n` : f.neededAr ? `- **المطلوب:** ${f.neededAr}\n` : ""}\n`;
}
writeFileSync("docs/DATA_AUDIT_REPORT.md", md);
console.log("written", md.length);
