const T0=at(0);
K.membrane({id:'g-mem',x:150,y:920,w:780,count:14,color:'var(--ink)'});
K.badge({id:'g-cit',x:540,y:1350,w:420,h:56,text:'ACTIVE TRANSPORT · ATP',color:'var(--accent2)'});
K.show(tl,'#g-mem',T0,{dur:.5});
tl.fromTo('.g-ion',{y:0},{y:440,duration:1.6,stagger:.25,repeat:2,yoyo:true,ease:'power1.inOut'},T0+.3);
tl.fromTo('#g-ch',{scaleX:1,svgOrigin:'540 920'},{scaleX:1.3,svgOrigin:'540 920',duration:1.1,repeat:3,yoyo:true,ease:'sine.inOut'},T0+.4);
