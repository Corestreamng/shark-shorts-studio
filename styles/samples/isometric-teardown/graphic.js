const T0=at(0);
K.isoBox({id:'g-base',x:440,y:1120,w:320,d:180,h:120,top:'var(--dim)',left:'#1e293b',right:'#334155'});
K.isoBox({id:'g-lid',x:440,y:920,w:320,d:180,h:54,top:'var(--accent)',left:'#334155',right:'#475569'});
K.gauge({id:'g-g',cx:760,cy:760,r:130,label:'BAR',color:'var(--accent2)',needle:'var(--accent)'});
K.show(tl,'#g-base',T0,{dur:.4}); K.show(tl,'#g-lid',T0+.25,{dur:.4}); K.show(tl,'#g-g',T0+.4,{dur:.4});
tl.fromTo('#g-lid',{y:0},{y:-140,duration:1.8,repeat:1,yoyo:true,ease:'power2.inOut'},T0+.6);
tl.fromTo('#g-g-needle',{rotation:-70,svgOrigin:'760 760'},{rotation:85,svgOrigin:'760 760',duration:1.6,repeat:2,yoyo:true,ease:'sine.inOut'},T0+.5);
