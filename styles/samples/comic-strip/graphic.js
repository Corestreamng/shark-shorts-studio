const T0=at(0);
K.stickman({id:'g-hero1',x:310,y:1060,scale:1.15,pose:'wave',color:'#09090b',sw:14});
K.stickman({id:'g-hero2',x:770,y:1060,scale:1.15,pose:'point',color:'#ffffff',sw:14});
tl.fromTo('#g-pow',{scale:0.55,rotation:-12},{scale:1.18,rotation:10,duration:0.9,repeat:4,yoyo:true,transformOrigin:'540px 615px',ease:'back.out(1.7)'},T0);
tl.fromTo('#g-hero1',{x:-30},{x:40,duration:1.1,repeat:3,yoyo:true,ease:'sine.inOut'},T0);
tl.fromTo('#g-hero2',{y:30},{y:-40,duration:1.1,repeat:3,yoyo:true,ease:'bounce.out'},T0+.2);
