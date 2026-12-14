const T0=at(0);
K.membrane({id:'g-mem',x:150,y:920,w:780,count:14,color:'var(--ink)'});
K.badge({id:'g-cit',x:540,y:1350,w:460,h:74,text:'ACTIVE TRANSPORT · ATP',color:'var(--accent2)'});
tl.fromTo('#g-mem',{y:-40,scale:0.94},{y:40,scale:1.08,duration:1.5,repeat:2,yoyo:true,transformOrigin:'540px 920px',ease:'sine.inOut'},T0);
tl.fromTo('.g-ion',{y:-60,scale:1.1},{y:460,scale:1.8,duration:1.3,stagger:.2,repeat:2,yoyo:true,ease:'power1.inOut'},T0);
tl.fromTo('#g-ch',{scaleX:0.85,scaleY:0.9,svgOrigin:'540 920'},{scaleX:1.6,scaleY:1.2,svgOrigin:'540 920',duration:1.0,repeat:3,yoyo:true,ease:'sine.inOut'},T0);
