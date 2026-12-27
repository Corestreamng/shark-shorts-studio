// The list of videos: one plain state each, and one page at a time with search and a state filter.
// The studio app, the hosted service and old apps all read it from here.

export type VideoState = "making" | "posted" | "draft" | "stale" | "fix" | "ready";

export const videoState = (v: { hasScript: boolean; hasVideo: boolean; upToDate: boolean; posted: boolean; qaPassed: boolean | null }, making: boolean): VideoState =>
  making ? "making"
  : v.posted && v.upToDate ? "posted"
  : !v.hasScript || !v.hasVideo ? "draft"
  : !v.upToDate ? "stale"
  : v.qaPassed === false ? "fix"
  : "ready";

/** "fix" in the filter means anything that wants attention, so out-of-date videos are found too. */
const matches = (state: string, want: string) => !want || state === want || (want === "fix" && state === "stale");

export function pageOf<T extends { state: VideoState; title?: string | null; topic?: string; slug: string; createdAt?: string }>(all: T[], query: URLSearchParams) {
  const q = (query.get("q") ?? "").trim().toLowerCase().slice(0, 100);
  const want = query.get("state") ?? "";
  const per = Math.min(50, Math.max(1, Math.floor(Number(query.get("per"))) || 20));
  const found = all
    .filter(v => matches(v.state, want) && (!q || `${v.title ?? ""} ${v.topic ?? ""} ${v.slug}`.toLowerCase().includes(q)))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || a.slug.localeCompare(b.slug));
  const pages = Math.max(1, Math.ceil(found.length / per));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(query.get("page"))) || 1));
  return { items: found.slice((page - 1) * per, page * per), total: found.length, page, per, all: all.length };
}
