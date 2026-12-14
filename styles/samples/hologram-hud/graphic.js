const T0=at(0);
tl.fromTo('#g-ring1',{rotation:0},{rotation:360,duration:4.5,ease:'linear'},T0);
tl.fromTo('#g-ring2',{rotation:0},{rotation:-360,duration:4.5,ease:'linear'},T0);
tl.fromTo('#g-scan',{y:0},{y:780,duration:2.1,repeat:1,yoyo:true,ease:'sine.inOut'},T0);
tl.fromTo('#g-core',{scale:0.8},{scale:1.15,duration:1.1,repeat:3,yoyo:true,transformOrigin:'540px 880px'},T0);
