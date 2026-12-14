const T0=at(0);
K.isoBox({id:'g-st1',x:260,y:1060,w:190,d:120,h:70,top:'var(--accent2)',left:'#1f2937',right:'#374151'});
K.isoBox({id:'g-st2',x:760,y:1060,w:210,d:120,h:70,top:'var(--accent)',left:'#1f2937',right:'#374151'});
tl.fromTo('.g-unit',{x:-40},{x:280,duration:2.1,stagger:.25,repeat:1,yoyo:true,ease:'none'},T0);
tl.fromTo('#g-warn',{scale:0.7,opacity:0.4,svgOrigin:'760 750'},{scale:1.3,opacity:1,svgOrigin:'760 750',duration:.7,repeat:5,yoyo:true,ease:'sine.inOut'},T0);
