const T0=at(0);
tl.fromTo('#g-dia',{scale:0.9},{scale:1.08,duration:1.1,repeat:3,yoyo:true,transformOrigin:'540px 830px'},T0);
tl.fromTo('#g-b1',{y:0},{y:260,duration:1.0,repeat:3,ease:'power1.in'},T0+.1);
tl.fromTo('#g-b2',{x:100,y:0},{x:0,y:270,duration:1.2,repeat:3,ease:'power2.inOut'},T0+.3);
tl.fromTo('#g-b3',{x:-100,y:0},{x:0,y:270,duration:1.2,repeat:3,ease:'power2.inOut'},T0+.6);
tl.fromTo('#g-yes',{y:0},{y:-24,duration:0.8,repeat:3,yoyo:true,ease:'sine.inOut'},T0+.4);
