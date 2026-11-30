// Section links (#demo, /#team, …) scroll to their section without leaving a
// "#…" in the address bar. The hrefs stay real anchors, so they still work
// with JS off; this only tidies the URL.
(() => {
  const clean = () => {
    if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
  };

  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href*="#"]');
    if (!a || a.target === '_blank') return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.pathname !== location.pathname || !url.hash) return;
    const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
    if (!target) return;
    e.preventDefault();
    // scroll-behavior: smooth on <html> sets the motion (and its reduced-motion fallback)
    target.scrollIntoView();
    if (!target.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) {
      target.setAttribute('tabindex', '-1');
    }
    target.focus({ preventScroll: true });
    clean();
  });

  // Arriving on a shared link (magivision.io/#demo, or /#demo from /shop):
  // put the visitor straight on the section, with no glide down from the top.
  // The browser's own fragment jump runs smooth-scrolled from y=0 and some
  // browsers drop it once the hash is removed, so the landing is done here,
  // repeated while images, video and fonts settle the layout, and stops the
  // moment the visitor scrolls on their own.
  if (location.hash) {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (!target) return;
    const root = document.documentElement;
    let userMoved = false;
    const stop = () => { userMoved = true; };
    for (const type of ['wheel', 'touchstart', 'keydown', 'mousedown']) {
      window.addEventListener(type, stop, { once: true, passive: true });
    }
    const land = () => {
      if (userMoved) return;
      const prev = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      target.scrollIntoView({ block: 'start' });
      root.style.scrollBehavior = prev;
    };
    land();
    requestAnimationFrame(land);
    const settle = () => {
      land();
      setTimeout(land, 400);
      setTimeout(() => { land(); clean(); }, 1200);
    };
    if (document.readyState === 'complete') settle();
    else window.addEventListener('load', settle, { once: true });
  }
})();
