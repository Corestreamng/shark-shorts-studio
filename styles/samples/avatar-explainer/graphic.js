const T0=at(0);
K.stickman({id:'g-hero',x:380,y:1030,scale:1.65,pose:'point',mood:'happy',color:'var(--ink)',accent:'var(--accent)'});
K.panel({id:'g-box',x:540,y:650,w:380,h:360,rx:24,fill:'var(--grid)',stroke:'var(--accent)',sw:9,label:'B5 AVATAR EXPLAINER',title:'Action'});
K.show(tl,'#g-hero',T0,{dur:.35});
K.show(tl,'#g-box',T0+.25,{dur:.35});
tl.fromTo('#g-hero',{x:-45},{x:45,duration:1.4,repeat:2,yoyo:true,ease:'sine.inOut'},T0);
tl.fromTo('#g-hero-armR',{rotation:0,svgOrigin:'380 930'},{rotation:-65,svgOrigin:'380 930',duration:.75,repeat:4,yoyo:true,ease:'sine.inOut'},T0+.2);
tl.fromTo('#g-box',{y:40,scale:0.9},{y:-65,scale:1.1,duration:1.2,repeat:2,yoyo:true,transformOrigin:'730px 830px',ease:'sine.inOut'},T0+.2);
