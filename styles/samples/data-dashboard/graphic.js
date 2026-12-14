const T0=at(0);
tl.fromTo('.g-b',{scaleY:0},{scaleY:1,duration:.7,ease:'power3.out',stagger:.12},T0);
tl.fromTo('#g-tr',{strokeDashoffset:1},{strokeDashoffset:0,duration:1.1,ease:'power1.inOut'},at(2));
const steps=['#g-n0','#g-n1','#g-n2','#g-n3'];
for(let i=1;i<4;i++){tl.set(steps[i-1],{opacity:0},at(2+i*2)-0.05);tl.set(steps[i],{opacity:1},at(2+i*2)-0.05);}
tl.fromTo('#g-pill',{opacity:0,y:10},{opacity:1,y:0,duration:.4},at(9));