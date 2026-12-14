const T0=at(0);
tl.fromTo('#g-c1',{scale:0.3,opacity:0},{scale:1,opacity:.88,duration:.8,ease:'expo.out'},T0);
tl.fromTo('#g-c2',{scale:0.3,opacity:0},{scale:1,opacity:.85,duration:.8,ease:'expo.out'},T0+.35);
tl.fromTo('#g-c1',{x:-85,y:-45,scale:0.85},{x:85,y:45,scale:1.15,duration:1.4,repeat:2,yoyo:true,ease:'sine.inOut'},T0+.6);
tl.fromTo('#g-c2',{x:85,y:45,scale:1.15},{x:-85,y:-45,scale:0.85,duration:1.4,repeat:2,yoyo:true,ease:'sine.inOut'},T0+.6);
tl.fromTo('#g-lb',{opacity:0,y:20},{opacity:1,y:0,duration:.5},T0+1.2);
