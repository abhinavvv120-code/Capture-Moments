/* ════════════════════════════════════════════════════════════════════════
   CaptureMoments V4 — Frontend application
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
    12. Auth                      13. My Bookings + cancel flow
    14. Admin dashboard           15. Keyboard / focus management, init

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
  if (/^https?:\/\//i.test(u) || u.startsWith('/')) return esc(u);
  return '';
}

/** ₹ with Indian digit grouping: 125000 → ₹1,25,000 */
const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const numIN = (n) => (Number(n) || 0).toLocaleString('en-IN');

/** '2026-12-25' / ISO timestamp → '25 Dec 2026' (en-IN). */
function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(String(value).length === 10 ? value + 'T00:00:00' : value);
  if (Number.isNaN(d.getTime())) return esc(value);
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
  'Wedding', 'Engagement', 'Reception', 'Birthday', 'Baby Shower',
  'Housewarming', 'Corporate', 'Portrait', 'Pre-Wedding', 'Festival',
];
/* Shown ONLY if the API is unreachable, so the design never renders as a
   broken empty page during a demo. A toast says so plainly. */
const FALLBACK_PHOTOGRAPHERS = [
  ['Aarav Reddy', 'Tirupati', 4.9, 132, 28000, ['Wedding', 'Reception']],
  ['Priya Nair', 'Kochi', 4.8, 98, 24000, ['Wedding', 'Portrait']],
  ['Karthik Rao', 'Hyderabad', 4.9, 176, 35000, ['Wedding', 'Pre-Wedding']],
  ['Sneha Kulkarni', 'Bengaluru', 4.7, 84, 22000, ['Birthday', 'Baby Shower']],
  ['Vikram Mehta', 'Mumbai', 4.8, 210, 45000, ['Corporate', 'Wedding']],
  ['Ananya Iyer', 'Chennai', 4.9, 121, 27000, ['Engagement', 'Wedding']],
  ['Rohan Singh', 'Jaipur', 4.6, 67, 20000, ['Pre-Wedding', 'Portrait']],
  ['Meera Joshi', 'Udaipur', 4.8, 93, 32000, ['Wedding', 'Engagement']],
  ['Diego Fernandes', 'Goa', 4.7, 76, 26000, ['Wedding', 'Festival']],
  ['Divya Sharma', 'Hyderabad', 4.8, 144, 30000, ['Housewarming', 'Birthday']],
  ['Arjun Menon', 'Bengaluru', 4.6, 59, 19000, ['Portrait', 'Corporate']],
  ['Kavya Reddy', 'Tirupati', 4.9, 108, 25000, ['Baby Shower', 'Engagement']],
].map(([name, city, rating, reviewsCount, pricePerDay, specialties], i) => ({
  id: `demo-${i + 1}`, name, city, state: '', rating, reviewsCount, pricePerDay,
  image: `https://picsum.photos/seed/capturemoments${i + 1}/900/675`,
  specialties, verified: i % 4 !== 3, responseTime: 'within a few hours',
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
  favourites: new Set(store.get('cm_favs', [])),
  compare: new Set(store.get('cm_compare', [])),
  recent: store.get('cm_recent', []),   // [{id,name,city,image,rating}]
  myBookings: [],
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
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true);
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
    if (res.status === 401 && state.token) setUser(null, ''); // stale session
    throw err;
  }
  return data;
}
const apiPost = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });

function toast(message, kind = 'success') {
  const stack = $('#toastStack');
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
function observeReveals(root = document) {
  if (!('IntersectionObserver' in window) || reducedMotion()) {
    $$('.reveal', root).forEach((el) => el.classList.add('in'));
    return;
  }
  revealObserver ??= new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -6% 0px' });
  $$('.reveal:not(.in)', root).forEach((el) => revealObserver.observe(el));
}

function animateCounter(el, target, decimals = 0) {
  const end = Number(target) || 0;
  if (reducedMotion() || end === 0) {
    el.textContent = end.toFixed(decimals);
    return;
  }
  const duration = 1300;
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 4); // easeOutQuart — fast, then settles
    const value = end * eased;
    el.textContent = decimals ? value.toFixed(decimals) : numIN(Math.round(value));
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
    if (values[key] === null) { el.textContent = '—'; return; }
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
  fillSelect($('#hsEvent'), state.events);
  fillSelect($('#fEvent'), state.events);
  renderCityChips();
  renderCityGrid();
  renderHeroStats();
}
function fillSelect(select, values) {
  values.forEach((value) => {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = value;
    select.appendChild(opt);
  });
}

function renderCityChips() {
  const wrap = $('#cityChips');
  const chip = (name, count, active) => `
    <button type="button" class="chip ${active ? 'active' : ''}" data-city="${esc(name)}"
            aria-pressed="${active}">${esc(name || 'All cities')}${
      count !== null && count !== undefined ? `<small>${numIN(count)}</small>` : ''}</button>`;
  wrap.innerHTML = chip('', null, !state.filters.city)
    + state.cities.map((c) => chip(c.name, c.count, state.filters.city === c.name)).join('');
  $$('.chip', wrap).forEach((el) => el.addEventListener('click', () => {
    setFilter('city', el.dataset.city);
    scrollToPhotographers();
  }));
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
  state.allPhotographers
    .filter((p) => p.name.toLowerCase().includes(q) || p.city.toLowerCase().includes(q))
    .slice(0, 4)
    .forEach((p) => items.push({
      kind: 'Photographer', label: p.name,
      sub: `${p.city} · ★ ${Number(p.rating).toFixed(1)} · ${inr(p.pricePerDay)}/day`,
      image: p.image, action: () => openProfile(p.id),
    }));
  state.cities.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 3)
    .forEach((c) => items.push({
      kind: 'City', label: c.name,
      sub: c.count != null ? plural(c.count, 'photographer') : 'Browse photographers',
      action: () => { setFilter('city', c.name); scrollToPhotographers(); },
    }));
  state.events.filter((e) => e.toLowerCase().includes(q)).slice(0, 3)
    .forEach((e) => items.push({
      kind: 'Event', label: e, sub: 'Photographers for this event',
      action: () => { setFilter('event', e); scrollToPhotographers(); },
    }));
  return items.slice(0, 7);
}

function attachSuggestions(input, box) {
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
    box.innerHTML = items.length
      ? items.map((item, i) => `
          <div class="suggestion ${i === activeIndex ? 'active' : ''}" id="${box.id}-opt-${i}"
                  role="option" aria-selected="${i === activeIndex}" data-sug="${i}">
            ${item.image ? `<img src="${safeUrl(item.image)}" alt="" loading="lazy">` : ''}
            <span class="sug-main"><strong>${esc(item.label)}</strong><small>${esc(item.sub)}</small></span>
            <span class="sug-kind">${esc(item.kind)}</span>
          </div>`).join('')
      : '<p class="suggestions-empty">No matches yet — press Enter to search anyway.</p>';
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

function initHeroSearch() {
  const dateInput = $('#hsDate');
  dateInput.min = minBookingISO();
  attachSuggestions($('#hsQuery'), $('#hsSuggestions'));
  $('#heroSearch').addEventListener('submit', (e) => {
    e.preventDefault();
    state.filters.q = $('#hsQuery').value.trim();
    state.filters.city = $('#hsCity').value;
    state.filters.event = $('#hsEvent').value;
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
  renderCityChips();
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
  if (f.event) pills.push({ key: 'event', label: f.event });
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
  attachSuggestions($('#fSearch'), $('#fSuggestions'));
  $('#fSearch').addEventListener('input', debounce((e) => {
    state.filters.q = e.target.value.trim();
    renderActivePills();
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
      const hay = `${p.name} ${p.city} ${p.specialties.join(' ')}`.toLowerCase();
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
    } catch (err) {
      if (requestId !== state.gridRequestId) return;
      state.demoMode = true;
      toast('Backend unreachable — showing demo photographers so you can explore the design.', 'info');
    }
  }
  if (requestId !== state.gridRequestId) return; // a newer filter won
  if (list === null) {
    if (!state.allPhotographers.length) state.allPhotographers = FALLBACK_PHOTOGRAPHERS;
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
  return `
  <article class="card reveal" style="transition-delay:${Math.min(index, 8) * 55}ms"
           data-card="${esc(id)}">
    <div class="card-img">
      <img loading="lazy" src="${safeUrl(p.image)}" alt="${esc(p.name)} photography in ${esc(p.city)}">
      <button type="button" class="card-compare" data-compare="${esc(id)}"
              aria-pressed="${inCompare}" aria-label="${inCompare ? 'Remove' : 'Add'} ${esc(p.name)} ${inCompare ? 'from' : 'to'} comparison">
        <span class="compare-box" aria-hidden="true">${inCompare ? ICON.check : ''}</span>Compare
      </button>
      <button type="button" class="card-fav ${isFav ? 'is-fav' : ''}" data-fav="${esc(id)}"
              aria-pressed="${isFav}" aria-label="${isFav ? 'Remove' : 'Save'} ${esc(p.name)} ${isFav ? 'from' : 'to'} favourites">${ICON.heart}</button>
      <span class="card-price-chip">from ${inr(p.pricePerDay)} <small>/ day · Basic</small></span>
    </div>
    <div class="card-body">
      <div class="card-top">
        <h3>${esc(p.name)}</h3>
        <span class="badge ${p.verified ? '' : 'rising'}">${p.verified ? `${ICON.check} Verified` : 'Rising talent'}</span>
      </div>
      <p class="card-meta">
        <span class="meta-item">${ICON.pin}${esc(placeLabel(p.city, p.state))}</span>
        <span class="meta-item"><span class="rating-star" aria-hidden="true">★</span>
          <span class="rating-num">${Number(p.rating).toFixed(1)}</span>
          (${plural(p.reviewsCount, 'verified rating')})</span>
      </p>
      <div class="tags">${p.specialties.slice(0, 3).map((s) => `<span class="tag">${esc(s)}</span>`).join('')}</div>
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
  $('#resultCount').textContent = list.length
    ? `Showing ${plural(list.length, 'photographer')}${where}`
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
    btn.setAttribute('aria-pressed', String(nowFav));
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
    { id: String(p.id), name: p.name, city: p.city, image: p.image, rating: p.rating },
    ...state.recent.filter((r) => String(r.id) !== String(p.id)),
  ].slice(0, 8);
  store.set('cm_recent', state.recent);
  renderRecent();
}
function renderRecent() {
  const section = $('#recentSection');
  section.classList.toggle('hidden', state.recent.length === 0);
  $('#recentStrip').innerHTML = state.recent.map((r) => `
    <button type="button" class="recent-card" data-recent="${esc(r.id)}"
            aria-label="View ${esc(r.name)} again">
      <img src="${safeUrl(r.image)}" alt="" loading="lazy">
      <span><strong>${esc(r.name)}</strong>
      <small>${esc(r.city)} · ★ ${Number(r.rating).toFixed(1)}</small></span>
    </button>`).join('');
  $$('[data-recent]').forEach((el) =>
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
function syncCompareUI() {
  $$('[data-compare]').forEach((btn) => {
    const on = state.compare.has(String(btn.dataset.compare));
    btn.setAttribute('aria-pressed', String(on));
    const box = btn.querySelector('.compare-box');
    if (box) box.innerHTML = on ? ICON.check : '';
  });
  const people = comparePhotographers();
  const drawer = $('#compareDrawer');
  drawer.classList.toggle('hidden', people.length === 0);
  if (!people.length) return;
  $('#compareThumbs').innerHTML = people
    .map((p) => `<img src="${safeUrl(p.image)}" alt="${esc(p.name)}">`).join('');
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
              <img src="${safeUrl(p.image)}" alt="${esc(p.name)}">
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
              p.specialties.map((s) => `<span class="tag">${esc(s)}</span>`).join('') || '—'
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
  const items = raw.map((item) => (typeof item === 'string'
    ? { url: item, caption: `${p.name} · ${p.city}` }
    : {
        url: item.url || item.image || '',
        caption: item.caption || [item.event, item.city].filter(Boolean).join(' · ')
          || `${p.name} · ${p.city}`,
      })).filter((item) => item.url);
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

async function openProfile(id) {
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
  renderProfile(p, reviews, eligibility);
}
function closeProfile() {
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
      <button type="button" class="card-fav ${isFav ? 'is-fav' : ''}" data-fav="${esc(p.id)}"
              aria-pressed="${isFav}" aria-label="${isFav ? 'Remove' : 'Save'} ${esc(p.name)} ${isFav ? 'from' : 'to'} favourites">${ICON.heart}</button>
      <button type="button" class="icon-btn" data-profile-close aria-label="Close profile">${ICON.x}</button>
    </div>
  </div>

  <div class="profile-layout">
    <div class="profile-main">
      <section class="profile-block" aria-label="About ${esc(p.name)}">
        <button type="button" class="profile-hero" data-lightbox-open="0"
             aria-label="Open photo gallery">
          <img src="${safeUrl(p.portfolio[0]?.url || p.image)}" alt="${esc(p.name)} photography in ${esc(p.city)}">
        </button>
        <h3 style="margin-top:28px">About ${esc(firstName(p.name))}</h3>
        <p class="profile-bio">${esc(p.bio ||
          `${p.name} photographs ${p.specialties.join(', ').toLowerCase() || 'celebrations'} across ${p.city} with a calm, candid eye — present for the big moments, invisible for the quiet ones.`)}</p>
        <div class="tags" style="margin-top:16px">${p.specialties.map((s) => `<span class="tag">${esc(s)}</span>`).join('')}</div>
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
              <img loading="lazy" src="${safeUrl(item.url)}" alt="${esc(item.caption)}">
              <span class="portfolio-cap">${esc(item.caption)}</span>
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
            `<option ${e === p.specialties[0] ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select>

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
        <p class="booking-trust">${ICON.shield}<span>No payment now. The advance is due only after
          ${esc(firstName(p.name))} is assigned and your date is confirmed.</span></p>
      </form>
    </aside>
  </div>`;

  modal.scrollTop = 0;
  wireProfile(p, reviews, eligibility);
}

function reviewHTML(r) {
  return `
  <article class="review">
    <div class="review-head">
      <span class="review-avatar" aria-hidden="true">${esc(initials(r.authorName))}</span>
      <span><strong>${esc(r.authorName)}</strong>
      <small>${esc([r.eventType, r.createdAt ? fmtDate(r.createdAt) : ''].filter(Boolean).join(' · '))}</small></span>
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
      <select id="revEvent">${state.events.map((e) => `<option>${esc(e)}</option>`).join('')}</select>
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
        is due only after ${esc(firstName(p.name))} is assigned and your date is confirmed.</div>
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
    booking.days = Math.min(14, booking.days + 1); paintDays();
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
    $$('#starRow [data-star]').forEach((btn) => {
      btn.addEventListener('click', () => {
        rating = Number(btn.dataset.star);
        $$('#starRow [data-star]').forEach((b) => {
          const on = Number(b.dataset.star) <= rating;
          b.classList.toggle('on', on);
          b.setAttribute('aria-checked', String(Number(b.dataset.star) === rating));
        });
        $('#starHint').textContent = `${rating} of 5 — ${hints[rating]}`;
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
  if (errorEl) { errorEl.textContent = message; errorEl.classList.add('show'); }
}
function clearFieldError(input, errorEl) {
  input?.classList.remove('invalid');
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
  img.src = item.url;
  img.alt = item.caption || '';
  $('#lightboxCap').textContent = item.caption || '';
  $('#lightboxCount').textContent = `${index + 1} / ${items.length}`;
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
               placeholder="${mode === 'login' ? 'Your password' : '6+ characters'}" required>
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
      showFieldError($('#auPass'), $('#auPassError'), 'Password needs at least 6 characters.'); valid = false;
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
    if (!silent) toast(err.message, 'error');
    state.myBookings = state.myBookings || [];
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
          ${esc(b.eventType)} · ${fmtDate(b.startDate)} · ${b.days} day${b.days > 1 ? 's' : ''}${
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
    ${b.status !== 'CANCELLED' && b.status !== 'COMPLETED' ? `
      <div class="booking-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-cancel-booking="${esc(b.id)}">
          Cancel booking</button>
        <span class="muted" style="font-size:var(--text-xs)">Please inform your photographer first — we'll ask you to confirm.</span>
      </div>` : ''}
  </article>`;
}

function renderBookings(bookings) {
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
        booking ? ` · ${esc(booking.eventType)} · ${fmtDate(booking.startDate)}` : ''}</p></div>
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
    $$('[data-bar-fill]', root).forEach((bar) => { bar.style.width = `${bar.dataset.barFill}%`; });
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
  let stats = {};
  let bookings = [];
  let notifications = [];
  try {
    const [statsData, bookingsData, notifData] = await Promise.all([
      api('/api/admin/stats').catch(() => ({})),
      api('/api/admin/bookings').catch(() => ({})),
      api('/api/admin/notifications').catch(() => ({})),
    ]);
    stats = statsData.stats || statsData || {};
    bookings = (bookingsData.bookings || bookingsData || []).map(normaliseBooking);
    notifications = notifData.notifications || notifData || [];
    if (bookingsData.stats && !Object.keys(stats).length) stats = bookingsData.stats;
  } catch (err) {
    toast(err.message, 'error');
    return;
  }
  renderAdminStats(stats, bookings);
  renderAdminCharts(stats, bookings);
  renderAdminWaiting(bookings);
  renderAdminBookings(bookings);
  renderAdminNotifications(Array.isArray(notifications) ? notifications : []);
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
        <td>${esc(b.eventType)}<span class="cell-sub">${esc(b.city)}${b.venue ? ` · ${esc(b.venue)}` : ''}</span></td>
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
function initAdmin() {
  $('#adminRefresh').addEventListener('click', loadAdmin);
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
      if (!$('#cancelBackdrop').classList.contains('hidden')) closeModal('cancelBackdrop');
      else if (!$('#authBackdrop').classList.contains('hidden')) closeModal('authBackdrop');
      else if (!$('#compareBackdrop').classList.contains('hidden')) closeModal('compareBackdrop');
      else if (!$('#profileBackdrop').classList.contains('hidden')) closeProfile();
      return;
    }
    /* Keep Tab inside the topmost open modal. */
    if (e.key === 'Tab' && anyModalOpen()) {
      const open = $$('.modal-backdrop:not(.hidden)').pop();
      if (!open) return;
      const focusables = $$(
        'button:not([disabled]),input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])',
        open).filter((el) => el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
  });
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
