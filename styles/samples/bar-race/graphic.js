const T0=at(0);
K.panel({id:'g-wrap',x:120,y:540,w:840,h:840,rx:32,fill:'var(--grid)',stroke:'var(--accent)',sw:8,label:'LIVE RANKINGS',title:'Bar Race'});
K.bars({id:'g-race',x:160,y:720,w:760,rowH:155,items:[{label:'SYSTEM A',value:88,color:'var(--accent)'},{label:'SYSTEM B',value:64,color:'var(--accent2)'},{label:'SYSTEM C',value:48,color:'var(--ink)'},{label:'SYSTEM D',value:32,color:'var(--dim)'}]});
tl.fromTo('#g-wrap',{scale:0.92,y:35},{scale:1.06,y:-35,duration:1.5,repeat:2,yoyo:true,transformOrigin:'540px 960px',ease:'sine.inOut'},T0);
tl.fromTo('.g-race-bar',{scaleX:0.12},{scaleX:1.05,duration:1.1,stagger:.12,repeat:2,yoyo:true,ease:'power2.inOut'},T0);
