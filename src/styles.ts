/** Art styles (loaded live from the explainer-video repo) and drama styles (what kind of story). */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, readJson } from "./lib/util.ts";

export {
  DISPLAY_FONTS, LABEL_FONTS, MOTION_INTENSITIES, DENSITIES, STYLE_CAPTION_STYLES, ASPECTS,
  STYLE_OPTIONS_META, cleanStyleOptions, parseStyleSetFlags, resolveStyleOptions,
  listArtStyles, listCuratedArtStyles, CURATED_MAX_PER_SOURCE, listCategories, LEGACY_STYLE_ALIASES, resolveStyleId, loadArtStyle,
  validateCatalog, provenanceMarkdown,
  type ArtStyle, type CatalogMeta, type StyleOptions, type StyleCategory,
} from "./explainer/catalog.ts";

export interface DramaStyle { id: string; label: string; blurb: string; promise: string; beats: string[]; cliffhanger: string; avoid: string[] }

const dramaDir = () => join(ROOT, "styles", "drama");
export const listDramaStyles = (): DramaStyle[] =>
  readdirSync(dramaDir()).filter(f => f.endsWith(".json")).sort().map(f => readJson<DramaStyle>(join(dramaDir(), f)));

export function loadDramaStyle(id: string): DramaStyle {
  const f = join(dramaDir(), `${id}.json`);
  if (!/^[a-z0-9-]+$/.test(id) || !existsSync(f)) throw new Error(`Unknown drama style "${id}". Available: ${listDramaStyles().map(s => s.id).join(", ")}`);
  return readJson<DramaStyle>(f);
}

/** The writer's brief for a drama style, plus the shared short-drama craft rules. */
export function dramaBrief(d: DramaStyle): string {
  const craft = readFileSync(join(dramaDir(), "craft.md"), "utf8");
  return `DRAMA STYLE: ${d.label}\nPromise to the viewer: ${d.promise}\nBeats:\n${d.beats.map(b => `- ${b}`).join("\n")}\nCliffhanger: ${d.cliffhanger}\nAvoid: ${d.avoid.join("; ")}\n\n${craft}`;
}

/** Whether a drama style applies: dialogue dramas and narrated legends. */
export const usesDramaStyle = (formatId: string) => formatId === "drama" || formatId === "mythic" || formatId === "animated-story";
