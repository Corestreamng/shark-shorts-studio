const T0=at(0);
tl.fromTo('#g-c1',{scale:0.3,opacity:0},{scale:1,opacity:.88,duration:.8,ease:'expo.out'},T0);
tl.fromTo('#g-c2',{scale:0.3,opacity:0},{scale:1,opacity:.85,duration:.8,ease:'expo.out'},T0+.35);
tl.fromTo('#g-c1',{x:-30,y:-16},{x:35,y:18,duration:2.1,repeat:1,yoyo:true,ease:'sine.inOut'},T0+.8);
tl.fromTo('#g-c2',{x:30,y:16},{x:-35,y:-18,duration:2.1,repeat:1,yoyo:true,ease:'sine.inOut'},T0+.8);
tl.fromTo('#g-lb',{opacity:0,y:20},{opacity:1,y:0,duration:.5},T0+1.2);
