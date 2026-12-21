/** Bootstrap the upstream doorlessai/explainer-video engine (clone + npm install). */
import { ensureExplainerRepo, explainerRepoStatus } from "../src/explainer/repo.ts";

const root = await ensureExplainerRepo();
const status = explainerRepoStatus(root);
console.log(`explainer-video ready at ${status.root} (styles: ${status.stylesDir})`);
