(() => {
  const target = document.getElementById('demo-player');
  if (!target || !window.AsciinemaPlayer) return;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const player = window.AsciinemaPlayer.create('demo/spoti-demo.cast', target, {
    theme: 'spoti',
    fit: 'width',
    loop: true,
    idleTimeLimit: 2,
    poster: 'npt:0:21',
    preload: true,
    terminalFontFamily: 'var(--mono)',
  });
  target.closest('figure')?.classList.add('has-player');
  if (reduceMotion || !('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    player.play();
  }, { threshold: 0.4 });
  observer.observe(target);
})();
