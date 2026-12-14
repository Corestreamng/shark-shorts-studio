const T0=at(0);
tl.fromTo('#g-sig1',{x:0,y:0},{x:290,y:160,duration:1.1,repeat:3,ease:'power1.inOut'},T0);
tl.fromTo('#g-sig2',{x:0,y:0},{x:-290,y:-160,duration:1.1,repeat:3,ease:'power1.inOut'},T0+.3);
tl.fromTo('#g-sig3',{x:0,y:0},{x:290,y:-160,duration:1.1,repeat:3,ease:'power1.inOut'},T0+.6);
tl.fromTo('#g-core',{scale:0.85},{scale:1.15,duration:0.8,repeat:4,yoyo:true,transformOrigin:'540px 900px'},T0);
