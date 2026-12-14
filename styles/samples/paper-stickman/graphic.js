const T0=at(0);
K.stickman({id:'g-s1',x:360,y:1050,scale:1.55,pose:'point',mood:'happy',color:'var(--ink)',accent:'var(--accent)'});
K.panel({id:'g-card',x:550,y:680,w:380,h:320,rx:26,fill:'#fffaf0',stroke:'var(--accent2)',sw:8,label:'IDEA #1',title:'The Heart'});
K.label({id:'g-cap',kind:'mono',x:540,y:1390,text:'CURIOSITY FIRST',size:34,color:'var(--accent2)'});
K.show(tl,'#g-s1',T0,{dur:.5});
K.show(tl,'#g-card',T0+.6,{dur:.5});
K.show(tl,'#g-cap',T0+1.1,{dur:.4});
tl.fromTo('#g-s1-armR',{rotation:0,svgOrigin:'360 950'},{rotation:-24,svgOrigin:'360 950',duration:.9,repeat:3,yoyo:true,ease:'sine.inOut'},T0+.7);
tl.fromTo('#g-card',{y:0,rotation:-2,svgOrigin:'740 840'},{y:-22,rotation:2,svgOrigin:'740 840',duration:1.4,repeat:2,yoyo:true,ease:'sine.inOut'},T0+.8);
