const T0=at(0);
K.label({id:'g-l1',x:260,y:642,text:'LANE 1 · INTAKE',size:28,color:'var(--ink)'});
K.label({id:'g-l2',x:260,y:912,text:'LANE 2 · REVIEW',size:28,color:'var(--ink)'});
K.label({id:'g-l3',x:260,y:1182,text:'LANE 3 · SHIP',size:28,color:'var(--ink)'});
K.show(tl,'#g-s1',T0,{dur:.3}); K.show(tl,'#g-s2',T0+.2,{dur:.3}); K.show(tl,'#g-s3',T0+.4,{dur:.3});
tl.fromTo('#g-tok',{x:0,y:0,scale:0.9},{x:480,y:540,scale:1.7,duration:1.4,repeat:2,yoyo:true,ease:'power1.inOut'},T0);
tl.fromTo('#g-s1',{scale:0.86,y:30},{scale:1.12,y:-35,duration:1.4,repeat:2,yoyo:true,ease:'sine.inOut'},T0);
tl.fromTo('#g-s2',{scale:0.86,x:-40},{scale:1.14,x:45,duration:1.4,repeat:2,yoyo:true,ease:'sine.inOut'},T0+.2);
tl.fromTo('#g-s3',{scale:0.86,y:-30},{scale:1.12,y:35,duration:1.4,repeat:2,yoyo:true,ease:'sine.inOut'},T0+.4);
