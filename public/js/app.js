/* ============================================================================
   CaptureMoments – Frontend Application Logic
   ============================================================================
   Pure vanilla JavaScript SPA (S3 + CloudFront deployable) talking to Express
   REST API (/api/*). Handles:
     - Search, city/event/budget filtering & sorting
     - Photographer profiles, portfolio lightbox, packages (Basic/Standard/Premium),
       reviews, and favourites
     - Live booking price + 20% advance calculation & double-booking checks
     - Waiting List -> Admin Cameraman Assignment -> Confirmed flow
     - Cancellation requiring "photographer informed" confirmation
     - Login / Signup / First-Time Admin Setup & Admin Revenue Dashboard
   ============================================================================ */

const state = {
  token: localStorage.getItem('cm_token') || '',
  user: null,
  cities: [],
  events: [],
  photographers: [],
  favourites: JSON.parse(localStorage.getItem('cm_guest_favs') || '[]'),
  favOnly: false,
  filters: {
    search: '',
    city: 'ALL',
    event: 'ALL',
    maxBudget: '0',
    sort: 'rating_desc',
    date: '',
  },
  activeView: 'explore',
  myBookings: [],
  myBookingsFilter: 'ALL',
  adminOverview: null,
  adminBookings: [],
  adminFilter: 'ALL',
  adminSearch: '',
  currentProfile: null,
  selectedPackageTier: 'Basic',
  pendingBookingDraft: null,
};

const todayIso = () => new Date().toISOString().slice(0, 10);

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatINR(num) {
  return `₹${Number(num || 0).toLocaleString('en-IN')}`;
}

function formatDateReadable(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function toast(message, type = 'info') {
  const stack = document.getElementById('toastStack');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4200);
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

/* ==================== ROUTING & NAVIGATION ==================== */
function navigateTo(view, pushHash = true) {
  state.activeView = view;
  if (pushHash && window.location.hash !== `#${view}`) {
    window.location.hash = `#${view}`;
  }
  document.querySelectorAll('.view-section').forEach((sec) => sec.classList.add('hidden'));
  const target = document.getElementById(`view-${view}`);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.nav-link').forEach((link) => {
    link.classList.toggle('active', link.dataset.nav === view);
  });

  // Close mobile drawer
  document.getElementById('navCollapse')?.classList.remove('open');
  document.getElementById('mobileMenuBtn')?.setAttribute('aria-expanded', 'false');

  if (view === 'bookings') {
    loadMyBookings();
  } else if (view === 'admin') {
    loadAdminPortal();
  }
}

function handleHashChange() {
  const hash = (window.location.hash || '#explore').replace(/^#/, '');
  if (hash.startsWith('photographer/')) {
    const id = hash.split('/')[1];
    navigateTo('explore', false);
    if (id) openPhotographerProfile(id);
    return;
  }
  if (hash === 'bookings' || hash === 'admin' || hash === 'explore') {
    navigateTo(hash, false);
  } else {
    navigateTo('explore', false);
  }
}

/* ==================== AUTHENTICATION ==================== */
async function restoreSession() {
  if (!state.token) {
    state.user = null;
    updateAuthHeader();
    return;
  }
  try {
    const data = await api('/api/auth/me');
    state.user = data.user;
    state.favourites = data.favourites || [];
    updateAuthHeader();
    refreshBookingsBadge();
  } catch {
    state.token = '';
    state.user = null;
    localStorage.removeItem('cm_token');
    updateAuthHeader();
  }
}

function updateAuthHeader() {
  const slot = document.getElementById('authHeaderSlot');
  const favPill = document.getElementById('favCountPill');
  const favBtn = document.getElementById('favFilterBtn');
  const isAdmin = Boolean(state.user && state.user.role === 'admin');

  document.getElementById('adminNavLink')?.classList.toggle('hidden', !isAdmin);
  document.getElementById('adminFooterLink')?.classList.toggle('hidden', !isAdmin);

  favPill.textContent = state.favourites.length;
  favBtn.classList.toggle('active', state.favOnly);

  if (!state.user) {
    slot.innerHTML = `<button class="btn btn-gold btn-sm" id="openAuthBtn" type="button">Sign In / Sign Up</button>`;
    document.getElementById('openAuthBtn').addEventListener('click', () => openAuthModal('login'));
    document.getElementById('myBookingsBadge').classList.add('hidden');
    return;
  }

  let displayName = state.user.name.trim();
  if (isAdmin) {
    const cleaned = displayName.replace(/\badmin\b/gi, '').trim();
    displayName = cleaned || 'Manager';
  } else {
    displayName = displayName.split(' ')[0];
  }

  slot.innerHTML = `
    <div class="user-chip">
      <span class="user-name-text" title="${esc(state.user.name)}">${esc(displayName)}</span>
      <span class="user-role-tag">${esc(state.user.role)}</span>
      <button class="btn btn-outline-ivory btn-sm" id="logoutBtn" type="button">Sign Out</button>
    </div>
  `;
  document.getElementById('logoutBtn').addEventListener('click', logoutUser);
}

function logoutUser() {
  state.token = '';
  state.user = null;
  state.myBookings = [];
  state.adminOverview = null;
  localStorage.removeItem('cm_token');
  state.favourites = JSON.parse(localStorage.getItem('cm_guest_favs') || '[]');
  updateAuthHeader();
  loadPhotographers();
  if (state.activeView === 'bookings') renderMyBookings();
  if (state.activeView === 'admin') loadAdminPortal();
  toast('Signed out successfully.');
}

async function refreshBookingsBadge() {
  if (!state.user) return;
  try {
    const data = await api('/api/bookings/my');
    state.myBookings = data.bookings || [];
    const activeCount = state.myBookings.filter((b) => b.status !== 'CANCELLED').length;
    const badge = document.getElementById('myBookingsBadge');
    badge.textContent = activeCount;
    badge.classList.toggle('hidden', activeCount === 0);
  } catch {
    // ignore background badge failure
  }
}

function openAuthModal(defaultTab = 'login', hint = '') {
  const modal = document.getElementById('authModal');
  const body = document.getElementById('authModalBody');
  modal.classList.remove('hidden');

  const renderTab = (tab) => {
    body.innerHTML = `
      <h2 id="authModalTitle" style="margin-bottom:6px;color:var(--maroon-deep);">
        ${tab === 'login' ? 'Welcome Back' : 'Create Your Account'}
      </h2>
      <p style="margin:0 0 14px;color:var(--text-muted);font-size:0.9rem;">
        ${hint ? esc(hint) : 'Sign in to submit bookings, save favourites, and track photographer assignment.'}
      </p>
      <div class="auth-tabs">
        <button type="button" class="auth-tab ${tab === 'login' ? 'active' : ''}" data-auth-tab="login">Sign In</button>
        <button type="button" class="auth-tab ${tab === 'signup' ? 'active' : ''}" data-auth-tab="signup">Sign Up</button>
      </div>
      <form id="authForm" class="form-stack">
        ${
          tab === 'signup'
            ? `
          <div class="field">
            <label for="authName">Full Name</label>
            <input id="authName" required placeholder="e.g. Priya Sharma" />
          </div>
          <div class="field">
            <label for="authPhone">Phone Number</label>
            <input id="authPhone" required placeholder="+91 98765 43210" />
          </div>
        `
            : ''
        }
        <div class="field">
          <label for="authEmail">Email Address</label>
          <input id="authEmail" type="email" required placeholder="you@example.com" />
        </div>
        <div class="field">
          <label for="authPassword">Password</label>
          <input id="authPassword" type="password" minlength="6" required placeholder="Minimum 6 characters" />
        </div>
        <div id="authErrorBox" class="availability-alert busy hidden"></div>
        <button type="submit" class="btn btn-maroon btn-lg">
          ${tab === 'login' ? 'Sign In' : 'Create Account'}
        </button>
      </form>
      <div id="firstAdminSetupHint" class="hidden" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border-subtle);text-align:center;font-size:0.84rem;">
        <span style="color:var(--text-muted);">First time running CaptureMoments?</span>
        <button type="button" class="btn btn-text" id="goFirstAdminSetupBtn" style="padding:2px 6px;font-size:0.84rem;">Set up Admin</button>
      </div>
    `;

    if (tab === 'login') {
      api('/api/auth/admin-status')
        .then(({ hasAdmin }) => {
          if (!hasAdmin) {
            const box = body.querySelector('#firstAdminSetupHint');
            box?.classList.remove('hidden');
            body.querySelector('#goFirstAdminSetupBtn')?.addEventListener('click', () => {
              modal.classList.add('hidden');
              navigateTo('admin');
            });
          }
        })
        .catch(() => {});
    }

    body.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => renderTab(btn.dataset.authTab));
    });

    body.querySelector('#authForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = body.querySelector('#authErrorBox');
      errBox.classList.add('hidden');
      try {
        const email = body.querySelector('#authEmail').value.trim();
        const password = body.querySelector('#authPassword').value;
        let res;
        if (tab === 'signup') {
          const name = body.querySelector('#authName').value.trim();
          const phone = body.querySelector('#authPhone').value.trim();
          res = await api('/api/auth/signup', {
            method: 'POST',
            body: JSON.stringify({ name, phone, email, password }),
          });
        } else {
          res = await api('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password }),
          });
        }
        state.token = res.token;
        localStorage.setItem('cm_token', res.token);
        await restoreSession();
        modal.classList.add('hidden');
        toast(res.message || 'Signed in!', 'success');
        loadPhotographers();
        if (state.activeView === 'bookings') loadMyBookings();
        if (state.activeView === 'admin') loadAdminPortal();
        if (state.pendingBookingDraft) {
          const draft = state.pendingBookingDraft;
          state.pendingBookingDraft = null;
          await submitBookingPayload(draft);
        }
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });
  };

  renderTab(defaultTab);
}

/* ==================== CATALOG: SEARCH, FILTER & SORT ==================== */
async function loadFiltersMeta() {
  const meta = await api('/api/photographers/meta/filters');
  state.cities = meta.cities || [];
  state.events = meta.events || [];

  const citySelect = document.getElementById('cityFilter');
  const eventSelect = document.getElementById('eventFilter');
  const heroCitySelect = document.getElementById('heroCitySelect');
  const heroEventSelect = document.getElementById('heroEventSelect');
  const heroDateInput = document.getElementById('heroDateInput');
  const cityStrip = document.getElementById('heroCityStrip');

  const cityOptions = `<option value="ALL">All ${state.cities.length} Cities</option>` +
    state.cities.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  const eventOptions = `<option value="ALL">All ${state.events.length} Events</option>` +
    state.events.map((ev) => `<option value="${esc(ev)}">${esc(ev)}</option>`).join('');

  citySelect.innerHTML = cityOptions;
  heroCitySelect.innerHTML = cityOptions;
  eventSelect.innerHTML = eventOptions;
  heroEventSelect.innerHTML = eventOptions;
  heroDateInput.min = todayIso();

  const chipItems = ['ALL', ...state.cities];
  cityStrip.innerHTML = chipItems
    .map((c) => `<button type="button" class="city-chip ${c === 'ALL' ? 'active' : ''}" data-city-chip="${esc(c)}">${c === 'ALL' ? 'All Cities' : esc(c)}</button>`)
    .join('');

  cityStrip.querySelectorAll('[data-city-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const chosen = btn.dataset.cityChip;
      state.filters.city = chosen === 'ALL' ? 'ALL' : state.filters.city === chosen ? 'ALL' : chosen;
      citySelect.value = state.filters.city;
      heroCitySelect.value = state.filters.city;
      syncHeroCityChips();
      loadPhotographers();
      document.getElementById('catalogAnchor').scrollIntoView({ behavior: 'smooth' });
    });
  });
}

function syncHeroCityChips() {
  document.querySelectorAll('[data-city-chip]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cityChip === state.filters.city);
  });
}

async function loadPhotographers() {
  const params = new URLSearchParams({
    search: state.filters.search,
    city: state.filters.city,
    event: state.filters.event,
    maxBudget: state.filters.maxBudget,
    sort: state.filters.sort,
    date: state.filters.date,
  });

  const data = await api(`/api/photographers?${params.toString()}`);
  let list = data.photographers || [];
  if (state.user) {
    state.favourites = list.filter((p) => p.isFavourite).map((p) => p.id);
    updateAuthHeader();
  } else {
    list = list.map((p) => ({ ...p, isFavourite: state.favourites.includes(p.id) }));
  }

  if (state.favOnly) {
    list = list.filter((p) => p.isFavourite);
  }

  state.photographers = list;
  renderPhotographersGrid();
}

function renderPhotographersGrid() {
  const grid = document.getElementById('photographersGrid');
  const summary = document.getElementById('resultsSummary');
  const count = state.photographers.length;

  summary.textContent = `Showing ${count} ${count === 1 ? 'photographer' : 'photographers'}` +
    (state.filters.city !== 'ALL' ? ` in ${state.filters.city}` : ' across India') +
    (state.filters.date ? ` available on ${formatDateReadable(state.filters.date)}` : '') +
    (state.favOnly ? ' (Favourites)' : '');

  if (count === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1 / -1;">
        <h3>No Photographers Match These Filters</h3>
        <p style="color:var(--text-muted);margin-bottom:14px;">
          Try broadening your budget, city, or event type to explore more artists.
        </p>
        <button class="btn btn-maroon" id="emptyResetBtn" type="button">Show All Photographers</button>
      </div>
    `;
    document.getElementById('emptyResetBtn').addEventListener('click', resetAllFilters);
    return;
  }

  grid.innerHTML = state.photographers
    .map((p) => {
      const visibleEvents = p.events.slice(0, 3);
      const extraCount = p.events.length - visibleEvents.length;
      return `
        <article class="photographer-card">
          <div class="card-media">
            <img src="${esc(p.photo)}" alt="${esc(p.name)} – ${esc(p.city)} photographer" loading="lazy" />
            <div class="card-top-badges">
              ${
                p.verified
                  ? `<span class="badge badge-emerald-solid">✓ Verified</span>`
                  : `<span class="badge badge-ivory">Rising Talent</span>`
              }
              <button
                type="button"
                class="fav-btn ${p.isFavourite ? 'is-fav' : ''}"
                data-fav-id="${esc(p.id)}"
                aria-label="Toggle Favourite for ${esc(p.name)}"
                title="${p.isFavourite ? 'Remove from Favourites' : 'Save to Favourites'}"
              >
                ${p.isFavourite ? '♥' : '♡'}
              </button>
            </div>
          </div>
          <div class="card-body">
            <div class="card-meta-row">
              <span class="city-label">📍 ${esc(p.city)}</span>
              <span class="rating-label">★ ${Number(p.rating).toFixed(2)} <span>(${p.reviewsCount})</span></span>
            </div>
            <h3 class="card-name">${esc(p.name)}</h3>
            <p class="card-spec">${esc(p.specialization)}</p>
            <div class="tag-row">
              ${visibleEvents.map((ev) => `<span class="event-tag">${esc(ev)}</span>`).join('')}
              ${extraCount > 0 ? `<span class="event-tag">+${extraCount} more</span>` : ''}
            </div>
            <div class="card-footer">
              <div class="price-block">
                <strong>${formatINR(p.pricePerDay)}</strong>
                <span>per day • Basic package</span>
              </div>
              <div class="card-actions">
                <button class="btn btn-outline-maroon btn-sm" type="button" data-view-profile="${esc(p.id)}">
                  Profile
                </button>
                <button class="btn btn-maroon btn-sm" type="button" data-book-now="${esc(p.id)}">
                  Book Now
                </button>
              </div>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-fav-id]').forEach((btn) => {
    btn.addEventListener('click', () => handleToggleFavourite(btn.dataset.favId));
  });
  grid.querySelectorAll('[data-view-profile]').forEach((btn) => {
    btn.addEventListener('click', () => openPhotographerProfile(btn.dataset.viewProfile, false));
  });
  grid.querySelectorAll('[data-book-now]').forEach((btn) => {
    btn.addEventListener('click', () => openPhotographerProfile(btn.dataset.bookNow, true));
  });
}

async function handleToggleFavourite(photographerId) {
  if (state.user) {
    try {
      const res = await api(`/api/photographers/${photographerId}/favourite`, { method: 'POST' });
      state.favourites = res.favourites || [];
      toast(res.isFavourite ? 'Saved to Favourites ♥' : 'Removed from Favourites');
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
  } else {
    const exists = state.favourites.includes(photographerId);
    state.favourites = exists
      ? state.favourites.filter((id) => id !== photographerId)
      : [...state.favourites, photographerId];
    localStorage.setItem('cm_guest_favs', JSON.stringify(state.favourites));
    toast(exists ? 'Removed from Favourites' : 'Saved to Favourites ♥');
  }
  updateAuthHeader();
  await loadPhotographers();
  if (state.currentProfile && state.currentProfile.photographer.id === photographerId) {
    const favBtn = document.getElementById('profileFavBtn');
    if (favBtn) {
      const isFav = state.favourites.includes(photographerId);
      favBtn.textContent = isFav ? '♥ Saved in Favourites' : '♡ Save to Favourites';
    }
  }
}

function resetAllFilters() {
  state.filters = { search: '', city: 'ALL', event: 'ALL', maxBudget: '0', sort: 'rating_desc', date: '' };
  state.favOnly = false;
  document.getElementById('searchInput').value = '';
  document.getElementById('cityFilter').value = 'ALL';
  document.getElementById('eventFilter').value = 'ALL';
  document.getElementById('budgetFilter').value = '0';
  document.getElementById('sortFilter').value = 'rating_desc';
  document.getElementById('heroCitySelect').value = 'ALL';
  document.getElementById('heroEventSelect').value = 'ALL';
  document.getElementById('heroDateInput').value = '';
  syncHeroCityChips();
  updateAuthHeader();
  loadPhotographers();
}

/* ==================== PHOTOGRAPHER PROFILE & LIVE BOOKING ==================== */
async function openPhotographerProfile(photographerId, scrollToBooking = false) {
  const modal = document.getElementById('profileModal');
  const body = document.getElementById('profileModalBody');
  modal.classList.remove('hidden');
  body.innerHTML = `<p style="padding:30px;text-align:center;">Loading photographer portfolio...</p>`;

  try {
    const data = await api(`/api/photographers/${photographerId}`);
    state.currentProfile = data;
    state.selectedPackageTier = 'Basic';
    renderProfileModal(data, scrollToBooking);
  } catch (err) {
    body.innerHTML = `<p style="color:var(--crimson);padding:20px;">${esc(err.message)}</p>`;
  }
}

function renderProfileModal(data, scrollToBooking = false) {
  const { photographer: p, reviews = [], bookedDates = [] } = data;
  const isFav = state.user ? p.isFavourite : state.favourites.includes(p.id);
  const body = document.getElementById('profileModalBody');

  body.innerHTML = `
    <div class="profile-hero">
      <img src="${esc(p.photo)}" alt="${esc(p.name)}" class="profile-avatar" />
      <div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px;">
          ${p.verified ? `<span class="badge badge-emerald-solid">✓ Verified CaptureMoments Artist</span>` : `<span class="badge badge-ivory">Rising Talent</span>`}
          <span class="badge badge-gold">📍 ${esc(p.city)}</span>
          <span class="badge badge-emerald">★ ${Number(p.rating).toFixed(2)} (${p.reviewsCount} reviews)</span>
        </div>
        <h2 id="profileModalTitle" style="font-size:2rem;color:var(--maroon-deep);margin-bottom:4px;">${esc(p.name)}</h2>
        <p style="font-weight:600;color:var(--maroon);margin:0 0 10px;">${esc(p.specialization)}</p>
        <p style="margin:0 0 12px;color:var(--text-muted);">${esc(p.bio)}</p>
        <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:0.86rem;color:var(--text-muted);margin-bottom:14px;">
          <span><strong>Experience:</strong> ${p.experienceYears} years</span>
          <span><strong>Languages:</strong> ${esc((p.languages || []).join(', '))}</span>
          <span><strong>Base Rate:</strong> ${formatINR(p.pricePerDay)} / day</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <button type="button" class="btn btn-outline-maroon btn-sm" id="profileFavBtn">
            ${isFav ? '♥ Saved in Favourites' : '♡ Save to Favourites'}
          </button>
          <button type="button" class="btn btn-gold btn-sm" id="jumpToBookingBtn">
            Book ${esc(p.name.split(' ')[0])} Now ↓
          </button>
        </div>
      </div>
    </div>

    <h3 style="color:var(--maroon-deep);margin-bottom:12px;">Portfolio Gallery (Click to Enlarge)</h3>
    <div class="portfolio-grid">
      ${(p.portfolio || [])
        .map(
          (item, idx) => `
          <div class="portfolio-item" data-lightbox-idx="${idx}">
            <img src="${esc(item.image)}" alt="${esc(item.title)}" />
            <div class="portfolio-item-cap">
              <strong>${esc(item.title)}</strong>
              <span>${esc(item.eventType)} • ${esc(item.caption)}</span>
            </div>
          </div>
        `
        )
        .join('')}
    </div>

    <h3 style="color:var(--maroon-deep);margin-bottom:12px;">Photography Packages (Basic / Standard / Premium)</h3>
    <div class="packages-grid" id="packagesGrid">
      ${(p.packages || [])
        .map(
          (pkg) => `
          <div class="package-card ${pkg.tier === state.selectedPackageTier ? 'selected' : ''}" data-pkg-card="${esc(pkg.tier)}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <span class="badge ${pkg.tier === 'Premium' ? 'badge-gold' : pkg.tier === 'Standard' ? 'badge-emerald' : 'badge-ivory'}">${esc(pkg.tier)}</span>
              <span style="font-size:0.8rem;color:var(--text-muted);">${pkg.hoursPerDay} hrs/day</span>
            </div>
            <h4 style="margin-bottom:4px;color:var(--maroon-deep);">${esc(pkg.label)}</h4>
            <div style="font-size:1.35rem;font-weight:700;color:var(--maroon);margin-bottom:4px;">
              ${formatINR(pkg.pricePerDay)} <span style="font-size:0.78rem;font-weight:500;color:var(--text-muted);">/ day</span>
            </div>
            <div style="font-size:0.8rem;color:var(--emerald);font-weight:600;margin-bottom:6px;">${esc(pkg.teamSize)}</div>
            <ul>
              ${(pkg.deliverables || []).map((d) => `<li>${esc(d)}</li>`).join('')}
            </ul>
            <button type="button" class="btn btn-maroon btn-sm" style="margin-top:auto;" data-select-pkg="${esc(pkg.tier)}">
              Select ${esc(pkg.tier)} &amp; Book
            </button>
          </div>
        `
        )
        .join('')}
    </div>

    <div class="profile-bottom-grid">
      <!-- Reviews Column -->
      <div>
        <h3 style="color:var(--maroon-deep);margin-bottom:12px;">Client Reviews (${reviews.length} featured • ${p.reviewsCount} total)</h3>
        <div class="reviews-stack" id="profileReviewsList">
          ${
            reviews.length
              ? reviews
                  .map(
                    (r) => `
                <div class="review-card">
                  <div class="review-card-head">
                    <strong>${esc(r.authorName)}</strong>
                    <span style="color:var(--gold-dark);font-weight:700;">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
                  </div>
                  <div style="font-size:0.76rem;color:var(--emerald);margin-bottom:4px;">
                    ${esc(r.eventType)} • ${new Date(r.createdAt).toLocaleDateString('en-IN')}
                  </div>
                  <p style="margin:0;font-size:0.88rem;color:var(--text-muted);">${esc(r.comment)}</p>
                </div>
              `
                  )
                  .join('')
              : `<p style="color:var(--text-muted);">No written reviews yet. Be the first to review!</p>`
          }
        </div>

        <form id="reviewForm" class="booking-box" style="border-color:var(--border);padding:16px;">
          <h4 style="margin-bottom:10px;color:var(--maroon-deep);">Share a Review</h4>
          <div class="form-stack">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div class="field">
                <label for="revRating">Rating</label>
                <select id="revRating">
                  <option value="5">5 ★ – Extraordinary</option>
                  <option value="4">4 ★ – Very Good</option>
                  <option value="3">3 ★ – Good</option>
                  <option value="2">2 ★ – Fair</option>
                  <option value="1">1 ★ – Needs Work</option>
                </select>
              </div>
              <div class="field">
                <label for="revEvent">Event</label>
                <select id="revEvent">
                  ${state.events.map((ev) => `<option value="${esc(ev)}">${esc(ev)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="field">
              <label for="revComment">Your Experience</label>
              <textarea id="revComment" rows="2" required placeholder="Tell couples &amp; families what stood out..."></textarea>
            </div>
            <button type="submit" class="btn btn-outline-maroon btn-sm">Submit Review</button>
          </div>
        </form>
      </div>

      <!-- Live Booking Form Column -->
      <div class="booking-box" id="bookingFormAnchor">
        <h3 style="color:var(--maroon-deep);margin-bottom:4px;">Book ${esc(p.name)}</h3>
        <p style="margin:0 0 14px;font-size:0.86rem;color:var(--text-muted);">
          Bookings enter the <strong>Waiting List</strong> first; Admin assigns a photographer to confirm.
        </p>

        <form id="bookingForm" class="form-stack">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div class="field">
              <label for="bkPackage">Package Tier</label>
              <select id="bkPackage">
                ${(p.packages || [])
                  .map((pkg) => `<option value="${esc(pkg.tier)}">${esc(pkg.tier)} (${formatINR(pkg.pricePerDay)}/day)</option>`)
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label for="bkEvent">Event Type</label>
              <select id="bkEvent">
                ${state.events
                  .map((ev) => `<option value="${esc(ev)}" ${p.events.includes(ev) && ev === p.events[0] ? 'selected' : ''}>${esc(ev)}</option>`)
                  .join('')}
              </select>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div class="field">
              <label for="bkCity">Event City</label>
              <select id="bkCity">
                ${state.cities
                  .map((c) => `<option value="${esc(c)}" ${c === p.city ? 'selected' : ''}>${esc(c)}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label for="bkDays">Number of Days</label>
              <input id="bkDays" type="number" min="1" max="14" value="1" required />
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div class="field">
              <label for="bkDate">Event Start Date</label>
              <input id="bkDate" type="date" min="${todayIso()}" value="${esc(state.filters.date || '')}" required />
            </div>
            <div class="field">
              <label for="bkPhone">Contact Phone</label>
              <input id="bkPhone" type="tel" required placeholder="+91 98765 43210" value="${esc(state.user?.phone || '')}" />
            </div>
          </div>

          <div class="field">
            <label for="bkVenue">Venue / Mandap Name</label>
            <input id="bkVenue" placeholder="e.g. Taj Lake Palace / Jubilee Hills Convention" />
          </div>

          <div class="field">
            <label for="bkNotes">Special Requests (Optional)</label>
            <textarea id="bkNotes" rows="2" placeholder="Morning muhurtham timing, drone shot, album preference..."></textarea>
          </div>

          <div id="availabilityBox" class="availability-alert hidden"></div>
          ${
            bookedDates.length
              ? `<div style="font-size:0.78rem;color:var(--text-muted);">
                   <strong>Already Booked Dates:</strong> ${bookedDates.map(formatDateReadable).join(', ')}
                 </div>`
              : `<div style="font-size:0.78rem;color:var(--emerald);">
                   <strong>Calendar Clear:</strong> No conflicting dates booked yet.
                 </div>`
          }

          <div class="calc-summary" id="livePriceBox">
            <!-- Populated live by updateLivePriceCalc() -->
          </div>

          <button type="submit" class="btn btn-gold btn-lg" id="submitBookingBtn">
            Submit Booking (Waiting List)
          </button>
        </form>
      </div>
    </div>
  `;

  // Wire Favourite & Scroll
  body.querySelector('#profileFavBtn').addEventListener('click', () => handleToggleFavourite(p.id));
  body.querySelector('#jumpToBookingBtn').addEventListener('click', () => {
    body.querySelector('#bookingFormAnchor').scrollIntoView({ behavior: 'smooth' });
  });

  // Wire Portfolio Lightbox
  body.querySelectorAll('[data-lightbox-idx]').forEach((el) => {
    el.addEventListener('click', () => {
      const item = p.portfolio[Number(el.dataset.lightboxIdx)];
      if (!item) return;
      document.getElementById('lightboxImg').src = item.image;
      document.getElementById('lightboxCaption').textContent = `${item.title} (${item.eventType}) — ${item.caption}`;
      document.getElementById('lightboxModal').classList.remove('hidden');
    });
  });

  // Package Selection Sync + Live Price Calculation
  const pkgSelect = body.querySelector('#bkPackage');
  const daysInput = body.querySelector('#bkDays');
  const dateInput = body.querySelector('#bkDate');

  const syncPackageSelection = (tier) => {
    state.selectedPackageTier = tier;
    pkgSelect.value = tier;
    body.querySelectorAll('[data-pkg-card]').forEach((card) => {
      card.classList.toggle('selected', card.dataset.pkgCard === tier);
    });
    updateLivePriceCalc();
  if (dateInput.value) {
    checkAvailability();
  }
  };

  const updateLivePriceCalc = () => {
    const tier = pkgSelect.value;
    const days = Math.min(14, Math.max(1, parseInt(daysInput.value, 10) || 1));
    const pkg = (p.packages || []).find((x) => x.tier === tier) || p.packages[0];
    const total = pkg.pricePerDay * days;
    const advance = Math.round(total * 0.2);
    const balance = total - advance;

    body.querySelector('#livePriceBox').innerHTML = `
      <div class="calc-line">
        <span>${esc(pkg.tier)} Package (${formatINR(pkg.pricePerDay)} × ${days} ${days === 1 ? 'day' : 'days'})</span>
        <strong>${formatINR(total)}</strong>
      </div>
      <div class="calc-line">
        <span>Balance on Event Day (80%)</span>
        <span>${formatINR(balance)}</span>
      </div>
      <div class="calc-line highlight">
        <span>20% Advance Payable</span>
        <span>${formatINR(advance)}</span>
      </div>
    `;
  };

  const checkAvailability = async () => {
    const box = body.querySelector('#availabilityBox');
    const submitBtn = body.querySelector('#submitBookingBtn');
    const dateVal = dateInput.value;
    const daysVal = Math.min(14, Math.max(1, parseInt(daysInput.value, 10) || 1));
    if (!dateVal) {
      box.classList.add('hidden');
      submitBtn.disabled = false;
      return;
    }
    try {
      const avail = await api(`/api/photographers/${p.id}/availability?date=${encodeURIComponent(dateVal)}&days=${daysVal}`);
      box.classList.remove('hidden', 'ok', 'busy');
      if (avail.available) {
        box.classList.add('ok');
        box.textContent = `✓ ${formatDateReadable(dateVal)} is available for ${p.name}!`;
        submitBtn.disabled = false;
      } else {
        box.classList.add('busy');
        box.textContent = `✕ Double-booking blocked: ${p.name} is already booked on ${formatDateReadable(avail.conflict.conflictDate)} (Ref: ${avail.conflict.existingBookingCode}).`;
        submitBtn.disabled = true;
      }
    } catch {
      box.classList.add('hidden');
    }
  };

  body.querySelectorAll('[data-select-pkg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncPackageSelection(btn.dataset.selectPkg);
      body.querySelector('#bookingFormAnchor').scrollIntoView({ behavior: 'smooth' });
    });
  });

  pkgSelect.addEventListener('change', () => syncPackageSelection(pkgSelect.value));
  daysInput.addEventListener('input', () => {
    updateLivePriceCalc();
  if (dateInput.value) {
    checkAvailability();
  }
    checkAvailability();
  });
  dateInput.addEventListener('change', checkAvailability);

  updateLivePriceCalc();
  if (dateInput.value) {
    checkAvailability();
  }

  // Review Form Submission
  body.querySelector('#reviewForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user) {
      openAuthModal('login', 'Please sign in to post a verified review.');
      return;
    }
    try {
      const res = await api(`/api/photographers/${p.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({
          rating: Number(body.querySelector('#revRating').value),
          eventType: body.querySelector('#revEvent').value,
          comment: body.querySelector('#revComment').value.trim(),
        }),
      });
      toast(res.message, 'success');
      await openPhotographerProfile(p.id, false);
      loadPhotographers();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // Booking Form Submission
  body.querySelector('#bookingForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      photographerId: p.id,
      packageTier: pkgSelect.value,
      eventType: body.querySelector('#bkEvent').value,
      city: body.querySelector('#bkCity').value,
      eventDate: dateInput.value,
      days: Number(daysInput.value) || 1,
      customerPhone: body.querySelector('#bkPhone').value.trim(),
      venue: body.querySelector('#bkVenue').value.trim(),
      notes: body.querySelector('#bkNotes').value.trim(),
    };

    if (!state.user) {
      state.pendingBookingDraft = payload;
      openAuthModal('signup', 'Create an account or sign in to place your booking in the Waiting List.');
      return;
    }
    await submitBookingPayload(payload);
  });

  if (scrollToBooking) {
    setTimeout(() => {
      body.querySelector('#bookingFormAnchor')?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  }
}

async function submitBookingPayload(payload) {
  try {
    const res = await api('/api/bookings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    document.getElementById('profileModal').classList.add('hidden');
    toast(res.message, 'success');
    await refreshBookingsBadge();
    navigateTo('bookings');
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ==================== MY BOOKINGS PAGE ==================== */
async function loadMyBookings() {
  const container = document.getElementById('myBookingsContent');
  if (!state.user) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Sign In to View Your Bookings</h3>
        <p style="color:var(--text-muted);margin-bottom:16px;">
          View your Booking IDs, Waiting List status, assigned photographer, and 20% advance details.
        </p>
        <button class="btn btn-maroon" id="bookingsSignInBtn" type="button">Sign In / Sign Up</button>
      </div>
    `;
    document.getElementById('bookingsSignInBtn').addEventListener('click', () => openAuthModal('login'));
    return;
  }

  try {
    const data = await api('/api/bookings/my');
    state.myBookings = data.bookings || [];
    refreshBookingsBadge();
    renderMyBookings();
  } catch (err) {
    container.innerHTML = `<div class="availability-alert busy">${esc(err.message)}</div>`;
  }
}

function statusBadgeHtml(status) {
  if (status === 'CONFIRMED') {
    return `<span class="badge badge-emerald-solid">✓ Confirmed</span>`;
  }
  if (status === 'CANCELLED') {
    return `<span class="badge badge-crimson">✕ Cancelled</span>`;
  }
  return `<span class="badge badge-gold">⏳ Waiting List</span>`;
}

function renderMyBookings() {
  const container = document.getElementById('myBookingsContent');
  if (!state.user) return loadMyBookings();

  const all = state.myBookings;
  const filtered = state.myBookingsFilter === 'ALL'
    ? all
    : all.filter((b) => b.status === state.myBookingsFilter);

  if (all.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>No Bookings Yet</h3>
        <p style="color:var(--text-muted);margin-bottom:16px;">
          Explore our 12 curated photographers across 9 cities and reserve your event date with 20% advance.
        </p>
        <button class="btn btn-gold" id="goExploreEmptyBtn" type="button">Browse Photographers</button>
      </div>
    `;
    document.getElementById('goExploreEmptyBtn').addEventListener('click', () => navigateTo('explore'));
    return;
  }

  container.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px;">
      ${['ALL', 'WAITING_LIST', 'CONFIRMED', 'CANCELLED']
        .map(
          (st) => `
          <button
            type="button"
            class="btn btn-sm ${state.myBookingsFilter === st ? 'btn-maroon' : 'btn-outline-maroon'}"
            data-my-filter="${st}"
          >
            ${st === 'ALL' ? `All (${all.length})` : st.replace('_', ' ')}
          </button>
        `
        )
        .join('')}
    </div>
    <div class="bookings-list">
      ${
        filtered.length
          ? filtered
              .map((b) => {
                const isConfirmed = b.status === 'CONFIRMED';
                const isCancelled = b.status === 'CANCELLED';
                return `
                <article class="booking-card">
                  <div class="booking-card-head">
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                      <span class="booking-code-pill">${esc(b.bookingCode)}</span>
                      <strong style="font-size:1.12rem;color:var(--maroon-deep);">${esc(b.photographerName)}</strong>
                      <span style="font-size:0.86rem;color:var(--text-muted);">• ${esc(b.city)}</span>
                    </div>
                    ${statusBadgeHtml(b.status)}
                  </div>

                  <div class="status-stepper">
                    <div class="step-node ${isCancelled ? 'cancelled' : 'done'}">
                      <span class="dot"></span>
                      <span>1. Request Submitted</span>
                    </div>
                    <div class="step-node ${isCancelled ? 'cancelled' : isConfirmed ? 'done' : 'current'}">
                      <span class="dot"></span>
                      <span>2. Waiting List</span>
                    </div>
                    <div class="step-node ${isCancelled ? 'cancelled' : isConfirmed ? 'done' : ''}">
                      <span class="dot"></span>
                      <span>3. Photographer Assigned &amp; Confirmed</span>
                    </div>
                  </div>

                  <div class="cameraman-banner ${isCancelled ? 'cancelled' : isConfirmed ? 'confirmed' : 'waiting'}">
                    ${
                      isCancelled
                        ? `<span><strong>Cancelled:</strong> ${esc(b.cancelReason || 'Booking cancelled')} (Photographer Informed: ${b.photographerInformed ? 'Yes' : 'No'})</span>`
                        : isConfirmed
                        ? `<span><strong>Assigned Photographer:</strong> ${esc(b.assignedCameraman)} — Ready for your event!</span>`
                        : `<span><strong>Status:</strong> In Waiting List — Admin is reviewing &amp; assigning your dedicated photographer.</span>`
                    }
                  </div>

                  <div class="booking-details-grid">
                    <div class="detail-kv"><span>Event Type</span><strong>${esc(b.eventType)}</strong></div>
                    <div class="detail-kv"><span>Event Date</span><strong>${formatDateReadable(b.eventDate)} (${b.days} ${b.days === 1 ? 'day' : 'days'})</strong></div>
                    <div class="detail-kv"><span>Package</span><strong>${esc(b.packageTier)} (${formatINR(b.packagePricePerDay)}/day)</strong></div>
                    <div class="detail-kv"><span>Total Price</span><strong>${formatINR(b.totalPrice)}</strong></div>
                    <div class="detail-kv"><span>20% Advance</span><strong style="color:var(--maroon);">${formatINR(b.advanceAmount)}</strong></div>
                    <div class="detail-kv"><span>80% Balance</span><strong>${formatINR(b.balanceAmount)}</strong></div>
                  </div>

                  <div class="booking-card-foot">
                    <span style="font-size:0.82rem;color:var(--text-muted);">
                      ${b.venue ? `Venue: ${esc(b.venue)} • ` : ''}Booked on ${new Date(b.createdAt).toLocaleDateString('en-IN')}
                    </span>
                    ${
                      !isCancelled
                        ? `<button type="button" class="btn btn-danger-outline btn-sm" data-cancel-booking="${esc(b.id)}">
                             Cancel Booking
                           </button>`
                        : `<span style="font-size:0.82rem;color:var(--text-muted);">Date released for re-booking</span>`
                    }
                  </div>
                </article>
              `;
              })
              .join('')
          : `<div class="empty-state"><p>No bookings in this status filter.</p></div>`
      }
    </div>
  `;

  container.querySelectorAll('[data-my-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.myBookingsFilter = btn.dataset.myFilter;
      renderMyBookings();
    });
  });

  container.querySelectorAll('[data-cancel-booking]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const booking = state.myBookings.find((b) => b.id === btn.dataset.cancelBooking);
      if (booking) openCancelModal(booking, false);
    });
  });
}

/* ==================== CANCELLATION MODAL ("PHOTOGRAPHER INFORMED") ==================== */
function openCancelModal(booking, isAdminAction = false) {
  const modal = document.getElementById('cancelModal');
  const body = document.getElementById('cancelModalBody');
  modal.classList.remove('hidden');

  body.innerHTML = `
    <h2 id="cancelModalTitle" style="color:var(--crimson);margin-bottom:6px;">Cancel Booking ${esc(booking.bookingCode)}</h2>
    <p style="margin:0 0 14px;font-size:0.9rem;color:var(--text-muted);">
      Event: <strong>${esc(booking.eventType)}</strong> with <strong>${esc(booking.photographerName)}</strong> on ${formatDateReadable(booking.eventDate)}.
    </p>
    <form id="cancelForm" class="form-stack">
      <div class="field">
        <label for="cancelReasonInput">Reason for Cancellation (Optional)</label>
        <input id="cancelReasonInput" placeholder="e.g. Date rescheduled by family" />
      </div>
      <label style="display:flex;gap:10px;align-items:flex-start;background:var(--amber-bg);border:1px solid rgba(212,175,55,0.5);padding:12px;border-radius:10px;cursor:pointer;font-size:0.88rem;">
        <input type="checkbox" id="photographerInformedCheck" style="margin-top:3px;width:18px;height:18px;" />
        <span>
          <strong>Mandatory Confirmation:</strong> I confirm that the photographer (<strong>${esc(booking.photographerName)}</strong>) has been personally informed about this cancellation.
        </span>
      </label>
      <div id="cancelErrBox" class="availability-alert busy hidden"></div>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:6px;">
        <button type="button" class="btn btn-outline-maroon" id="abortCancelBtn">Keep Booking</button>
        <button type="submit" class="btn btn-danger" id="confirmCancelSubmitBtn" disabled>Confirm Cancellation</button>
      </div>
    </form>
  `;

  const check = body.querySelector('#photographerInformedCheck');
  const submitBtn = body.querySelector('#confirmCancelSubmitBtn');
  check.addEventListener('change', () => {
    submitBtn.disabled = !check.checked;
  });
  body.querySelector('#abortCancelBtn').addEventListener('click', () => modal.classList.add('hidden'));

  body.querySelector('#cancelForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = body.querySelector('#cancelErrBox');
    errBox.classList.add('hidden');
    try {
      const endpoint = isAdminAction
        ? `/api/admin/bookings/${booking.id}/cancel`
        : `/api/bookings/${booking.id}/cancel`;
      const res = await api(endpoint, {
        method: 'PATCH',
        body: JSON.stringify({
          photographerInformed: check.checked,
          cancelReason: body.querySelector('#cancelReasonInput').value.trim(),
        }),
      });
      modal.classList.add('hidden');
      toast(res.message, 'success');
      if (isAdminAction) {
        loadAdminPortal();
      } else {
        loadMyBookings();
      }
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });
}

/* ==================== ADMIN PORTAL & DASHBOARD ==================== */
async function loadAdminPortal() {
  const content = document.getElementById('adminContent');
  const actions = document.getElementById('adminHeaderActions');

  if (!state.user || state.user.role !== 'admin') {
    actions.innerHTML = '';
    try {
      const { hasAdmin } = await api('/api/auth/admin-status');
      renderAdminAuthGate(hasAdmin);
    } catch (err) {
      content.innerHTML = `<div class="availability-alert busy">${esc(err.message)}</div>`;
    }
    return;
  }

  actions.innerHTML = `
    <button class="btn btn-outline-maroon" id="refreshAdminBtn" type="button">↻ Refresh Dashboard</button>
  `;
  document.getElementById('refreshAdminBtn').addEventListener('click', loadAdminPortal);

  try {
    const [overview, bookingsRes] = await Promise.all([
      api('/api/admin/overview'),
      api('/api/admin/bookings'),
    ]);
    state.adminOverview = overview;
    state.adminBookings = bookingsRes.bookings || [];
    renderAdminDashboard();
  } catch (err) {
    content.innerHTML = `<div class="availability-alert busy">${esc(err.message)}</div>`;
  }
}

function renderAdminAuthGate(hasAdmin) {
  const content = document.getElementById('adminContent');
  const isLoggedInNonAdmin = Boolean(state.user && state.user.role !== 'admin');

  content.innerHTML = `
    <div class="admin-panel" style="max-width:520px;margin:0 auto;">
      <span class="badge ${hasAdmin ? 'badge-gold' : 'badge-emerald'}" style="margin-bottom:10px;">
        ${hasAdmin ? 'Admin Authentication Required' : 'First-Time Admin Setup'}
      </span>
      <h3 style="color:var(--maroon-deep);margin-bottom:6px;">
        ${hasAdmin ? 'Sign In to Admin Dashboard' : 'Create Your Admin Account'}
      </h3>
      <p style="margin:0 0 16px;color:var(--text-muted);font-size:0.9rem;">
        ${
          hasAdmin
            ? 'Enter your admin credentials to manage the Waiting List, assign photographers, and inspect revenue.'
            : 'No admin account exists yet. Set your admin email and password once to unlock the Admin Dashboard.'
        }
      </p>
      ${
        isLoggedInNonAdmin
          ? `<div class="availability-alert busy" style="margin-bottom:14px;">
               Currently signed in as customer <strong>${esc(state.user.email)}</strong>. Signing in as admin will switch your session.
             </div>`
          : ''
      }
      <form id="adminGateForm" class="form-stack">
        ${
          !hasAdmin
            ? `<div class="field">
                 <label for="adminSetupName">Your Name</label>
                 <input id="adminSetupName" required value="Studio Manager" placeholder="e.g. Ananya Rao" />
               </div>`
            : ''
        }
        <div class="field">
          <label for="adminEmailInput">Admin Email</label>
          <input id="adminEmailInput" type="email" required placeholder="admin@capturemoments.in" />
        </div>
        <div class="field">
          <label for="adminPassInput">Password</label>
          <input id="adminPassInput" type="password" minlength="6" required placeholder="Minimum 6 characters" />
        </div>
        <div id="adminGateErr" class="availability-alert busy hidden"></div>
        <button type="submit" class="btn btn-maroon btn-lg">
          ${hasAdmin ? 'Sign In to Admin Portal' : 'Create Admin Account & Open Dashboard'}
        </button>
      </form>
    </div>
  `;

  content.querySelector('#adminGateForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = content.querySelector('#adminGateErr');
    errBox.classList.add('hidden');
    try {
      const email = content.querySelector('#adminEmailInput').value.trim();
      const password = content.querySelector('#adminPassInput').value;
      const res = hasAdmin
        ? await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
        : await api('/api/auth/setup-admin', {
            method: 'POST',
            body: JSON.stringify({
              name: content.querySelector('#adminSetupName').value.trim(),
              email,
              password,
            }),
          });
      if (res.user.role !== 'admin') {
        throw new Error('This account is a customer account, not an admin.');
      }
      state.token = res.token;
      localStorage.setItem('cm_token', res.token);
      await restoreSession();
      toast(res.message, 'success');
      loadAdminPortal();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });
}

function renderAdminDashboard() {
  const content = document.getElementById('adminContent');
  const { stats, byCity, byEvent, cameramen, notifications, awsStatus } = state.adminOverview;
  const waitingList = state.adminBookings.filter((b) => b.status === 'WAITING_LIST');

  const q = state.adminSearch.trim().toLowerCase();
  const filteredBookings = state.adminBookings.filter((b) => {
    if (state.adminFilter !== 'ALL' && b.status !== state.adminFilter) return false;
    if (!q) return true;
    return (
      b.bookingCode.toLowerCase().includes(q) ||
      b.customerName.toLowerCase().includes(q) ||
      b.photographerName.toLowerCase().includes(q) ||
      b.city.toLowerCase().includes(q)
    );
  });

  const maxCityRev = Math.max(1, ...byCity.map((x) => x.revenue));
  const maxEventRev = Math.max(1, ...byEvent.map((x) => x.revenue));

  content.innerHTML = `
    <!-- Revenue & Operations KPIs -->
    <div class="kpi-grid">
      <div class="kpi-card">
        <span>Total Active Booking Value</span>
        <strong>${formatINR(stats.totalRevenue)}</strong>
        <small>Confirmed: ${formatINR(stats.confirmedRevenue)}</small>
      </div>
      <div class="kpi-card">
        <span>20% Advance Collected</span>
        <strong>${formatINR(stats.advanceCollected)}</strong>
        <small>Pending Balance: ${formatINR(stats.pendingBalance)}</small>
      </div>
      <div class="kpi-card">
        <span>Waiting List Queue</span>
        <strong style="color:var(--amber-text);">${stats.waitingListCount}</strong>
        <small>Awaiting photographer assignment</small>
      </div>
      <div class="kpi-card">
        <span>Confirmed / Total</span>
        <strong style="color:var(--emerald);">${stats.confirmedCount} / ${stats.totalBookings}</strong>
        <small>Cancelled: ${stats.cancelledCount}</small>
      </div>
    </div>

    <!-- Waiting List Action Queue -->
    <div class="admin-panel">
      <div class="admin-panel-title">
        <h3>⏳ Waiting List — Assign Photographer to Confirm (${waitingList.length})</h3>
        <span class="badge badge-gold">Step 2 of Booking Flow</span>
      </div>
      ${
        waitingList.length
          ? `<div class="bookings-list">
              ${waitingList
                .map(
                  (b) => `
                  <div class="booking-card" style="padding:16px;">
                    <div class="booking-card-head" style="margin-bottom:10px;">
                      <div>
                        <span class="booking-code-pill">${esc(b.bookingCode)}</span>
                        <strong style="margin-left:8px;">${esc(b.customerName)}</strong>
                        <span style="font-size:0.84rem;color:var(--text-muted);">(${esc(b.customerPhone)} • ${esc(b.customerEmail)})</span>
                      </div>
                      <span class="badge badge-gold">Waiting List</span>
                    </div>
                    <div style="font-size:0.88rem;color:var(--text-muted);margin-bottom:12px;">
                      <strong>Photographer:</strong> ${esc(b.photographerName)} (${esc(b.city)}) •
                      <strong>Event:</strong> ${esc(b.eventType)} •
                      <strong>Date:</strong> ${formatDateReadable(b.eventDate)} (${b.days}d) •
                      <strong>Package:</strong> ${esc(b.packageTier)} •
                      <strong>Total:</strong> ${formatINR(b.totalPrice)} (Advance: ${formatINR(b.advanceAmount)})
                    </div>
                    <div class="assign-row">
                      <select id="camSelect-${esc(b.id)}">
                        <option value="">-- Choose Photographer from Roster --</option>
                        ${cameramen
                          .map(
                            (c) => `<option value="${esc(c.name)}" ${c.city === b.city ? 'selected' : ''}>${esc(c.name)} — ${esc(c.city)}</option>`
                          )
                          .join('')}
                      </select>
                      <input id="camCustom-${esc(b.id)}" placeholder="Or type custom photographer name..." />
                      <button type="button" class="btn btn-emerald btn-sm" data-confirm-id="${esc(b.id)}">
                        ✓ Assign Photographer &amp; Confirm
                      </button>
                      <button type="button" class="btn btn-danger-outline btn-sm" data-admin-cancel="${esc(b.id)}">
                        Cancel
                      </button>
                    </div>
                  </div>
                `
                )
                .join('')}
             </div>`
          : `<p style="margin:0;color:var(--emerald);font-weight:600;">✓ All active bookings have photographers assigned. Waiting List is empty!</p>`
      }
    </div>

    <!-- All Bookings Table -->
    <div class="admin-panel">
      <div class="admin-panel-title">
        <h3>All Bookings Ledger (${filteredBookings.length})</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input
            id="adminSearchInput"
            placeholder="Search ID, customer, city..."
            value="${esc(state.adminSearch)}"
            style="padding:7px 12px;border:1px solid var(--border);border-radius:8px;"
          />
          <select id="adminStatusFilter" style="padding:7px 12px;border:1px solid var(--border);border-radius:8px;">
            <option value="ALL" ${state.adminFilter === 'ALL' ? 'selected' : ''}>All Statuses</option>
            <option value="WAITING_LIST" ${state.adminFilter === 'WAITING_LIST' ? 'selected' : ''}>Waiting List</option>
            <option value="CONFIRMED" ${state.adminFilter === 'CONFIRMED' ? 'selected' : ''}>Confirmed</option>
            <option value="CANCELLED" ${state.adminFilter === 'CANCELLED' ? 'selected' : ''}>Cancelled</option>
          </select>
        </div>
      </div>

      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Booking ID</th>
              <th>Customer</th>
              <th>Photographer &amp; City</th>
              <th>Event &amp; Date</th>
              <th>Total / 20% Adv</th>
              <th>Status &amp; Photographer</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${
              filteredBookings.length
                ? filteredBookings
                    .map(
                      (b) => `
                    <tr>
                      <td><span class="booking-code-pill">${esc(b.bookingCode)}</span></td>
                      <td>
                        <strong>${esc(b.customerName)}</strong><br />
                        <span style="font-size:0.78rem;color:var(--text-muted);">${esc(b.customerPhone)}</span>
                      </td>
                      <td>${esc(b.photographerName)}<br /><span style="font-size:0.78rem;color:var(--emerald);">${esc(b.city)}</span></td>
                      <td>${esc(b.eventType)} (${esc(b.packageTier)})<br /><span style="font-size:0.78rem;color:var(--text-muted);">${formatDateReadable(b.eventDate)} • ${b.days}d</span></td>
                      <td><strong>${formatINR(b.totalPrice)}</strong><br /><span style="font-size:0.78rem;color:var(--maroon);">Adv: ${formatINR(b.advanceAmount)}</span></td>
                      <td>
                        ${statusBadgeHtml(b.status)}<br />
                        <span style="font-size:0.78rem;color:var(--text-muted);">
                          ${b.assignedCameraman ? `Assigned: ${esc(b.assignedCameraman)}` : 'Unassigned'}
                        </span>
                      </td>
                      <td>
                        ${
                          b.status !== 'CANCELLED'
                            ? `<button type="button" class="btn btn-danger-outline btn-sm" data-admin-cancel="${esc(b.id)}">Cancel</button>`
                            : `<span style="font-size:0.78rem;color:var(--text-muted);">Informed: ${b.photographerInformed ? 'Yes' : 'No'}</span>`
                        }
                      </td>
                    </tr>
                  `
                    )
                    .join('')
                : `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:24px;">No bookings found.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>

    <!-- Revenue Breakdown & AWS Cloud Notification Feed -->
    <div class="admin-two-col">
      <div class="admin-panel">
        <h3 style="color:var(--maroon-deep);margin-bottom:14px;">Revenue Breakdown by City &amp; Event</h3>
        <h4 style="font-size:0.86rem;color:var(--text-muted);margin-bottom:8px;">BY CITY</h4>
        ${
          byCity.length
            ? byCity
                .map(
                  (c) => `
                <div class="bar-row">
                  <div class="bar-row-head"><strong>${esc(c.name)}</strong><span>${formatINR(c.revenue)}</span></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.round((c.revenue / maxCityRev) * 100)}%"></div></div>
                </div>
              `
                )
                .join('')
            : `<p style="color:var(--text-muted);font-size:0.86rem;">Revenue charts populate as bookings are created.</p>`
        }
        <h4 style="font-size:0.86rem;color:var(--text-muted);margin:16px 0 8px;">BY EVENT</h4>
        ${
          byEvent.length
            ? byEvent
                .map(
                  (ev) => `
                <div class="bar-row">
                  <div class="bar-row-head"><strong>${esc(ev.name)}</strong><span>${formatINR(ev.revenue)}</span></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.round((ev.revenue / maxEventRev) * 100)}%"></div></div>
                </div>
              `
                )
                .join('')
            : `<p style="color:var(--text-muted);font-size:0.86rem;">No active event revenue yet.</p>`
        }
      </div>

      <div class="admin-panel">
        <h3 style="color:var(--maroon-deep);margin-bottom:10px;">AWS Cloud Status &amp; SNS/Lambda Notifications</h3>
        <div style="font-size:0.82rem;background:var(--ivory);padding:12px;border-radius:10px;border:1px solid var(--border-subtle);margin-bottom:14px;">
          <div><strong>Database:</strong> ${esc(awsStatus.databaseEngine)}</div>
          <div><strong>Frontend:</strong> ${esc(awsStatus.frontendHosting)}</div>
          <div><strong>Backend:</strong> ${esc(awsStatus.backendCompute)}</div>
          <div><strong>Media:</strong> ${esc(awsStatus.mediaStorage)}</div>
          <div><strong>Notifications:</strong> ${esc(awsStatus.notifications)}</div>
          <div><strong>Monitoring:</strong> ${esc(awsStatus.monitoring)}</div>
        </div>
        <div class="reviews-stack" style="max-height:260px;overflow-y:auto;">
          ${
            notifications.length
              ? notifications
                  .map(
                    (n) => `
                  <div class="review-card">
                    <div class="review-card-head">
                      <strong>${esc(n.bookingCode)} • ${esc(n.eventType)}</strong>
                      <span class="badge badge-ivory">${esc(n.channel)}</span>
                    </div>
                    <p style="margin:0;font-size:0.82rem;color:var(--text-muted);">${esc(n.message)}</p>
                  </div>
                `
                  )
                  .join('')
              : `<p style="font-size:0.86rem;color:var(--text-muted);">SNS/Lambda email triggers appear here when bookings change status.</p>`
          }
        </div>
      </div>
    </div>
  `;

  // Wire Confirm Cameraman buttons
  content.querySelectorAll('[data-confirm-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.confirmId;
      const customVal = content.querySelector(`#camCustom-${id}`)?.value.trim();
      const selectVal = content.querySelector(`#camSelect-${id}`)?.value.trim();
      const cameramanName = customVal || selectVal;
      if (!cameramanName) {
        toast('Please select or enter a photographer name first.', 'error');
        return;
      }
      try {
        const res = await api(`/api/admin/bookings/${id}/confirm`, {
          method: 'PATCH',
          body: JSON.stringify({ cameramanName }),
        });
        toast(res.message, 'success');
        loadAdminPortal();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });

  // Wire Admin Cancel buttons
  content.querySelectorAll('[data-admin-cancel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const booking = state.adminBookings.find((b) => b.id === btn.dataset.adminCancel);
      if (booking) openCancelModal(booking, true);
    });
  });

  // Wire Admin Search & Filter
  content.querySelector('#adminSearchInput')?.addEventListener('input', (e) => {
    state.adminSearch = e.target.value;
    renderAdminDashboard();
    const input = document.getElementById('adminSearchInput');
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  });
  content.querySelector('#adminStatusFilter')?.addEventListener('change', (e) => {
    state.adminFilter = e.target.value;
    renderAdminDashboard();
  });
}

/* ==================== BOOTSTRAP & EVENT LISTENERS ==================== */
function initModalsAndEvents() {
  document.getElementById('mobileMenuBtn').addEventListener('click', () => {
    const collapse = document.getElementById('navCollapse');
    const isOpen = collapse.classList.toggle('open');
    document.getElementById('mobileMenuBtn').setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  });

  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo(el.dataset.nav);
    });
  });

  document.getElementById('heroSearchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.filters.city = document.getElementById('heroCitySelect').value;
    state.filters.event = document.getElementById('heroEventSelect').value;
    state.filters.date = document.getElementById('heroDateInput').value;
    document.getElementById('cityFilter').value = state.filters.city;
    document.getElementById('eventFilter').value = state.filters.event;
    syncHeroCityChips();
    loadPhotographers();
    document.getElementById('catalogAnchor').scrollIntoView({ behavior: 'smooth' });
  });

  document.getElementById('heroBrowseBtn').addEventListener('click', () => {
    document.getElementById('catalogAnchor').scrollIntoView({ behavior: 'smooth' });
  });
  document.getElementById('heroBookingsBtn').addEventListener('click', () => navigateTo('bookings'));
  document.getElementById('bookingsExploreBtn').addEventListener('click', () => navigateTo('explore'));
  document.getElementById('refreshMyBookingsBtn').addEventListener('click', loadMyBookings);

  document.getElementById('favFilterBtn').addEventListener('click', () => {
    state.favOnly = !state.favOnly;
    updateAuthHeader();
    loadPhotographers();
    if (state.activeView !== 'explore') navigateTo('explore');
  });

  // Filter inputs
  let searchTimer = null;
  document.getElementById('searchInput').addEventListener('input', (e) => {
    state.filters.search = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadPhotographers, 180);
  });
  document.getElementById('cityFilter').addEventListener('change', (e) => {
    state.filters.city = e.target.value;
    document.getElementById('heroCitySelect').value = state.filters.city;
    syncHeroCityChips();
    loadPhotographers();
  });
  document.getElementById('eventFilter').addEventListener('change', (e) => {
    state.filters.event = e.target.value;
    document.getElementById('heroEventSelect').value = state.filters.event;
    loadPhotographers();
  });
  document.getElementById('budgetFilter').addEventListener('change', (e) => {
    state.filters.maxBudget = e.target.value;
    loadPhotographers();
  });
  document.getElementById('sortFilter').addEventListener('change', (e) => {
    state.filters.sort = e.target.value;
    loadPhotographers();
  });
  document.getElementById('resetFiltersBtn').addEventListener('click', resetAllFilters);

  // Modal close handlers
  [
    ['profileModal', 'closeProfileModal'],
    ['authModal', 'closeAuthModal'],
    ['cancelModal', 'closeCancelModal'],
    ['lightboxModal', 'closeLightboxModal'],
  ].forEach(([modalId, closeId]) => {
    const modal = document.getElementById(modalId);
    document.getElementById(closeId).addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
  });

  window.addEventListener('hashchange', handleHashChange);

  // Gentle live-status polling while viewing My Bookings or Admin
  setInterval(() => {
    if (state.activeView === 'bookings' && state.user) {
      loadMyBookings();
    } else if (state.activeView === 'admin' && state.user?.role === 'admin') {
      loadAdminPortal();
    }
  }, 15000);
}

async function boot() {
  initModalsAndEvents();
  await restoreSession();
  await loadFiltersMeta();
  await loadPhotographers();
  handleHashChange();
}

boot().catch((err) => {
  console.error(err);
  toast('Could not initialize CaptureMoments. Please refresh.', 'error');
});
