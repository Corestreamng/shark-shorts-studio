const T0=at(0);
const slam=(id,t)=>tl.fromTo(id,{opacity:0,scale:1.35,rotation:-4,y:50,svgOrigin:'540 1000'},{opacity:1,scale:1,rotation:0,y:0,svgOrigin:'540 1000',duration:.32,ease:'back.out(2)'},t);
slam('#g-w1',T0);slam('#g-w2',at(2));slam('#g-w3',at(3));
tl.fromTo('#g-bar',{scaleX:0},{scaleX:1,duration:.4,ease:'power4.out'},at(5)-.1);
slam('#g-w4',at(5));
tl.fromTo('#g-s',{opacity:0},{opacity:1,duration:.4},at(8));