const T0=at(0);
K.label({id:'g-l1',x:260,y:642,text:'LANE 1 · INTAKE',size:28,color:'var(--ink)'});
K.label({id:'g-l2',x:260,y:912,text:'LANE 2 · REVIEW',size:28,color:'var(--ink)'});
K.label({id:'g-l3',x:260,y:1182,text:'LANE 3 · SHIP',size:28,color:'var(--ink)'});
K.show(tl,'#g-s1',T0,{dur:.45}); K.show(tl,'#g-s2',T0+.6,{dur:.45}); K.show(tl,'#g-s3',T0+1.2,{dur:.45});
tl.fromTo('#g-tok',{x:0,y:0},{x:480,y:540,duration:1.7,repeat:2,yoyo:true,ease:'power1.inOut'},T0+.4);
tl.fromTo('#g-s2',{scale:0.94},{scale:1.06,duration:1.2,repeat:2,yoyo:true,ease:'sine.inOut'},T0+.8);
