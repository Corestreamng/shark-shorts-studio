const T0=at(0);
tl.fromTo('#g-pis',{y:-70},{y:90,duration:.95,repeat:4,yoyo:true,ease:'sine.inOut'},T0);
tl.fromTo('#g-rod',{y:-50},{y:70,duration:.95,repeat:4,yoyo:true,ease:'sine.inOut'},T0);
tl.to('#g-crank',{rotation:360,svgOrigin:'540 1220',duration:Math.max(1.5,D-.3),ease:'none'},T0);
