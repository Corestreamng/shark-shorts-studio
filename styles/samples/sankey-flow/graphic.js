const T0=at(0);
tl.fromTo('#g-r1',{strokeDashoffset:1},{strokeDashoffset:0,duration:1.4,ease:'power2.inOut'},T0);
tl.fromTo('#g-r2',{strokeDashoffset:1},{strokeDashoffset:0,duration:1.4,ease:'power2.inOut'},T0+.45);
tl.fromTo('#g-r3',{strokeDashoffset:1},{strokeDashoffset:0,duration:1.4,ease:'power2.inOut'},T0+.9);
tl.fromTo(['#g-r1','#g-r2'],{opacity:.55},{opacity:.95,duration:1.1,repeat:2,yoyo:true,ease:'sine.inOut'},T0+1.5);
