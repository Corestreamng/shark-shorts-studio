const T0=at(0);
K.isoBox({id:'g-l3',x:540,y:1160,w:420,d:220,h:70,top:'var(--ink)',left:'#1f2937',right:'#374151'});
K.isoBox({id:'g-l2',x:540,y:960,w:420,d:220,h:70,top:'var(--accent2)',left:'#1e293b',right:'#334155'});
K.isoBox({id:'g-l1',x:540,y:760,w:420,d:220,h:70,top:'var(--accent)',left:'#312e81',right:'#4338ca'});
K.show(tl,'#g-l3',T0,{dur:.35}); K.show(tl,'#g-l2',T0+.25,{dur:.35}); K.show(tl,'#g-l1',T0+.5,{dur:.35});
tl.fromTo('#g-l1',{y:90,scale:0.9},{y:-110,scale:1.1,duration:1.4,repeat:2,yoyo:true,transformOrigin:'540px 760px',ease:'sine.inOut'},T0);
tl.fromTo('#g-l2',{y:45,scale:1.08},{y:-55,scale:0.92,duration:1.4,repeat:2,yoyo:true,transformOrigin:'540px 960px',ease:'sine.inOut'},T0);
tl.fromTo('#g-l3',{y:-45,scale:0.92},{y:70,scale:1.08,duration:1.4,repeat:2,yoyo:true,transformOrigin:'540px 1160px',ease:'sine.inOut'},T0);
