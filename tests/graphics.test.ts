import { test } from "node:test";
import assert from "node:assert/strict";
import { lintGraphic, scopeGraphic } from "../src/pipeline/graphics.ts";

test("graphic lint accepts kit code and rejects unsafe or nondeterministic code", () => {
  const ok = { html: `<svg id="g-stage"></svg>`, js: `K.grid({id:"g-sheet"}); K.draw(tl,".g-gl",at(0),1); tl.fromTo("#g-x",{opacity:0},{opacity:1,duration:.4},at(2));` };
  assert.deepEqual(lintGraphic(ok, 5), []);
  const bad = (js: string, html = "<svg></svg>") => lintGraphic({ html, js }, 5);
  assert.ok(bad("fetch('x')").length);
  assert.ok(bad("var r=Math.random()").length);
  assert.ok(bad("setTimeout(()=>{},1)").length);
  assert.ok(bad("window.x=1").length);
  assert.ok(bad("while(true){}").length);
  assert.ok(bad("tl.to('#g-a',{x:1},at(9))").some(p => p.includes("past the last word")));
  assert.ok(bad("gsap.to('#g-a',{x:1})").length);
  assert.ok(bad("tl.to(", "<svg></svg>").some(p => p.includes("parse")));
  assert.ok(bad("", `<img src="https://example.com/a.png">`).some(p => p.includes("URL")));
  assert.ok(bad("", `<svg onload="x()"></svg>`).length);
});

test("graphic scoping prefixes ids, url refs and selectors per scene", () => {
  const g = scopeGraphic({ html: `<path id="g-a" fill="url(#g-grad)"/><use href="#g-a"/>`, js: `tl.to("#g-a",{x:1},at(0)); tl.to('.g-dot',{y:1},at(1));` }, "s4");
  assert.match(g.html, /id="s4-g-a"/);
  assert.match(g.html, /url\(#s4-g-grad\)/);
  assert.match(g.html, /href="#s4-g-a"/);
  assert.match(g.js, /"#s4-g-a"/);
  assert.match(g.js, /'#gfx-s4 \.g-dot'/);
});

test("graphic lint accepts K.canvas2d, K.scene3d, and K.rng deterministic helpers", () => {
  const rich = {
    html: `<svg id="g-stage" width="1080" height="1920"></svg>`,
    js: `var rand=K.rng(42); K.canvas2d(tl,function(ctx,p,t,info){ctx.fillStyle=info.colors.accent;ctx.fillRect(0,0,100*p,20);}); K.scene3d(tl,function(THREE,scene,cam){var m=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:"#ffffff"}));scene.add(m);return{m:m};},function(THREE,scene,cam,p,t,s){s.m.rotation.y=p*6.28;});`,
  };
  assert.deepEqual(lintGraphic(rich, 5), []);
});

test("scopeGraphic: single-quoted ids, url() and href are scoped too (unscoped ids silently kill tweens)", () => {
  const g = scopeGraphic({ html: `<g id='g-dot'><rect fill="url('#g-grad')"/><use xlink:href='#g-dot'/></g><circle id="g-b" fill="url(#g-grad)"/>`, js: `tl.to('#g-dot',{x:1},0);tl.set('#g-r'+i,{opacity:0},0);` }, "s15");
  assert.match(g.html, /id='s15-g-dot'/);
  assert.match(g.html, /url\('#s15-g-grad'\)/);
  assert.match(g.html, /href='#s15-g-dot'/);
  assert.match(g.html, /id="s15-g-b"/);
  assert.match(g.js, /'#s15-g-dot'/);
  assert.match(g.js, /'#s15-g-r'\+i/);
});
