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

  // Arriving from another page (/#demo from /shop, an old shared link): let the
  // browser land on the section, then drop the hash.
  if (location.hash) {
    if (document.readyState === 'complete') clean();
    else window.addEventListener('load', () => setTimeout(clean, 0), { once: true });
  }
})();
