// Sample videos play only while they are on screen, and not at all for people who asked for less motion.
const still = matchMedia('(prefers-reduced-motion: reduce)');
const seen = new IntersectionObserver(items => items.forEach(({ target, isIntersecting }) => {
  if (isIntersecting && !still.matches) target.play().catch(() => {}); else target.pause();
}), { threshold: 0.3 });
document.querySelectorAll('video[data-loop]').forEach(v => {
  seen.observe(v);
  v.addEventListener('click', () => (v.paused ? v.play() : v.pause()));
});
