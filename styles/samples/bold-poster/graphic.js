const T0=at(0);
tl.fromTo('#g-p1',{scaleX:0},{scaleX:1,duration:.55,ease:'expo.out'},T0);
tl.fromTo('#g-t1',{opacity:0,y:36},{opacity:1,y:0,duration:.45,ease:'power3.out'},T0+.25);
tl.fromTo('#g-p2',{scaleX:0},{scaleX:1,duration:.55,ease:'expo.out'},T0+.65);
tl.fromTo('#g-t2',{opacity:0,x:-24},{opacity:1,x:0,duration:.4,ease:'power3.out'},T0+.85);
tl.fromTo('#g-p3',{scale:0.2,opacity:0},{scale:1,opacity:1,duration:.5,ease:'back.out(1.6)'},T0+1.1);
tl.fromTo('#g-dot',{opacity:0,scale:0.3,svgOrigin:'815 1025'},{opacity:1,scale:1.15,svgOrigin:'815 1025',duration:1.1,repeat:2,yoyo:true,ease:'sine.inOut'},T0+1.2);
tl.fromTo('#g-bar',{scaleX:0},{scaleX:1,duration:Math.max(1.5,D-.8),ease:'power1.inOut'},T0+.4);
