const T0=at(0);
K.bars({id:'g-race',x:160,y:660,w:760,rowH:145,items:[{label:'SYSTEM A',value:88,color:'var(--accent)'},{label:'SYSTEM B',value:64,color:'var(--accent2)'},{label:'SYSTEM C',value:48,color:'var(--ink)'},{label:'SYSTEM D',value:32,color:'var(--dim)'}]});
tl.fromTo('.g-race-bar',{scaleX:0.1},{scaleX:1,duration:1.4,stagger:.18,ease:'power3.out'},T0);
tl.to('.g-race-bar',{scaleX:0.65,duration:1.2,stagger:.12,repeat:2,yoyo:true,ease:'sine.inOut'},T0+1.5);
