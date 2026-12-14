const T0=at(0);
K.badge({id:'g-a1',x:250,y:640,w:200,h:64,text:'USER',color:'var(--ink)'});
K.badge({id:'g-a2',x:540,y:640,w:200,h:64,text:'GATE',color:'var(--accent)'});
K.badge({id:'g-a3',x:830,y:640,w:200,h:64,text:'CORE',color:'var(--accent2)'});
tl.fromTo('#g-m1',{scaleX:0},{scaleX:1,duration:.8,ease:'power2.out'},T0+.2);
tl.fromTo('#g-m2',{scaleX:0},{scaleX:1,duration:.8,ease:'power2.out'},T0+1.1);
tl.fromTo('#g-m3',{scaleX:0},{scaleX:1,duration:.9,ease:'power2.out'},T0+2.0);
tl.fromTo('#g-ping',{x:0,y:0},{x:580,y:350,duration:1.5,repeat:2,yoyo:true,ease:'sine.inOut'},T0+.4);
