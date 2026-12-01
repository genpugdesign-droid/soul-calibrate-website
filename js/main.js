document.getElementById('year').textContent = new Date().getFullYear();

const header = document.getElementById('site-header');
window.addEventListener('scroll', () => {
  header.classList.toggle('scrolled', window.scrollY > 40);
}, { passive: true });

const cards = document.querySelectorAll('.deck-card');

// Cards start at opacity 0 and are revealed by .in-view. A missed observer
// callback therefore leaves a card permanently invisible, so the reveal is
// backed by a direct geometry check on load and on scroll.
function revealVisibleCards() {
  cards.forEach((card) => {
    if (card.classList.contains('in-view')) return;
    const r = card.getBoundingClientRect();
    if (r.top < window.innerHeight * 0.9 && r.bottom > 0) card.classList.add('in-view');
  });
}

const cardObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) entry.target.classList.add('in-view');
  });
}, { threshold: 0.15 });
cards.forEach((card) => cardObserver.observe(card));

revealVisibleCards();
window.addEventListener('load', revealVisibleCards);
window.addEventListener('scroll', revealVisibleCards, { passive: true });

// Animated ASCII "static" filling the video placeholder until real footage lands.
const asciiEl = document.getElementById('ascii-static');
const ASCII_CHARS = ' .:-=+*#%@';
let asciiCols = 0;
let asciiRows = 0;

// The old grid assumed a 6px advance. IBM Plex Mono at 9px is ~5.4px, so the
// column count came up short and the static stopped well before the right edge.
// Measure the real advance instead, then overshoot by two columns so the field
// runs edge to edge (the container clips the remainder).
function measureCharWidth() {
  const probe = document.createElement('span');
  const cs = getComputedStyle(asciiEl);
  probe.textContent = '0'.repeat(100);
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;top:0;left:0;';
  probe.style.fontFamily = cs.fontFamily;
  probe.style.fontSize = cs.fontSize;
  probe.style.letterSpacing = cs.letterSpacing;
  asciiEl.parentNode.appendChild(probe);
  const w = probe.getBoundingClientRect().width / 100;
  probe.remove();
  return w > 0 ? w : 5.4;
}

function sizeAsciiGrid() {
  const charW = measureCharWidth();
  const charH = parseFloat(getComputedStyle(asciiEl).lineHeight) || 10;
  asciiCols = Math.ceil(asciiEl.clientWidth / charW) + 2;
  asciiRows = Math.ceil(asciiEl.clientHeight / charH) + 1;
}

const asciiReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let asciiVisible = false;
let asciiTimer = null;

function renderAsciiFrame() {
  let out = '';
  for (let r = 0; r < asciiRows; r++) {
    let row = '';
    for (let c = 0; c < asciiCols; c++) {
      const n = Math.random();
      row += n > 0.985 ? ASCII_CHARS[ASCII_CHARS.length - 1]
        : ASCII_CHARS[Math.floor(n * (ASCII_CHARS.length - 2))];
    }
    out += row + '\n';
  }
  asciiEl.textContent = out;
}

sizeAsciiGrid();
window.addEventListener('resize', sizeAsciiGrid, { passive: true });
function updateAsciiAnimation() {
  clearInterval(asciiTimer);
  asciiTimer = null;
  if (!asciiVisible || document.hidden) return;
  renderAsciiFrame();
  if (!asciiReducedMotion.matches) asciiTimer = setInterval(renderAsciiFrame, 120);
}

const asciiObserver = new IntersectionObserver(([entry]) => {
  asciiVisible = entry.isIntersecting;
  updateAsciiAnimation();
});
asciiObserver.observe(asciiEl);
document.addEventListener('visibilitychange', updateAsciiAnimation);
asciiReducedMotion.addEventListener('change', updateAsciiAnimation);

// Scroll-scrubbed video: maps scroll progress through .deck-section to
// video.currentTime. The ascii-static layer stays running behind it — only
// the "NO SIGNAL" text is dismissed once real footage is ready.
const deckSection = document.getElementById('deck');
const throwScene = document.getElementById('throw-scene');
const video = document.getElementById('bg-video');
// Touch browsers need an initial playback to unlock scroll-driven decoding.
const TOUCH_DECK = !window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const signalBox = document.querySelector('.signal-box');

let videoReady = false;

function markVideoReady() {
  if (videoReady) return;
  if (!video.duration || !isFinite(video.duration)) return;
  videoReady = true;
  if (signalBox) signalBox.style.display = 'none';
  scrubVideo();
}

video.addEventListener('loadedmetadata', markVideoReady);
// Metadata can already be in place by the time this script runs (cached video,
// fast local load), in which case loadedmetadata never fires again.
if (video.readyState >= HTMLMediaElement.HAVE_METADATA) markVideoReady();

function scrubVideo() {
  if (!videoReady || video.seeking) return;

  const region = window.matchMedia('(max-width: 860px)').matches ? throwScene : deckSection;
  const rect = region.getBoundingClientRect();
  const total = rect.height - window.innerHeight;
  const scrolled = Math.min(Math.max(-rect.top, 0), total);
  const progress = total > 0 ? scrolled / total : 0;

  // Stop one frame short: seeking to exactly duration can blank the last frame.
  const end = Math.max(video.duration - 1 / 30, 0);
  const target = progress * end;
  if (Math.abs(video.currentTime - target) > 1 / 60) video.currentTime = target;
}

let ticking = false;
window.addEventListener('scroll', () => {
  if (!ticking) {
    requestAnimationFrame(() => {
      scrubVideo();
      ticking = false;
    });
    ticking = true;
  }
}, { passive: true });

// A completed seek catches the latest scroll position if several updates
// arrived while the decoder was busy. The clip stays paused between seeks.
video.loop = false;
video.addEventListener('seeked', scrubVideo);
window.addEventListener('resize', scrubVideo, { passive: true });

// Prime touch decoders with muted playback, then hand the throw back to scroll.
// Retry after a gesture when the browser blocks automatic playback.
if (TOUCH_DECK) {
  for (const source of [video, document.getElementById('hero-mark')]) {
    const wrap = source === video ? source.parentElement : document.querySelector('.hero-stack');
    let primed = false;
    let starting = false;
    const kick = () => {
      if (primed || starting) return;
      starting = true;
      source.play().then(() => {
        primed = true;
        wrap.classList.remove('is-still');
        if (source === video) {
          source.pause();
          scrubVideo();
        }
      }).catch(() => {}).finally(() => { starting = false; });
    };
    source.addEventListener('loadeddata', kick);
    for (const type of ['touchend', 'click', 'keydown']) {
      document.addEventListener(type, kick, { passive: true });
    }
    setTimeout(() => { if (!primed) wrap.classList.add('is-still'); }, 2500);
    kick();
  }
}

// Collapse the cards column so the footage can run full width.
const deckToggle = document.getElementById('deck-toggle');
if (deckToggle) {
  deckToggle.addEventListener('click', () => {
    const collapsed = deckSection.classList.toggle('expanded');
    deckToggle.setAttribute('aria-expanded', String(!collapsed));
    deckToggle.innerHTML = collapsed ? '[ &laquo; ]' : '[ &raquo; ]';
    deckToggle.title = collapsed ? 'Show panel' : 'Expand video';
  });
}

// ---------- eased page scrolling ----------
// CSS scroll-behavior only smooths anchor jumps; this smooths the wheel itself,
// easing the page toward a target position instead of snapping to each notch.
// Touch devices keep their native momentum, and reduced-motion opts out.
(function smoothScroll() {
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // the handler swallows the wheel event, so bail out entirely if the animation
  // loop it hands off to isn't available - never leave the page unscrollable
  if (!finePointer || reduced || typeof requestAnimationFrame !== 'function') return;

  const EASE = 0.11;
  let target = window.scrollY;
  let current = target;
  let running = false;

  const maxScroll = () =>
    Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

  // scroll-behavior: smooth would animate these writes too and fight the easing
  const jumpTo = (y) => {
    try {
      window.scrollTo({ top: y, behavior: 'instant' });
    } catch (e) {
      const root = document.documentElement;
      const prev = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      window.scrollTo(0, y);
      root.style.scrollBehavior = prev;
    }
  };

  function frame() {
    current += (target - current) * EASE;
    if (Math.abs(target - current) < 0.5) {
      current = target;
      running = false;
    }
    jumpTo(current);
    if (running) requestAnimationFrame(frame);
  }

  window.addEventListener('wheel', (event) => {
    if (event.ctrlKey) return;               // leave pinch-zoom alone
    // a bio is open: let the popup scroll natively and keep the page still
    // (or the demo lightbox is)
    if (document.documentElement.classList.contains('bio-open')) return;
    if (document.documentElement.classList.contains('demo-open')) return;
    event.preventDefault();
    const lines = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    target = Math.min(Math.max(target + event.deltaY * lines, 0), maxScroll());
    if (!running) {
      running = true;
      requestAnimationFrame(frame);
    }
  }, { passive: false });

  // anchors, keyboard and scrollbar drags move the page on their own, so adopt
  // whatever position they land on rather than yanking it back
  window.addEventListener('scroll', () => {
    if (!running) {
      current = window.scrollY;
      target = current;
    }
  }, { passive: true });

  window.addEventListener('resize', () => {
    target = Math.min(target, maxScroll());
  }, { passive: true });
})();

// ---------- hero diamond field ----------
// Restored: an earlier edit of mine trimmed this file at the demo modules and
// took the generator with it, leaving the container and its CSS behind with
// nothing to populate them.
//
// Count, lane, size, drift, opacity and duration are randomised per diamond so
// the field never visibly repeats, and delays are NEGATIVE so the page opens on
// a field already in motion rather than an empty sky filling up.
(function heroDiamonds() {
  const field = document.getElementById('hero-diamonds');
  if (!field) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COUNT = Math.round(Math.min(46, Math.max(18, window.innerWidth / 34)));
  const frag = document.createDocumentFragment();

  for (let i = 0; i < COUNT; i++) {
    const d = document.createElement('span');
    d.className = 'diamond';
    const size = 6 + Math.random() * 16;
    const dur = 34 + Math.random() * 40;
    d.style.setProperty('--x', (Math.random() * 100).toFixed(2) + 'vw');
    d.style.setProperty('--s', size.toFixed(1) + 'px');
    d.style.setProperty('--dx', (Math.random() * 120 - 60).toFixed(0) + 'px');
    d.style.setProperty('--o', (0.08 + Math.random() * 0.22).toFixed(3));
    d.style.setProperty('--dur', dur.toFixed(1) + 's');
    // negative delay: each one starts mid-drift, so the field is already alive
    d.style.setProperty('--delay', (-Math.random() * dur).toFixed(1) + 's');

    if (reduced) {
      // a still constellation rather than nothing at all
      d.style.animation = 'none';
      d.style.top = (Math.random() * 100).toFixed(1) + '%';
      d.style.opacity = (0.06 + Math.random() * 0.14).toFixed(3);
      d.style.transform = 'rotate(45deg)';
    }
    frag.appendChild(d);
  }
  field.appendChild(frag);
})();

// ---------- header menu ----------
// Below the HUD's breakpoint the links fold into a menu; the lockup never does.
(function navMenu() {
  const toggle = document.getElementById('nav-toggle');
  const nav = document.getElementById('site-nav');
  if (!toggle || !nav) return;

  const setOpen = (open) => {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  toggle.addEventListener('click', () => setOpen(!nav.classList.contains('is-open')));
  nav.addEventListener('click', (e) => { if (e.target.tagName === 'A') setOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
})();

// ---------- team bios ----------
// Clicking a member opens their bio in a square popup. It is one <dialog>,
// refilled per member: the header is cloned from the card so the two can never
// disagree, and the full bio and gallery come from the member's template.
// Prev/next wrap around, so any member reaches the others.
(function teamBios() {
  const dialog = document.getElementById('bio-dialog');
  const body = document.getElementById('bio-body');
  const members = Array.from(document.querySelectorAll('.team-list .member'));
  if (!dialog || !body || !members.length || typeof dialog.showModal !== 'function') return;

  const count = document.getElementById('bio-count');
  const pad = (n) => String(n).padStart(2, '0');

  // A quiet peek at each member's bio gallery: small, faded, greyscale
  // thumbnails under the "Read full bio" button. They hint that photos wait
  // inside without competing with the bio; clicking one opens the bio with
  // the gallery on that photo. Built from the gallery so it stays in sync.
  members.forEach((m) => {
    const btn = m.querySelector('.member-open');
    const more = m.querySelector('template.member-more');
    const items = more ? [...more.content.querySelectorAll('.bio-gallery > li')] : [];
    if (!btn || !items.length || m.querySelector('.member-peek')) return;
    const peek = document.createElement('div');
    peek.className = 'member-peek';
    peek.setAttribute('aria-hidden', 'true'); // the button already opens the same bio
    items.forEach((li, k) => {
      const src = li.querySelector('img')?.getAttribute('src') || li.querySelector('video')?.getAttribute('poster');
      if (!src) return;
      const t = document.createElement('span');
      t.className = 'member-peek-thumb';
      t.dataset.photo = String(k);
      const img = document.createElement('img');
      img.src = src;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      t.append(img);
      peek.append(t);
    });
    // button and peek share one row, the photos just right of the button
    const row = document.createElement('div');
    row.className = 'member-actions';
    btn.before(row);
    row.append(btn, peek);
  });
  const root = document.documentElement;
  let index = 0;

  // One narrow-screen switch, shared with the CSS: below it the two blocks stack
  // and the whole body scrolls instead of the bio column alone.
  const stacked = window.matchMedia('(max-width: 640px)');

  function render(i, direction) {
    index = (i + members.length) % members.length;
    const m = members[index];

    const head = document.createElement('div');
    head.className = 'bio-head';
    const shot = m.querySelector('.member-shot').cloneNode(true);
    shot.className = 'bio-shot';
    const text = document.createElement('div');
    const name = document.createElement('h2');
    name.id = 'bio-name';
    name.textContent = m.querySelector('h3').textContent;
    text.append(name, m.querySelector('.member-role').cloneNode(true));
    const links = m.querySelector('.member-links');
    if (links) text.append(links.cloneNode(true));
    head.append(shot, text);

    const more = m.querySelector('template.member-more');
    const extra = more ? more.content.cloneNode(true) : document.createDocumentFragment();
    const gallery = extra.querySelector('.bio-gallery');
    if (gallery) gallery.remove();
    const cta = extra.querySelector('.bio-cta');
    if (cta) cta.remove();

    // left block: the bio scrolls in its own box, any call to action sits under it
    const bio = document.createElement('div');
    bio.className = 'bio-text';
    bio.append(extra, scrollCue(bio));
    const main = document.createElement('div');
    main.className = 'bio-main';
    main.append(bio);
    if (cta) main.append(cta);

    // header across the top; the gallery takes the right block when there is one
    body.replaceChildren(head, main);
    body.classList.toggle('has-gallery', !!gallery);
    if (gallery) body.append(galleryPanel(gallery));
    body.append(scrollCue(body));

    count.textContent = `${pad(index + 1)} / ${pad(members.length)}`;
    body.scrollTop = 0;
    requestAnimationFrame(syncCues);

    body.classList.remove('is-swapping');
    if (direction) {
      body.style.setProperty('--swap-from', direction > 0 ? '16px' : '-16px');
      void body.offsetWidth;                 // restart the animation
      body.classList.add('is-swapping');
    }
  }

  // A "scroll" pill pinned to the bottom of a scrolling block. It shows only
  // while that block has more below, so it is never a false promise.
  function scrollCue(scroller) {
    const cue = document.createElement('div');
    cue.className = 'bio-cue';
    cue.hidden = true;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bio-cue-btn';
    btn.innerHTML = 'Scroll for more <span aria-hidden="true">&darr;</span>';
    btn.addEventListener('click', () =>
      scroller.scrollBy({ top: scroller.clientHeight * 0.7, behavior: 'smooth' }));
    cue.append(btn);
    cue._scroller = scroller;
    scroller.addEventListener('scroll', syncCues, { passive: true });
    return cue;
  }

  function syncCues() {
    body.querySelectorAll('.bio-cue').forEach((cue) => {
      const s = cue._scroller;
      const scrollable = getComputedStyle(s).overflowY !== 'visible';
      const left = s.scrollHeight - s.clientHeight - s.scrollTop;
      cue.hidden = !scrollable || left < 12;
    });
  }

  // One photo at a time, shown whole rather than cropped, with its caption
  // directly under it and the arrows at the foot of the panel. The arrows only ever page
  // the photos; people move with the arrows up top.
  function galleryPanel(gallery) {
    const items = Array.from(gallery.children);
    // a clip in the strip plays only while it is the photo on show
    const clips = items.map((li) => li.querySelector('video'));
    const panel = document.createElement('div');
    panel.className = 'bio-gallery-panel';

    const frame = document.createElement('div');
    frame.className = 'bio-gallery-frame';
    frame.append(gallery);

    const controls = document.createElement('div');
    controls.className = 'bio-gallery-controls';
    const prev = document.createElement('button');
    const next = document.createElement('button');
    prev.type = next.type = 'button';
    prev.className = 'bio-gallery-step';
    next.className = 'bio-gallery-step';
    prev.innerHTML = '&larr;';
    next.innerHTML = '&rarr;';
    prev.setAttribute('aria-label', 'Previous photo');
    next.setAttribute('aria-label', 'Next photo');
    const counter = document.createElement('span');
    counter.className = 'bio-gallery-count';
    controls.append(prev, counter, next);

    const current = () =>
      Math.min(items.length - 1, Math.max(0, Math.round(gallery.scrollLeft / Math.max(1, gallery.clientWidth))));
    const go = (n) => gallery.scrollTo({ left: n * gallery.clientWidth, behavior: 'smooth' });
    const sync = () => {
      const n = current();
      counter.textContent = `${pad(n + 1)} / ${pad(items.length)}`;
      prev.disabled = n === 0;
      next.disabled = n === items.length - 1;
      clips.forEach((v, k) => {
        if (!v) return;
        if (k === n) { v.play().catch(() => {}); } else { v.pause(); }
      });
    };
    prev.addEventListener('click', () => go(current() - 1));
    next.addEventListener('click', () => go(current() + 1));
    gallery.addEventListener('scroll', sync, { passive: true });
    sync();

    panel.append(frame);
    if (items.length > 1) panel.append(controls);
    return panel;
  }

  window.addEventListener('resize', () => { if (dialog.open) syncCues(); }, { passive: true });
  if (stacked.addEventListener) stacked.addEventListener('change', () => { if (dialog.open) syncCues(); });
  dialog.addEventListener('load', syncCues, true);   // images landing change heights

  function open(i) {
    render(i, 0);
    root.classList.add('bio-open');
    dialog.showModal();
    document.getElementById('bio-close').focus();
  }

  members.forEach((m, i) => {
    m.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;     // LinkedIn and portfolio go where they point
      open(i);
      // a peek thumbnail opens the gallery on that photo
      const thumb = e.target.closest('.member-peek-thumb');
      const gallery = thumb && body.querySelector('.bio-gallery');
      if (gallery) {
        const k = Number(thumb.dataset.photo) || 0;
        requestAnimationFrame(() => gallery.scrollTo({ left: k * gallery.clientWidth, behavior: 'instant' }));
      }
    });
  });

  document.getElementById('bio-prev').addEventListener('click', () => render(index - 1, -1));
  document.getElementById('bio-next').addEventListener('click', () => render(index + 1, 1));
  document.getElementById('bio-close').addEventListener('click', () => dialog.close());

  // a click that lands on the dialog itself, not the card, is the backdrop
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => root.classList.remove('bio-open'));
  dialog.addEventListener('keydown', (e) => {
    if (e.target.closest('.bio-gallery-panel')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); render(index - 1, -1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); render(index + 1, 1); }
  });
})();

// ---------- demo selector and expanded player ----------
(function demoPlayer() {
  const player = document.getElementById('demo-player');
  if (!player) return;

  const video = player.querySelector('video');
  const title = document.getElementById('demo-title');
  const caption = document.getElementById('demo-caption');
  const buttons = player.querySelectorAll('[data-demo]');
  const clips = {
    app: {
      src: video.getAttribute('src'),
      poster: video.getAttribute('poster'),
      title: title.textContent,
      caption: caption.textContent
    },
    recorder: {
      src: 'assets/video/magi-demo.mp4',
      poster: 'assets/img/magi-demo-poster.jpg',
      title: 'The first records on silicon',
      caption: 'Our original recorder, running on a monitor beside the mat.'
    }
  };

  for (const button of buttons) {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      const clip = clips[button.dataset.demo];
      for (const option of buttons) option.setAttribute('aria-pressed', String(option === button));
      title.textContent = clip.title;
      caption.textContent = clip.caption;
      player.classList.toggle('show-recorder', button.dataset.demo === 'recorder');
      video.poster = clip.poster;
      video.src = clip.src;
      video.play().catch(() => {});
    });
  }

  const home = document.getElementById('demo-home');
  // Begin playback before the demo reaches the viewport, leaving the initial
  // connection free for the hero and scroll-driven throw.
  const demoLoadObserver = new IntersectionObserver((entries) => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    video.autoplay = true;
    video.play().catch(() => {});
    demoLoadObserver.disconnect();
  }, { rootMargin: '2000px 0px' });
  demoLoadObserver.observe(home);
  const trigger = document.getElementById('demo-expand');
  const dialog = document.getElementById('demo-lightbox');
  const expanded = document.getElementById('demo-expanded');
  const close = document.getElementById('demo-lightbox-close');
  if (typeof dialog.showModal !== 'function') {
    trigger.addEventListener('click', () => {
      if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
      else if (video.requestFullscreen) video.requestFullscreen().catch(() => {});
    });
    return;
  }

  // Move the same player so the selected clip and playback position follow it.
  trigger.addEventListener('click', () => {
    home.style.minHeight = home.offsetHeight + 'px';
    expanded.append(player);
    video.controls = true;
    document.documentElement.classList.add('demo-open');
    dialog.showModal();
    video.play().catch(() => {});
    close.focus();
  });

  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    home.append(player);
    home.style.minHeight = '';
    video.controls = false;
    document.documentElement.classList.remove('demo-open');
    video.play().catch(() => {});
    trigger.focus({ preventScroll: true });
  });
})();

// ---------- throw label follows the cursor ----------
// The label used to name the athletes from a fixed corner. It now tracks the
// pointer across the footage and calls the technique instead.
//
// It eases toward the cursor rather than pinning to it: a label welded to the
// pointer reads as part of the cursor, while a trailing one reads as a thing
// the interface is saying about what is under it.
(function throwLabel() {
  const wrap = document.getElementById('video-bg-wrap');
  const label = document.getElementById('video-cursor');
  const deck = document.getElementById('deck');
  if (!wrap || !label) return;

  // No cursor to follow on a touch screen, so the label is struck at the point
  // of contact instead, with an echo behind it. It fires only outside the
  // cards: inside them a tap is reading, scrolling or collapsing a panel, and
  // a shout over that is noise.
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    if (!deck) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let last = 0;

    deck.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      // anything the operator can actually operate is not a target
      if (e.target.closest('.deck-card, .cards-col, .deck-toggle, a, button')) return;
      const now = Date.now();
      if (now - last < 260) return;          // one shout per tap, not per finger jitter
      last = now;

      const burst = document.createElement('div');
      burst.className = 'uchi-burst' + (reduced ? ' is-still' : '');
      burst.style.left = e.clientX + 'px';
      burst.style.top = e.clientY + 'px';
      const copies = reduced ? 1 : 3;
      for (let i = 0; i < copies; i++) {
        const s = document.createElement('span');
        s.textContent = 'UCHI-MATA!';
        // the echoes trail the strike rather than firing with it
        s.style.animationDelay = (i * 90) + 'ms';
        if (i > 0) s.className = 'echo';
        burst.appendChild(s);
      }
      document.body.appendChild(burst);
      setTimeout(() => burst.remove(), reduced ? 900 : 1200);
    }, { passive: true });
    return;
  }

  const EASE = 0.18;
  let tx = 0, ty = 0, x = 0, y = 0, tracking = false, raf = null;

  function frame() {
    x += (tx - x) * EASE;
    y += (ty - y) * EASE;
    label.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    if (tracking || Math.abs(tx - x) > 0.5 || Math.abs(ty - y) > 0.5) {
      raf = requestAnimationFrame(frame);
    } else {
      raf = null;
    }
  }

  wrap.addEventListener('pointermove', (e) => {
    const r = wrap.getBoundingClientRect();
    // offset off the pointer so the label sits beside it, never under it
    tx = e.clientX - r.left + 16;
    ty = e.clientY - r.top + 14;
    if (!tracking) {
      // land it where the pointer entered instead of flying in from the corner,
      // and paint that position synchronously so it is never briefly at 0,0
      tracking = true;
      x = tx; y = ty;
      label.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      wrap.classList.add('is-tracking');
    }
    if (!raf) raf = requestAnimationFrame(frame);
  }, { passive: true });

  wrap.addEventListener('pointerleave', () => {
    tracking = false;
    wrap.classList.remove('is-tracking');
  }, { passive: true });
})();
