/** Regenerate docs/styles/PROVENANCE.md from the live explainer-video style catalog (run: npm run styles:provenance). */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../src/lib/util.ts";
import { provenanceMarkdown, validateCatalog } from "../src/styles.ts";

const problems = validateCatalog();
if (problems.length) { console.error(problems.map(p => `✗ ${p}`).join("\n")); process.exit(1); }
mkdirSync(join(ROOT, "docs", "styles"), { recursive: true });
writeFileSync(join(ROOT, "docs", "styles", "PROVENANCE.md"), provenanceMarkdown());
console.log("docs/styles/PROVENANCE.md updated");
