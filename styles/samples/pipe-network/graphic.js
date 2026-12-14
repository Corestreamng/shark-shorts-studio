const T0=at(0);
tl.fromTo('#g-valve',{rotation:0},{rotation:360,duration:4.4,ease:'linear'},T0);
tl.fromTo('#g-slug1',{x:0},{x:360,duration:1.4,repeat:2,yoyo:true,ease:'power1.inOut'},T0);
tl.fromTo('#g-slug2',{x:360},{x:-180,duration:1.4,repeat:2,yoyo:true,ease:'power1.inOut'},T0+.2);
tl.fromTo('#g-fill',{scaleY:0.35},{scaleY:1.15,duration:1.4,repeat:2,yoyo:true,transformOrigin:'250px 770px'},T0);
