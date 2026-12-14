const T0=at(0);
tl.fromTo('#g-p1',{x:0,y:0},{x:300,y:-40,duration:0.55,ease:'power1.out'},T0);
tl.fromTo('#g-p1',{x:300,y:-40},{x:600,y:0,duration:0.55,ease:'bounce.out'},T0+.55);
tl.fromTo('#g-p1',{x:600,y:0},{x:600,y:280,duration:0.6,ease:'power2.inOut'},T0+1.2);
tl.fromTo('#g-p1',{x:600,y:280},{x:300,y:560,duration:0.7,ease:'bounce.out'},T0+2.0);
tl.fromTo('#g-p2',{x:0,y:0},{x:-600,y:0,duration:1.4,repeat:2,yoyo:true,ease:'power1.inOut'},T0+.3);
tl.fromTo('#g-die',{rotation:0,scale:0.9},{rotation:180,scale:1.1,duration:1.1,repeat:3,yoyo:true,transformOrigin:'540px 1395px'},T0);
