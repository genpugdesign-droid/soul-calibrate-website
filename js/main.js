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
const video = document.getElementById('bg-video');
// Touch devices get a looping panel; pointer devices scrub. Decided once, here,
// because scrubVideo() below can run before the touch block further down.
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
  if (!videoReady || TOUCH_DECK) return;

  const rect = deckSection.getBoundingClientRect();
  const total = rect.height - window.innerHeight;
  const scrolled = Math.min(Math.max(-rect.top, 0), total);
  const progress = total > 0 ? scrolled / total : 0;

  // Stop one frame short: seeking to exactly duration can blank the last frame.
  const end = Math.max(video.duration - 1 / 30, 0);
  video.currentTime = progress * end;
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

// Mobile browsers will not decode a video that has never played, so a clip
// driven only by currentTime stays blank there — the deck's background was
// missing on phones for exactly this reason. Muted inline playback is allowed
// without a gesture, so the clip is played for one frame and paused again:
// enough to force a decode, after which seeking paints like it does on desktop.
// Some browsers still refuse before any interaction, so the first touch retries.
// On touch the clip is its own panel above the cards (see the max-width: 860px
// block in style.css) and simply plays on a loop. Scrubbing was the wrong tool
// there: momentum scrolling coalesces seeks, several browsers will not decode a
// video that has only ever been seeked, and a paused, seeked frame is what
// drawImage() copies least reliably. A playing clip has none of those problems.
//
// Muted inline playback needs no gesture in the default configuration, but Low
// Power Mode (iOS) and Data Saver (Android) refuse it until one arrives, so the
// retry hangs off every kind of activation rather than one touchstart — which
// iOS does not even count as a gesture for media.

(function loopVideoOnTouch() {
  if (!TOUCH_DECK) return;
  video.loop = true;

  let started = false;
  const kick = () => {
    if (started) return;
    const playing = video.play();
    if (playing && playing.then) {
      playing.then(() => { started = true; })
             .catch(() => { /* refused until a gesture; the listeners retry */ });
    }
  };

  kick();
  video.addEventListener('loadedmetadata', kick);
  for (const type of ['touchend', 'click', 'scroll', 'keydown']) {
    document.addEventListener(type, kick, { passive: true });
  }
})();

// On a pointer device the clip never plays on its own: scroll position is the
// only thing that moves it.
if (!TOUCH_DECK) {
  video.loop = false;
  video.addEventListener('loadeddata', () => {
    video.pause();
    scrubVideo();
  });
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

// ---------- touch: key the frames and paint them into a canvas ----------
// Both clips are knocked out with mix-blend-mode: screen — black contributes
// nothing. WebKit ignores that blend in several compositing situations, and
// simply turning the blend off paints the black ground as an opaque rectangle
// (which is exactly the dark box that appeared around both clips).
//
// So on touch the frames are keyed properly instead: each pixel's alpha is set
// from its own brightness, which makes black genuinely transparent rather than
// asking a blend mode to hide it. That is plain pixel data, so nothing depends
// on a compositing path.
// The desktop lockup is knocked out by a CSS filter chain whose order is
// load-bearing (see .hero-mark in style.css):
//
//     invert(1) hue-rotate(180deg) contrast(1.42) brightness(1.22) saturate(1.12)
//
// The canvas path used to run only the invert, and that is exactly why the mark
// came out sepia on phones: invert() flips HUE as well as lightness, so without
// the half-turn back the cool metal lands on the opposite side of the wheel.
// These rebuild the same transform in pixels so the two paths agree.
//
// hue-rotate and saturate are both 3x3 matrices in sRGB, so they multiply into
// ONE matrix built once per renderer rather than per pixel. contrast and
// brightness are scalars and fold straight through it: every row of the
// saturate matrix sums to 1, so it passes contrast's constant term untouched.
//
//     out = A * (M . invert(v)) + B
//     A = brightness * contrast
//     B = brightness * 127.5 * (1 - contrast)
function hueRotateMatrix(deg) {
  const c = Math.cos(deg * Math.PI / 180);
  const s = Math.sin(deg * Math.PI / 180);
  return [
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072
  ];
}

function saturateMatrix(k) {
  return [
    0.213 + 0.787 * k, 0.715 - 0.715 * k, 0.072 - 0.072 * k,
    0.213 - 0.213 * k, 0.715 + 0.285 * k, 0.072 - 0.072 * k,
    0.213 - 0.213 * k, 0.715 - 0.715 * k, 0.072 + 0.928 * k
  ];
}

function multiply3(a, b) {
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
  }
  return out;
}

function keyedCanvas(source, canvas, opts) {
  const settings = Object.assign({
    invert: false, alpha: 1, animate: false, fps: 15, fit: 'contain',
    // The rest of the CSS filter chain, matched per caller. Identity by
    // default, so a caller with no filter to mirror pays one multiply-add per
    // channel and nothing changes.
    hueRotate: 0, contrast: 1, brightness: 1, saturate: 1,
    // Brightness at which a pixel becomes FULLY opaque. 213 is what the old
    // fixed gain of 1.35 worked out to.
    knee: 213
  }, opts);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // The keying loop runs per pixel, so it works on a small buffer and the
  // result is scaled up. The clips are soft; the detail is not missed.
  const FLOOR = 24;   // brightness below this is ground, not mark
  // ...and KNEE is where what survives reaches full opacity. The ramp between
  // the two is what decides whether a clip OCCLUDES what sits under it or lets
  // it show through, which is a separate question from how bright the clip is:
  // clipping ALPHA does not flatten anything, because the RGB is untouched and
  // a fully opaque pixel still renders its own dark tone.
  const KNEE = Math.max(FLOOR + 1, settings.knee);
  const GAIN = 255 / (KNEE - FLOOR);

  // hue-rotate and saturate folded into one matrix; contrast and brightness as
  // the scalars that ride through it.
  const M = multiply3(saturateMatrix(settings.saturate), hueRotateMatrix(settings.hueRotate));
  const A = settings.brightness * settings.contrast;
  const B = settings.brightness * 127.5 * (1 - settings.contrast);

  const work = document.createElement('canvas');
  const wctx = work.getContext('2d', { willReadFrequently: true });
  const WORK_W = 480;

  // Frame-drop guard. A blank readback from the decoder keys to nothing at
  // all, and painting that clears the mark for a tick — on a phone that is
  // the logo flickering. So a frame that keeps far fewer pixels than this
  // source has been keeping is treated as a dropped frame: the canvas holds
  // what it has, and the next good frame paints over it. A live count is
  // cheaper than a second pass, so it rides inside key()'s own loop.
  let peakKept = 0;
  const DROP_BELOW = 0.4;     // fraction of the running peak that counts as blank
  const UNIFORM_SPREAD = 6;   // luminance std-dev below which a frame has no picture
  function keyGuarded() {
    const vw = source.videoWidth;
    const vh = source.videoHeight;
    if (!vw || !vh || source.readyState < 2) return false;
    // A loop wrap is a seek: hold the last frame through it rather than
    // sampling whatever the decoder has mid-flight.
    if (source.seeking) return false;

    const w = Math.min(WORK_W, vw);
    const h = Math.max(1, Math.round(w * vh / vw));
    if (work.width !== w || work.height !== h) { work.width = w; work.height = h; }

    let img;
    try {
      wctx.drawImage(source, 0, 0, w, h);
      img = wctx.getImageData(0, 0, w, h);
    } catch (e) { return false; }   // readback refused: hold the last frame
    const d = img.data;

    // A hardware decoder on Android can hand back a solid BLACK frame instead
    // of the picture (observed on a Galaxy S22 in Firefox). For an inverted
    // source that keys to a solid white, fully opaque rectangle — the worst
    // possible frame, and one the kept-pixel guard below reads as "everything
    // kept". So first ask whether the frame has any picture in it at all: a
    // uniform frame has no spread in luminance, real footage always does.
    let sum = 0, sumSq = 0;
    const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const y = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      sum += y; sumSq += y * y;
    }
    const mean = sum / n;
    const spread = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
    if (spread < UNIFORM_SPREAD) return false;   // black/blank/solid: dropped

    let kept = 0;
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (settings.invert) { r = 255 - r; g = 255 - g; b = 255 - b; }
      let nr = A * (M[0] * r + M[1] * g + M[2] * b) + B;
      let ng = A * (M[3] * r + M[4] * g + M[5] * b) + B;
      let nb = A * (M[6] * r + M[7] * g + M[8] * b) + B;
      if (nr < 0) nr = 0; else if (nr > 255) nr = 255;
      if (ng < 0) ng = 0; else if (ng > 255) ng = 255;
      if (nb < 0) nb = 0; else if (nb > 255) nb = 255;
      const lum = nr > ng ? (nr > nb ? nr : nb) : (ng > nb ? ng : nb);
      let a = (lum - FLOOR) * GAIN;
      if (a < 0) a = 0; else if (a > 255) a = 255;
      if (a > 0) kept++;
      d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
      d[i + 3] = a;
    }
    if (kept < peakKept * DROP_BELOW) return false;   // dropped frame: hold
    if (kept > peakKept) peakKept = kept;
    wctx.putImageData(img, 0, 0);
    return true;
  }

  function paint() {
    if (!keyGuarded()) return false;
    const cw = canvas.width;
    const ch = canvas.height;
    if (!cw || !ch) return false;
    ctx.clearRect(0, 0, cw, ch);
    // `cover` fills the panel and crops the overflow; `contain` fits the whole
    // frame inside it — the same choice object-fit was making before the canvas.
    const scale = settings.fit === 'cover'
      ? Math.max(cw / work.width, ch / work.height)
      : Math.min(cw / work.width, ch / work.height);
    const w = work.width * scale;
    const h = work.height * scale;
    ctx.globalAlpha = settings.alpha;
    ctx.drawImage(work, (cw - w) / 2, (ch - h) / 2, w, h);
    return true;
  }

  function resize(width, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    paint();
  }

  if (settings.animate) {
    // a looping mark does not need 60fps, and a per-pixel loop at 60fps on a
    // phone is a battery decision rather than a visual one
    let last = 0;
    const tick = (now) => {
      if (now - last > 1000 / settings.fps) { last = now; paint(); }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // timeupdate is the belt to that braces: it fires from the media clock
    // rather than the frame clock, so the mark still paints wherever rAF is
    // throttled — a backgrounded tab, low power mode, or reduced-motion.
    source.addEventListener('timeupdate', paint);
    source.addEventListener('playing', paint);
  }

  return { paint, resize };
}

// The deck clip: repainted whenever a scrub lands on a new frame.
(function deckBackdrop() {
  // Every device now, not just touch. Under `screen` the ascii field showed
  // through the clip's dark areas, so the throw read as being UNDER the static.
  // Keyed pixels sit on top of it instead, and the ground stays transparent so
  // the field still fills everything around the figures.
  const wrap = document.getElementById('video-bg-wrap');
  const canvas = document.getElementById('bg-canvas');
  const source = document.getElementById('bg-video');
  if (!wrap || !canvas || !source) return;

  // On a phone the clip is a backdrop behind the cards and stays quiet. On
  // desktop it is the thing you are looking at, and `screen` used to ADD light
  // to the ascii beneath it — keying at 0.55 reads far dimmer than that did, so
  // the pointer path keeps it at full strength.
  const isTouch = !window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  // The desktop panel is nearly square while the clip is 16:9, so `contain`
  // left it marooned in the middle at a fraction of the width.
  // The throw is DARK footage — its figures sit at a median value of ~70/255 —
  // so the default 213 knee painted them at about a third alpha and the ascii
  // field read straight through the bodies. That is what kept the clip looking
  // like it was UNDER the static even though its canvas paints above it: the
  // stacking was never the problem, the transparency was. At 90 the figures
  // occlude what is behind them while the ground and the soft halo around them
  // stay keyed out, and the clip keeps its own tonality because only alpha is
  // being clipped here, never colour.
  // Touch now gets the same treatment as the pointer path: the clip is a panel
  // of its own above the cards there, not a backdrop under them, so it is
  // painted at full strength and `cover`, and repainted on the frame clock
  // because it loops instead of being scrubbed.
  const renderer = keyedCanvas(source, canvas, {
    alpha: 1,
    fit: 'cover',
    knee: 90,
    animate: isTouch,
    fps: 15
  });
  if (!renderer) return;

  // Hand the panel over to the canvas only once there is actually a frame in
  // it. `is-canvas` drops the <video> to opacity 0, so adding it up front means
  // the panel shows the ascii field ALONE for as long as the clip takes to
  // become decodable — the throw is not under the static there, it is absent.
  // keyedCanvas() returns as soon as it has a 2d context, which says nothing
  // about the video, and that gap is invisible on a machine that decodes in
  // hardware and wide on one that does not.
  let handedOver = false;
  const paintNow = () => {
    const ok = renderer.paint();
    if (ok && !handedOver) {
      handedOver = true;
      wrap.classList.add('is-canvas');
    }
    return ok;
  };

  const fit = () => {
    const r = wrap.getBoundingClientRect();
    if (r.width && r.height) { renderer.resize(r.width, r.height); paintNow(); }
  };
  // A canvas only ever shows what it was last told to draw, and `seeked` is a
  // poor clock to drive that from: while the page is scrolling, successive
  // currentTime writes get coalesced into ONE pending seek, so the event fires
  // a handful of times across a whole scroll rather than once per frame. The
  // clip then holds a stale frame instead of running under the scrub.
  //
  // The <video> element this canvas replaced did not have the problem because
  // it repainted itself on every decoded frame. Nothing here regressed when the
  // canvas arrived — the stall was simply unreadable while the key still
  // painted the throw at about a third alpha over a busy ascii field.
  //
  // So the repaint rides the frame clock while the deck is actually moving, and
  // stops once it settles. A paint is well under a millisecond, which is cheap
  // for the length of a scroll and nothing at all when the page is idle.
  const TAIL = 400;   // keep painting this long after the last sign of movement
  let lastMove = 0;
  let pumping = false;

  function pump() {
    if (performance.now() - lastMove > TAIL) { pumping = false; return; }
    paintNow();
    requestAnimationFrame(pump);
  }

  function wake() {
    lastMove = performance.now();
    if (!pumping) { pumping = true; requestAnimationFrame(pump); }
  }

  source.addEventListener('seeked', wake);
  window.addEventListener('scroll', wake, { passive: true });
  source.addEventListener('loadeddata', fit);
  source.addEventListener('canplay', fit);
  window.addEventListener('resize', fit, { passive: true });
  fit();

  // A still frame only repaints when something asks it to, so if every trigger
  // fires before these listeners attach — a cached video is ready immediately —
  // the canvas would simply stay empty. Retry until one lands.
  let tries = 0;
  (function settle() {
    if (paintNow() || tries++ > 12) return;
    setTimeout(settle, 250);
  })();

  // A phone that refuses to decode (Low Power Mode, Data Saver, a browser with
  // autoplay fully off) would otherwise show the ascii field alone. After a
  // grace period a keyed still of the throw stands in; it is dropped again the
  // moment a real frame lands, so a late gesture still gets the moving clip.
  if (isTouch) {
    setTimeout(() => { if (!handedOver) wrap.classList.add('is-still'); }, 2500);
    source.addEventListener('playing', () => wrap.classList.remove('is-still'));
  }
})();

// The hero lockup: a looping animation, so it repaints continuously. Its source
// is a dark mark on light grey, the inverse of this page, so it is inverted
// before the key — the same thing the CSS filter does for the desktop path.
(function heroMark() {
  // Touch only. On desktop the CSS filter + blend render the lockup at full
  // resolution and full frame rate; the canvas path is a 480px buffer at 15fps,
  // which is the right trade on a phone that cannot do the blend at all and the
  // wrong one on a machine that can.
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  const stack = document.querySelector('.hero-stack');
  const source = document.getElementById('hero-mark');
  const canvas = document.getElementById('hero-mark-canvas');
  if (!stack || !source || !canvas) return;

  // The whole of .hero-mark's filter chain, not just the invert. Running the
  // invert alone is what desaturated the lockup on phones: invert() flips hue
  // as well as lightness, so the blue metal came back around 13deg — orange —
  // instead of the ~252deg the desktop path renders. Keep these in step with
  // the `filter:` line on .hero-mark in style.css; they are the same numbers.
  const renderer = keyedCanvas(source, canvas, {
    invert: true, animate: true, fps: 15,
    hueRotate: 180, contrast: 1.42, brightness: 1.22, saturate: 1.12
  });
  if (!renderer) return;

  // The raw <video> goes out of sight immediately: on a phone that ignores
  // mix-blend-mode its light grey ground paints as a solid box, which is what
  // the S22 showed while the canvas had nothing yet.
  stack.classList.add('is-touch');

  // Hand over only once there is a keyed frame in the canvas. Adding the
  // class up front showed an empty canvas until the first paint landed —
  // the mark absent, then present — which is the first flicker a phone sees.
  let handedOver = false;
  const handOver = () => {
    if (handedOver) return;
    handedOver = true;
    stack.classList.add('is-canvas');
    stack.classList.remove('is-still');
  };
  // If the decoder never yields a usable frame, a pre-keyed still of the mark
  // stands in — a still logo beats a white box or nothing at all.
  setTimeout(() => { if (!handedOver) stack.classList.add('is-still'); }, 1500);

  // The canvas is display:none until the class lands, so it has no client
  // width yet; size it from the stack, which is laid out from the start.
  const fit = () => {
    const width = stack.clientWidth;
    if (width) {
      renderer.resize(width, Math.round(width * 1080 / 2880));
      if (renderer.paint()) handOver();
    }
  };
  source.addEventListener('loadeddata', fit);
  source.addEventListener('playing', fit);
  window.addEventListener('resize', fit, { passive: true });
  fit();
  // and if every event fired before the listeners attached (cached clip),
  // retry until a frame lands
  let tries = 0;
  (function settle() {
    if (handedOver || tries++ > 20) return;
    fit();
    setTimeout(settle, 250);
  })();
})();
