const T0=at(0);
K.isoBox({id:'g-p3',x:540,y:1180,w:360,d:200,h:65,top:'var(--ink)',left:'#d6d3d1',right:'#a8a29e'});
K.isoBox({id:'g-p2',x:540,y:1020,w:310,d:170,h:55,top:'var(--accent2)',left:'#cbd5e1',right:'#94a3b8'});
K.isoBox({id:'g-p1',x:540,y:860,w:360,d:200,h:45,top:'var(--accent)',left:'#e7e5e4',right:'#d6d3d1'});
tl.fromTo('#g-p1',{y:130,scale:0.92},{y:-130,scale:1.08,duration:1.4,repeat:2,yoyo:true,transformOrigin:'540px 860px',ease:'power2.inOut'},T0);
tl.fromTo('#g-p2',{y:55,scale:1.06},{y:-55,scale:0.94,duration:1.4,repeat:2,yoyo:true,transformOrigin:'540px 1020px',ease:'power2.inOut'},T0);
tl.fromTo('#g-p3',{y:-85,scale:0.94},{y:115,scale:1.08,duration:1.4,repeat:2,yoyo:true,transformOrigin:'540px 1180px',ease:'power2.inOut'},T0);
