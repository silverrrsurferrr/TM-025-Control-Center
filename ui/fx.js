/* Small effects driver: cursor-following card light and the DPI count-up.
   One rAF-throttled listener; idles completely when the pointer is still. */
window.FX = (() => {
  let pending = null, raf = 0;
  const SEL = '.card,.panel,.maclist,.maced';
  document.addEventListener('pointermove', e => {
    pending = e;
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      const t = pending.target.closest && pending.target.closest(SEL);
      if (!t) return;
      const r = t.getBoundingClientRect();
      t.style.setProperty('--mx', (pending.clientX - r.left) + 'px');
      t.style.setProperty('--my', (pending.clientY - r.top) + 'px');
    });
  }, {passive: true});

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function count(el, to) {
    const from = +(el.dataset.v || to);
    el.dataset.v = to;
    if (reduce || from === to) { el.innerHTML = `${to}<small>DPI</small>`; return; }
    const t0 = performance.now(), dur = 420;
    cancelAnimationFrame(el._raf);
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.innerHTML = `${Math.round(from + (to - from) * e)}<small>DPI</small>`;
      if (k < 1) el._raf = requestAnimationFrame(step);
    };
    el._raf = requestAnimationFrame(step);
  }
  return {count};
})();
