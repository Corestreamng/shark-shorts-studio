import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDirection, contrast, ensureContrast, type Direction } from "../src/pipeline/direction.ts";

const fb: Direction = { concept: "fb", mode: "dark", palette: { ground: "#07080b", ink: "#ecebe6", accent: "#e3a857", accent2: "#7fd0e0", dim: "#8a8f99", grid: "#2e323a" }, fonts: { caption: "EB Garamond", value: "EB Garamond", label: "IBM Plex Mono" }, captionStyle: "serif-fill", motif: "plain", drawingNotes: "", at: "", provider: "x" };

test("contrast maths matches WCAG reference points", () => {
  assert.ok(Math.abs(contrast("#000000", "#ffffff") - 21) < 0.01);
  assert.ok(Math.abs(contrast("#777777", "#ffffff") - 4.48) < 0.05);
});

test("illegible colours are repaired toward legibility, and the repair is recorded", () => {
  const d = cleanDirection({ mode: "light", palette: { ground: "#f4f1ea", ink: "#cfcac0", accent: "#f2e6a0", accent2: "#bfe3ea", dim: "#e0ddd5", grid: "#e6e2d8" } }, fb);
  assert.ok(contrast(d.palette.ink, d.palette.ground) >= 7);
  assert.ok(contrast(d.palette.accent, d.palette.ground) >= 3.5);
  assert.ok(contrast(d.palette.dim, d.palette.ground) >= 4.5);
  assert.ok(d.repairs && d.repairs.length >= 3);
});

test("the declared mode is enforced and unknown fonts/motifs fall back", () => {
  const d = cleanDirection({ mode: "dark", palette: { ground: "#f0f0f0" }, fonts: { caption: "Comic Sans MS", value: "Playfair Display", label: "Papyrus" }, motif: "lava", captionStyle: "wobbly" }, fb);
  assert.ok(contrast(d.palette.ground, "#000000") < 2);
  assert.equal(d.fonts.caption, "EB Garamond");
  assert.equal(d.fonts.value, "Playfair Display");
  assert.equal(d.fonts.label, "IBM Plex Mono");
  assert.equal(d.motif, "plain");
  assert.equal(d.captionStyle, "serif-fill");
});

test("ensureContrast leaves good colours alone", () => {
  assert.equal(ensureContrast("#ecebe6", "#07080b", 7), "#ecebe6");
});
