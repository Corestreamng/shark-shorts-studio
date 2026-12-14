const T0=at(0);
K.show(tl,'#g-s1',T0,{dur:.35}); K.show(tl,'#g-s2',T0+.25,{dur:.35}); K.show(tl,'#g-s3',T0+.5,{dur:.35});
tl.fromTo('#g-tok',{x:0,y:0},{x:195,y:175,duration:0.9,ease:'power2.inOut'},T0+.4);
tl.fromTo('#g-tok',{x:195,y:175},{x:0,y:345,duration:0.8,ease:'power2.inOut'},T0+1.35);
tl.fromTo('#g-tok',{x:0,y:345},{x:-170,y:500,duration:0.9,ease:'power2.inOut'},T0+2.2);
tl.fromTo('#g-tok',{x:-170,y:500},{x:0,y:650,duration:0.8,ease:'power2.inOut'},T0+3.1);
tl.fromTo('#g-s1',{scale:0.95},{scale:1.06,duration:1.1,repeat:2,yoyo:true,transformOrigin:'540px 562px'},T0+.3);
tl.fromTo('#g-s2',{scale:0.95},{scale:1.06,duration:1.1,repeat:2,yoyo:true,transformOrigin:'540px 902px'},T0+1.3);
