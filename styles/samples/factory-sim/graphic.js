const T0=at(0);
K.isoBox({id:'g-st1',x:260,y:1060,w:190,d:120,h:70,top:'var(--accent2)',left:'#1f2937',right:'#374151'});
K.isoBox({id:'g-st2',x:760,y:1060,w:210,d:120,h:70,top:'var(--accent)',left:'#1f2937',right:'#374151'});
tl.fromTo('.g-unit',{x:-60,scale:0.9},{x:420,scale:1.25,duration:1.4,stagger:.2,repeat:2,yoyo:true,ease:'power1.inOut'},T0);
tl.fromTo('#g-st1',{y:20},{y:-35,duration:1.4,repeat:2,yoyo:true,ease:'sine.inOut'},T0);
tl.fromTo('#g-st2',{y:-25},{y:30,duration:1.4,repeat:2,yoyo:true,ease:'sine.inOut'},T0);
tl.fromTo('#g-warn',{scale:0.7,opacity:0.4,svgOrigin:'760 750'},{scale:1.45,opacity:1,svgOrigin:'760 750',duration:.65,repeat:5,yoyo:true,ease:'sine.inOut'},T0);
