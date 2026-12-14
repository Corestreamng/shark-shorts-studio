const T0=at(0);
K.stickman({id:'g-hero',x:380,y:1030,scale:1.5,pose:'point',mood:'alert',color:'var(--ink)',accent:'var(--accent)'});
K.panel({id:'g-box',x:560,y:680,w:330,h:310,rx:24,fill:'var(--grid)',stroke:'var(--accent)',sw:7,label:'B6 MEME STORY ANIMATION',title:'Action'});
K.show(tl,'#g-hero',T0,{dur:.45});
K.show(tl,'#g-box',T0+.5,{dur:.45});
tl.fromTo('#g-bar',{scaleX:0},{scaleX:1,duration:Math.max(1.5,D-.7),ease:'power1.inOut'},T0+.4);
tl.fromTo('#g-hero-armR',{rotation:0,svgOrigin:'380 930'},{rotation:-28,svgOrigin:'380 930',duration:.9,repeat:3,yoyo:true,ease:'sine.inOut'},T0+.6);
tl.fromTo('#g-box',{y:0},{y:-22,duration:1.4,repeat:2,yoyo:true,ease:'sine.inOut'},T0+.7);
