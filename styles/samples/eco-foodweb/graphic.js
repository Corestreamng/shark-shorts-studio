const T0=at(0);
tl.fromTo('#g-orb',{x:0,y:0},{x:320,y:320,duration:1.1,ease:'sine.inOut'},T0);
tl.fromTo('#g-orb',{x:320,y:320},{x:0,y:640,duration:1.1,ease:'sine.inOut'},T0+1.1);
tl.fromTo('#g-orb',{x:0,y:640},{x:-320,y:320,duration:1.1,ease:'sine.inOut'},T0+2.2);
tl.fromTo('#g-orb',{x:-320,y:320},{x:0,y:0,duration:1.1,ease:'sine.inOut'},T0+3.3);
tl.fromTo('#g-e1',{scale:0.9},{scale:1.12,duration:1.1,repeat:3,yoyo:true,transformOrigin:'540px 560px'},T0);
