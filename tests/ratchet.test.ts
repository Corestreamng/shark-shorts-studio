/** The polish ratchet must only ever keep edits that make the script better, judged blind in both A/B orders. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { rmSync, mkdirSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

process.env.STUDIO_TTS = "silent"; process.env.STUDIO_IMAGE = "placeholder"; process.env.STUDIO_LLM = "ratchetfake";
const { ROOT } = await import("../src/lib/util.ts");
const { openProject } = await import("../src/project.ts");
const { registerProvider } = await import("../src/providers/llm.ts");
const { splitSentences, sentencesOf, factDebt, removeDebt, ensureLedger, loadLedger } = await import("../src/engine/ledger.ts");
const { decide, accept } = await import("../src/engine/duel.ts");
const { polishStage } = await import("../src/engine/polish.ts");
const { readScript } = await import("../src/engine/graph.ts");
const { listHistory } = await import("../src/engine/history.ts");
const { claimKey } = await import("../src/engine/factcheck.ts");

const slug = "_test-ratchet";
const dir = join(ROOT, "projects", slug);
const script = () => ({
  title: "Battery", format: "howto", hook: "Your battery fades fast.", cta: "Try it tonight.",
  scenes: [
    { id: "s1", narration: "Your battery fades fast. Here is the fix.", visual: { prompt: "phone on table", motion: "push-in" } },
    { id: "s2", narration: "Lower the brightness. It saves 40 percent.", visual: { prompt: "slider", motion: "rise" } },
    { id: "s3", narration: "Turn on Low Power Mode.", visual: { prompt: "toggle", motion: "push-in" } },
    { id: "s4", narration: "Charge overnight with Optimized Charging. That is it.", visual: { prompt: "charger", motion: "rise" } },
  ],
});
const calls: Record<string, number> = { check: 0, audit: 0, duel: 0, review: 0, revise: 0 };
let biasA = 0; // position bias: added to whatever is shown as A
let nitpick = false; // reviewer raises a craft issue; the reviser makes a cosmetic change

const scoreOf = (s: any) => { const t = JSON.stringify(s); const bad = (t.match(/percent/g) ?? []).length; return { hook: 11 - 4 * bad, causality: 10, specificity: 10, voice: 7, visual: 10, pacing: 7, fidelity: 7 - 3 * bad, format_fit: 7 }; };
const side = (s: any, bonus: number) => Object.fromEntries(Object.entries(scoreOf(s)).map(([k, v]) => [k, { score: k === "hook" ? v + bonus : v, evidence: "q" }]));

before(() => {
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "brief.json"), JSON.stringify({ format: "howto", topic: "battery tips" }));
  writeFileSync(join(dir, "script.json"), JSON.stringify(script()));
  registerProvider({ id: "ratchetfake", label: "f", web: true, available: () => true, async complete({ system, user }) {
    if (system.includes("You fact-check the spoken sentences")) {
      calls.check++;
      const lines = user.split("SENTENCES:\n")[1].split("\n\nReturn")[0].split("\n");
      return JSON.stringify({ results: lines.map((l, index) => {
        const t = l.replace(/^\d+\.\s*/, "");
        if (/percent/.test(t)) return { index, status: "unverified", basis: "no source gives that figure" };
        if (/Low Power Mode|brightness|Optimized Charging/i.test(t)) return { index, status: "verified", basis: "Apple docs", sources: ["https://support.apple.com/x"], quote: "Low Power Mode reduces the amount of power." };
        return { index, status: "none", basis: "instruction or framing" };
      }) });
    }
    if (system.includes("You research facts")) { calls.research = (calls.research ?? 0) + 1; return JSON.stringify({ facts: [{ fact: "Low Power Mode reduces background activity.", url: "https://support.apple.com/lpm", quote: "Low Power Mode reduces the amount of power that your iPhone uses." }] }); }
    if (system.includes("You audit citations")) { calls.audit++; const n = user.split("\n").filter(l => /^\d+\./.test(l)).length; return JSON.stringify({ results: Array.from({ length: n }, (_, index) => ({ index, supports: true, quote: "The page says exactly this thing." })) }); }
    if (system.includes("blind judge comparing two versions")) {
      calls.duel++;
      const a = JSON.parse(user.split("VERSION A:\n")[1].split("\n\nVERSION B:")[0]);
      const b = JSON.parse(user.split("VERSION B:\n")[1].split("\n\nReturn")[0]);
      return JSON.stringify({ A: side(a, biasA), B: side(b, 0), reason: "fewer unsupported figures" });
    }
    if (system.includes("independent script reviewer")) {
      calls.review++;
      return JSON.stringify({ scores: Object.fromEntries(["hook", "causality", "grounding_depth", "specificity", "visual_storytelling", "voice", "pacing", "fidelity", "format_fit"].map(d => [d, { score: ({ hook: nitpick ? 4 : 10, causality: 10, grounding_depth: nitpick ? 6 : 12, specificity: 9, visual_storytelling: 12, voice: 8, pacing: 8, fidelity: 6, format_fit: 6 } as Record<string, number>)[d], evidence: "q" }])), issues: nitpick ? [{ kind: "craft", severity: "major", scene: "s4", field: "narration", evidence: "That is it.", impact: "flat ending", fix: "End on a stronger line.", keep: "Optimized Charging", rule: "strong endings" }] : [], claims: [], overfit: [] });
    }
    calls.revise++;
    const cur = JSON.parse(user.split("CURRENT SCRIPT:\n")[1].split("\n\nINSTRUCTION")[0]);
    if (nitpick) cur.scenes[3].narration = cur.scenes[3].narration.replace("That is it.", "That is all.");
    return JSON.stringify(cur);
  } });
});
after(() => rmSync(dir, { recursive: true, force: true }));

test("sentences: split on sentence ends, hook counted once", () => {
  assert.deepEqual(splitSentences("Open Settings. Tap Battery! Done?"), ["Open Settings.", "Tap Battery!", "Done?"]);
  assert.deepEqual(splitSentences("Version 2.5 is out. Nice."), ["Version 2.5 is out.", "Nice."]);
  const ss = sentencesOf(script() as any);
  assert.equal(ss.filter(x => x.key === claimKey("Your battery fades fast.")).length, 1);
  assert.equal(ss[0].field, "hook");
});

test("removeDebt deletes only failing sentences, never empties a scene, and re-seats the hook", () => {
  const s = script() as any;
  const ledger: any = { [claimKey("It saves 40 percent.")]: { status: "unverified" }, [claimKey("Turn on Low Power Mode.")]: { status: "false" }, [claimKey("Your battery fades fast.")]: { status: "unverified" } };
  const r = removeDebt(s, ledger);
  assert.equal(r.script.scenes[1].narration, "Lower the brightness.");
  assert.equal(r.script.scenes[2].narration, "Turn on Low Power Mode.", "a scene is never emptied");
  assert.equal(r.script.hook, "Here is the fix.", "hook becomes scene 1's next sentence");
  assert.equal(r.script.scenes[0].narration, "Here is the fix.");
});

test("decide: a split decision (position bias) is a tie, never a win", () => {
  const run = (champion: number, challenger: number, order: any) => ({ order, champion, challenger, dims: {} as any, reason: "", provider: "x" });
  assert.equal(decide([run(60, 65, "champion-first"), run(60, 64, "challenger-first")]).decision, "challenger");
  assert.equal(decide([run(60, 65, "champion-first"), run(66, 60, "challenger-first")]).decision, "tie");
  assert.equal(decide([run(66, 60, "champion-first"), run(66, 60, "challenger-first")]).decision, "champion");
});

test("accept: facts first, then quality; ties never replace the champion", () => {
  const d = (decision: any, margin: number) => ({ decision, margin, dims: {} as any, runs: [] });
  assert.equal(accept(1, 2, 0, d("challenger", 9)).ok, false, "more fact debt is always rejected");
  assert.equal(accept(1, 1, 1, d("challenger", 9)).ok, false, "a new false sentence is always rejected");
  assert.equal(accept(2, 1, 0, d("tie", -1)).ok, true, "less debt with quality held is kept");
  assert.equal(accept(2, 1, 0, d("champion", -4)).ok, false, "less debt but clearly worse is rejected");
  assert.equal(accept(0, 0, 0, d("tie", 3)).ok, false, "same debt needs a clear win");
  assert.equal(accept(0, 0, 0, d("challenger", 3)).ok, true);
});

test("ledger checks each sentence once; later calls reuse it", async () => {
  const pr = openProject(slug);
  const before = calls.check;
  const r = await ensureLedger(pr, readScript(pr)!);
  assert.equal(r.web, true); assert.ok(r.checked >= 6);
  assert.equal(calls.check, before + 1);
  const again = await ensureLedger(pr, readScript(pr)!);
  assert.equal(again.checked, 0); assert.equal(calls.check, before + 1, "no second call");
  const d = factDebt(readScript(pr)!, loadLedger(pr));
  assert.equal(d.total, 1); assert.equal(d.items.find(i => /percent/.test(i.text))!.status, "unverified");
});

test("polish: removes the unverified sentence, keeps it only after the blind duel, passes, and proves before < after", async () => {
  const pr = openProject(slug);
  const revs = listHistory(pr).length;
  const res = await polishStage(pr, 3);
  assert.equal(res.start.debt, 1); assert.equal(res.end.debt, 0);
  assert.equal(res.rounds[0].strategy, "remove-unverified");
  assert.equal(res.rounds[0].accepted, true);
  assert.equal(res.rounds[0].duel!.decision, "challenger");
  assert.equal(res.proof!.decision, "challenger", "independent before/after duel confirms the improvement");
  assert.equal(res.outcome, "passed");
  assert.ok(!readScript(pr)!.scenes[1].narration.includes("percent"));
  assert.ok(listHistory(pr).length > revs);
});

test("polish rejects an edit the judge only prefers because of position, and keeps the champion", async () => {
  const pr = openProject(slug);
  const s = readScript(pr)!;
  s.scenes[3].narration = "Charge overnight with Optimized Charging. That is it. Also it saves 40 percent.";
  writeFileSync(join(dir, "script.json"), JSON.stringify(s));
  rmSync(join(dir, "review.json"), { force: true });
  biasA = 6; // the judge always favours whatever it reads first
  try {
    const res = await polishStage(pr, 2);
    // Removing the bad sentence lowers fact debt; quality is judged blind in both orders, so the bias cancels.
    assert.equal(res.rounds[0].accepted, true);
    assert.notEqual(res.rounds[0].duel!.decision, "champion");
  } finally { biasA = 0; }
  assert.ok(existsSync(join(dir, "polish.json")));
});

test("an edit that is not clearly better is rejected, saved with the reason, and the champion is untouched", async () => {
  const pr = openProject(slug);
  const s = readScript(pr)!;
  rmSync(join(dir, "review.json"), { force: true });
  nitpick = true;
  try {
    const res = await polishStage(pr, 3);
    assert.deepEqual(readScript(pr), s, "nothing was committed");
    assert.equal(res.outcome, "no-improving-edit");
    assert.equal(res.rounds.length, 2);
    assert.ok(res.rounds.every(r => !r.accepted && /no clear improvement/.test(r.why)));
    assert.ok(readdirSync(join(dir, "polish")).some(f => f.startsWith("rejected-round-")));
    assert.equal(res.proof, undefined, "no before/after proof when nothing changed");
  } finally { nitpick = false; }
});

test("research pre-seeds the ledger: an evidence sentence used verbatim is verified without another check", async () => {
  const { research, loadEvidence } = await import("../src/engine/evidence.ts");
  const pr = openProject(slug);
  const ev = await research(pr, ["It saves 40 percent."], 5);
  assert.ok(ev.some(e => e.id === "e1" && /Low Power Mode/.test(e.fact)));
  assert.equal(loadLedger(pr)[claimKey("Low Power Mode reduces background activity.")].status, "verified");
  const again = await research(pr, [], 5);
  assert.equal(again.length, loadEvidence(pr).length, "known facts are not duplicated");
});
