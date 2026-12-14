const T0=at(0);
tl.fromTo('#g-v1',{x:-180,opacity:0},{x:0,opacity:.5,duration:1.1,ease:'power3.out'},T0);
tl.fromTo('#g-v2',{x:180,opacity:0},{x:0,opacity:.5,duration:1.1,ease:'power3.out'},T0+.15);
tl.fromTo('#g-vt',{scale:.4,opacity:0,svgOrigin:'540 940'},{scale:1,opacity:1,svgOrigin:'540 940',duration:.5},T0+1.0);
tl.to('#g-v1',{x:28,duration:1.4,repeat:2,yoyo:true,ease:'sine.inOut'},T0+1.3);
tl.to('#g-v2',{x:-28,duration:1.4,repeat:2,yoyo:true,ease:'sine.inOut'},T0+1.3);
