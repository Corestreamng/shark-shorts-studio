const T0=at(0);
tl.fromTo('#g-wall',{scale:0.6,opacity:0,svgOrigin:'540 950'},{scale:1,opacity:1,svgOrigin:'540 950',duration:.9,ease:'back.out(1.4)'},T0);
tl.fromTo('#g-nuc',{scale:0.85,svgOrigin:'520 940'},{scale:1.2,svgOrigin:'520 940',duration:1.2,repeat:3,yoyo:true,ease:'sine.inOut'},T0+.5);
tl.to('.g-ves',{rotation:360,svgOrigin:'540 950',duration:Math.max(1.5,D-.3),ease:'none'},T0+.2);
