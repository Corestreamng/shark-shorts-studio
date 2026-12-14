const T0=at(0);
K.stickman({id:'g-fig',x:540,y:1030,scale:2.1,pose:'stride',color:'#09090b',sw:20});
tl.fromTo('#g-beam',{rotation:-20,transformOrigin:'540px 220px'},{rotation:20,duration:2.1,repeat:1,yoyo:true,ease:'sine.inOut'},T0);
tl.fromTo('#g-fig',{x:-140},{x:140,duration:2.1,repeat:1,yoyo:true,ease:'sine.inOut'},T0);
