const T0 = at(0);
tl.fromTo("#g-c1", { opacity: 0, x: -20 }, { opacity: 1, x: 0, duration: 0.4, ease: "steps(8)" }, T0);
tl.fromTo("#g-c2", { opacity: 0, x: -20 }, { opacity: 1, x: 0, duration: 0.4, ease: "steps(8)" }, T0 + 0.7);
tl.fromTo("#g-c3", { opacity: 0, x: -20 }, { opacity: 1, x: 0, duration: 0.4, ease: "steps(8)" }, T0 + 1.4);
tl.fromTo(".g-bar", { scaleX: 0 }, { scaleX: 1, duration: 1.4, ease: "power2.out", stagger: 0.45 }, T0 + 0.8);
tl.fromTo("#g-caret", { opacity: 0 }, { opacity: 1, duration: 0.01 }, T0 + 1.8);
const n = Math.max(1, Math.floor((D - 2.0) / 0.45));
tl.to("#g-caret", { opacity: 0, duration: 0.01, repeat: n, repeatDelay: 0.45, yoyo: true }, T0 + 2.1);
tl.fromTo("#g-beam", { y: 0 }, { y: 720, duration: 2.2, ease: "none", repeat: 1 }, T0);
