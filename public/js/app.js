/* ════════════════════════════════════════════════════════════════════════
   CaptureMoments V4.5 — Frontend application
   ────────────────────────────────────────────────────────────────────────
   Vanilla JS, no build step, organised in modules:
     1. Utilities (escaping, INR/date formatting, storage, debounce)
     2. State + demo fallback data (only used if the API is unreachable)
     3. Theme (dark mode)          4. API client + toasts
     5. Motion (reveal, counters)  6. Header / nav / user menu
     7. Meta, hero search, suggestions, city chips & tiles
     8. Filters + photographer grid (favourites, compare, recent)
     9. Compare drawer + modal    10. Profile (gallery, calendar,
        packages, reviews, booking)  11. Lightbox
    12. Auth + change password    13. My Bookings (receipt/invoice,
        reschedule, cancel)       14. Admin (assign, blocked dates)
    15. Keyboard / focus management, init

   Rules baked in (locked product decisions):
   • ₹0 due now — the 20% advance is only mentioned inside a booking
     summary / after assignment, never promoted on the homepage.
   • Reviews open only after a confirmed/completed booking; no form and
     no pre-selected stars otherwise.
   • Cancellation requires confirming the photographer was informed.
   • Every API string is escaped before it touches innerHTML.
   ════════════════════════════════════════════════════════════════════════ */
'use strict';

/* ── 1. Utilities ─────────────────────────────────────────────────────── */
const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Escape any value for safe interpolation into HTML (XSS defence). */
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

/** Only allow http(s)/relative image URLs through; anything else → ''. */
function safeUrl(url) {
  const u = String(url ?? '').trim();
  /* http(s) or same-origin path only — never protocol-relative (//host)
     or backslash tricks, which would silently load a third-party origin. */
  if (/^https?:\/\//i.test(u) || (u.startsWith('/') && !u.startsWith('//') && !u.startsWith('/\\'))) {
    return esc(u);
  }
  return '';
}
/** Same allow-list, unescaped — for direct DOM assignment (img.src),
    where HTML-escaping would corrupt '&' in query strings. */
function rawSafeUrl(url) {
  const u = String(url ?? '').trim();
  if (/^https?:\/\//i.test(u) || (u.startsWith('/') && !u.startsWith('//') && !u.startsWith('/\\'))) return u;
  return '';
}
/** Escape `text`, wrapping the first case-insensitive match of `query`
    in <mark>. Segments are escaped separately, so this stays XSS-safe. */
function highlightHTML(text, query) {
  const t = String(text ?? '');
  const q = String(query ?? '').trim();
  if (!q) return esc(t);
  const at = t.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0) return esc(t);
  return esc(t.slice(0, at)) + '<mark>' + esc(t.slice(at, at + q.length)) + '</mark>'
    + esc(t.slice(at + q.length));
}

/** ₹ with Indian digit grouping: 125000 → ₹1,25,000 */
const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const numIN = (n) => (Number(n) || 0).toLocaleString('en-IN');

/** '2026-12-25' / ISO timestamp → '25 Dec 2026' (en-IN). */
function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(String(value).length === 10 ? value + 'T00:00:00' : value);
  if (Number.isNaN(d.getTime())) return '—'; /* never echo a raw API string */
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
function fmtDateTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  });
}
/** Local ISO date (yyyy-mm-dd) without UTC off-by-one surprises. */
function isoDate(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const todayISO = () => isoDate(new Date());
/* Minimum lead time: bookings start tomorrow onwards, never same-day. */
const minBookingISO = () => { const d = new Date(); d.setDate(d.getDate() + 1); return isoDate(d); };
/* "Goa, Goa" fix: never repeat city as its own state. */
const placeLabel = (city, state) => (state && state !== city ? `${city}, ${state}` : city);
/* Occasions first: internal value stays 'Wedding' (API contract), the
   user-facing label says what Indian families actually search for. */
const OCCASION_LABELS = { Wedding: 'Wedding / Marriage' };
const occasionLabel = (event) => OCCASION_LABELS[event] || String(event ?? '');
const occasionSearchText = (event) =>
  `${event} ${occasionLabel(event)}${event === 'Wedding' ? ' marriage shaadi vivah' : ''}`;
const addDaysISO = (iso, days) => {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return isoDate(d);
};
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';
const initials = (name) => String(name || '?').trim().split(/\s+/)
  .slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';
const plural = (n, word) => `${numIN(n)} ${word}${Number(n) === 1 ? '' : 's'}`;

function debounce(fn, wait = 260) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), wait); };
}
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); }
    catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
  remove(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } },
};
const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Small inline SVG icon set (stroke style matches the CSS). */
const ICON = {
  pin: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4.5 12.5 5 5L19.5 7"/></svg>',
  heart: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.7C6.4 17 3 13.6 3 9.9 3 7.2 5 5 7.6 5c1.7 0 3.4.9 4.4 2.4C13 5.9 14.7 5 16.4 5 19 5 21 7.2 21 9.9c0 3.7-3.4 7.1-9 10.8Z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4.5 5.8v5.4c0 4.6 3.2 7.7 7.5 9.3 4.3-1.6 7.5-4.7 7.5-9.3V5.8L12 3Z"/><path d="m9 11.5 2.2 2.2L15.5 9.4"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
  bell: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9Z"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  chevL: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 5.5-6 6.5 6 6.5"/></svg>',
  chevR: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 5.5 6 6.5-6 6.5"/></svg>',
  arrowUR: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 18 18 6M9 6h9v9"/></svg>',
};
const starsHTML = (rating) => {
  const full = Math.round(Number(rating) || 0);
  return '★'.repeat(full) + `<span class="off">${'★'.repeat(Math.max(0, 5 - full))}</span>`;
};

/* ── 2. State + demo fallback ─────────────────────────────────────────── */
const FALLBACK_CITIES = [
  'Tirupati', 'Hyderabad', 'Bengaluru', 'Chennai', 'Mumbai',
  'Jaipur', 'Udaipur', 'Kochi', 'Goa',
];
const FALLBACK_EVENTS = [
  'Wedding', 'Engagement', 'Haldi/Mehendi/Sangeet', 'Birthday', 'Baby Shower',
  'Housewarming', 'Corporate', 'College Fest', 'Portrait', 'Product Shoot',
];
/* Shown ONLY if the API is unreachable, so the design never renders as a
   broken empty page during a demo. A toast says so plainly. */
const FALLBACK_PHOTOGRAPHERS = [
  ['Ananya Rao', 'Tirupati', 4.67, 64, 7000, ['Wedding', 'Engagement']],
  ['Meera Nair', 'Hyderabad', 4.67, 58, 11000, ['Wedding', 'Baby Shower']],
  ['Kabir Khan', 'Hyderabad', 4.67, 71, 13000, ['Wedding', 'Corporate']],
  ['Sahana Iyer', 'Bengaluru', 5, 83, 16000, ['Wedding', 'Haldi/Mehendi/Sangeet']],
  ['Rohan Desai', 'Bengaluru', 4.67, 52, 14000, ['Birthday', 'College Fest']],
  ['Ishita Menon', 'Chennai', 4.67, 77, 12000, ['Wedding', 'Engagement']],
  ['Arjun Nair', 'Kochi', 4.67, 49, 10000, ['Wedding', 'Housewarming']],
  ['Diya Shah', 'Jaipur', 4.67, 56, 9000, ['Wedding', 'Haldi/Mehendi/Sangeet']],
  ['Vivaan Kapoor', 'Mumbai', 4.67, 88, 22000, ['Wedding', 'Product Shoot']],
  ['Tara Fernandes', 'Goa', 4.67, 61, 15000, ['Wedding', 'Birthday']],
  ['Nikhil Bhat', 'Mumbai', 4.67, 69, 20000, ['Corporate', 'College Fest']],
  ['Kavya Srinivasan', 'Udaipur', 4.67, 54, 14000, ['Wedding', 'Engagement']],
].map(([name, city, rating, reviewsCount, pricePerDay, specialties], i) => ({
  id: `demo-${i + 1}`, name, city, state: '', rating, reviewsCount, pricePerDay,
  image: `https://picsum.photos/seed/capturemoments${i + 1}/900/675`,
  specialties, verified: ![4,9].includes(i), responseTime: 'within a few hours',
  bookedDates: [], demo: true,
}));

const state = {
  user: store.get('cm_user', null),
  token: store.get('cm_token', ''),
  cities: [],            // [{name, count}]
  events: [],
  stats: null,
  photographers: [],     // current grid result
  allPhotographers: [],  // unfiltered cache (suggestions / compare / admin)
  filters: { q: '', city: '', event: '', maxBudget: 0, sort: 'rating', favsOnly: false },
  favourites: new Set((store.get('cm_favs', []) || []).map(String)),
  compare: new Set((store.get('cm_compare', []) || []).map(String)),
  recent: (store.get('cm_recent', []) || [])
    .filter((r) => r && r.id && r.name).slice(0, 8), // [{id,name,city,image,rating}]
  rosterComplete: false, // true once the full unfiltered roster is cached
  renderedBookings: [],  // last list shown (receipt lookup, incl. search hits)
  myBookings: [],
  adminBlockedPhotographerId: '', // admin availability panel selection
  blockedRequestId: 0,   // guards out-of-order blocked-dates responses
  invoiceRequestId: 0,   // guards stale invoice responses after close/reopen
  profile: null,         // photographer currently open
  demoMode: false,
  gridRequestId: 0,      // guards against out-of-order filter responses
};

/* Normalise a photographer from any reasonable API shape. */
function normalisePhotographer(p) {
  if (!p || typeof p !== 'object') return null;
  return {
    ...p,
    id: p.id ?? p._id ?? '',
    name: p.name || 'Photographer',
    city: p.city || '',
    state: p.state || '',
    rating: Number(p.rating) || 0,
    reviewsCount: Number(p.reviewsCount ?? p.reviews_count ?? p.reviewCount) || 0,
    pricePerDay: Number(p.pricePerDay ?? p.basePrice ?? p.price) || 0,
    image: p.image || p.photo || p.avatar || '',
    specialties: Array.isArray(p.specialties) ? p.specialties : [],
    verified: Boolean(p.verified),
    style: p.style || '',
    responseTime: p.responseTime || '',
    bookedDates: Array.isArray(p.bookedDates) ? p.bookedDates.map(String) : [],
  };
}
const normaliseStatus = (s) => String(s || 'WAITING').toUpperCase().replace(/[\s-]+/g, '_');
const STATUS_LABEL = {
  WAITING: 'Waiting for assignment', WAITING_LIST: 'Waiting for assignment',
  ASSIGNED: 'Photographer assigned', CONFIRMED: 'Confirmed',
  COMPLETED: 'Completed', CANCELLED: 'Cancelled',
};

/* ── 3. Theme ─────────────────────────────────────────────────────────── */
function applyTheme(theme, announce = false) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('cm_theme', theme); } catch { /* ignore */ }
  const btn = $('#themeToggle');
  btn.setAttribute('aria-pressed', String(theme === 'dark'));
  btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#141210' : '#FAF7F2');
  if (announce) toast(theme === 'dark' ? 'Dark mode on. Easy on the eyes.' : 'Light mode on.', 'info');
}
function initTheme() {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  $('#themeToggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    /* Cross-fade the swap instead of an instant flash: View Transitions
       where supported, a brief transition class elsewhere. */
    if (!reducedMotion() && document.startViewTransition) {
      document.startViewTransition(() => applyTheme(next, true));
    } else if (!reducedMotion()) {
      document.documentElement.classList.add('theme-animating');
      applyTheme(next, true);
      setTimeout(() => document.documentElement.classList.remove('theme-animating'), 520);
    } else {
      applyTheme(next, true);
    }
  });
}

/* ── 4. API client + toasts ───────────────────────────────────────────── */
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  let res;
  try {
    res = await fetch(path, { ...opts, headers });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || data.message || `Something went wrong (${res.status}).`);
    err.status = res.status;
    err.code = data.code || '';
    /* A 401 normally means a stale session — except change-password,
       where 401 means "current password incorrect" and the (valid)
       session must survive so the user can retry. */
    if (res.status === 401 && state.token
        && !String(path).includes('/api/auth/change-password')) {
      setUser(null, '');
    }
    throw err;
  }
  return data;
}
const apiPost = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });

function toast(message, kind = 'success') {
  const stack = $('#toastStack');
  /* Positioning hook: CSS keeps toasts clear of card prices and lifts
     the stack above the compare tray when body.has-compare-tray. */
  stack.classList.add('toast-stack--safe');
  stack.classList.toggle('toast-stack--above-tray',
    document.body.classList.contains('has-compare-tray'));
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  const icon = kind === 'error' ? ICON.x : kind === 'info' ? ICON.bell : ICON.check;
  el.innerHTML = `<span class="toast-icon" aria-hidden="true">${icon}</span><span>${esc(message)}</span>
    <button type="button" class="toast-close" aria-label="Dismiss notification">${ICON.x}</button>`;
  el.querySelector('.toast-close').addEventListener('click', () => el.remove());
  stack.appendChild(el);
  while (stack.children.length > 3) stack.firstChild.remove();
  setTimeout(() => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 280);
  }, 4200);
}

/* Button loading state that always restores the original label. */
async function withLoading(btn, label, fn) {
  if (!btn) return fn();
  const original = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span>${esc(label)}`;
  try { return await fn(); }
  finally { btn.disabled = false; btn.innerHTML = original; }
}

/* ── 5. Motion: reveal-on-scroll + animated counters ──────────────────── */
let revealObserver = null;
function markRevealed(el) {
  el.classList.add('in');
  setTimeout(() => el.style.removeProperty('--i'), 1400);
  if (el.style.transitionDelay) {
    setTimeout(() => { el.style.transitionDelay = ''; }, 1100);
  }
}
function observeReveals(root = document) {
  const pending = $$('.reveal:not(.in)', root);
  if (!pending.length) return;
  if (!('IntersectionObserver' in window) || reducedMotion()) {
    pending.forEach(markRevealed);
    return;
  }
  revealObserver ??= new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        markRevealed(entry.target);
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0, rootMargin: '0px 0px 25% 0px' });
  pending.forEach((el, i) => {
    el.style.setProperty('--i', String(Math.min(i, 8)));
    revealObserver.observe(el);
    /* Fallback so content can never stay stuck invisible if IO is
       delayed/throttled (background tab, glide-scroll, slow paint):
       anything in or near the viewport reveals within ~1.2s. Elements
       genuinely below the fold keep their scroll reveal. */
    setTimeout(() => {
      if (el.classList.contains('in') || !el.isConnected) return;
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 1.15 && r.bottom > -80) {
        markRevealed(el);
        revealObserver?.unobserve(el);
      }
    }, 1200);
  });
}

/* Hero reveal must always complete: CSS animation does the pretty
   part, this guarantees the end state even if the animation is
   interrupted, throttled or the stylesheet changes underneath us. */
function initHeroReveal() {
  const settle = () => {
    document.documentElement.classList.add('hero-settled');
    $$('.hero-anim, .hero-line > span').forEach((el) => {
      el.classList.add('in');
      el.style.opacity = '1';
      el.style.transform = 'none';
    });
  };
  document.documentElement.classList.add('hero-ready');
  if (reducedMotion()) { settle(); return; }
  /* Longest hero delay (390ms) + rise (950ms) ≈ 1.34s; settle just after. */
  setTimeout(settle, 1450);
  /* If the tab was backgrounded, animations may not have run at all. */
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) setTimeout(settle, 300);
  }, { once: true });
}

function animateCounter(el, target, decimals = 0) {
  const end = Number(target) || 0;
  const finalText = decimals ? end.toFixed(decimals) : numIN(Math.round(end));
  /* Screen readers (and anyone glancing mid-count) get the real number,
     never a misleading in-between value. */
  el.setAttribute('aria-hidden', 'true');
  el.closest('dt')?.setAttribute('aria-label', finalText);
  const token = (Number(el.dataset.countToken) || 0) + 1;
  el.dataset.countToken = String(token);
  if (reducedMotion() || end === 0) { el.textContent = finalText; return; }
  const duration = 600; /* settles fast — no lingering wrong numbers */
  const start = performance.now();
  const tick = (now) => {
    if (Number(el.dataset.countToken) !== token) return; /* superseded */
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const value = end * eased;
    el.textContent = t >= 1 ? finalText
      : (decimals ? value.toFixed(decimals) : numIN(Math.round(value)));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function renderHeroStats() {
  const stats = state.stats || {};
  const values = {
    photographers: stats.photographers ?? null,
    cities: stats.cities ?? (state.cities.length || null),
    events: stats.events ?? (state.events.length || null),
    avgRating: stats.avgRating ?? null,
    bookingsCompleted: stats.bookingsCompleted ?? null,
  };
  $$('#heroStats .counter').forEach((el) => {
    const key = el.dataset.counter;
    if (values[key] === null) {
      el.textContent = '—';
      el.removeAttribute('aria-hidden');
      el.closest('dt')?.removeAttribute('aria-label');
      return;
    }
    animateCounter(el, values[key], Number(el.dataset.decimals) || 0);
  });
}

/* Broken-image safety net: swap in a seeded placeholder, never a broken icon. */
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img.tagName === 'IMG' && !img.dataset.fellBack) {
    img.dataset.fellBack = '1';
    img.src = `https://picsum.photos/seed/${encodeURIComponent(img.alt || 'capturemoments')}/900/675`;
  }
}, true);

/* ── 6. Header, nav, user menu, session UI ────────────────────────────── */
function initHeader() {
  const header = $('#siteHeader');
  const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const nav = $('#mainNav');
  const toggle = $('#navToggle');
  const closeNav = () => {
    nav.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open menu');
  };
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  $$('#mainNav a').forEach((a) => a.addEventListener('click', closeNav));
  /* Anchor nav glides instead of jumping; scroll-margin-top in CSS
     keeps section heads clear of the sticky glass header. */
  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const hash = a.getAttribute('href');
    if (!hash || hash === '#' || hash.startsWith('#ph-')) return;
    const target = document.querySelector(hash);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    history.pushState(null, '', hash);
  }));
  document.addEventListener('click', (e) => {
    if (nav.classList.contains('open') && !nav.contains(e.target) && !toggle.contains(e.target)) closeNav();
  });

  /* Highlight the nav link for the section in view. */
  if ('IntersectionObserver' in window) {
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        $$('#mainNav a').forEach((a) =>
          a.classList.toggle('active', a.getAttribute('href') === `#${entry.target.id}`));
      });
    }, { rootMargin: '-38% 0px -55% 0px' });
    ['photographers', 'cities', 'how', 'bookingsSection', 'adminSection']
      .forEach((id) => { const el = document.getElementById(id); if (el) spy.observe(el); });
  }

  /* User menu */
  const chip = $('#userChip');
  const menu = $('#userMenu');
  const closeMenu = () => { menu.classList.add('hidden'); chip.setAttribute('aria-expanded', 'false'); };
  chip.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !willOpen);
    chip.setAttribute('aria-expanded', String(willOpen));
  });
  document.addEventListener('click', (e) => {
    if (!menu.classList.contains('hidden') && !menu.contains(e.target)) closeMenu();
  });
  $$('#userMenu a').forEach((a) => a.addEventListener('click', closeMenu));
  $('#changePasswordBtn').addEventListener('click', () => {
    closeMenu();
    openChangePassword();
  });
  $('#signOutBtn').addEventListener('click', () => {
    closeMenu();
    setUser(null, '');
    toast('Signed out. See you soon.', 'info');
  });
  $('#authBtn').addEventListener('click', () => openAuth());
  $('#footerYear').textContent = new Date().getFullYear();
}

function setUser(user, token) {
  state.user = user || null;
  state.token = token || '';
  if (state.user) { store.set('cm_user', state.user); store.set('cm_token', state.token); }
  else { store.remove('cm_user'); store.remove('cm_token'); state.myBookings = []; }
  renderAuthUI();
}

function renderAuthUI() {
  const logged = Boolean(state.user);
  const isAdmin = logged && String(state.user.role).toUpperCase() === 'ADMIN';
  $('#authBtn').classList.toggle('hidden', logged);
  $('#userMenuWrap').classList.toggle('hidden', !logged);
  $('#navBookings').classList.toggle('hidden', !logged);
  $('#navAdmin').classList.toggle('hidden', !isAdmin);
  $('#userMenuAdmin').classList.toggle('hidden', !isAdmin);
  $('#bookingsSection').classList.toggle('hidden', !logged);
  $('#adminSection').classList.toggle('hidden', !isAdmin);
  if (logged) {
    $('#userAvatar').textContent = initials(state.user.name);
    $('#userChipName').textContent = firstName(state.user.name) + (isAdmin ? ' · Admin' : '');
    $('#userMenuName').textContent = state.user.name || '';
    $('#userMenuEmail').textContent = state.user.email || '';
    loadBookings();
    if (isAdmin) loadAdmin();
  }
  observeReveals();
}

/* Verify a restored session against the API; silently drop it if stale. */
async function verifySession() {
  if (!state.token) return;
  try {
    const data = await api('/api/auth/me');
    const user = data.user || data;
    if (user && user.email) setUser(user, state.token);
  } catch { /* api() already cleared a 401 session; offline keeps local UI */ }
}

/* ── 7. Meta, hero search, suggestions, cities ────────────────────────── */
async function loadMeta() {
  try {
    const meta = await api('/api/meta');
    const rawCities = Array.isArray(meta.cities) ? meta.cities : [];
    state.cities = rawCities.map((c) => (typeof c === 'string'
      ? { name: c, count: null }
      : { name: c.name, count: c.count ?? null })).filter((c) => c.name);
    state.events = Array.isArray(meta.events) && meta.events.length ? meta.events : FALLBACK_EVENTS;
    state.stats = meta.stats || null;
    if (!state.cities.length) throw new Error('empty meta');
  } catch {
    state.demoMode = true;
    state.cities = FALLBACK_CITIES.map((name) => ({
      name, count: FALLBACK_PHOTOGRAPHERS.filter((p) => p.city === name).length,
    }));
    state.events = FALLBACK_EVENTS;
    state.stats = { photographers: 12, cities: 9, events: 10, avgRating: 4.8, bookingsCompleted: 0 };
  }
  fillSelect($('#hsCity'), state.cities.map((c) => c.name));
  fillSelect($('#fCity'), state.cities.map((c) => c.name));
  fillSelect($('#hsEvent'), state.events, occasionLabel);
  fillSelect($('#fEvent'), state.events, occasionLabel);
  renderCityChips();
  renderCityGrid();
  renderHeroStats();
}
function fillSelect(select, values, labelFor = (v) => v) {
  values.forEach((value) => {
    const opt = document.createElement('option');
    opt.value = value; /* internal value unchanged */
    opt.textContent = labelFor(value);
    select.appendChild(opt);
  });
}

function renderCityChips() {
  const wrap = $('#cityChips');
  const chip = (name, count, active) => `
    <button type="button" class="chip city-chip ${active ? 'active is-active' : ''}" data-city="${esc(name)}"
            aria-pressed="${active}">${esc(name || 'All cities')}${
      count !== null && count !== undefined ? `<small>${numIN(count)}</small>` : ''}</button>`;
  wrap.innerHTML = chip('', null, !state.filters.city)
    + state.cities.map((c) => chip(c.name, c.count, state.filters.city === c.name)).join('');
  $$('.chip', wrap).forEach((el) => el.addEventListener('click', () => {
    setFilter('city', el.dataset.city);
    scrollToPhotographers();
  }));
}

/* Active states for every occasion/city entry point, however the HTML
   worker marks them up: [data-event-chip], [data-event-strip],
   [data-occasion], [data-city-chip], [data-city-tile]. */
function syncOccasionCityUI() {
  const { event, city } = state.filters;
  $$('[data-event-chip],[data-event-strip],[data-occasion]').forEach((el) => {
    const value = el.dataset.eventChip ?? el.dataset.eventStrip ?? el.dataset.occasion ?? '';
    const on = Boolean(event) && value === event;
    el.classList.toggle('active', on);
    el.classList.toggle('is-active', on);
    if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') {
      el.setAttribute('aria-pressed', String(on));
    }
  });
  $$('[data-city-tile],[data-city-chip]').forEach((el) => {
    const value = el.dataset.cityTile ?? el.dataset.cityChip ?? '';
    const on = Boolean(city) && value === city;
    el.classList.toggle('active', on);
    el.classList.toggle('is-active', on);
    if (el.tagName === 'BUTTON') el.setAttribute('aria-pressed', String(on));
  });
}

/* OCCASIONS FIRST: one delegated handler for occasion chips/tiles and
   the event strip — set the occasion filter, glide to the roster.
   Tapping the active occasion again clears it. Delegation means it
   works for static HTML and anything rendered later. */
function initOccasionFirst() {
  document.addEventListener('click', (e) => {
    const occ = e.target.closest?.('[data-event-chip],[data-event-strip],[data-occasion]');
    if (occ) {
      const value = occ.dataset.eventChip ?? occ.dataset.eventStrip ?? occ.dataset.occasion ?? '';
      setFilter('event', state.filters.event === value ? '' : value);
      scrollToPhotographers();
      return;
    }
    const cityEl = e.target.closest?.('[data-city-chip]');
    if (cityEl) {
      const value = cityEl.dataset.cityChip ?? '';
      setFilter('city', state.filters.city === value ? '' : value);
      scrollToPhotographers();
    }
  });
}

const CITY_BLURB = {
  Tirupati: 'Temple mornings, golden evenings',
  Hyderabad: 'Pearl-city celebrations',
  Bengaluru: 'Garden-city gatherings',
  Chennai: 'Coastal light, classic frames',
  Mumbai: 'City energy, cinematic frames',
  Jaipur: 'Pink-city colour stories',
  Udaipur: 'Lakeside romance',
  Kochi: 'Backwater calm, honest portraits',
  Goa: 'Sun, sand and celebration',
};
function renderCityGrid() {
  $('#cityGrid').innerHTML = state.cities.map((c, i) => `
    <button type="button" class="city-tile reveal" style="transition-delay:${Math.min(i, 8) * 55}ms"
            data-city-tile="${esc(c.name)}" aria-label="Browse photographers in ${esc(c.name)}">
      <span class="city-arrow" aria-hidden="true">${ICON.arrowUR}</span>
      <span class="city-name">${esc(c.name)}</span>
      <span class="city-meta">${esc(CITY_BLURB[c.name] || 'Photographers near you')}${
        c.count !== null && c.count !== undefined
          ? ` · ${plural(c.count, 'photographer')}` : ''}</span>
    </button>`).join('');
  $$('[data-city-tile]').forEach((el) => el.addEventListener('click', () => {
    setFilter('city', el.dataset.cityTile);
    scrollToPhotographers();
  }));
  syncOccasionCityUI();
  observeReveals();
}

function scrollToPhotographers() {
  $('#photographers').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/* Search suggestions: photographers + cities + styles, keyboard friendly. */
function suggestionItems(query) {
  const q = query.trim().toLowerCase();
  if (q.length < 1) return [];
  const items = [];
  /* Occasions first, then photographers, then cities. */
  state.events
    .filter((e) => occasionSearchText(e).toLowerCase().includes(q))
    .slice(0, 3)
    .forEach((e) => items.push({
      kind: 'Occasion', label: occasionLabel(e),
      sub: 'Photographers for this occasion',
      action: () => { setFilter('event', e); scrollToPhotographers(); },
    }));
  state.allPhotographers
    .filter((p) => p.name.toLowerCase().includes(q) || p.city.toLowerCase().includes(q)
      || p.specialties.some((sp) => occasionSearchText(sp).toLowerCase().includes(q)))
    .slice(0, 4)
    .forEach((p) => items.push({
      kind: 'Photographer', label: p.name,
      sub: `${p.specialties[0] ? occasionLabel(p.specialties[0]) + ' · ' : ''}${p.city} · ★ ${Number(p.rating).toFixed(1)} · ${inr(p.pricePerDay)}/day`,
      image: p.image, action: () => openProfile(p.id),
    }));
  state.cities.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 3)
    .forEach((c) => items.push({
      kind: 'City', label: c.name,
      sub: c.count != null ? plural(c.count, 'photographer') : 'Browse photographers',
      action: () => { setFilter('city', c.name); scrollToPhotographers(); },
    }));
  return items.slice(0, 7);
}

function attachSuggestions(input, box, onEnter = null) {
  let items = [];
  let activeIndex = -1;
  const close = () => {
    box.classList.add('hidden');
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    activeIndex = -1;
  };
  const render = () => {
    items = suggestionItems(input.value);
    if (!input.value.trim()) { close(); return; }
    box.classList.add('suggestions-solid');
    box.innerHTML = items.length
      ? items.map((item, i) => `
          <div class="suggestion ${i === activeIndex ? 'active' : ''}" id="${box.id}-opt-${i}"
                  role="option" aria-selected="${i === activeIndex}" data-sug="${i}">
            ${item.image ? `<img src="${safeUrl(item.image)}" alt="" loading="lazy" decoding="async" width="38" height="38">` : ''}
            <span class="sug-main"><strong>${highlightHTML(item.label, input.value)}</strong><small>${highlightHTML(item.sub, input.value)}</small></span>
            <span class="sug-kind">${esc(item.kind)}</span>
          </div>`).join('')
      : '<p class="suggestions-empty">No quick matches — press Enter to search anyway.</p>';
    box.classList.remove('hidden');
    input.setAttribute('aria-expanded', 'true');
    if (activeIndex >= 0) input.setAttribute('aria-activedescendant', `${box.id}-opt-${activeIndex}`);
    else input.removeAttribute('aria-activedescendant');
    $$('[data-sug]', box).forEach((el) => el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      items[Number(el.dataset.sug)]?.action();
      close();
    }));
  };
  input.addEventListener('input', debounce(render, 140));
  input.addEventListener('focus', render);
  input.addEventListener('blur', () => setTimeout(close, 160));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (box.classList.contains('hidden')
        || activeIndex < 0 || !items[activeIndex])) {
      /* Enter always submits the search — never swallowed by the
         suggestion box when nothing is highlighted. */
      if (onEnter) { e.preventDefault(); close(); onEnter(); }
      else close(); /* hero: let the form submit naturally */
      return;
    }
    if (box.classList.contains('hidden')) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex = e.key === 'ArrowDown'
        ? Math.min(items.length - 1, activeIndex + 1)
        : Math.max(-1, activeIndex - 1);
      render();
    } else if (e.key === 'Enter' && activeIndex >= 0 && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].action();
      close();
    } else if (e.key === 'Escape') close();
  });
}

/* 'marriage' / 'shaadi' typed as a search means the Wedding occasion. */
function normaliseSearchQuery(raw) {
  const q = String(raw ?? '').trim();
  if (/^(wedding|marriage|shaadi|vivah)s?$/i.test(q)) return { q: '', event: 'Wedding' };
  const match = state.events.find((e) => e.toLowerCase() === q.toLowerCase());
  return match ? { q: '', event: match } : { q, event: null };
}

function initHeroSearch() {
  const dateInput = $('#hsDate');
  dateInput.min = minBookingISO();
  attachSuggestions($('#hsQuery'), $('#hsSuggestions'),
    () => $('#heroSearch').requestSubmit());
  $('#heroSearch').addEventListener('submit', (e) => {
    e.preventDefault();
    const parsed = normaliseSearchQuery($('#hsQuery').value);
    state.filters.q = parsed.q;
    state.filters.city = $('#hsCity').value;
    state.filters.event = parsed.event ?? $('#hsEvent').value;
    if (dateInput.value) state.preferredDate = dateInput.value;
    syncFilterUI();
    loadPhotographers();
    scrollToPhotographers();
    if (dateInput.value) {
      toast(`Showing photographers — ${fmtDate(dateInput.value)} will be pre-filled when you book.`, 'info');
    }
  });
}

/* ── 8. Filters + photographer grid ───────────────────────────────────── */
const BUDGET_MAX = 90000;

function setFilter(key, value) {
  state.filters[key] = value;
  syncFilterUI();
  loadPhotographers();
}
function syncFilterUI() {
  const f = state.filters;
  $('#fSearch').value = f.q;
  $('#fCity').value = f.city;
  $('#fEvent').value = f.event;
  $('#fSort').value = f.sort;
  const slider = $('#fBudget');
  slider.value = f.maxBudget || BUDGET_MAX;
  paintBudgetSlider();
  $('#fFavs').setAttribute('aria-pressed', String(f.favsOnly));
  $('#fFavs').classList.toggle('active', f.favsOnly);
  $('#fFavs').classList.toggle('is-active', f.favsOnly);
  const hsCity = $('#hsCity'); if (hsCity) hsCity.value = f.city;
  const hsEvent = $('#hsEvent'); if (hsEvent) hsEvent.value = f.event;
  renderCityChips();
  syncOccasionCityUI();
  renderActivePills();
}
function paintBudgetSlider() {
  const slider = $('#fBudget');
  const value = Number(slider.value);
  const pct = ((value - Number(slider.min)) / (Number(slider.max) - Number(slider.min))) * 100;
  slider.style.setProperty('--fill', `${pct}%`);
  $('#fBudgetOut').textContent = value >= BUDGET_MAX ? 'Any' : `up to ${inr(value)}/day`;
}
function clearFilters() {
  state.filters = { q: '', city: '', event: '', maxBudget: 0, sort: 'rating', favsOnly: false };
  $('#hsQuery').value = ''; $('#hsCity').value = ''; $('#hsEvent').value = '';
  $('#hsDate').value = ''; state.preferredDate = '';
  syncFilterUI();
  loadPhotographers();
}

function renderActivePills() {
  const f = state.filters;
  const pills = [];
  if (f.q) pills.push({ key: 'q', label: `“${f.q}”` });
  if (f.city) pills.push({ key: 'city', label: f.city });
  if (f.event) pills.push({ key: 'event', label: occasionLabel(f.event) });
  if (f.maxBudget) pills.push({ key: 'maxBudget', label: `Under ${inr(f.maxBudget)}/day` });
  if (f.favsOnly) pills.push({ key: 'favsOnly', label: 'Favourites only' });
  const wrap = $('#activePills');
  wrap.classList.toggle('hidden', pills.length === 0);
  wrap.innerHTML = pills.length
    ? `<span class="pills-label">Filters</span>` + pills.map((p) => `
        <span class="pill">${esc(p.label)}
          <button type="button" data-clear-pill="${p.key}" aria-label="Remove filter ${esc(p.label)}">×</button>
        </span>`).join('')
    : '';
  $$('[data-clear-pill]', wrap).forEach((btn) => btn.addEventListener('click', () => {
    const key = btn.dataset.clearPill;
    setFilter(key, key === 'favsOnly' ? false : key === 'maxBudget' ? 0 : '');
  }));
}

function initFilters() {
  attachSuggestions($('#fSearch'), $('#fSuggestions'), () => {
    const parsed = normaliseSearchQuery($('#fSearch').value);
    state.filters.q = parsed.q;
    if (parsed.event) state.filters.event = parsed.event;
    syncFilterUI();
    loadPhotographers();
  });
  $('#fSearch').addEventListener('input', debounce((e) => {
    const parsed = normaliseSearchQuery(e.target.value);
    state.filters.q = parsed.q;
    if (parsed.event) { state.filters.event = parsed.event; syncFilterUI(); }
    else renderActivePills();
    loadPhotographers();
  }, 320));
  $('#fCity').addEventListener('change', (e) => setFilter('city', e.target.value));
  $('#fEvent').addEventListener('change', (e) => setFilter('event', e.target.value));
  $('#fSort').addEventListener('change', (e) => setFilter('sort', e.target.value));
  const slider = $('#fBudget');
  slider.addEventListener('input', paintBudgetSlider);
  slider.addEventListener('change', () => {
    const value = Number(slider.value);
    setFilter('maxBudget', value >= BUDGET_MAX ? 0 : value);
  });
  $('#fFavs').addEventListener('click', () => {
    if (!state.filters.favsOnly && state.favourites.size === 0) {
      toast('No favourites yet — tap the heart on any photographer.', 'info');
      return;
    }
    setFilter('favsOnly', !state.filters.favsOnly);
  });
  $('#fReset').addEventListener('click', clearFilters);
  $('#gridEmptyReset').addEventListener('click', clearFilters);
  paintBudgetSlider();
}

function skeletonGrid(count = 6) {
  return Array.from({ length: count }, () => `
    <div class="skeleton-card" aria-hidden="true">
      <div class="shimmer skeleton-img"></div>
      <div class="skeleton-body">
        <div class="shimmer skeleton-line w60"></div>
        <div class="shimmer skeleton-line w40"></div>
        <div class="shimmer skeleton-line w80"></div>
      </div>
    </div>`).join('');
}

/* Client-side filtering — used for favourites-only and demo mode. */
function filterLocally(list) {
  const f = state.filters;
  let out = list.filter((p) => {
    if (f.city && p.city !== f.city) return false;
    if (f.event && !p.specialties.includes(f.event)) return false;
    if (f.maxBudget && p.pricePerDay > f.maxBudget) return false;
    if (f.favsOnly && !state.favourites.has(String(p.id))) return false;
    if (f.q) {
      const hay = `${p.name} ${p.city} ${p.specialties.map(occasionSearchText).join(' ')}`.toLowerCase();
      if (!hay.includes(f.q.toLowerCase())) return false;
    }
    return true;
  });
  const by = {
    rating: (a, b) => b.rating - a.rating || b.reviewsCount - a.reviewsCount,
    reviews: (a, b) => b.reviewsCount - a.reviewsCount,
    priceAsc: (a, b) => a.pricePerDay - b.pricePerDay,
    priceDesc: (a, b) => b.pricePerDay - a.pricePerDay,
  };
  out = out.sort(by[f.sort] || by.rating);
  return out;
}

async function loadPhotographers({ keepScroll = false } = {}) {
  const grid = $('#photoGrid');
  const requestId = ++state.gridRequestId;
  grid.setAttribute('aria-busy', 'true');
  if (!keepScroll) grid.innerHTML = skeletonGrid();
  $('#gridEmpty').classList.add('hidden');

  const f = state.filters;
  let list = null;
  if (!state.demoMode) {
    const params = new URLSearchParams();
    if (f.q) params.set('q', f.q);
    if (f.city) params.set('city', f.city);
    if (f.event) params.set('event', f.event);
    if (f.maxBudget) params.set('maxBudget', String(f.maxBudget));
    params.set('sort', f.sort);
    try {
      const data = await api(`/api/photographers?${params}`);
      list = (data.photographers || []).map(normalisePhotographer).filter(Boolean);
      if (!state.allPhotographers.length && !f.q && !f.city && !f.event && !f.maxBudget) {
        state.allPhotographers = list;
      }
      if (!f.q && !f.city && !f.event && !f.maxBudget && !f.favsOnly) {
        state.rosterComplete = true;
      }
    } catch (err) {
      if (requestId !== state.gridRequestId) return;
      state.demoMode = true;
      toast('Backend unreachable — showing demo photographers so you can explore the design.', 'info');
    }
  }
  if (requestId !== state.gridRequestId) return; // a newer filter won
  if (list === null) {
    if (!state.allPhotographers.length) state.allPhotographers = FALLBACK_PHOTOGRAPHERS;
    state.rosterComplete = true;
    list = filterLocally(state.allPhotographers);
  } else if (f.favsOnly) {
    list = list.filter((p) => state.favourites.has(String(p.id)));
  }
  /* Keep the unfiltered cache warm for suggestions/compare/admin. */
  list.forEach((p) => {
    if (!state.allPhotographers.some((x) => String(x.id) === String(p.id))) {
      state.allPhotographers.push(p);
    }
  });
  state.photographers = list;
  renderGrid(list);
  syncCompareUI(); // persisted compare picks resolve once people exist
  grid.setAttribute('aria-busy', 'false');
}

function cardHTML(p, index) {
  const id = String(p.id);
  const isFav = state.favourites.has(id);
  const inCompare = state.compare.has(id);
  /* Caption order: occasion/style first, city second. If the user
     filtered by an occasion this photographer shoots, lead with that. */
  const primaryOccasion = (state.filters.event
      && p.specialties.includes(state.filters.event))
    ? state.filters.event : (p.specialties[0] || '');
  return `
  <article class="card reveal" style="transition-delay:${Math.min(index, 8) * 55}ms"
           data-card="${esc(id)}">
    <div class="card-img">
      <img loading="lazy" decoding="async" fetchpriority="low" width="800" height="600" src="${safeUrl(p.image)}" alt="${esc(primaryOccasion ? occasionLabel(primaryOccasion) + ' photography by ' : 'Photography by ')}${esc(p.name)} in ${esc(p.city)}">
      <button type="button" class="card-compare" data-compare="${esc(id)}"
              aria-pressed="${inCompare}" aria-label="${inCompare ? 'Remove' : 'Add'} ${esc(p.name)} ${inCompare ? 'from' : 'to'} comparison">
        <span class="compare-box" aria-hidden="true">${inCompare ? ICON.check : ''}</span>Compare
      </button>
      <button type="button" class="card-fav ${isFav ? 'is-fav fav-active' : ''}" data-fav="${esc(id)}"
              aria-pressed="${isFav}" aria-label="${isFav ? 'Remove' : 'Save'} ${esc(p.name)} ${isFav ? 'from' : 'to'} favourites">${ICON.heart}</button>
      <span class="card-plate" aria-hidden="true">FIG. ${esc(String(p.id || '').replace(/\D/g,'').padStart(2,'0') || '01')} · ${esc(primaryOccasion ? occasionLabel(primaryOccasion) : 'Photography')} — ${esc(p.city)}</span>
      <span class="card-price-chip">from ${inr(p.pricePerDay)} <small>/ day · Basic 4 hrs</small></span>
    </div>
    <div class="card-body">
      <div class="card-top">
        <h3>${esc(p.name)}</h3>
        <span class="badge ${p.verified ? '' : 'rising'}">${p.verified ? `${ICON.check} Verified` : 'Rising talent'}</span>
      </div>
      <p class="card-meta">
        ${primaryOccasion ? `<span class="meta-item meta-occasion">${esc(occasionLabel(primaryOccasion))}${p.style ? ` · ${esc(p.style)}` : ''}</span>` : ''}
        <span class="meta-item">${ICON.pin}${esc(placeLabel(p.city, p.state))}</span>
        <span class="meta-item"><span class="rating-star" aria-hidden="true">★</span>
          <span class="rating-num">${Number(p.rating).toFixed(1)}</span>
          (${plural(p.reviewsCount, 'verified rating')})</span>
      </p>
      <div class="tags">${p.specialties.slice(0, 3).map((s) => `<span class="tag${s === state.filters.event ? ' tag-active' : ''}">${esc(occasionLabel(s))}</span>`).join('')}</div>
      <div class="card-foot">
        <span class="card-response"><span class="dot-live" aria-hidden="true"></span>
          ${p.responseTime ? `Responds ${esc(p.responseTime)}` : 'Responds quickly'}</span>
        <button type="button" class="btn btn-soft btn-sm card-view-btn" data-view="${esc(id)}" aria-label="View and book ${esc(p.name)}">View &amp; book</button>
      </div>
    </div>
  </article>`;
}

function renderGrid(list) {
  const grid = $('#photoGrid');
  const f = state.filters;
  const where = f.city ? ` in ${f.city}` : ' across India';
  const forWhat = f.event ? ` for ${occasionLabel(f.event)}` : '';
  $('#resultCount').textContent = list.length
    ? `Showing ${plural(list.length, 'photographer')}${forWhat}${where}`
    : '';
  $('#gridEmpty').classList.toggle('hidden', list.length > 0);
  grid.innerHTML = list.map(cardHTML).join('');
  $$('[data-card]', grid).forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-fav],[data-compare]')) return;
      openProfile(card.dataset.card);
    });
    card.querySelector('[data-view]')?.addEventListener('click', (e) => {
      e.stopPropagation(); openProfile(card.dataset.card);
    });
  });
  $$('[data-fav]', grid).forEach((btn) =>
    btn.addEventListener('click', () => toggleFavourite(btn.dataset.fav)));
  $$('[data-compare]', grid).forEach((btn) =>
    btn.addEventListener('click', () => toggleCompare(btn.dataset.compare)));
  observeReveals(grid);
}

/* Favourites — persisted, synced everywhere the heart appears. */
function toggleFavourite(id) {
  id = String(id);
  const nowFav = !state.favourites.has(id);
  if (nowFav) state.favourites.add(id); else state.favourites.delete(id);
  store.set('cm_favs', [...state.favourites]);
  $$(`[data-fav="${CSS.escape(id)}"]`).forEach((btn) => {
    btn.classList.toggle('is-fav', nowFav);
    btn.classList.toggle('fav-active', nowFav);
    btn.setAttribute('aria-pressed', String(nowFav));
    if (nowFav && !reducedMotion()) {
      const burst = document.createElement('span');
      burst.className = 'burst'; burst.setAttribute('aria-hidden', 'true');
      btn.appendChild(burst);
      setTimeout(() => burst.remove(), 800);
    }
  });
  const person = state.allPhotographers.find((p) => String(p.id) === id);
  toast(nowFav
    ? `${person ? firstName(person.name) : 'Photographer'} saved to favourites.`
    : 'Removed from favourites.', 'info');
  if (state.filters.favsOnly) loadPhotographers({ keepScroll: true });
}

/* Recently viewed strip */
function pushRecent(p) {
  state.recent = [
    { id: String(p.id), name: p.name, city: p.city, image: p.image, rating: p.rating,
      occasion: p.specialties?.[0] || '' },
    ...state.recent.filter((r) => String(r.id) !== String(p.id)),
  ].slice(0, 8);
  store.set('cm_recent', state.recent);
  renderRecent();
}
function renderRecent() {
  const section = $('#recentSection');
  const strip = $('#recentStrip');
  /* Always rendered at the same height (empty state included) so the
     roster below never jumps when the first profile is viewed or the
     strip is cleared. CSS hook: .recent-empty .recent-placeholder. */
  section.classList.remove('hidden');
  section.classList.toggle('recent-empty', state.recent.length === 0);
  section.dataset.state = state.recent.length ? 'filled' : 'empty';
  const clearBtn = $('#recentClear');
  if (clearBtn) clearBtn.disabled = state.recent.length === 0;
  strip.innerHTML = state.recent.length
    ? state.recent.map((r) => `
    <button type="button" class="recent-card" data-recent="${esc(r.id)}"
            aria-label="View ${esc(r.name)} again">
      <img src="${safeUrl(r.image)}" alt="" loading="lazy" decoding="async" width="56" height="56">
      <span><strong>${esc(r.name)}</strong>
      <small>${esc(r.occasion ? occasionLabel(r.occasion) + ' · ' : '')}${esc(r.city)} · ★ ${Number(r.rating).toFixed(1)}</small></span>
    </button>`).join('')
    : `<div class="recent-card recent-placeholder" aria-hidden="true">
      <span><strong>Your shortlist starts here</strong>
      <small>Photographers you view will appear in this strip.</small></span>
    </div>`;
  $$('[data-recent]', strip).forEach((el) =>
    el.addEventListener('click', () => openProfile(el.dataset.recent)));
}
function initRecent() {
  $('#recentClear').addEventListener('click', () => {
    state.recent = [];
    store.remove('cm_recent');
    renderRecent();
  });
  renderRecent();
}

/* ── 9. Compare (drawer + side-by-side modal) ─────────────────────────── */
function toggleCompare(id) {
  id = String(id);
  if (state.compare.has(id)) state.compare.delete(id);
  else {
    if (state.compare.size >= 3) {
      toast('You can compare up to 3 photographers. Remove one first.', 'info');
      return;
    }
    state.compare.add(id);
  }
  store.set('cm_compare', [...state.compare]);
  syncCompareUI();
}
function comparePhotographers() {
  return [...state.compare]
    .map((id) => state.allPhotographers.find((p) => String(p.id) === id)
      || state.photographers.find((p) => String(p.id) === id))
    .filter(Boolean);
}
let compareDrawerTimer = null;
function syncCompareUI() {
  /* Prune persisted picks that no longer exist — only once the full
     roster is known, so a filtered cache can't delete valid picks. */
  if (state.rosterComplete && state.compare.size) {
    const known = new Set(state.allPhotographers.map((p) => String(p.id)));
    const before = state.compare.size;
    state.compare = new Set([...state.compare].filter((id) => known.has(id)));
    if (state.compare.size !== before) store.set('cm_compare', [...state.compare]);
  }
  $$('[data-compare]').forEach((btn) => {
    const on = state.compare.has(String(btn.dataset.compare));
    btn.setAttribute('aria-pressed', String(on));
    const box = btn.querySelector('.compare-box');
    if (box) box.innerHTML = on ? ICON.check : '';
  });
  const people = comparePhotographers();
  const drawer = $('#compareDrawer');
  document.body.classList.toggle('has-compare-tray', people.length > 0);
  $('#toastStack')?.classList.toggle('toast-stack--above-tray', people.length > 0);
  if (!people.length) {
    /* Animate out instead of vanishing, unless already hidden/leaving. */
    if (!drawer.classList.contains('hidden') && !drawer.classList.contains('leaving')
        && !reducedMotion()) {
      drawer.classList.add('leaving');
      clearTimeout(compareDrawerTimer);
      compareDrawerTimer = setTimeout(() => {
        drawer.classList.add('hidden');
        drawer.classList.remove('leaving');
      }, 320);
    } else if (reducedMotion()) {
      drawer.classList.add('hidden');
    }
    return;
  }
  clearTimeout(compareDrawerTimer);
  drawer.classList.remove('hidden', 'leaving');
  $('#compareThumbs').innerHTML = people
    .map((p) => `<img src="${safeUrl(p.image)}" alt="${esc(p.name)}" decoding="async" width="46" height="46">`).join('');
  $('#compareDrawerText').innerHTML =
    `${plural(people.length, 'photographer')} selected` +
    `<small>${people.length < 2 ? 'Pick at least one more to compare.' : 'Ready when you are.'}</small>`;
  $('#compareOpen').disabled = people.length < 2;
}
function initCompare() {
  $('#compareClear').addEventListener('click', () => {
    state.compare.clear();
    store.remove('cm_compare');
    syncCompareUI();
  });
  $('#compareOpen').addEventListener('click', openCompare);
  $('#compareBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'compareBackdrop') closeModal('compareBackdrop');
  });
  syncCompareUI();
}

async function openCompare() {
  const people = comparePhotographers();
  if (people.length < 2) return;
  /* Enrich with package data where the API provides it. */
  const enriched = await Promise.all(people.map(async (p) => {
    if (p.packages?.length || state.demoMode) return p;
    try {
      const data = await api(`/api/photographers/${encodeURIComponent(p.id)}`);
      return { ...p, ...normalisePhotographer(data.photographer || data) };
    } catch { return p; }
  }));
  const bestPrice = Math.min(...enriched.map((p) => p.pricePerDay || Infinity));
  const bestRating = Math.max(...enriched.map((p) => p.rating || 0));
  const bestReviews = Math.max(...enriched.map((p) => p.reviewsCount || 0));
  const cell = (value, isBest) => `<td class="${isBest ? 'compare-best' : ''}">${value}</td>`;
  const packageSummary = (p) => (Array.isArray(p.packages) && p.packages.length
    ? p.packages.map((pkg) => `${esc(pkg.tier)} · ${inr(pkg.pricePerDay)}/day`).join('<br>')
    : `${inr(p.pricePerDay)}/day onwards`);

  $('#compareModal').innerHTML = `
    <div class="modal-close-row">
      <div><h2>Compare photographers</h2>
      <p class="muted" style="margin-top:6px">Side by side, so the choice feels easy.</p></div>
      <button type="button" class="icon-btn" data-close-compare aria-label="Close comparison">${ICON.x}</button>
    </div>
    <div class="compare-table-wrap">
      <table class="compare-table">
        <thead><tr><th scope="col"><span class="sr-only">Detail</span></th>
          ${enriched.map((p) => `
            <th scope="col"><div class="compare-person">
              <img src="${safeUrl(p.image)}" alt="${esc(p.name)}" decoding="async" width="380" height="285">
              <strong>${esc(p.name)}</strong>
              <small>${esc(p.city)}${p.verified ? ' · Verified' : ''}</small><br>
              <button type="button" class="compare-remove" data-compare-remove="${esc(p.id)}">Remove</button>
            </div></th>`).join('')}
        </tr></thead>
        <tbody>
          <tr><th scope="row">Price / day</th>
            ${enriched.map((p) => cell(inr(p.pricePerDay), p.pricePerDay === bestPrice)).join('')}</tr>
          <tr><th scope="row">Rating</th>
            ${enriched.map((p) => cell(`★ ${Number(p.rating).toFixed(1)}`, p.rating === bestRating)).join('')}</tr>
          <tr><th scope="row">Reviews</th>
            ${enriched.map((p) => cell(numIN(p.reviewsCount), p.reviewsCount === bestReviews)).join('')}</tr>
          <tr><th scope="row">Experience</th>
            ${enriched.map((p) => cell(esc(
              [p.years ? `${p.years} years` : '', p.eventsShot ? `${numIN(p.eventsShot)}+ events` : '']
                .filter(Boolean).join(' · ') || '—'))).join('')}</tr>
          <tr><th scope="row">Responds</th>
            ${enriched.map((p) => cell(esc(p.responseTime || 'Quickly'))).join('')}</tr>
          <tr><th scope="row">Specialties</th>
            ${enriched.map((p) => `<td><span class="compare-tags">${
              p.specialties.map((s) => `<span class="tag">${esc(occasionLabel(s))}</span>`).join('') || '—'
            }</span></td>`).join('')}</tr>
          <tr><th scope="row">Packages</th>
            ${enriched.map((p) => `<td>${packageSummary(p)}</td>`).join('')}</tr>
          <tr><th scope="row"><span class="sr-only">Book</span></th>
            ${enriched.map((p) => `<td><button type="button" class="btn btn-primary btn-sm"
              data-compare-book="${esc(p.id)}">View &amp; book</button></td>`).join('')}</tr>
        </tbody>
      </table>
    </div>
    <div class="compare-foot">
      <button type="button" class="btn btn-ghost btn-sm" data-compare-clear-all>Clear comparison</button>
      <button type="button" class="btn btn-soft btn-sm" data-close-compare>Keep browsing</button>
    </div>`;
  openModal('compareBackdrop');
  $$('[data-close-compare]').forEach((b) =>
    b.addEventListener('click', () => closeModal('compareBackdrop')));
  $$('[data-compare-remove]').forEach((b) => b.addEventListener('click', () => {
    toggleCompare(b.dataset.compareRemove);
    if (comparePhotographers().length < 2) closeModal('compareBackdrop');
    else openCompare();
  }));
  $('[data-compare-clear-all]').addEventListener('click', () => {
    state.compare.clear(); store.remove('cm_compare'); syncCompareUI();
    closeModal('compareBackdrop');
  });
  $$('[data-compare-book]').forEach((b) => b.addEventListener('click', () => {
    closeModal('compareBackdrop');
    openProfile(b.dataset.compareBook);
  }));
}

/* ── 10. Modal plumbing (shared) ──────────────────────────────────────── */
let lastFocusedBeforeModal = null;
function openModal(backdropId) {
  const backdrop = document.getElementById(backdropId);
  lastFocusedBeforeModal = document.activeElement;
  backdrop.classList.remove('hidden', 'closing');
  document.body.style.overflow = 'hidden';
  const focusable = backdrop.querySelector(
    'button:not([disabled]),input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])');
  setTimeout(() => focusable?.focus({ preventScroll: true }), 60);
}
function closeModal(backdropId) {
  const backdrop = document.getElementById(backdropId);
  if (backdrop.classList.contains('hidden')) return;
  backdrop.classList.add('closing');
  setTimeout(() => {
    backdrop.classList.add('hidden');
    backdrop.classList.remove('closing');
    if (!$$('.modal-backdrop:not(.hidden)').length && $('#lightbox').classList.contains('hidden')) {
      document.body.style.overflow = '';
    }
    lastFocusedBeforeModal?.focus?.({ preventScroll: true });
  }, reducedMotion() ? 0 : 200);
}
function anyModalOpen() {
  return $$('.modal-backdrop:not(.hidden)').length > 0
    || !$('#lightbox').classList.contains('hidden');
}

/* ── 11. Photographer profile ─────────────────────────────────────────── */
function defaultPackages(p) {
  const base = p.pricePerDay || 25000;
  return [
    { tier: 'Basic', pricePerDay: base, hours: 6, editedPhotos: 150, deliveryDays: 10,
      features: ['1 photographer', '6 hours coverage', '150 edited photos', 'Online gallery'] },
    { tier: 'Standard', pricePerDay: Math.round(base * 1.45 / 500) * 500, hours: 10,
      editedPhotos: 350, deliveryDays: 7,
      features: ['2 photographers', '10 hours coverage', '350 edited photos', 'Premium album', 'Online gallery'] },
    { tier: 'Premium', pricePerDay: Math.round(base * 2.1 / 500) * 500, hours: 14,
      editedPhotos: 600, deliveryDays: 5,
      features: ['2 photographers + assistant', 'Full-day coverage', '600 edited photos', 'Premium album + prints', 'Priority delivery'] },
  ];
}
function normalisePackages(p) {
  const raw = Array.isArray(p.packages) && p.packages.length ? p.packages : defaultPackages(p);
  /* Cheapest first: index 0 is the Basic/from price shown on cards,
     whatever order the API returns tiers in. */
  return raw.map((pkg) => ({
    tier: pkg.tier || pkg.name || 'Package',
    pricePerDay: Number(pkg.pricePerDay ?? pkg.price) || p.pricePerDay || 0,
    hours: pkg.hours ?? null,
    editedPhotos: pkg.editedPhotos ?? null,
    deliveryDays: pkg.deliveryDays ?? null,
    features: Array.isArray(pkg.features) ? pkg.features : [],
  })).sort((a, b) => a.pricePerDay - b.pricePerDay);
}
function normalisePortfolio(p) {
  const raw = Array.isArray(p.portfolio) ? p.portfolio : [];
  const seen = new Set();
  const items = raw.map((item) => (typeof item === 'string'
    ? { url: item, caption: `${p.name} · ${p.city}` }
    : {
        url: item.url || item.image || '',
        /* Occasion first, city second; Wedding reads Wedding / Marriage. */
        caption: (item.caption
          ? item.caption.replace(/^Wedding\b/, 'Wedding / Marriage')
          : [item.event ? occasionLabel(item.event) : '', item.city]
              .filter(Boolean).join(' · '))
          || `${p.name} · ${p.city}`,
        event: item.event || '',
      })).filter((item) => {
        if (!item.url || seen.has(item.url)) return false; /* no repeats */
        seen.add(item.url);
        return true;
      });
  if (!items.length && p.image) items.push({ url: p.image, caption: `${p.name} · ${p.city}` });
  return items;
}
function normaliseReviews(p, data) {
  const raw = data.reviews || p.reviews || [];
  return (Array.isArray(raw) ? raw : []).map((r) => ({
    authorName: r.authorName || r.name || r.customerName || 'Verified customer',
    rating: Number(r.rating) || 0,
    comment: r.comment || r.text || '',
    eventType: r.eventType || '',
    createdAt: r.createdAt || r.date || '',
  }));
}
function ratingDistribution(p, reviews) {
  const raw = p.ratingDistribution;
  if (raw && typeof raw === 'object') {
    return [5, 4, 3, 2, 1].map((star) => ({
      star, count: Number(raw[star] ?? raw[String(star)] ?? raw[`${star}star`]) || 0,
    }));
  }
  /* Honest bars only: count the written reviews we actually have.
     Never invent a spread from the average. */
  return [5, 4, 3, 2, 1].map((star) => ({
    star, count: reviews.filter((r) => Math.round(r.rating) === star).length,
  }));
}

/* Can this user review this photographer? Only with a confirmed/completed
   booking of theirs — checked against My Bookings, never assumed. */
async function checkReviewEligibility(photographer) {
  if (!state.user) return { eligible: false, reason: 'signin' };
  try {
    if (!state.myBookings.length) await loadBookings({ silent: true });
  } catch { /* fall through to locked note */ }
  const mine = state.myBookings.filter((b) =>
    String(b.photographerId ?? '') === String(photographer.id)
    || (b.photographerName && b.photographerName === photographer.name));
  const eligible = mine.some((b) =>
    ['CONFIRMED', 'COMPLETED', 'ASSIGNED'].includes(normaliseStatus(b.status)));
  return { eligible, reason: eligible ? '' : 'nobooking' };
}

let profileRequestId = 0;
async function openProfile(id) {
  const requestId = ++profileRequestId;
  const modal = $('#profileModal');
  modal.innerHTML = `
    <div class="profile-head"><h2>Loading profile…</h2>
      <button type="button" class="icon-btn" data-profile-close aria-label="Close profile">${ICON.x}</button></div>
    <div class="profile-layout"><div class="profile-main">
      <div class="shimmer" style="aspect-ratio:16/10;border-radius:var(--r-2xl)"></div>
      <div class="shimmer skeleton-line w80"></div>
      <div class="shimmer skeleton-line w60"></div>
    </div><div class="shimmer" style="height:420px;border-radius:var(--r-2xl)"></div></div>`;
  openModal('profileBackdrop');
  $('[data-profile-close]', modal).addEventListener('click', closeProfile);

  let p = null;
  let reviews = [];
  if (!state.demoMode) {
    try {
      const data = await api(`/api/photographers/${encodeURIComponent(id)}`);
      p = normalisePhotographer(data.photographer || data);
      if (p) reviews = normaliseReviews(p, data);
    } catch (err) {
      if (err.status === 404) { closeProfile(); toast('That photographer could not be found.', 'error'); return; }
    }
  }
  if (requestId !== profileRequestId) return; // closed/superseded while loading
  if (!p) {
    const cached = state.allPhotographers.find((x) => String(x.id) === String(id));
    if (!cached) { closeProfile(); toast('Could not load that profile. Please try again.', 'error'); return; }
    p = { ...cached };
  }
  p.packages = normalisePackages(p);
  p.portfolio = normalisePortfolio(p);
  state.profile = p;
  pushRecent(p);
  history.replaceState(null, '', `#ph-${encodeURIComponent(p.id)}`);
  const eligibility = await checkReviewEligibility(p);
  if (requestId !== profileRequestId) return;
  renderProfile(p, reviews, eligibility);
}
function closeProfile() {
  profileRequestId += 1; // invalidate any in-flight profile load
  closeModal('profileBackdrop');
  state.profile = null;
  if (location.hash.startsWith('#ph-')) history.replaceState(null, '', '#photographers');
}

function renderProfile(p, reviews, eligibility) {
  const modal = $('#profileModal');
  const isFav = state.favourites.has(String(p.id));
  const distribution = ratingDistribution(p, reviews);
  const distTotal = Math.max(1, distribution.reduce((a, d) => a + d.count, 0));
  const visibleReviews = 3;

  modal.innerHTML = `
  <div class="profile-head">
    <div>
      <h2>${esc(p.name)}
        <span class="badge ${p.verified ? '' : 'rising'}">${p.verified ? `${ICON.check} Verified` : 'Rising talent'}</span>
      </h2>
      <p class="profile-head-meta">
        <span>${ICON.pin} ${esc(placeLabel(p.city, p.state))}</span>
        <span><span class="rating-star" aria-hidden="true">★</span> ${Number(p.rating).toFixed(1)} (${plural(p.reviewsCount, 'verified rating')})</span>
        ${p.years ? `<span>${numIN(p.years)} years behind the camera</span>` : ''}
        ${p.eventsShot ? `<span>${numIN(p.eventsShot)}+ events shot</span>` : ''}
        ${p.responseTime ? `<span>Responds ${esc(p.responseTime)}</span>` : ''}
      </p>
    </div>
    <div class="profile-head-actions">
      <button type="button" class="card-fav ${isFav ? 'is-fav fav-active' : ''}" data-fav="${esc(p.id)}"
              aria-pressed="${isFav}" aria-label="${isFav ? 'Remove' : 'Save'} ${esc(p.name)} ${isFav ? 'from' : 'to'} favourites">${ICON.heart}</button>
      <button type="button" class="icon-btn" data-profile-close aria-label="Close profile">${ICON.x}</button>
    </div>
  </div>

  <div class="profile-layout">
    <div class="profile-main">
      <section class="profile-block" aria-label="About ${esc(p.name)}">
        <button type="button" class="profile-hero" data-lightbox-open="0"
             aria-label="Open photo gallery">
          <img src="${safeUrl(p.portfolio[0]?.url || p.image)}" alt="${esc(p.name)} photography in ${esc(p.city)}" decoding="async" fetchpriority="high" width="1280" height="800">
        </button>
        <h3 style="margin-top:28px">About ${esc(firstName(p.name))}</h3>
        <p class="profile-bio">${esc(p.bio ||
          `${p.name} photographs ${p.specialties.map((sp) => occasionLabel(sp).toLowerCase()).join(', ') || 'celebrations'} across ${p.city} with a calm, candid eye — present for the big moments, invisible for the quiet ones.`)}</p>
        <div class="tags" style="margin-top:16px">${p.specialties.map((s) => `<span class="tag">${esc(occasionLabel(s))}</span>`).join('')}</div>
        <div class="fact-grid">
          <div class="fact"><small>Based in</small><strong>${esc(placeLabel(p.city, p.state))}</strong></div>
          <div class="fact"><small>Languages</small><strong>${esc(
            Array.isArray(p.languages) ? p.languages.join(', ') : (p.languages || 'English, Hindi'))}</strong></div>
          <div class="fact"><small>Equipment</small><strong>${esc(
            Array.isArray(p.equipment) ? p.equipment.join(' · ') : (p.equipment || 'Full-frame mirrorless kit'))}</strong></div>
          <div class="fact"><small>Responds</small><strong>${esc(p.responseTime || 'Within a few hours')}</strong></div>
        </div>
      </section>

      <section class="profile-block" aria-label="Portfolio">
        <h3>Portfolio</h3>
        <div class="portfolio">
          ${p.portfolio.map((item, i) => `
            <button type="button" class="portfolio-item" data-lightbox-open="${i}"
                    aria-label="View photo: ${esc(item.caption)}">
              <img loading="lazy" decoding="async" fetchpriority="low" width="600" height="600" src="${safeUrl(item.url)}" alt="${esc(item.caption)}">
              <span class="portfolio-cap"><span class="plate-no">Plate ${String(i + 1).padStart(2, '0')}</span> ${esc(item.caption)}</span>
            </button>`).join('')}
        </div>
      </section>

      <section class="profile-block" aria-label="Packages">
        <h3>Packages</h3>
        <div class="packages" id="packageGrid">
          ${p.packages.map((pkg) => `
            <div class="pkg" data-tier="${esc(pkg.tier)}">
              <span class="pkg-check" aria-hidden="true">${ICON.check}</span>
              <span class="pkg-tier">${esc(pkg.tier)}</span>
              <p class="pkg-price price">${inr(pkg.pricePerDay)} <small>/ day</small></p>
              <div class="pkg-specs">
                ${pkg.hours ? `<span>${numIN(pkg.hours)} hrs</span>` : ''}
                ${pkg.editedPhotos ? `<span>${numIN(pkg.editedPhotos)} edited photos</span>` : ''}
                ${pkg.deliveryDays ? `<span>${numIN(pkg.deliveryDays)}-day delivery</span>` : ''}
              </div>
              <ul>${pkg.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
              <button type="button" class="btn btn-ghost w-full" data-choose-tier="${esc(pkg.tier)}" aria-pressed="false" aria-label="Choose ${esc(pkg.tier)} package, ${inr(pkg.pricePerDay)} per day">Choose ${esc(pkg.tier)}</button>
            </div>`).join('')}
        </div>
      </section>

      <section class="profile-block" aria-label="Availability">
        <h3>Availability</h3>
        <p class="muted" style="margin:-6px 0 16px">Pick your start date — booked days are crossed out.</p>
        <div class="calendar" id="calendar"></div>
      </section>

      <section class="profile-block" aria-label="Reviews">
        <h3>Reviews</h3>
        <div class="review-summary">
          <div class="review-score">
            <span class="big">${Number(p.rating).toFixed(1)}</span>
            <div class="stars" aria-hidden="true">${starsHTML(p.rating)}</div>
            <small>${plural(p.reviewsCount, 'verified rating')} · ${plural(reviews.length, 'written review')} shown</small>
          </div>
          ${reviews.length ? `<div class="distribution" aria-label="Rating distribution of written reviews">
            ${distribution.map((d) => `
              <div class="dist-row">
                <span class="dist-label">${d.star}★</span>
                <span class="dist-bar"><span class="dist-fill" style="--fill:${Math.round((d.count / distTotal) * 100)}%"></span></span>
                <span class="dist-count">${numIN(d.count)}</span>
              </div>`).join('')}
            <p class="field-hint">Bars count the ${plural(reviews.length, 'written review')} below.</p>
          </div>` : '<p class="muted">No written reviews yet, so there is no rating breakdown to show.</p>'}
        </div>
        <div id="reviewsList">
          ${reviews.length ? reviews.slice(0, visibleReviews).map(reviewHTML).join('')
            : '<p class="muted">No written reviews yet — the rating above is from verified bookings.</p>'}
        </div>
        ${reviews.length > visibleReviews
          ? `<button type="button" class="btn btn-ghost" id="reviewsSeeAll">See all ${numIN(reviews.length)} written reviews</button>` : ''}
        <div id="reviewFormWrap" style="margin-top:22px">${reviewFormHTML(p, eligibility)}</div>
      </section>
    </div>

    <aside>
      <form class="booking-card" id="bookingForm" novalidate aria-label="Book ${esc(p.name)}">
        <h3>Book ${esc(firstName(p.name))}</h3>
        <p class="booking-sub">Send a request — we confirm your photographer and date first.</p>
        <div class="step-indicator" aria-hidden="true">
          <span class="step-dot done" data-step-dot="1"><span class="dot">1</span>Details</span>
          <span class="step-line" data-step-line></span>
          <span class="step-dot" data-step-dot="2"><span class="dot">2</span>Confirm</span>
        </div>
        <div class="form-stack">
          <label for="bkPackage">Package</label>
          <select id="bkPackage">${p.packages.map((pkg) =>
            `<option value="${esc(pkg.tier)}">${esc(pkg.tier)} — ${inr(pkg.pricePerDay)}/day</option>`).join('')}</select>

          <label for="bkEvent">Event type</label>
          <select id="bkEvent">${state.events.map((e) =>
            `<option value="${esc(e)}" ${e === p.specialties[0] ? 'selected' : ''}>${esc(occasionLabel(e))}</option>`).join('')}</select>

          <label for="bkCity">Event city</label>
          <select id="bkCity">${state.cities.map((c) =>
            `<option ${c.name === p.city ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>

          <label for="bkDate">Start date</label>
          <input type="date" id="bkDate" min="${minBookingISO()}" required>
          <p class="field-hint">Bookings need at least one day's notice — earliest start is tomorrow.</p>
          <p class="field-error" id="bkDateError"></p>

          <label id="bkDaysLabel">How many days?</label>
          <div class="stepper" role="group" aria-labelledby="bkDaysLabel">
            <button type="button" id="bkDaysMinus" aria-label="One day fewer">−</button>
            <output id="bkDaysOut">1 <small>day</small></output>
            <button type="button" id="bkDaysPlus" aria-label="One day more">+</button>
          </div>

          <label for="bkVenue">Venue</label>
          <input type="text" id="bkVenue" placeholder="e.g. Lakeside Lawns, ${esc(p.city)}" autocomplete="off">

          <label for="bkName">Your name</label>
          <input type="text" id="bkName" placeholder="Full name" autocomplete="name"
                 value="${esc(state.user?.name || '')}">
          <p class="field-error" id="bkNameError"></p>

          <label for="bkMobile">Mobile number</label>
          <input type="tel" id="bkMobile" placeholder="10-digit mobile" autocomplete="tel"
                 inputmode="numeric" maxlength="13">
          <p class="field-error" id="bkMobileError"></p>

          <label for="bkNotes">Notes <span class="muted">(optional)</span></label>
          <textarea id="bkNotes" rows="2" placeholder="Timing, drone, album wishes…"></textarea>
        </div>

        <div class="price-breakdown" id="bkSummary" aria-live="polite"></div>
        <div id="bkMsg"></div>
        <button type="submit" class="btn btn-primary btn-lg w-full" id="bkSubmit" style="margin-top:18px">
          Request booking
        </button>
        <p class="booking-trust">${ICON.shield}<span>No payment now. The advance is due within
          48 hours after ${esc(firstName(p.name))} is assigned and your date is confirmed —
          if it is not paid, the date hold is released. Cancelling while waiting is free;
          after assignment, please inform your photographer first.</span></p>
      </form>
    </aside>
  </div>`;

  modal.scrollTop = 0;
  modal.setAttribute('aria-label', `Photographer profile: ${p.name}`);
  wireProfile(p, reviews, eligibility);
  /* innerHTML replacement destroyed the previously focused element;
     move focus into the dialog so keyboard/screen-reader users land
     in the profile, not back at <body>. */
  modal.querySelector('[data-profile-close]')?.focus({ preventScroll: true });
  if (!reducedMotion()) {
    modal.animate(
      [{ opacity: 0, transform: 'translateY(26px) scale(.985)' },
       { opacity: 1, transform: 'none' }],
      { duration: 560, easing: 'cubic-bezier(.34,1.3,.64,1)' });
  }
}

function reviewHTML(r) {
  return `
  <article class="review">
    <div class="review-head">
      <span class="review-avatar" aria-hidden="true">${esc(initials(r.authorName))}</span>
      <span><strong>${esc(r.authorName)}</strong>
      <small>${esc([r.eventType ? occasionLabel(r.eventType) : '', r.createdAt ? fmtDate(r.createdAt) : ''].filter(Boolean).join(' · '))}</small></span>
      <span class="badge">${ICON.check} Verified booking</span>
      <span class="review-stars" role="img" aria-label="Rated ${r.rating} out of 5">${starsHTML(r.rating)}</span>
    </div>
    <p>${esc(r.comment)}</p>
  </article>`;
}

/* The review form exists ONLY for eligible customers. Everyone else gets a
   calm explanation — never a disabled form, never pre-selected stars. */
function reviewFormHTML(p, eligibility) {
  if (!eligibility.eligible) {
    return `
    <div class="review-locked">
      ${ICON.lock}
      <p><strong>Reviews open after a confirmed booking.</strong><br>
      ${eligibility.reason === 'signin'
        ? `Sign in with the account you booked with, and once your booking with ${esc(firstName(p.name))} is confirmed you can share your experience here.`
        : `Once a booking with ${esc(firstName(p.name))} is confirmed on your account, you can share your experience here — so every review stays trustworthy.`}</p>
    </div>`;
  }
  return `
  <form class="review" id="reviewForm" novalidate>
    <h3 style="font-size:var(--text-lg)">Your review</h3>
    <p class="muted" style="font-size:var(--text-sm);margin-top:4px">From your confirmed booking with ${esc(firstName(p.name))}.</p>
    <div class="star-row" id="starRow" role="radiogroup" aria-label="Your rating">
      ${[1, 2, 3, 4, 5].map((n) => `
        <button type="button" data-star="${n}" role="radio" aria-checked="false"
                aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}
    </div>
    <p class="star-hint" id="starHint">Tap a star to rate</p>
    <div class="form-stack">
      <label for="revEvent">Event type</label>
      <select id="revEvent">${state.events.map((e) => `<option value="${esc(e)}">${esc(occasionLabel(e))}</option>`).join('')}</select>
      <label for="revComment">Your experience</label>
      <textarea id="revComment" rows="3" required placeholder="What stood out about the shoot?"></textarea>
      <p class="field-error" id="revError"></p>
    </div>
    <button type="submit" class="btn btn-primary" id="revSubmit" style="margin-top:16px">Publish review</button>
  </form>`;
}

/* Profile interactions: packages, calendar, price, submit, reviews. */
function wireProfile(p, reviews, eligibility) {
  const modal = $('#profileModal');
  $$('[data-profile-close]', modal).forEach((b) => b.addEventListener('click', closeProfile));
  $(`[data-fav="${CSS.escape(String(p.id))}"]`, modal)
    ?.addEventListener('click', () => toggleFavourite(p.id));

  /* Gallery → lightbox */
  $$('[data-lightbox-open]', modal).forEach((el) => {
    const open = () => openLightbox(p.portfolio, Number(el.dataset.lightboxOpen));
    el.addEventListener('click', open);
  });

  /* See-all reviews */
  $('#reviewsSeeAll')?.addEventListener('click', (e) => {
    $('#reviewsList').innerHTML = reviews.map(reviewHTML).join('');
    e.currentTarget.remove();
  });

  /* Booking state */
  const booking = {
    tier: p.packages[0].tier, // Basic = the advertised from-price on cards
    days: 1,
    date: state.preferredDate || '',
  };
  const dateInput = $('#bkDate');
  if (booking.date && booking.date >= minBookingISO() && !p.bookedDates.includes(booking.date)) dateInput.value = booking.date;
  else booking.date = '';

  const currentPackage = () => p.packages.find((pkg) => pkg.tier === booking.tier) || p.packages[0];

  function renderSummary() {
    const pkg = currentPackage();
    const total = pkg.pricePerDay * booking.days;
    const advance = Math.round(total * 0.2);
    $('#bkSummary').innerHTML = `
      <div class="pay-note"><strong>Pay ₹0 now.</strong> The 20% advance (${inr(advance)})
        is due within 48 hours after ${esc(firstName(p.name))} is assigned and your date
        is confirmed; unpaid holds are released.</div>
      <div class="summary-row"><span>${esc(pkg.tier)} ${inr(pkg.pricePerDay)}/day × ${booking.days} day${booking.days > 1 ? 's' : ''}</span>
        <span>${inr(total)}</span></div>
      <div class="summary-row zero-now"><span>Due now</span><span>₹0</span></div>
      <div class="summary-row"><span>Advance after assignment (20%)</span><span>${inr(advance)}</span></div>
      <div class="summary-row total"><span>Balance later</span><span>${inr(total - advance)}</span></div>`;
    /* Step indicator: details → confirm once date+name+mobile look valid. */
    const ready = Boolean(dateInput.value && $('#bkName').value.trim()
      && $('#bkMobile').value.replace(/\D/g, '').length >= 10);
    $('[data-step-dot="2"]', modal)?.classList.toggle('done', ready);
    $('[data-step-line]', modal)?.classList.toggle('done', ready);
  }

  function selectTier(tier) {
    booking.tier = tier;
    $('#bkPackage').value = tier;
    $$('#packageGrid .pkg', modal).forEach((el) => {
      const on = el.dataset.tier === tier;
      el.classList.toggle('selected', on);
      const btn = el.querySelector('[data-choose-tier]');
      btn.setAttribute('aria-pressed', String(on));
      btn.className = `btn w-full ${on ? 'btn-primary' : 'btn-ghost'}`;
      btn.textContent = on ? 'Selected' : `Choose ${el.dataset.tier}`;
    });
    renderSummary();
  }
  $$('#packageGrid [data-choose-tier]', modal).forEach((btn) => {
    btn.addEventListener('click', () => selectTier(btn.dataset.chooseTier));
  });
  $('#bkPackage').addEventListener('change', (e) => selectTier(e.target.value));

  /* Days stepper */
  const paintDays = () => {
    $('#bkDaysOut').innerHTML = `${booking.days} <small>day${booking.days > 1 ? 's' : ''}</small>`;
    renderSummary();
    renderCalendar();
  };
  $('#bkDaysMinus').addEventListener('click', () => {
    booking.days = Math.max(1, booking.days - 1); paintDays();
  });
  $('#bkDaysPlus').addEventListener('click', () => {
    booking.days = Math.min(7, booking.days + 1); paintDays();
  });

  /* Availability calendar */
  let calCursor = (() => {
    const base = booking.date ? new Date(booking.date + 'T00:00:00') : new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  })();
  function renderCalendar() {
    const year = calCursor.getFullYear();
    const month = calCursor.getMonth();
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = todayISO();
    const thisMonth = new Date(); thisMonth.setDate(1); thisMonth.setHours(0, 0, 0, 0);
    const rangeEnd = booking.date ? addDaysISO(booking.date, booking.days - 1) : '';
    let cells = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
      .map((d) => `<span class="cal-dow">${d}</span>`).join('');
    cells += '<span class="cal-day empty"></span>'.repeat(firstDow);
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = isoDate(new Date(year, month, day));
      const booked = p.bookedDates.includes(iso);
      const past = iso <= today; // same-day not bookable (lead time)
      const selected = iso === booking.date;
      const inRange = booking.date && iso > booking.date && iso <= rangeEnd;
      const classes = ['cal-day', booked ? 'booked' : '', past ? 'past' : '',
        iso === today ? 'today' : '', selected ? 'selected' : '', inRange ? 'in-range' : '']
        .filter(Boolean).join(' ');
      cells += (booked || past)
        ? `<button type="button" class="${classes}" disabled ${iso === today ? 'aria-current="date"' : ''}
             aria-label="${fmtDate(iso)} ${booked ? 'booked' : iso === today ? 'today, too soon to book' : 'past'}">${day}</button>`
        : `<button type="button" class="${classes}" data-cal-day="${iso}"
             aria-pressed="${selected}" aria-label="Select ${fmtDate(iso)}">${day}</button>`;
    }
    $('#calendar').innerHTML = `
      <div class="cal-head">
        <strong>${calCursor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</strong>
        <span class="cal-nav">
          <button type="button" id="calPrev" aria-label="Previous month"
            ${calCursor <= thisMonth ? 'disabled' : ''}>${ICON.chevL}</button>
          <button type="button" id="calNext" aria-label="Next month"
            ${calCursor >= new Date(thisMonth.getFullYear(), thisMonth.getMonth() + 6, 1) ? 'disabled' : ''}>${ICON.chevR}</button>
        </span>
      </div>
      <div class="cal-grid">${cells}</div>
      <div class="cal-legend">
        <span><span class="cal-swatch sel"></span>Your start date</span>
        <span><span class="cal-swatch booked-sw"></span>Booked</span>
        <span><span class="cal-swatch range-sw"></span>Your days</span>
        <span><span class="cal-swatch today-sw"></span>Today (too soon)</span>
      </div>
      ${(() => {
        const conflict = booking.date && Array.from({ length: booking.days },
          (_, i) => addDaysISO(booking.date, i)).find((d) => p.bookedDates.includes(d));
        return conflict
          ? `<p class="cal-note warn" role="alert">${esc(firstName(p.name))} is already booked on ${fmtDate(conflict)} — please pick a start date or fewer days so your whole range is free.</p>`
          : `<p class="cal-note">Earliest start: tomorrow, ${fmtDate(minBookingISO())} — photographers need at least one day's notice.</p>`;
      })()}`;
    $('#calPrev')?.addEventListener('click', () => {
      calCursor = new Date(year, month - 1, 1); renderCalendar();
    });
    $('#calNext')?.addEventListener('click', () => {
      calCursor = new Date(year, month + 1, 1); renderCalendar();
    });
    $$('[data-cal-day]').forEach((btn) => btn.addEventListener('click', () => {
      booking.date = btn.dataset.calDay;
      dateInput.value = booking.date;
      clearFieldError(dateInput, $('#bkDateError'));
      renderCalendar();
      renderSummary();
    }));
  }

  dateInput.addEventListener('change', () => {
    booking.date = dateInput.value;
    if (booking.date) {
      const d = new Date(booking.date + 'T00:00:00');
      calCursor = new Date(d.getFullYear(), d.getMonth(), 1);
    }
    renderCalendar();
    renderSummary();
  });
  ['bkName', 'bkMobile'].forEach((id) =>
    document.getElementById(id).addEventListener('input', renderSummary));

  selectTier(booking.tier);
  renderCalendar();
  renderSummary();

  /* Booking submit with inline validation */
  $('#bookingForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#bkName').value.trim();
    const mobile = $('#bkMobile').value.replace(/[\s-]/g, '');
    let valid = true;
    if (!dateInput.value) {
      showFieldError(dateInput, $('#bkDateError'), 'Please pick your event date.');
      valid = false;
    } else if (dateInput.value < minBookingISO()) {
      showFieldError(dateInput, $('#bkDateError'),
        'Please choose tomorrow or later — photographers need at least one day\'s notice.');
      valid = false;
    } else if (Array.from({ length: booking.days }, (_, i) => addDaysISO(dateInput.value, i))
        .some((d) => p.bookedDates.includes(d))) {
      showFieldError(dateInput, $('#bkDateError'),
        `${firstName(p.name)} is already booked on one of those days — please choose another start date or fewer days.`);
      valid = false;
    } else clearFieldError(dateInput, $('#bkDateError'));
    if (name.length < 2) {
      showFieldError($('#bkName'), $('#bkNameError'), 'Please tell us your name.');
      valid = false;
    } else clearFieldError($('#bkName'), $('#bkNameError'));
    if (!/^(\+91)?[6-9]\d{9}$/.test(mobile)) {
      showFieldError($('#bkMobile'), $('#bkMobileError'),
        'Enter a valid 10-digit Indian mobile number.');
      valid = false;
    } else clearFieldError($('#bkMobile'), $('#bkMobileError'));
    if (!valid) {
      modal.querySelector('.invalid')?.focus();
      return;
    }
    if (!state.user) {
      toast('Sign in to send this booking request — your details stay filled in.', 'info');
      openAuth('Sign in to request this booking. Nothing is due until your date is confirmed.');
      return;
    }
    const submitBtn = $('#bkSubmit');
    await withLoading(submitBtn, 'Sending request…', async () => {
      try {
        const data = await apiPost('/api/bookings', {
          photographerId: p.id,
          packageTier: booking.tier,
          eventType: $('#bkEvent').value,
          city: $('#bkCity').value,
          startDate: dateInput.value,
          days: booking.days,
          venue: $('#bkVenue').value.trim(),
          notes: $('#bkNotes').value.trim(),
          name, mobile,
        });
        const b = data.booking || data;
        $('#bkMsg').innerHTML = `
          <div class="alert alert-success" role="status">
            <strong>Request received.</strong> Booking ID <strong>${esc(b.id || '')}</strong> —
            you're on the waiting list while we assign ${esc(firstName(p.name))} and confirm your date.
            <br>Total ${inr(b.totalPrice)} · <strong>₹0 due now</strong> ·
            ${inr(b.advanceAmount)} advance after assignment.
          </div>`;
        toast(`Booking request sent · ${b.id || ''}`);
        loadBookings({ silent: true });
      } catch (err) {
        $('#bkMsg').innerHTML =
          `<div class="alert alert-error" role="alert">${esc(err.message)}</div>`;
      }
    });
  });

  /* Review submit (only wired when the form exists = eligible) */
  const reviewForm = $('#reviewForm');
  if (reviewForm) {
    let rating = 0;
    const hints = ['', 'Not for me', 'Okay', 'Good', 'Great', 'Unforgettable'];
    const starBtns = $$('#starRow [data-star]');
    const chooseStar = (value, focus = false) => {
      rating = value;
      starBtns.forEach((b) => {
        const n = Number(b.dataset.star);
        b.classList.toggle('on', n <= rating);
        b.setAttribute('aria-checked', String(n === rating));
        /* Roving tabindex: one Tab stop for the whole radiogroup. */
        b.tabIndex = n === Math.max(1, rating) ? 0 : -1;
      });
      $('#starHint').textContent = `${rating} of 5 — ${hints[rating]}`;
      if (focus) starBtns[rating - 1]?.focus();
    };
    starBtns.forEach((btn, i) => { btn.tabIndex = i === 0 ? 0 : -1; });
    starBtns.forEach((btn) => {
      btn.addEventListener('click', () => chooseStar(Number(btn.dataset.star)));
      btn.addEventListener('keydown', (e) => {
        const current = Number(btn.dataset.star);
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault(); chooseStar(Math.min(5, current + 1), true);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault(); chooseStar(Math.max(1, current - 1), true);
        } else if (e.key === 'Home') { e.preventDefault(); chooseStar(1, true); }
        else if (e.key === 'End') { e.preventDefault(); chooseStar(5, true); }
      });
    });
    reviewForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const comment = $('#revComment').value.trim();
      const errorEl = $('#revError');
      if (!rating) { showFieldError($('#revComment'), errorEl, 'Please choose a star rating first.'); return; }
      if (comment.length < 4) {
        showFieldError($('#revComment'), errorEl, 'Tell us a little about the shoot.');
        return;
      }
      clearFieldError($('#revComment'), errorEl);
      await withLoading($('#revSubmit'), 'Publishing…', async () => {
        try {
          await apiPost(`/api/photographers/${encodeURIComponent(p.id)}/reviews`, {
            rating, eventType: $('#revEvent').value, comment,
          });
          toast('Review published. Thank you for keeping ratings honest!');
          openProfile(p.id);
        } catch (err) {
          errorEl.textContent = err.status === 403
            ? 'Reviews open after a confirmed booking with this photographer.'
            : err.message;
          errorEl.classList.add('show');
        }
      });
    });
  }
}
function showFieldError(input, errorEl, message) {
  input?.classList.add('invalid');
  input?.setAttribute('aria-invalid', 'true');
  if (errorEl) {
    if (errorEl.id) input?.setAttribute('aria-describedby', errorEl.id);
    errorEl.setAttribute('role', 'alert');
    errorEl.textContent = message;
    errorEl.classList.add('show');
  }
}
function clearFieldError(input, errorEl) {
  input?.classList.remove('invalid');
  input?.removeAttribute('aria-invalid');
  if (errorEl) { errorEl.textContent = ''; errorEl.classList.remove('show'); }
}

/* ── 12. Lightbox (keyboard ←/→/Esc, captions, counter) ───────────────── */
const lightboxState = { items: [], index: 0 };
let lightboxReturnFocus = null;
function openLightbox(items, index = 0) {
  lightboxReturnFocus = document.activeElement;
  lightboxState.items = items;
  lightboxState.index = index;
  paintLightbox();
  $('#lightbox').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  $('#lightboxClose').focus({ preventScroll: true });
}
function paintLightbox() {
  const { items, index } = lightboxState;
  const item = items[index];
  if (!item) return;
  const img = $('#lightboxImg');
  img.src = rawSafeUrl(item.url);
  img.alt = item.caption || '';
  $('#lightboxCap').textContent = item.caption || '';
  $('#lightboxCount').textContent = `${index + 1} / ${items.length}`;
  if (!reducedMotion() && img.animate) {
    img.animate(
      [{ opacity: 0.35, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }],
      { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
  $('#lightboxPrev').style.visibility = items.length > 1 ? 'visible' : 'hidden';
  $('#lightboxNext').style.visibility = items.length > 1 ? 'visible' : 'hidden';
}
function stepLightbox(delta) {
  const n = lightboxState.items.length;
  if (!n) return;
  lightboxState.index = (lightboxState.index + delta + n) % n;
  paintLightbox();
}
function closeLightbox() {
  $('#lightbox').classList.add('hidden');
  if (!$$('.modal-backdrop:not(.hidden)').length) document.body.style.overflow = '';
  lightboxReturnFocus?.focus?.({ preventScroll: true });
}
function initLightbox() {
  $('#lightboxClose').addEventListener('click', closeLightbox);
  $('#lightboxPrev').addEventListener('click', () => stepLightbox(-1));
  $('#lightboxNext').addEventListener('click', () => stepLightbox(1));
  $('#lightbox').addEventListener('click', (e) => {
    if (e.target.id === 'lightbox') closeLightbox();
  });
  /* Touch swipe */
  let touchX = null;
  const box = $('#lightbox');
  box.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', (e) => {
    if (touchX === null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 48) stepLightbox(dx < 0 ? 1 : -1);
    touchX = null;
  }, { passive: true });
}

/* ── 13. Auth modal (login / register tabs) ───────────────────────────── */
function openAuth(note = '', startMode = 'login') {
  let mode = startMode;
  const modal = $('#authModal');
  const render = () => {
    modal.innerHTML = `
      <div class="modal-close-row">
        <div>
          <h2>${mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <p class="muted" style="margin-top:6px">${esc(note ||
            (mode === 'login'
              ? 'Sign in to track bookings and review your photographers.'
              : 'One account for bookings, favourites and reviews.'))}</p>
        </div>
        <button type="button" class="icon-btn" id="authClose" aria-label="Close sign in">${ICON.x}</button>
      </div>
      <div class="auth-tabs" role="group" aria-label="Sign in or create account">
        <button type="button" class="auth-tab" data-auth-mode="login"
                aria-pressed="${mode === 'login'}">Sign in</button>
        <button type="button" class="auth-tab" data-auth-mode="register"
                aria-pressed="${mode === 'register'}">Create account</button>
      </div>
      <form class="form-stack" id="authForm" novalidate>
        ${mode === 'register' ? `
          <label for="auName">Your name</label>
          <input type="text" id="auName" autocomplete="name" placeholder="Full name" required>
          <p class="field-error" id="auNameError"></p>` : ''}
        <label for="auEmail">Email</label>
        <input type="email" id="auEmail" autocomplete="email" placeholder="you@example.com" required>
        <p class="field-error" id="auEmailError"></p>
        <label for="auPass">Password</label>
        <input type="password" id="auPass" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}"
               placeholder="${mode === 'login' ? 'Your password' : '8+ characters'}" required>
        <p class="field-error" id="auPassError"></p>
        <div id="auMsg"></div>
        <button type="submit" class="btn btn-primary btn-lg w-full" id="auSubmit" style="margin-top:20px">
          ${mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      <p class="auth-switch-note">
        ${mode === 'login' ? 'New here?' : 'Already have an account?'}
        <button type="button" id="authSwitch">${mode === 'login' ? 'Create an account' : 'Sign in'}</button>
      </p>`;
    $('#authClose').addEventListener('click', () => closeModal('authBackdrop'));
    $$('[data-auth-mode]', modal).forEach((tab) => tab.addEventListener('click', () => {
      mode = tab.dataset.authMode; render();
    }));
    $('#authSwitch').addEventListener('click', () => {
      mode = mode === 'login' ? 'register' : 'login'; render();
    });
    $('#authForm').addEventListener('submit', submitAuth);
    setTimeout(() => $(mode === 'register' ? '#auName' : '#auEmail')?.focus({ preventScroll: true }), 70);
  };

  async function submitAuth(e) {
    e.preventDefault();
    const email = $('#auEmail').value.trim();
    const password = $('#auPass').value;
    const name = mode === 'register' ? $('#auName').value.trim() : '';
    let valid = true;
    if (mode === 'register' && name.length < 2) {
      showFieldError($('#auName'), $('#auNameError'), 'Please enter your name.'); valid = false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showFieldError($('#auEmail'), $('#auEmailError'), 'Enter a valid email address.'); valid = false;
    } else clearFieldError($('#auEmail'), $('#auEmailError'));
    if (password.length < 6) {
      showFieldError($('#auPass'), $('#auPassError'), 'Password needs at least 8 characters.'); valid = false;
    } else clearFieldError($('#auPass'), $('#auPassError'));
    if (!valid) return;

    await withLoading($('#auSubmit'), mode === 'login' ? 'Signing in…' : 'Creating account…', async () => {
      try {
        const payload = mode === 'register' ? { name, email, password } : { email, password };
        const data = await apiPost(`/api/auth/${mode}`, payload);
        setUser(data.user, data.token);
        closeModal('authBackdrop');
        toast(`Welcome${mode === 'register' ? ' to CaptureMoments' : ' back'}, ${firstName(data.user.name)}!`);
        /* If a profile is open behind auth, refresh it so the review
           form / booking name reflect the signed-in account. */
        if (state.profile && !$('#profileBackdrop').classList.contains('hidden')) {
          openProfile(state.profile.id);
        }
      } catch (err) {
        $('#auMsg').innerHTML =
          `<div class="alert alert-error" role="alert">${esc(err.message)}</div>`;
      }
    });
  }
  render();
  openModal('authBackdrop');
}
function initAuth() {
  $('#authBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'authBackdrop') closeModal('authBackdrop');
  });
  $('#profileBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'profileBackdrop') closeProfile();
  });
  $('#cancelBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'cancelBackdrop') closeModal('cancelBackdrop');
  });
  $('#invoiceBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'invoiceBackdrop') closeModal('invoiceBackdrop');
  });
  $('#rescheduleBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'rescheduleBackdrop') closeModal('rescheduleBackdrop');
  });
  $('#passwordBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'passwordBackdrop') closeModal('passwordBackdrop');
  });
}

/* ── 14. My Bookings ──────────────────────────────────────────────────── */
function normaliseBooking(b) {
  return {
    ...b,
    id: b.id ?? b.bookingId ?? '',
    status: normaliseStatus(b.status),
    photographerName: b.photographerName || b.assignedPhotographer || 'Your photographer',
    eventType: b.eventType || 'Event',
    city: b.city || '',
    startDate: b.startDate || b.eventDate || b.date || '',
    days: Number(b.days) || 1,
    packageTier: b.packageTier || b.package || '—',
    packagePricePerDay: Number(b.packagePricePerDay) || 0,
    endDate: b.endDate || '',
    totalPrice: Number(b.totalPrice) || 0,
    advanceAmount: Number(b.advanceAmount) || Math.round((Number(b.totalPrice) || 0) * 0.2),
    balanceAmount: Number(b.balanceAmount) || (Number(b.totalPrice) || 0)
      - (Number(b.advanceAmount) || Math.round((Number(b.totalPrice) || 0) * 0.2)),
    assignedPhotographer: b.assignedPhotographer || '',
    venue: b.venue || '',
    customerName: b.customerName || b.name || '',
    mobile: b.mobile || '',
  };
}

async function loadBookings({ silent = false } = {}) {
  if (!state.user) return;
  const list = $('#bookingsList');
  if (!silent) list.innerHTML = `<div class="grid" style="margin-top:0">${skeletonGrid(2)}</div>`;
  try {
    const data = await api('/api/bookings');
    state.myBookings = (data.bookings || data || []).map(normaliseBooking);
  } catch (err) {
    if (!silent && !state.myBookings.length) {
      /* An error is not an empty list — say so, with a way to retry. */
      list.innerHTML = `
        <div class="empty-state" role="alert">
          <h3>We couldn't load your bookings</h3>
          <p>${esc(err.message)}</p>
          <button type="button" class="btn btn-primary" id="bookingsRetry">Try again</button>
        </div>`;
      $('#bookingsRetry').addEventListener('click', () => loadBookings());
      return;
    }
    if (!silent) toast(err.message, 'error');
  }
  renderBookings(state.myBookings);
}

function timelineHTML(booking) {
  if (booking.status === 'CANCELLED') {
    return `<div class="timeline-cancelled">${ICON.x}<span>This booking was cancelled.
      No advance was due.</span></div>`;
  }
  const stage = { WAITING: 0, WAITING_LIST: 0, ASSIGNED: 1, CONFIRMED: 2, COMPLETED: 2 }[booking.status] ?? 0;
  const steps = ['Waiting for assignment', 'Photographer assigned', 'Confirmed'];
  return `<div class="timeline" role="list" aria-label="Booking progress: ${esc(STATUS_LABEL[booking.status] || booking.status)}">
    ${steps.map((label, i) => `
      ${i > 0 ? `<span class="tl-bar ${stage >= i ? 'done' : ''}" aria-hidden="true"></span>` : ''}
      <span class="tl-step ${stage > i ? 'done' : stage === i ? 'current' : ''}" role="listitem"
            ${stage === i ? 'aria-current="step"' : ''}>
        <span class="tl-dot" aria-hidden="true">${stage > i ? ICON.check : i + 1}</span>
        <span>${label}</span>
      </span>`).join('')}
  </div>`;
}

function bookingCardHTML(b) {
  const waiting = ['WAITING', 'WAITING_LIST'].includes(b.status);
  return `
  <article class="booking-card-item reveal in">
    <div class="booking-item-head">
      <div>
        <h3>${esc(b.photographerName)}</h3>
        <p class="booking-item-meta">Booking ID <strong>${esc(b.id)}</strong> ·
          ${esc(occasionLabel(b.eventType))} · ${fmtDate(b.startDate)} · ${b.days} day${b.days > 1 ? 's' : ''}${
          b.city ? ` · ${esc(b.city)}` : ''}${b.venue ? ` · ${esc(b.venue)}` : ''}</p>
      </div>
      <span class="status ${esc(b.status)}">${esc(STATUS_LABEL[b.status] || b.status)}</span>
    </div>
    ${timelineHTML(b)}
    <div class="kv-grid">
      <div class="kv"><small>Package</small>${esc(b.packageTier)}</div>
      <div class="kv"><small>Total</small>${inr(b.totalPrice)}</div>
      <div class="kv"><small>Advance (20%)</small>${inr(b.advanceAmount)}
        <span class="kv-note">${waiting ? '₹0 due now — after assignment' : 'Due after assignment'}</span></div>
      <div class="kv"><small>Balance later</small>${inr(b.balanceAmount)}</div>
      <div class="kv"><small>Photographer</small>${b.assignedPhotographer
        ? esc(b.assignedPhotographer) : 'Being assigned'}</div>
    </div>
    <div class="booking-actions">
      <button type="button" class="btn btn-soft btn-sm" data-invoice="${esc(b.id)}"
              aria-label="View receipt for booking ${esc(b.id)}">View receipt</button>
      ${b.status === 'CONFIRMED' && !b.advanceReceived ? `
        <button type="button" class="btn btn-primary btn-sm" data-advance-paid="${esc(b.id)}">
          Record advance (simulated)</button>
        <span class="muted" style="font-size:var(--text-xs)">Due within 48 hours of assignment${b.advanceDueBy ? ` — by ${esc(new Date(b.advanceDueBy).toLocaleString('en-IN'))}` : ''}. Miss it and the photographer is released.</span>` : ''}
      ${b.status === 'CONFIRMED' && b.advanceReceived ? `
        <span class="muted" style="font-size:var(--text-xs)">Advance received (simulated) — date locked.</span>` : ''}
      ${waiting || b.status === 'CONFIRMED' ? `
        <button type="button" class="btn btn-ghost btn-sm" data-reschedule="${esc(b.id)}"
                aria-label="Reschedule booking ${esc(b.id)}">Reschedule</button>` : ''}
      ${b.status !== 'CANCELLED' && b.status !== 'COMPLETED' ? `
        <button type="button" class="btn btn-ghost btn-sm" data-cancel-booking="${esc(b.id)}">
          Cancel booking</button>
        <span class="muted" style="font-size:var(--text-xs)">Please inform your photographer first — we'll ask you to confirm.</span>` : ''}
    </div>
  </article>`;
}

/* Receipt view: a calm, printable summary of one booking. It prefers
   the server invoice (GET /api/bookings/:id/invoice — amounts recomputed
   from the locked package price) and falls back gracefully to the
   booking already on screen if that call fails. It never claims a
   payment was received — amounts are labelled by when they fall due,
   exactly as the waiting-list rule states. The sheet is painted into a
   wrapper so the async refresh never destroys the focused control. */
async function openInvoice(bookingId) {
  const b = state.renderedBookings.find((x) => String(x.id) === String(bookingId))
    || state.myBookings.find((x) => String(x.id) === String(bookingId));
  if (!b) { toast('That booking could not be found.', 'error'); return; }
  const requestId = ++state.invoiceRequestId;
  const modal = $('#invoiceModal');
  modal.innerHTML = `
    <div class="modal-close-row no-print">
      <div><h2>Booking receipt</h2>
      <p class="muted" style="margin-top:6px">Keep this for your records, or print / save it as a PDF.</p></div>
      <button type="button" class="icon-btn" data-invoice-close aria-label="Close receipt">${ICON.x}</button>
    </div>
    <p class="invoice-source no-print" id="invoiceSource" aria-live="polite">Checking the latest invoice…</p>
    <div id="invoiceSheetWrap"></div>
    <div class="invoice-actions no-print">
      <button type="button" class="btn btn-ghost" data-invoice-copy>Copy booking ID</button>
      <button type="button" class="btn btn-primary" data-invoice-print>Print / save PDF</button>
    </div>`;
  paintInvoiceSheet(b, null);
  openModal('invoiceBackdrop');
  $$('[data-invoice-close]', modal).forEach((btn) =>
    btn.addEventListener('click', () => closeModal('invoiceBackdrop')));
  $('[data-invoice-print]', modal).addEventListener('click', () => window.print());
  $('[data-invoice-copy]', modal).addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(String(b.id));
      toast(`Booking ID ${b.id} copied.`);
    } catch {
      toast(`Your booking ID is ${b.id}.`, 'info');
    }
  });
  const stillCurrent = () => requestId === state.invoiceRequestId
    && !$('#invoiceBackdrop').classList.contains('hidden');
  try {
    const data = await api(`/api/bookings/${encodeURIComponent(bookingId)}/invoice`);
    if (!stillCurrent()) return;
    const invoice = data.invoice || data;
    if (!invoice || (invoice.bookingId != null
        && String(invoice.bookingId) !== String(b.id))) {
      throw new Error('Invoice did not match this booking.');
    }
    paintInvoiceSheet(b, invoice);
    const issued = invoice.issuedAt ? ` · issued ${fmtDate(invoice.issuedAt)}` : '';
    $('#invoiceSource').textContent =
      `Invoice ${invoice.invoiceNumber || `INV-${b.id}`}${issued} — amounts verified by CaptureMoments.`;
  } catch {
    /* Graceful fallback: the client-rendered receipt stays on screen. */
    if (!stillCurrent()) return;
    $('#invoiceSource').textContent =
      'Showing your booking details — the invoice service could not be reached just now.';
  }
}

function paintInvoiceSheet(b, invoice) {
  const wrap = $('#invoiceSheetWrap');
  if (!wrap) return;
  const status = normaliseStatus(invoice?.status || b.status);
  const waiting = ['WAITING', 'WAITING_LIST'].includes(status);
  const cancelled = status === 'CANCELLED';
  const event = invoice?.event || {};
  const line = Array.isArray(invoice?.lineItems) ? invoice.lineItems[0] : null;
  const days = Number(event.days ?? line?.quantityDays ?? b.days) || 1;
  const totalPrice = Number(invoice?.totalPrice ?? invoice?.subtotal ?? b.totalPrice) || 0;
  const perDay = Number(line?.unitPricePerDay ?? b.packagePricePerDay)
    || (days ? Math.round(totalPrice / days) : totalPrice);
  const advanceAmount = Number(invoice?.advanceAmount ?? b.advanceAmount) || 0;
  const balanceAmount = Number(invoice?.balanceAmount ?? b.balanceAmount) || 0;
  const dueNow = invoice?.advanceDueNow != null
    ? Number(invoice.advanceDueNow) || 0
    : (waiting || cancelled ? 0 : advanceAmount);
  const startDate = event.startDate || b.startDate;
  const endDate = event.endDate || b.endDate || (startDate ? addDaysISO(startDate, days - 1) : '');
  const dateLabel = endDate && endDate !== startDate
    ? `${fmtDate(startDate)} – ${fmtDate(endDate)} · ${days} days`
    : `${fmtDate(startDate)} · ${days} day${days > 1 ? 's' : ''}`;
  const photographerName = invoice?.photographer?.name
    || b.assignedPhotographer || b.photographerName;
  const eventType = event.type || b.eventType;
  const city = event.city || b.city;
  const venue = event.venue || b.venue;
  const customerName = invoice?.customer?.name || b.customerName;
  const mobile = invoice?.customer?.mobile || b.mobile;
  const lineDescription = line?.description || `${b.packageTier} package`;
  const dueNote = cancelled
    ? 'This booking was cancelled. No advance was due.'
    : (invoice?.balanceDueNote || (waiting
      ? '₹0 due now. The 20% advance falls due only after your photographer is assigned and your date is confirmed.'
      : 'The 20% advance falls due after assignment; the balance is due later, as agreed with your photographer.'));
  const paymentLabel = {
    NO_PAYMENT_DUE_YET: 'No payment due yet',
    ADVANCE_DUE: 'Advance due after assignment',
    EVENT_COMPLETED: 'Event completed',
    CANCELLED_NOTHING_DUE: 'Cancelled — nothing due',
  }[invoice?.paymentStatus] || '';
  wrap.innerHTML = `
    <div class="invoice" id="invoiceSheet">
      <div class="invoice-head">
        <span class="brand-word">Capture<em>Moments</em></span>
        <span class="status ${esc(status)}">${esc(STATUS_LABEL[status] || status)}</span>
      </div>
      <p class="invoice-id">Booking ID <strong>${esc(b.id)}</strong>${
        invoice?.invoiceNumber ? ` · Invoice <strong>${esc(invoice.invoiceNumber)}</strong>` : ''}${
        paymentLabel ? ` · ${esc(paymentLabel)}` : ''}</p>
      <dl class="invoice-rows">
        <div><dt>Photographer</dt><dd>${esc(photographerName)}${waiting ? ' <span class="muted">(assignment pending)</span>' : ''}</dd></div>
        <div><dt>Event</dt><dd>${esc(occasionLabel(eventType))}${city ? ` · ${esc(city)}` : ''}${venue ? ` · ${esc(venue)}` : ''}</dd></div>
        <div><dt>Date</dt><dd>${dateLabel}</dd></div>
        <div><dt>Package</dt><dd>${esc(b.packageTier)}</dd></div>
        ${customerName ? `<div><dt>Booked for</dt><dd>${esc(customerName)}${mobile ? ` · ${esc(mobile)}` : ''}</dd></div>` : ''}
      </dl>
      <div class="invoice-lines">
        <div class="summary-row"><span>${esc(lineDescription)} · ${inr(perDay)}/day × ${days} day${days > 1 ? 's' : ''}</span><span>${inr(totalPrice)}</span></div>
        <div class="summary-row zero-now"><span>Due now</span><span>${dueNow ? inr(dueNow) : '₹0'}</span></div>
        <div class="summary-row"><span>Advance after assignment (20%)</span><span>${inr(advanceAmount)}</span></div>
        <div class="summary-row total"><span>Balance later</span><span>${inr(balanceAmount)}</span></div>
      </div>
      ${invoice?.taxNote ? `<p class="invoice-tax">${esc(invoice.taxNote)}</p>` : ''}
      <p class="pay-note" style="margin-top:16px">${esc(dueNote)}</p>
      <p class="invoice-foot">CaptureMoments · Clear per-day pricing. No payment until your photographer is assigned and your date is confirmed.</p>
    </div>`;
}

function renderBookings(bookings) {
  state.renderedBookings = bookings;
  const list = $('#bookingsList');
  if (!bookings.length) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="empty-art" aria-hidden="true">${ICON.pin}</div>
        <h3>No bookings yet</h3>
        <p>Your celebrations will live here, from first request to confirmed date.</p>
        <ol class="bookings-empty-steps">
          <li><span class="n">1</span>Choose a photographer</li>
          <li><span class="n">2</span>We confirm your date</li>
          <li><span class="n">3</span>Celebrate</li>
        </ol>
        <a class="btn btn-primary" href="#photographers">Browse photographers</a>
      </div>`;
    return;
  }
  list.innerHTML = bookings.map(bookingCardHTML).join('');
  $$('[data-cancel-booking]', list).forEach((btn) =>
    btn.addEventListener('click', () => openCancelFlow(btn.dataset.cancelBooking)));
  $$('[data-invoice]', list).forEach((btn) =>
    btn.addEventListener('click', () => openInvoice(btn.dataset.invoice)));
  $$('[data-reschedule]', list).forEach((btn) =>
    btn.addEventListener('click', () => openReschedule(btn.dataset.reschedule)));
  $$('[data-advance-paid]', list).forEach((btn) =>
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await apiPost(`/api/bookings/${encodeURIComponent(btn.dataset.advancePaid)}/advance-paid`, {});
        toast('Advance recorded (simulated). Your date is locked.');
        await loadBookings({ silent: true });
      } catch (err) { toast(err.message || 'Could not record the advance.', 'error'); btn.disabled = false; }
    }));
}

async function searchBookingById() {
  const query = $('#bookingSearch').value.trim();
  if (!query) { renderBookings(state.myBookings); return; }
  const local = state.myBookings.filter((b) =>
    String(b.id).toLowerCase().includes(query.toLowerCase()));
  if (local.length) { renderBookings(local); return; }
  try {
    const data = await api(`/api/bookings/search?id=${encodeURIComponent(query)}`);
    const found = (data.bookings || (data.booking ? [data.booking] : [])).map(normaliseBooking);
    if (found.length) renderBookings(found);
    else {
      $('#bookingsList').innerHTML = `
        <div class="empty-state"><h3>No booking found for “${esc(query)}”</h3>
        <p>Check the ID from your confirmation and try again.</p>
        <button type="button" class="btn btn-ghost" id="bookingSearchClear">Show all my bookings</button></div>`;
      $('#bookingSearchClear').addEventListener('click', () => {
        $('#bookingSearch').value = ''; renderBookings(state.myBookings);
      });
    }
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* Cancel flow — photographer-informed confirmation is mandatory. */
function openCancelFlow(bookingId) {
  const booking = state.myBookings.find((b) => String(b.id) === String(bookingId));
  const modal = $('#cancelModal');
  modal.innerHTML = `
    <div class="modal-close-row">
      <div><h2>Cancel this booking?</h2>
      <p class="muted" style="margin-top:6px">${esc(bookingId)}${
        booking ? ` · ${esc(occasionLabel(booking.eventType))} · ${fmtDate(booking.startDate)}` : ''}</p></div>
      <button type="button" class="icon-btn" data-cancel-close aria-label="Close">${ICON.x}</button>
    </div>
    <p style="margin:18px 0;color:var(--ink-2);line-height:1.65">
      Before we cancel, please make sure your photographer knows — they've
      likely kept this date free for you.</p>
    <label class="check-row" for="cancelInformed">
      <input type="checkbox" id="cancelInformed">
      <span>Yes, I have informed the photographer about this cancellation.</span>
    </label>
    <div class="form-stack">
      <label for="cancelReason">Reason <span class="muted">(optional)</span></label>
      <textarea id="cancelReason" rows="2" placeholder="Plans changed, date moved…"></textarea>
    </div>
    <div id="cancelMsg"></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:22px">
      <button type="button" class="btn btn-ghost" data-cancel-close style="flex:1">Keep booking</button>
      <button type="button" class="btn btn-danger" id="cancelConfirm" style="flex:1" disabled>
        Cancel booking</button>
    </div>`;
  openModal('cancelBackdrop');
  $$('[data-cancel-close]', modal).forEach((b) =>
    b.addEventListener('click', () => closeModal('cancelBackdrop')));
  const checkbox = $('#cancelInformed');
  const confirmBtn = $('#cancelConfirm');
  checkbox.addEventListener('change', () => { confirmBtn.disabled = !checkbox.checked; });
  confirmBtn.addEventListener('click', async () => {
    if (!checkbox.checked) return;
    await withLoading(confirmBtn, 'Cancelling…', async () => {
      try {
        await apiPost(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
          photographerInformed: true,
          reason: $('#cancelReason').value.trim(),
        });
        closeModal('cancelBackdrop');
        toast('Booking cancelled. No advance was due.');
        loadBookings();
        if (state.user?.role === 'ADMIN') loadAdmin();
      } catch (err) {
        $('#cancelMsg').innerHTML =
          `<div class="alert alert-error" role="alert">${esc(err.message)}</div>`;
      }
    });
  });
}

/* Reschedule flow — WAITING_LIST / CONFIRMED only. A confirmed move
   requires the photographer-informed confirmation (mirroring cancel);
   a waiting move needs none (₹0 paid, nobody assigned yet). Changing
   the day count reprices from the locked per-day package price, so the
   preview below is exact, not an estimate. */
function openReschedule(bookingId) {
  const booking = state.renderedBookings.find((x) => String(x.id) === String(bookingId))
    || state.myBookings.find((x) => String(x.id) === String(bookingId));
  if (!booking) { toast('That booking could not be found.', 'error'); return; }
  const confirmed = booking.status === 'CONFIRMED';
  const minDate = minBookingISO();
  const maxDate = addDaysISO(todayISO(), 730);
  const perDay = booking.packagePricePerDay
    || (booking.days ? Math.round(booking.totalPrice / booking.days) : booking.totalPrice);
  let days = Math.min(7, Math.max(1, booking.days || 1));
  const modal = $('#rescheduleModal');
  modal.innerHTML = `
    <div class="modal-close-row">
      <div><h2>Reschedule booking</h2>
      <p class="muted" style="margin-top:6px">${esc(booking.id)} · ${esc(occasionLabel(booking.eventType))} ·
        currently ${fmtDate(booking.startDate)} · ${booking.days} day${booking.days > 1 ? 's' : ''} ·
        ${inr(booking.totalPrice)}</p></div>
      <button type="button" class="icon-btn" data-rs-close aria-label="Close reschedule">${ICON.x}</button>
    </div>
    <form id="rsForm" novalidate>
      <div class="form-stack">
        <label for="rsDate">New start date</label>
        <input type="date" id="rsDate" min="${minDate}" max="${maxDate}" required
               value="${booking.startDate >= minDate ? esc(booking.startDate) : ''}">
        <p class="field-hint">Earliest start is tomorrow, ${fmtDate(minDate)} — photographers need at least one day's notice.</p>
        <p class="field-error" id="rsDateError"></p>

        <label id="rsDaysLabel">How many days?</label>
        <div class="stepper" role="group" aria-labelledby="rsDaysLabel">
          <button type="button" id="rsDaysMinus" aria-label="One day fewer">−</button>
          <output id="rsDaysOut" aria-live="polite"></output>
          <button type="button" id="rsDaysPlus" aria-label="One day more">+</button>
        </div>
        <p class="field-hint">Up to 7 days. ${esc(booking.packageTier)} package at ${inr(perDay)}/day — the price only changes if the day count does.</p>
      </div>

      <div class="rs-preview" id="rsPreview" aria-live="polite"></div>

      ${confirmed ? `
      <label class="check-row" for="rsInformed" style="margin-top:18px">
        <input type="checkbox" id="rsInformed">
        <span>Yes, I have informed ${esc(booking.assignedPhotographer || booking.photographerName)}
          about this date change.</span>
      </label>
      <p class="field-error" id="rsInformedError"></p>`
      : `<p class="pay-note" style="margin-top:18px">Still on the waiting list — moving the date is free,
          and ₹0 stays due until a photographer is assigned.</p>`}

      <div id="rsMsg"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-rs-close>Keep current dates</button>
        <button type="submit" class="btn btn-primary" id="rsSubmit">Reschedule booking</button>
      </div>
    </form>`;
  openModal('rescheduleBackdrop');
  $$('[data-rs-close]', modal).forEach((btn) =>
    btn.addEventListener('click', () => closeModal('rescheduleBackdrop')));

  const dateInput = $('#rsDate');
  const paint = () => {
    $('#rsDaysOut').innerHTML = `${days} <small>day${days > 1 ? 's' : ''}</small>`;
    $('#rsDaysMinus').disabled = days <= 1;
    $('#rsDaysPlus').disabled = days >= 7;
    const startDate = dateInput.value;
    const total = perDay * days;
    const advance = Math.round(total * 0.2);
    const changed = days !== booking.days;
    const sameSchedule = startDate === booking.startDate && !changed;
    const range = startDate
      ? (days > 1
        ? `${fmtDate(startDate)} – ${fmtDate(addDaysISO(startDate, days - 1))}`
        : fmtDate(startDate))
      : 'Pick a start date';
    $('#rsPreview').innerHTML = `
      <div class="summary-row"><span>New schedule</span><span>${range} · ${days} day${days > 1 ? 's' : ''}</span></div>
      <div class="summary-row"><span>${esc(booking.packageTier)} · ${inr(perDay)}/day × ${days}</span><span>${inr(total)}</span></div>
      ${changed ? `<div class="summary-row"><span>Price change</span><span>${
        total > booking.totalPrice ? '+' : '−'}${inr(Math.abs(total - booking.totalPrice))}
        <span class="muted">(was ${inr(booking.totalPrice)})</span></span></div>` : ''}
      <div class="summary-row"><span>Advance (20%)</span><span>${inr(advance)}${
        confirmed ? '' : ' <span class="muted">· ₹0 due now</span>'}</span></div>
      <div class="summary-row total"><span>Balance later</span><span>${inr(total - advance)}</span></div>
      ${sameSchedule && startDate
        ? '<p class="rs-same">That is the current schedule — pick a different date or day count to move it.</p>' : ''}`;
  };
  $('#rsDaysMinus').addEventListener('click', () => { days = Math.max(1, days - 1); paint(); });
  $('#rsDaysPlus').addEventListener('click', () => { days = Math.min(7, days + 1); paint(); });
  dateInput.addEventListener('change', () => {
    clearFieldError(dateInput, $('#rsDateError'));
    $('#rsMsg').innerHTML = '';
    paint();
  });
  paint();
  setTimeout(() => dateInput.focus({ preventScroll: true }), 70);

  $('#rsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const startDate = dateInput.value;
    let valid = true;
    if (!startDate) {
      showFieldError(dateInput, $('#rsDateError'), 'Please pick the new start date.');
      valid = false;
    } else if (startDate < minDate) {
      showFieldError(dateInput, $('#rsDateError'),
        `New date must be tomorrow (${fmtDate(minDate)}) or later.`);
      valid = false;
    } else if (startDate > maxDate) {
      showFieldError(dateInput, $('#rsDateError'), 'New date must be within the next two years.');
      valid = false;
    } else if (startDate === booking.startDate && days === booking.days) {
      showFieldError(dateInput, $('#rsDateError'),
        'The booking is already on those dates — pick a different date or day count.');
      valid = false;
    } else clearFieldError(dateInput, $('#rsDateError'));

    const informed = confirmed ? $('#rsInformed') : null;
    if (confirmed && !informed.checked) {
      showFieldError(informed, $('#rsInformedError'),
        'Please confirm the photographer has been informed first.');
      valid = false;
    } else if (confirmed) clearFieldError(informed, $('#rsInformedError'));
    if (!valid) {
      (dateInput.classList.contains('invalid') ? dateInput : informed)?.focus();
      return;
    }

    await withLoading($('#rsSubmit'), 'Rescheduling…', async () => {
      try {
        const payload = { startDate, days };
        if (confirmed) payload.photographerInformed = true;
        const data = await apiPost(
          `/api/bookings/${encodeURIComponent(bookingId)}/reschedule`, payload);
        const moved = data.booking ? normaliseBooking(data.booking) : null;
        closeModal('rescheduleBackdrop');
        toast(`Booking ${bookingId} moved to ${fmtDate(moved?.startDate || startDate)}${
          (moved?.days || days) > 1 ? ` · ${moved?.days || days} days` : ''}.`);
        /* List re-renders, so land focus on the moved booking's card. */
        loadBookings().then(() => document
          .querySelector(`[data-invoice="${CSS.escape(String(bookingId))}"]`)
          ?.focus({ preventScroll: true }));
        if (state.user?.role === 'ADMIN') loadAdmin();
      } catch (err) {
        /* 409 = date clash; the server message names the booked day. */
        $('#rsMsg').innerHTML =
          `<div class="alert alert-error" role="alert">${esc(err.message)}${
            err.status === 409 ? ' Try another start date or fewer days.' : ''}</div>`;
      }
    });
  });
}

/* Change password — the server revokes every older token and returns a
   fresh one, which we store so this session continues seamlessly. */
function openChangePassword() {
  if (!state.user) { openAuth('Sign in first, then change your password.'); return; }
  const modal = $('#passwordModal');
  const passwordField = (id, label, autocomplete, placeholder) => `
    <label for="${id}">${label}</label>
    <div class="password-wrap">
      <input type="password" id="${id}" autocomplete="${autocomplete}"
             placeholder="${placeholder}" maxlength="128" required>
      <button type="button" class="password-toggle" data-toggle-password="${id}"
              aria-pressed="false" aria-label="Show ${label.toLowerCase()}">Show</button>
    </div>`;
  modal.innerHTML = `
    <div class="modal-close-row">
      <div><h2>Change password</h2>
      <p class="muted" style="margin-top:6px">For ${esc(state.user.email || 'your account')}.
        Other sessions will be signed out.</p></div>
      <button type="button" class="icon-btn" data-cp-close aria-label="Close change password">${ICON.x}</button>
    </div>
    <form id="cpForm" novalidate>
      <div class="form-stack">
        ${passwordField('cpCurrent', 'Current password', 'current-password', 'Your current password')}
        <p class="field-error" id="cpCurrentError"></p>
        ${passwordField('cpNew', 'New password', 'new-password', '8+ characters')}
        <p class="field-hint" id="cpHint" aria-live="polite">At least 8 characters — longer is stronger. Avoid common passwords.</p>
        <p class="field-error" id="cpNewError"></p>
        ${passwordField('cpConfirm', 'Confirm new password', 'new-password', 'Type it once more')}
        <p class="field-error" id="cpConfirmError"></p>
      </div>
      <div id="cpMsg"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-cp-close>Cancel</button>
        <button type="submit" class="btn btn-primary" id="cpSubmit">Change password</button>
      </div>
    </form>`;
  openModal('passwordBackdrop');
  lastFocusedBeforeModal = $('#userChip'); // menu item is hidden by now
  $$('[data-cp-close]', modal).forEach((btn) =>
    btn.addEventListener('click', () => closeModal('passwordBackdrop')));
  $$('[data-toggle-password]', modal).forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.togglePassword);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
      btn.setAttribute('aria-pressed', String(show));
      btn.setAttribute('aria-label',
        `${show ? 'Hide' : 'Show'} ${btn.getAttribute('aria-label').replace(/^(Show|Hide) /, '')}`);
      input.focus({ preventScroll: true });
    });
  });
  const newInput = $('#cpNew');
  newInput.addEventListener('input', () => {
    const len = newInput.value.length;
    $('#cpHint').textContent = len >= 12
      ? 'Good length — that is a strong start.'
      : len >= 8
        ? 'Length looks good — a few more characters makes it stronger.'
        : `At least 8 characters${len ? ` (${8 - len} more to go)` : ''} — longer is stronger.`;
    clearFieldError(newInput, $('#cpNewError'));
  });
  setTimeout(() => $('#cpCurrent')?.focus({ preventScroll: true }), 70);

  $('#cpForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const current = $('#cpCurrent');
    const next = $('#cpNew');
    const confirm = $('#cpConfirm');
    let valid = true;
    if (!current.value) {
      showFieldError(current, $('#cpCurrentError'), 'Enter your current password.');
      valid = false;
    } else clearFieldError(current, $('#cpCurrentError'));
    if (next.value.length < 8) {
      showFieldError(next, $('#cpNewError'), 'New password needs at least 8 characters.');
      valid = false;
    } else if (!next.value.trim()) {
      showFieldError(next, $('#cpNewError'), 'New password cannot be only spaces.');
      valid = false;
    } else if (next.value === current.value) {
      showFieldError(next, $('#cpNewError'),
        'New password must be different from the current password.');
      valid = false;
    } else clearFieldError(next, $('#cpNewError'));
    if (confirm.value !== next.value) {
      showFieldError(confirm, $('#cpConfirmError'), 'The two new passwords do not match.');
      valid = false;
    } else clearFieldError(confirm, $('#cpConfirmError'));
    if (!valid) {
      modal.querySelector('input.invalid')?.focus();
      return;
    }

    await withLoading($('#cpSubmit'), 'Changing…', async () => {
      try {
        const data = await apiPost('/api/auth/change-password', {
          currentPassword: current.value,
          newPassword: next.value,
        });
        closeModal('passwordBackdrop');
        /* Store the fresh token — every older token is now revoked. */
        setUser(data.user || state.user, data.token || state.token);
        toast(data.message || 'Password changed. Other sessions have been signed out.');
      } catch (err) {
        if (err.status === 401) {
          showFieldError(current, $('#cpCurrentError'), err.message);
          current.focus();
          current.select();
        } else {
          $('#cpMsg').innerHTML =
            `<div class="alert alert-error" role="alert">${esc(err.message)}</div>`;
        }
      }
    });
  });
}

function initBookings() {
  $('#bookingRefresh').addEventListener('click', () => loadBookings());
  $('#bookingSearchBtn').addEventListener('click', searchBookingById);
  $('#bookingSearch').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') searchBookingById();
  });
  $('#bookingSearch').addEventListener('input', debounce(() => {
    if (!$('#bookingSearch').value.trim()) renderBookings(state.myBookings);
  }, 300));
}

/* ── 15. Admin dashboard ──────────────────────────────────────────────── */
/* bookingsByCity / revenueByMonth may arrive as {label: value} maps or
   [{city|month|label, count|revenue|value}] arrays — accept both. */
function normaliseSeries(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((row) => ({
      label: row.city || row.month || row.label || row.name || '—',
      value: Number(row.count ?? row.revenue ?? row.value ?? row.total) || 0,
    }));
  }
  if (typeof raw === 'object') {
    return Object.entries(raw).map(([label, value]) => ({
      label, value: Number(value?.count ?? value?.revenue ?? value) || 0,
    }));
  }
  return [];
}
function barChartHTML(title, subtitle, series, formatValue) {
  const max = Math.max(1, ...series.map((s) => s.value));
  return `
  <div class="chart-card">
    <h3>${esc(title)}</h3><p class="chart-sub">${esc(subtitle)}</p>
    ${series.length ? `<div class="bar-chart">${series.map((s) => `
      <div class="bar-row">
        <span class="bar-label" title="${esc(s.label)}">${esc(s.label)}</span>
        <span class="bar-track"><span class="bar-fill" data-bar-fill="${Math.round((s.value / max) * 100)}"></span></span>
        <span class="bar-value">${esc(formatValue(s.value))}</span>
      </div>`).join('')}</div>`
    : '<p class="chart-empty">No data yet — confirmed bookings will appear here.</p>'}
  </div>`;
}
function paintBars(root = document) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    $$('[data-bar-fill]', root).forEach((bar) => { bar.style.transform = `scaleX(${(Number(bar.dataset.barFill)||0)/100})`; });
  }));
}

async function loadAdmin() {
  if (!state.user || String(state.user.role).toUpperCase() !== 'ADMIN') return;
  /* Assign dropdowns need the full roster even if admin loads first. */
  if (!state.allPhotographers.length && !state.demoMode) {
    try {
      const data = await api('/api/photographers?sort=rating');
      state.allPhotographers = (data.photographers || [])
        .map(normalisePhotographer).filter(Boolean);
    } catch { /* waiting table still renders; assign retries on refresh */ }
  }
  if (!$('#adminStats').children.length) {
    $('#adminStats').innerHTML = Array.from({ length: 3 },
      () => '<div class="shimmer" style="height:112px;border-radius:var(--r-xl)" aria-hidden="true"></div>').join('');
    $('#adminStats').setAttribute('aria-busy', 'true');
  }
  let stats = {};
  let bookings = [];
  let notifications = [];
  try {
    const [statsData, bookingsData, notifData] = await Promise.all([
      api('/api/admin/stats').catch(() => null),
      api('/api/admin/bookings').catch(() => null),
      api('/api/admin/notifications').catch(() => null),
    ]);
    $('#adminStats').removeAttribute('aria-busy');
    if (!statsData && !bookingsData && !notifData) {
      /* Every endpoint failed: an error state, not a dashboard of zeros. */
      $('#adminStats').innerHTML = '';
      $('#adminCharts').innerHTML = '';
      $('#adminWaiting').innerHTML = `
        <div class="empty-state" role="alert" style="margin-top:14px">
          <h3>We couldn't load the dashboard</h3>
          <p>Check your connection, then try again.</p>
          <button type="button" class="btn btn-primary" id="adminRetry">Try again</button>
        </div>`;
      $('#adminList').innerHTML = '';
      $('#adminNotifications').innerHTML = '';
      $('#adminRetry').addEventListener('click', loadAdmin);
      return;
    }
    const safeStats = statsData || {};
    const safeBookings = bookingsData || {};
    const safeNotifs = notifData || {};
    stats = safeStats.stats || safeStats || {};
    bookings = (safeBookings.bookings || safeBookings || []).map(normaliseBooking);
    notifications = safeNotifs.notifications || safeNotifs || [];
    if (safeBookings.stats && !Object.keys(stats).length) stats = safeBookings.stats;
  } catch (err) {
    toast(err.message, 'error');
    return;
  }
  renderAdminStats(stats, bookings);
  renderAdminCharts(stats, bookings);
  renderAdminWaiting(bookings);
  renderAdminBookings(bookings);
  renderAdminNotifications(Array.isArray(notifications) ? notifications : []);
  loadBlockedDates();
}

function renderAdminStats(stats, bookings) {
  const waiting = stats.waiting ?? bookings.filter((b) =>
    ['WAITING', 'WAITING_LIST'].includes(b.status)).length;
  const confirmed = stats.confirmed ?? bookings.filter((b) =>
    ['CONFIRMED', 'ASSIGNED', 'COMPLETED'].includes(b.status)).length;
  const cancelled = stats.cancelled ?? bookings.filter((b) => b.status === 'CANCELLED').length;
  const revenue = stats.revenue ?? bookings
    .filter((b) => ['CONFIRMED', 'COMPLETED'].includes(b.status))
    .reduce((sum, b) => sum + b.totalPrice, 0);
  const advanceDue = stats.advanceDue ?? bookings
    .filter((b) => ['CONFIRMED', 'ASSIGNED'].includes(b.status))
    .reduce((sum, b) => sum + b.advanceAmount, 0);
  const cards = [
    { value: numIN(waiting), label: 'Waiting for assignment', sub: 'Needs a photographer' },
    { value: numIN(confirmed), label: 'Confirmed', sub: 'Dates locked in' },
    { value: numIN(cancelled), label: 'Cancelled', sub: 'All time' },
    { value: inr(revenue), label: 'Confirmed revenue', sub: 'Total booking value' },
    { value: inr(advanceDue), label: 'Advance due (20%)', sub: 'After assignment' },
  ];
  $('#adminStats').innerHTML = cards.map((c) => `
    <div class="stat"><strong>${esc(c.value)}</strong><span>${esc(c.label)}</span>
    <span class="stat-sub">${esc(c.sub)}</span></div>`).join('');
}

function renderAdminCharts(stats, bookings) {
  let byCity = normaliseSeries(stats.bookingsByCity);
  if (!byCity.length && bookings.length) {
    const counts = {};
    bookings.forEach((b) => { if (b.city) counts[b.city] = (counts[b.city] || 0) + 1; });
    byCity = normaliseSeries(counts).sort((a, b) => b.value - a.value);
  }
  let byMonth = normaliseSeries(stats.revenueByMonth);
  if (!byMonth.length && bookings.length) {
    const sums = {};
    bookings.filter((b) => ['CONFIRMED', 'COMPLETED'].includes(b.status)).forEach((b) => {
      const key = String(b.startDate || '').slice(0, 7);
      if (key) sums[key] = (sums[key] || 0) + b.totalPrice;
    });
    byMonth = normaliseSeries(sums).sort((a, b) => a.label.localeCompare(b.label))
      .map((row) => ({
        ...row,
        label: new Date(row.label + '-02T00:00:00')
          .toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
      }));
  }
  $('#adminCharts').innerHTML =
    barChartHTML('Bookings by city', 'Where celebrations are happening', byCity, (v) => numIN(v))
    + barChartHTML('Revenue by month', 'Confirmed booking value', byMonth, (v) => inr(v));
  paintBars($('#adminCharts'));
}

function adminTableHTML(bookings, { assignable = false } = {}) {
  if (!bookings.length) {
    return `<div class="empty-state" style="margin-top:14px">
      <h3>${assignable ? 'Nothing waiting — all caught up' : 'No bookings yet'}</h3>
      <p>${assignable
        ? 'New requests will appear here for assignment.'
        : 'When customers book, their requests will appear here.'}</p></div>`;
  }
  const photographerOptions = (selectedName) => state.allPhotographers
    .map((p) => `<option ${p.name === selectedName ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  return `
  <div class="table-wrap"><table class="admin-table">
    <thead><tr>
      <th scope="col">Booking</th><th scope="col">Customer</th><th scope="col">Photographer</th>
      <th scope="col">Event</th><th scope="col">Package</th><th scope="col">Total</th>
      <th scope="col">Status</th>${assignable ? '<th scope="col">Assign</th>' : ''}
    </tr></thead>
    <tbody>${bookings.map((b) => `
      <tr>
        <td><span class="cell-strong">${esc(b.id)}</span>
            <span class="cell-sub">${fmtDate(b.startDate)} · ${b.days} day${b.days > 1 ? 's' : ''}</span></td>
        <td>${esc(b.customerName || '—')}<span class="cell-sub">${esc(b.mobile || '')}</span></td>
        <td>${esc(b.assignedPhotographer || b.photographerName)}</td>
        <td>${esc(occasionLabel(b.eventType))}<span class="cell-sub">${esc(b.city)}${b.venue ? ` · ${esc(b.venue)}` : ''}</span></td>
        <td>${esc(b.packageTier)}</td>
        <td><span class="cell-strong">${inr(b.totalPrice)}</span>
            <span class="cell-sub">Advance ${inr(b.advanceAmount)}</span></td>
        <td><span class="status ${esc(b.status)}">${esc(STATUS_LABEL[b.status] || b.status)}</span></td>
        ${assignable ? `<td><div class="assign-row">
            <label class="sr-only" for="assign-${esc(b.id)}">Photographer for booking ${esc(b.id)}</label>
            <select id="assign-${esc(b.id)}" data-assign-select="${esc(b.id)}">
              ${photographerOptions(b.photographerName)}
            </select>
            <button type="button" class="btn btn-primary btn-sm" data-assign="${esc(b.id)}">
              Assign &amp; confirm</button>
          </div></td>` : ''}
      </tr>`).join('')}
    </tbody></table></div>`;
}

function renderAdminWaiting(bookings) {
  const waiting = bookings.filter((b) => ['WAITING', 'WAITING_LIST'].includes(b.status));
  $('#adminWaiting').innerHTML = adminTableHTML(waiting, { assignable: true });
  $$('[data-assign]').forEach((btn) => btn.addEventListener('click', async () => {
    const bookingId = btn.dataset.assign;
    const select = document.querySelector(`[data-assign-select="${CSS.escape(bookingId)}"]`);
    const assignedPhotographer = select?.value || '';
    await withLoading(btn, 'Assigning…', async () => {
      try {
        await apiPost(`/api/admin/bookings/${encodeURIComponent(bookingId)}/assign`,
          { assignedPhotographer });
        toast(`${assignedPhotographer} assigned — booking ${bookingId} confirmed.`);
        loadAdmin();
        loadBookings({ silent: true });
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }));
}
function renderAdminBookings(bookings) {
  $('#adminList').innerHTML = adminTableHTML(bookings);
}
function renderAdminNotifications(notifications) {
  const wrap = $('#adminNotifications');
  if (!notifications.length) {
    wrap.innerHTML = `<div class="empty-state" style="margin-top:14px">
      <h3>No notifications yet</h3>
      <p>Booking requests, assignments and cancellations will be logged here.</p></div>`;
    return;
  }
  wrap.innerHTML = `<div class="notification-list">${notifications.slice(0, 30).map((n) => {
    const title = n.title || n.type || n.event || 'Notification';
    const body = n.message || n.body || n.detail || '';
    const when = n.createdAt || n.time || n.timestamp || '';
    return `<div class="notification">
      <span class="notification-icon" aria-hidden="true">${ICON.bell}</span>
      <span><strong>${esc(String(title).replace(/_/g, ' '))}</strong>
      ${body ? `<p>${esc(body)}</p>` : ''}</span>
      ${when ? `<time>${esc(fmtDateTime(when))}</time>` : ''}
    </div>`;
  }).join('')}</div>`;
}
/* ── Admin: photographer blocked dates (leave / unavailable days) ──────
   Blocked dates merge into the public bookedDates server-side, so a
   blocked day simply looks booked to customers. We also mirror the
   change into the local roster cache so an open profile calendar is
   right without a refetch. */
function blockedPhotographer() {
  return state.allPhotographers.find(
    (p) => String(p.id) === String(state.adminBlockedPhotographerId)) || null;
}
function syncLocalBookedDate(photographerId, date, blocked) {
  [...state.allPhotographers, ...state.photographers].forEach((p) => {
    if (String(p.id) !== String(photographerId)) return;
    p.bookedDates = blocked
      ? [...new Set([...(p.bookedDates || []), date])].sort()
      : (p.bookedDates || []).filter((d) => d !== date);
  });
}
function renderBlockedPhotographerOptions() {
  const select = $('#blockedPhotographer');
  if (!select) return;
  const people = state.allPhotographers.filter((p) => !p.demo);
  if (!people.some((p) => String(p.id) === String(state.adminBlockedPhotographerId))) {
    state.adminBlockedPhotographerId = people[0] ? String(people[0].id) : '';
  }
  select.innerHTML = people.length
    ? people.map((p) => `<option value="${esc(p.id)}"${
        String(p.id) === String(state.adminBlockedPhotographerId) ? ' selected' : ''
      }>${esc(p.name)}${p.city ? ` · ${esc(p.city)}` : ''}</option>`).join('')
    : '<option value="">No photographers available</option>';
  const disabled = !people.length;
  select.disabled = disabled;
  $('#blockedDate').disabled = disabled;
  $('#blockedReason').disabled = disabled;
  $('#blockedAdd').disabled = disabled;
}
function paintBlockedList(rows) {
  const list = $('#blockedList');
  const person = blockedPhotographer();
  const name = person ? person.name : 'This photographer';
  if (!rows.length) {
    list.innerHTML = `
      <div class="blocked-empty">
        <h4>No blocked dates for ${esc(name)}</h4>
        <p>Every free day is bookable. Block a date above when they are on leave.</p>
      </div>`;
    return;
  }
  const today = todayISO();
  list.innerHTML = `
    <p class="blocked-count">${rows.length} blocked date${rows.length > 1 ? 's' : ''}
      for ${esc(name)}</p>
    <ul class="blocked-list">${rows.map((row) => {
      const date = String(row.date || '');
      const past = date < today;
      const weekday = date
        ? new Date(date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long' })
        : '';
      return `<li class="blocked-row${past ? ' is-past' : ''}">
        <span class="blocked-date"><strong>${fmtDate(date)}</strong>
          <small>${esc(weekday)}${row.reason ? ` · ${esc(row.reason)}` : ' · No reason given'}</small></span>
        ${past ? '<span class="blocked-chip">Past</span>' : ''}
        <button type="button" class="btn btn-ghost btn-sm" data-unblock="${esc(date)}"
                aria-label="Remove blocked date ${fmtDate(date)} for ${esc(name)}">Remove</button>
      </li>`;
    }).join('')}</ul>`;
  $$('[data-unblock]', list).forEach((btn) =>
    btn.addEventListener('click', () => removeBlockedDate(btn.dataset.unblock, btn)));
}
async function loadBlockedDates() {
  const list = $('#blockedList');
  if (!list) return;
  renderBlockedPhotographerOptions();
  const photographerId = state.adminBlockedPhotographerId;
  if (!photographerId) {
    list.innerHTML = `
      <div class="blocked-empty">
        <h4>No photographers to manage yet</h4>
        <p>Once the roster loads, pick a photographer to see their blocked dates.</p>
      </div>`;
    return;
  }
  const requestId = ++state.blockedRequestId;
  list.setAttribute('aria-busy', 'true');
  list.innerHTML = '<p class="blocked-placeholder">Loading blocked dates…</p>';
  try {
    const data = await api(
      `/api/admin/photographers/${encodeURIComponent(photographerId)}/blocked-dates`);
    if (requestId !== state.blockedRequestId) return;
    paintBlockedList(Array.isArray(data.blockedDates) ? data.blockedDates : []);
  } catch (err) {
    if (requestId !== state.blockedRequestId) return;
    list.innerHTML = `
      <div class="blocked-empty" role="alert">
        <h4>We couldn't load blocked dates</h4>
        <p>${esc(err.message)}</p>
        <button type="button" class="btn btn-primary btn-sm" id="blockedRetry">Try again</button>
      </div>`;
    $('#blockedRetry').addEventListener('click', loadBlockedDates);
  } finally {
    if (requestId === state.blockedRequestId) list.removeAttribute('aria-busy');
  }
}
async function addBlockedDate() {
  const photographerId = state.adminBlockedPhotographerId;
  const dateInput = $('#blockedDate');
  const reasonInput = $('#blockedReason');
  const msg = $('#blockedMsg');
  const date = dateInput.value;
  const minDate = minBookingISO();
  if (!photographerId) {
    msg.innerHTML = '<div class="alert alert-error" role="alert">Pick a photographer first.</div>';
    return;
  }
  if (!date || date < minDate) {
    msg.innerHTML = `<div class="alert alert-error" role="alert">Pick a date from tomorrow
      (${fmtDate(minDate)}) onwards — past and same-day dates cannot be blocked.</div>`;
    dateInput.focus();
    return;
  }
  if (date > addDaysISO(todayISO(), 730)) {
    msg.innerHTML = '<div class="alert alert-error" role="alert">Blocked dates must be within the next two years.</div>';
    dateInput.focus();
    return;
  }
  const person = blockedPhotographer();
  await withLoading($('#blockedAdd'), 'Blocking…', async () => {
    try {
      const payload = { date };
      const reason = reasonInput.value.trim();
      if (reason) payload.reason = reason;
      const data = await apiPost(
        `/api/admin/photographers/${encodeURIComponent(photographerId)}/blocked-dates`,
        payload);
      syncLocalBookedDate(photographerId, date, true);
      paintBlockedList(Array.isArray(data.blockedDates) ? data.blockedDates : []);
      dateInput.value = '';
      reasonInput.value = '';
      msg.innerHTML = '';
      toast(data.added === 0
        ? `${fmtDate(date)} was already blocked for ${person?.name || 'this photographer'}.`
        : `${fmtDate(date)} blocked for ${person?.name || 'this photographer'} — customers now see it as unavailable.`,
        data.added === 0 ? 'info' : 'success');
    } catch (err) {
      /* 409 = a real booking sits on that date; message says so. */
      msg.innerHTML =
        `<div class="alert alert-error" role="alert">${esc(err.message)}</div>`;
    }
  });
}
async function removeBlockedDate(date, btn) {
  const photographerId = state.adminBlockedPhotographerId;
  const person = blockedPhotographer();
  await withLoading(btn, 'Removing…', async () => {
    try {
      const data = await api(
        `/api/admin/photographers/${encodeURIComponent(photographerId)}`
        + `/blocked-dates/${encodeURIComponent(date)}`,
        { method: 'DELETE' });
      syncLocalBookedDate(photographerId, date, false);
      paintBlockedList(Array.isArray(data.blockedDates) ? data.blockedDates : []);
      $('#blockedMsg').innerHTML = '';
      toast(`${fmtDate(date)} is bookable again for ${person?.name || 'this photographer'}.`);
      /* The clicked Remove button was re-rendered away — land focus
         on the list instead of dropping it to <body>. */
      $('#blockedList').focus({ preventScroll: true });
    } catch (err) {
      $('#blockedMsg').innerHTML =
        `<div class="alert alert-error" role="alert">${esc(err.message)}</div>`;
    }
  });
}

function initAdmin() {
  $('#adminRefresh').addEventListener('click', loadAdmin);
  const dateInput = $('#blockedDate');
  dateInput.min = minBookingISO();
  dateInput.max = addDaysISO(todayISO(), 730);
  $('#blockedPhotographer').addEventListener('change', (e) => {
    state.adminBlockedPhotographerId = e.target.value;
    $('#blockedMsg').innerHTML = '';
    loadBlockedDates();
  });
  $('#blockedForm').addEventListener('submit', (e) => {
    e.preventDefault();
    addBlockedDate();
  });
}

/* ── 16. Global keyboard + focus trap ─────────────────────────────────── */
function initKeyboard() {
  document.addEventListener('keydown', (e) => {
    if (!$('#lightbox').classList.contains('hidden')) {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') stepLightbox(-1);
      else if (e.key === 'ArrowRight') stepLightbox(1);
      else if (e.key === 'Home') { lightboxState.index = 0; paintLightbox(); }
      else if (e.key === 'End') { lightboxState.index = lightboxState.items.length - 1; paintLightbox(); }
      else if (e.key === 'Tab') {
        const btns = $$('#lightbox button').filter((b) => b.style.visibility !== 'hidden');
        if (!btns.length) return;
        const first = btns[0]; const last = btns[btns.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      return;
    }
    if (e.key === 'Escape') {
      if (!$('#passwordBackdrop').classList.contains('hidden')) closeModal('passwordBackdrop');
      else if (!$('#rescheduleBackdrop').classList.contains('hidden')) closeModal('rescheduleBackdrop');
      else if (!$('#invoiceBackdrop').classList.contains('hidden')) closeModal('invoiceBackdrop');
      else if (!$('#cancelBackdrop').classList.contains('hidden')) closeModal('cancelBackdrop');
      else if (!$('#authBackdrop').classList.contains('hidden')) closeModal('authBackdrop');
      else if (!$('#compareBackdrop').classList.contains('hidden')) closeModal('compareBackdrop');
      else if (!$('#profileBackdrop').classList.contains('hidden')) closeProfile();
      else if (!$('#userMenu').classList.contains('hidden')) {
        $('#userMenu').classList.add('hidden');
        $('#userChip').setAttribute('aria-expanded', 'false');
        $('#userChip').focus();
      } else if ($('#mainNav').classList.contains('open')) {
        $('#mainNav').classList.remove('open');
        $('#navToggle').setAttribute('aria-expanded', 'false');
        $('#navToggle').setAttribute('aria-label', 'Open menu');
        $('#navToggle').focus();
      }
      return;
    }
    /* Keep Tab inside the topmost open modal. */
    if (e.key === 'Tab' && anyModalOpen()) {
      const open = $$('.modal-backdrop:not(.hidden)').pop();
      if (!open) return;
      const focusables = $$(
        'button:not([disabled]),input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])',
        open).filter((el) => el.getClientRects().length
          && getComputedStyle(el).visibility !== 'hidden');
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      /* If focus escaped the dialog (e.g. the focused node was
         re-rendered away), Tab pulls it back inside instead of
         wandering the page behind the modal. */
      if (!open.contains(document.activeElement)) {
        e.preventDefault(); (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
  });
}


/* ── V5 pointer light: cursor-follow specular on cards + glass ──────
   Desktop fine-pointer only, rAF-throttled, transform/opacity-free
   (writes --mx/--my custom properties consumed by gradients).
   Disabled for touch and prefers-reduced-motion. */
function initPointerLight() {
  if (reducedMotion()) return;
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let frame = 0; let target = null; let x = 0; let y = 0;
  document.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('.card,.filter-bar,.hero-search,.booking-card,.compare-drawer-inner,.collage-card,.site-header,.modal,.profile-head,.toast');
    if (!el) return;
    target = el; x = e.clientX; y = e.clientY;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!target) return;
      const r = target.getBoundingClientRect();
      target.style.setProperty('--mx', `${((x - r.left) / r.width * 100).toFixed(1)}%`);
      target.style.setProperty('--my', `${((y - r.top) / r.height * 100).toFixed(1)}%`);
    });
  }, { passive: true });
}


/* ── V5 scroll story (halvo reference) ─────────────────────────────
   One rAF loop, transform/opacity only. The photo arc sweeps
   diagonally through the hero as you scroll (cards rotate, lift and
   settle like a ribbon), the giant wordmark drifts opposite, and the
   hero copy eases away. Stops past the hero; off for reduced-motion. */
function initEditorial() {
  const hero = $('.hero');
  const track = $('#photoArcTrack');
  const arc = track?.closest('.photo-arc') || $('.photo-arc');
  /* The arc is decoration: it must never cover or block the search. */
  if (arc) { arc.style.pointerEvents = 'none'; arc.setAttribute('aria-hidden', 'true'); }
  if (reducedMotion() || !track) return;
  const figs = $$('figure', track);
  const word = $('.hero-wordmark');
  const copy = $('.hero-copy');
  const base = figs.map((fig) => ({
    r: parseFloat(fig.style.getPropertyValue('--r')) || 0,
    y: parseFloat(fig.style.getPropertyValue('--y')) || 0,
  }));
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  /* Cached geometry: refreshed on resize only, never read per frame. */
  let vh = window.innerHeight || 1;
  let heroH = hero ? hero.offsetHeight : vh;
  let heroRect = null;
  const measure = () => {
    vh = window.innerHeight || 1;
    heroH = hero ? hero.offsetHeight : vh;
    heroRect = hero ? hero.getBoundingClientRect() : null;
    if (heroRect) heroRect = { left: heroRect.left, top: heroRect.top + window.scrollY,
      width: heroRect.width, height: heroRect.height };
  };
  measure();
  let frame = 0;
  let mouseX = 0; let mouseY = 0;
  let depthX = 0; let depthY = 0;
  let smoothT = 0;               /* eased scroll progress = fluid inertia */
  let idleTimer = 0;
  const render = () => {
    frame = 0;
    if (window.scrollY > heroH + vh * 0.4 && Math.abs(smoothT - 1) < 0.001) {
      document.documentElement.classList.remove('fluid-live');
      return; /* past hero: rest, no rAF loop */
    }
    document.documentElement.classList.add('fluid-live');
    const target = Math.min(1, Math.max(0, window.scrollY / Math.max(1, heroH)));
    /* Lerp toward the real scroll position: decorative layers glide
       with gentle inertia while the page scroll itself is untouched
       (no scroll-jacking, no fighting the user). */
    smoothT += (target - smoothT) * 0.085;
    if (Math.abs(target - smoothT) < 0.0004) smoothT = target;
    const ease = 1 - Math.pow(1 - smoothT, 3);
    depthX += (mouseX - depthX) * 0.08;
    depthY += (mouseY - depthY) * 0.08;
    track.style.transform =
      `translate3d(${(-ease * 54 + depthX * -16).toFixed(1)}px,`
      + `${(ease * 30 + depthY * -9).toFixed(1)}px,0) `
      + `rotate(${(-ease * 1.6 + depthX * 0.5).toFixed(2)}deg)`;
    figs.forEach((fig, i) => {
      const c = i - (figs.length - 1) / 2;
      const rot = base[i].r + c * ease * 1.9 + depthX * c * 0.4;
      const lift = base[i].y + Math.abs(c) * ease * 12 - ease * 10
        + depthY * (7 - Math.abs(c) * 1.6);
      const shift = depthX * c * 5;
      const scale = 1 + ease * 0.03 - Math.abs(c) * ease * 0.006;
      fig.style.transform =
        `rotate(${rot.toFixed(2)}deg) translate3d(${shift.toFixed(1)}px,`
        + `${lift.toFixed(1)}px,0) scale(${scale.toFixed(3)})`;
    });
    if (word) {
      word.style.transform =
        `translate3d(${(ease * 48 + depthX * 20).toFixed(1)}px,`
        + `${(ease * 60 + depthY * 12).toFixed(1)}px,0)`;
    }
    if (copy) {
      copy.style.transform = `translate3d(0,${(-ease * 16).toFixed(1)}px,0)`;
      copy.style.opacity = '1';
    }
    const settling = Math.abs(target - smoothT) > 0.0004
      || Math.abs(mouseX - depthX) > 0.001 || Math.abs(mouseY - depthY) > 0.001;
    if (settling) frame = requestAnimationFrame(render);
    else {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() =>
        document.documentElement.classList.remove('fluid-live'), 240);
    }
  };
  const queue = () => { if (!frame) frame = requestAnimationFrame(render); };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', () => { measure(); queue(); }, { passive: true });
  if (finePointer && hero) {
    hero.addEventListener('pointermove', (e) => {
      if (!heroRect) measure();
      mouseX = Math.max(-1, Math.min(1, ((e.clientX - heroRect.left) / heroRect.width) * 2 - 1));
      mouseY = Math.max(-1, Math.min(1,
        ((e.clientY + window.scrollY - heroRect.top) / heroRect.height) * 2 - 1));
      queue();
    }, { passive: true });
    hero.addEventListener('pointerleave', () => { mouseX = 0; mouseY = 0; queue(); });
  }
  render();
}

/* ── 17. Init ─────────────────────────────────────────────────────────── */
async function init() {
  initTheme();
  initHeader();
  initHeroSearch();
  initFilters();
  initRecent();
  initCompare();
  initLightbox();
  initAuth();
  initBookings();
  initAdmin();
  initKeyboard();
  initPointerLight();
  initHeroReveal();
  initOccasionFirst();
  initEditorial();
  observeReveals();
  renderAuthUI();

  await loadMeta();
  syncFilterUI();
  await loadPhotographers();
  if (state.demoMode) {
    toast('Demo mode — backend not connected yet, showing sample photographers.', 'info');
  }
  verifySession();

  /* Deep link: #ph-<id> opens that photographer directly. */
  if (location.hash.startsWith('#ph-')) {
    openProfile(decodeURIComponent(location.hash.slice(4)));
  }
  window.addEventListener('hashchange', () => {
    if (location.hash.startsWith('#ph-') && !state.profile) {
      openProfile(decodeURIComponent(location.hash.slice(4)));
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  init().catch((err) => {
    console.error(err);
    toast('Something hiccuped while loading. Please refresh.', 'error');
  });
});
