const T0=at(0);
K.isoBox({id:'g-base',x:440,y:1120,w:320,d:180,h:120,top:'var(--dim)',left:'#1e293b',right:'#334155'});
K.isoBox({id:'g-lid',x:440,y:920,w:320,d:180,h:54,top:'var(--accent)',left:'#334155',right:'#475569'});
K.gauge({id:'g-g',cx:760,cy:760,r:130,label:'BAR',color:'var(--accent2)',needle:'var(--accent)'});
K.show(tl,'#g-base',T0,{dur:.3}); K.show(tl,'#g-lid',T0+.2,{dur:.3}); K.show(tl,'#g-g',T0+.3,{dur:.3});
tl.fromTo('#g-lid',{y:40,scale:0.94},{y:-185,scale:1.08,duration:1.4,repeat:2,yoyo:true,transformOrigin:'440px 920px',ease:'power2.inOut'},T0);
tl.fromTo('#g-base',{scale:0.94,y:-20},{scale:1.06,y:35,duration:1.4,repeat:2,yoyo:true,transformOrigin:'440px 1120px',ease:'sine.inOut'},T0);
tl.fromTo('#g-g',{scale:0.85},{scale:1.15,duration:1.4,repeat:2,yoyo:true,transformOrigin:'760px 760px',ease:'sine.inOut'},T0);
tl.fromTo('#g-g-needle',{rotation:-90,svgOrigin:'760 760'},{rotation:95,svgOrigin:'760 760',duration:1.2,repeat:3,yoyo:true,ease:'sine.inOut'},T0);
