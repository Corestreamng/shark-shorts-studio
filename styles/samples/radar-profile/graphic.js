const T0=at(0);
K.radar({id:'g-rad',cx:540,cy:960,r:280,axes:['SPEED','COST','TRUST','SCALE','CRAFT'],values:[0.9,0.75,0.92,0.8,0.95],color:'var(--accent)'});
K.show(tl,'#g-rad',T0,{dur:.5});
tl.fromTo('#g-rad-poly',{scale:0.2,rotation:-18},{scale:1.06,rotation:10,duration:2.2,repeat:1,yoyo:true,ease:'sine.inOut'},T0+.3);
