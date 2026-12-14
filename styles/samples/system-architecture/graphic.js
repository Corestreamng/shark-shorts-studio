const T0=at(0);
K.panel({id:'g-n1',x:150,y:730,w:260,h:210,rx:24,fill:'#162033',stroke:'var(--ink)',sw:5,label:'CLIENT',title:'App'});
K.panel({id:'g-n2',x:670,y:730,w:260,h:210,rx:24,fill:'#162033',stroke:'var(--accent)',sw:6,label:'CORE',title:'Engine'});
K.panel({id:'g-n3',x:360,y:1120,w:360,h:210,rx:24,fill:'#162033',stroke:'var(--accent2)',sw:5,label:'STORE',title:'Ledger'});
K.show(tl,'#g-n1',T0,{dur:.4}); K.show(tl,'#g-n2',T0+.35,{dur:.4}); K.show(tl,'#g-n3',T0+.7,{dur:.4});
tl.fromTo('#g-pk',{x:0},{x:380,duration:1.3,repeat:2,yoyo:true,ease:'power1.inOut'},T0+.4);
tl.fromTo('#g-pk2',{y:0},{y:180,duration:1.1,repeat:3,yoyo:true,ease:'power1.inOut'},T0+.6);
tl.fromTo('#g-n2',{scale:0.96},{scale:1.05,duration:1.2,repeat:2,yoyo:true,ease:'sine.inOut'},T0+.5);
