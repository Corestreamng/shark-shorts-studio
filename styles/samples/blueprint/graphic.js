const T0=at(0);
tl.fromTo('#g-gc',{strokeDashoffset:1},{strokeDashoffset:0,duration:.9,ease:'power2.out'},T0);
tl.fromTo('#g-gc2',{strokeDashoffset:1},{strokeDashoffset:0,duration:.7,ease:'power2.out'},T0+.3);
tl.fromTo('#g-teeth',{opacity:0,scale:.92,svgOrigin:'540 960'},{opacity:1,scale:1,svgOrigin:'540 960',duration:.6,ease:'back.out(1.6)'},at(2));
tl.fromTo('#g-hub',{opacity:0,scale:.2,svgOrigin:'540 960'},{opacity:1,scale:1,svgOrigin:'540 960',duration:.4,ease:'back.out(2)'},at(3));
tl.fromTo('#g-dim',{opacity:0},{opacity:1,duration:.5},at(4));
tl.fromTo('#g-l1',{opacity:0,y:10},{opacity:1,y:0,duration:.4,ease:'power3.out'},at(5));
tl.to(['#g-gc','#g-gc2','#g-teeth','#g-hub'],{rotation:140,svgOrigin:'540 960',duration:Math.max(1.2,D-0.8),ease:'none'},T0+.8);