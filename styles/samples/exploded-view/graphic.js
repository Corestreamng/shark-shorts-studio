const T0=at(0);
K.isoBox({id:'g-p3',x:540,y:1180,w:360,d:200,h:65,top:'var(--ink)',left:'#d6d3d1',right:'#a8a29e'});
K.isoBox({id:'g-p2',x:540,y:1020,w:310,d:170,h:55,top:'var(--accent2)',left:'#cbd5e1',right:'#94a3b8'});
K.isoBox({id:'g-p1',x:540,y:860,w:360,d:200,h:45,top:'var(--accent)',left:'#e7e5e4',right:'#d6d3d1'});
tl.fromTo('#g-p1',{y:120},{y:-90,duration:2.0,repeat:1,yoyo:true,ease:'power2.inOut'},T0+.2);
tl.fromTo('#g-p2',{y:40},{y:-20,duration:2.0,repeat:1,yoyo:true,ease:'power2.inOut'},T0+.2);
tl.fromTo('#g-p3',{y:-40},{y:80,duration:2.0,repeat:1,yoyo:true,ease:'power2.inOut'},T0+.2);
