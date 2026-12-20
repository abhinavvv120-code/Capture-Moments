import { get, post, remove } from './api.js';
import { escapeHTML, html, setHTML } from './html.js';
import { state, saveState } from './state.js';
import { initMotion, refreshReveals } from './motion.js';
import { fillSelect, renderEventControls, renderPhotographers, renderRecent, updateFooter, money } from './ui/render.js';
import { modal, showModal, closeModal, profileMarkup, bookingFormMarkup, lightboxMarkup } from './ui/dialogs.js';

let selectedRating = 0;
let version = '1.0.0';
let lightboxOpen = false;

function toast(message, kind = 'success') {
  const item = document.createElement('div');
  item.className = `toast glass ${kind}`;
  item.textContent = message;
  document.querySelector('#toast-region').append(item);
  setTimeout(() => item.remove(), 4200);
}

function setTheme(theme) {
  const update = () => document.documentElement.dataset.theme = theme;
  if (document.startViewTransition) document.startViewTransition(update);
  else {
    document.body.classList.add('theme-fade');
    update();
    setTimeout(() => document.body.classList.remove('theme-fade'), 25);
  }
  localStorage.setItem('cm-theme', theme);
}

function tomorrowString() {
  const ist = new Date(Date.now() + 330 * 60_000);
  ist.setUTCDate(ist.getUTCDate() + 1);
  return ist.toISOString().slice(0, 10);
}

async function hydrate() {
  const [catalog, events, identity, health] = await Promise.all([
    get('/api/photographers'), get('/api/events'), get('/api/auth/me'), get('/api/health')
  ]);
  state.photographers = catalog.photographers;
  state.events = events.events;
  state.user = identity.user;
  version = health.version;
  updateFooter(version);
  renderEventControls();
  renderPhotographers();
  renderRecent();
  document.querySelectorAll('#photo-ribbon .ribbon-art').forEach((slot, index) => {
    const photographer = state.photographers[(index + 1) % state.photographers.length];
    const photo = photographer?.portfolio?.[0];
    if (!photo || slot.querySelector('img')) return;
    const img = document.createElement('img');
    img.className = 'ribbon-image';
    img.src = photo.src;
    img.alt = '';
    img.decoding = 'async';
    img.addEventListener('error', () => img.remove(), { once: true });
    slot.append(img);
  });
  refreshReveals();
  syncAccountButton();
  if (state.user) await loadBookings();
  const initialProfile = location.hash.match(/^#\/profile\/([^/]+)$/);
  if (initialProfile && !modal.open) openProfile(decodeURIComponent(initialProfile[1]));
}

function syncAccountButton() {
  const button = document.querySelector('#account-button');
  button.textContent = state.user ? (state.user.role === 'ADMIN' ? 'Admin' : 'My bookings') : 'Sign in';
}

function syncFiltersToUI() {
  document.querySelector('#grid-query').value = state.filters.q;
  document.querySelector('#grid-city').value = state.filters.city;
  document.querySelector('#grid-event').value = state.filters.event;
  document.querySelector('#grid-budget').value = state.filters.maxBudget;
  document.querySelector('#grid-sort').value = state.filters.sort;
  renderPhotographers();
  refreshReveals();
}

function openProfile(id) {
  lightboxOpen = false;
  const photographer = state.photographers.find((item) => item.id === id);
  if (!photographer) return;
  state.selectedPhotographer = photographer;
  state.recent = [id, ...state.recent.filter((entry) => entry !== id)].slice(0, 5);
  saveState();
  renderRecent();
  if (state.user) loadBookings().catch(() => {});
  location.hash = `#/profile/${id}`;
  showModal(profileMarkup(photographer), `${photographer.name} profile`);
}

function openAccount() {
  if (!state.user) {
    showModal(`<div class="auth-switch"><button class="outline-button" data-action="auth-mode" data-mode="login" type="button">Sign in</button> <button class="outline-button" data-action="auth-mode" data-mode="register" type="button">Create account</button></div><div id="auth-panel"></div>`, 'Account');
    renderAuthForm('login');
  } else if (state.user.role === 'ADMIN') openAdmin().catch((error) => toast(error.message, 'error'));
  else openBookings();
}

function renderAuthForm(mode) {
  const registering = mode === 'register';
  setHTML(document.querySelector('#auth-panel'), `<p class="eyebrow">${registering ? 'Create your account' : 'Welcome back'}</p><h2>${registering ? 'Start with a name.' : 'Good to see you.'}</h2><form id="auth-form" class="booking-form">${registering ? '<label class="form-field full">Name<input name="name" autocomplete="name" required minlength="2" maxlength="80"></label>' : ''}<label class="form-field full">Email<input type="email" name="email" autocomplete="email" required maxlength="254"></label><label class="form-field full">Password<input type="password" name="password" autocomplete="${registering ? 'new-password' : 'current-password'}" required minlength="8"></label><button class="pill-button full" type="submit">${registering ? 'Create account' : 'Sign in'}</button><p class="full" id="auth-note">${registering ? 'Use at least 8 characters with a letter and a number.' : 'Your email and password stay private.'}</p></form>`);
}

async function loadBookings() {
  if (!state.user) return;
  const result = await get('/api/bookings');
  state.bookings = result.bookings;
}

function openBookings() {
  loadBookings().then(() => renderBookings()).catch((error) => toast(error.message, 'error'));
  showModal('<p class="eyebrow">Your account</p><h2>My bookings.</h2><button class="outline-button" type="button" data-action="logout">Sign out</button><label class="form-field">Search by booking ID<input id="booking-search" type="search" placeholder="CM-YYMMDD-XXXX"></label><div id="booking-list"><p>Loading bookings…</p></div><section class="modal-section"><p class="eyebrow">Password</p><form id="password-form" class="booking-form"><label class="form-field">Current password<input type="password" name="currentPassword" required></label><label class="form-field">New password<input type="password" name="newPassword" minlength="8" required></label><button class="pill-button full" type="submit">Change password</button></form></section>', 'My bookings');
}

function renderBookings() {
  const root = document.querySelector('#booking-list');
  if (!root) return;
  const query = (document.querySelector('#booking-search')?.value || '').trim().toLowerCase();
  const rows = (state.bookings || []).filter((booking) => !query || booking.id.toLowerCase().includes(query)).map((booking) => {
    const photographer = state.photographers.find((item) => item.id === booking.assignedPhotographerId || item.id === booking.preferredPhotographerId);
    const timeline = booking.history.map((item) => `<li><strong>${escapeHTML(item.status.replaceAll('_', ' '))}</strong> · ${escapeHTML(new Date(item.at).toLocaleString())}<br>${escapeHTML(item.note)}</li>`).join('');
    const dueNow = booking.status === 'WAITING_LIST' || booking.status === 'CANCELLED'
      ? 0
      : booking.status === 'COMPLETED'
        ? (booking.advanceReceived ? booking.pricing.total - booking.pricing.advance : booking.pricing.total)
        : (booking.advanceReceived ? 0 : booking.pricing.advance);
    const advanceNote = booking.status === 'CONFIRMED'
      ? (booking.advanceReceived ? 'Advance paid (simulated) · Date locked' : `20% advance due by ${new Date(booking.advanceDueBy).toLocaleString()}`)
      : booking.status === 'COMPLETED'
        ? `80% balance due ${money(booking.advanceReceived ? booking.pricing.total - booking.pricing.advance : booking.pricing.total)}`
        : booking.status === 'CANCELLED' && booking.refundNote
          ? booking.refundNote
          : 'No advance due while waiting';
    return `<article class="review-card"><p><strong>${escapeHTML(booking.id)}</strong> · ${escapeHTML(booking.status.replaceAll('_', ' '))}</p><p>${escapeHTML(booking.eventType)} · ${escapeHTML(booking.eventDate)} · ${booking.days} day(s) · ${escapeHTML(photographer?.name || 'Photographer pending')}</p><p>Total ${money(booking.pricing.total)} · Amount due now ${money(dueNow)} · ${escapeHTML(advanceNote)}</p><ol class="timeline">${timeline}</ol><div class="card-bottom">${booking.status === 'CONFIRMED' && !booking.advanceReceived ? `<button class="pill-button" data-action="record-advance" data-id="${escapeHTML(booking.id)}" type="button">Record advance (simulated)</button>` : ''}<button class="outline-button" data-action="invoice" data-id="${escapeHTML(booking.id)}" type="button">Invoice</button>${['WAITING_LIST', 'CONFIRMED'].includes(booking.status) ? `<button class="outline-button" data-action="reschedule" data-id="${escapeHTML(booking.id)}" type="button">Reschedule</button><button class="outline-button" data-action="cancel-booking" data-id="${escapeHTML(booking.id)}" data-status="${escapeHTML(booking.status)}" type="button">Cancel</button>` : ''}</div></article>`;
  }).join('');
  setHTML(root, rows || '<p>No bookings yet. Choose a photographer to send a request.</p>');
}

async function openAdmin() {
  const [stats, bookings, notices, blocked] = await Promise.all([get('/api/admin/stats'), get('/api/admin/bookings'), get('/api/admin/notifications'), get('/api/admin/blocked-dates')]);
  const rows = bookings.bookings.map((booking) => {
    const customer = booking.customerId;
    return `<article class="review-card"><p><strong>${escapeHTML(booking.id)}</strong> · ${escapeHTML(booking.status)} · ${escapeHTML(booking.eventType)} · ${escapeHTML(booking.eventDate)}</p><p>Customer ${escapeHTML(customer)} · ${booking.days} day(s) · ${money(booking.pricing.total)}</p>${booking.status === 'WAITING_LIST' ? `<label class="form-field">Assign photographer<select data-assign-select="${escapeHTML(booking.id)}">${state.photographers.map((item) => `<option value="${escapeHTML(item.id)}">${escapeHTML(item.name)} · ${escapeHTML(item.city)}</option>`).join('')}</select></label><button class="outline-button" data-action="admin-assign" data-id="${escapeHTML(booking.id)}" type="button">Assign and confirm</button>` : ''}${booking.status === 'CONFIRMED' ? `<p>Advance deadline ${escapeHTML(booking.advanceDueBy || '')} · ${booking.advanceReceived ? 'Received (simulated)' : 'Not yet recorded'}</p>${booking.advanceReceived ? '' : `<button class="outline-button" data-action="admin-advance" data-id="${escapeHTML(booking.id)}" type="button">Mark advance received</button> `}<button class="outline-button" data-action="admin-complete" data-id="${escapeHTML(booking.id)}" type="button">Mark completed</button>` : ''}</article>`;
  }).join('');
  const blockedRows = blocked.blockedDates.map((item) => `<p>${escapeHTML(state.photographers.find((photo) => photo.id === item.photographerId)?.name || item.photographerId)} · ${escapeHTML(item.date)} ${escapeHTML(item.reason)} <button class="quiet-button" type="button" data-action="unblock-date" data-photographer="${escapeHTML(item.photographerId)}" data-date="${escapeHTML(item.date)}">Remove block</button></p>`).join('');
  showModal(`<p class="eyebrow">Admin panel · sample data · CaptureMoments v${version}</p><h2>Booking desk.</h2><button class="outline-button" type="button" data-action="logout">Sign out</button><div class="city-list">${Object.entries(stats.stats).map(([key, value]) => `<div class="city-row"><span>${escapeHTML(key)}</span><strong>${value}</strong></div>`).join('')}</div><section class="modal-section"><p class="eyebrow">Waiting list and active bookings</p>${rows || '<p>No booking requests yet.</p>'}</section><section class="modal-section"><p class="eyebrow">Block a photographer date</p><form id="block-date-form" class="booking-form"><label class="form-field">Photographer<select name="photographerId">${state.photographers.map((item) => `<option value="${escapeHTML(item.id)}">${escapeHTML(item.name)} · ${escapeHTML(item.city)}</option>`).join('')}</select></label><label class="form-field">Date<input type="date" name="date" required min="${tomorrowString()}"></label><label class="form-field full">Reason<input name="reason" maxlength="200"></label><button class="pill-button full" type="submit">Block date</button></form>${blockedRows || '<p>No blocked dates.</p>'}</section><section class="modal-section"><p class="eyebrow">Notification log</p>${notices.notifications.map((item) => `<p>${escapeHTML(item.event)} · ${escapeHTML(item.timestamp)} · ${escapeHTML(item.payload.bookingId)}</p>`).join('') || '<p>No notifications yet.</p>'}</section>`, 'Admin dashboard');
}

async function showInvoice(id) {
  const result = await get(`/api/bookings/${encodeURIComponent(id)}/invoice`);
  const booking = result.booking;
  const amounts = result.amounts || {
    total: booking.pricing.total,
    advance: booking.status === 'WAITING_LIST' ? 0 : booking.pricing.advance,
    advancePaid: booking.advanceReceived ? booking.pricing.advance : 0,
    balance: booking.pricing.total - booking.pricing.advance,
    amountDue: booking.status === 'WAITING_LIST' ? 0 : (booking.advanceReceived ? booking.pricing.total - booking.pricing.advance : booking.pricing.advance),
    refundAmount: booking.refundAmount || 0,
    refundNote: booking.refundNote || ''
  };
  showModal(`<p class="eyebrow">CaptureMoments · receipt (simulated payment)</p><h2>Booking invoice.</h2><p>Booking ID ${escapeHTML(booking.id)} · Status: ${escapeHTML(booking.status.replaceAll('_', ' '))}</p><p>${escapeHTML(result.photographerName)} · ${escapeHTML(booking.eventDate)} · ${booking.days} day(s)</p><div class="invoice-lines"><div class="invoice-row"><span>${escapeHTML(booking.packageName)} · ${booking.days} day(s) total</span><strong>${money(amounts.total)}</strong></div><div class="invoice-row"><span>Advance (20%)</span><strong>${money(amounts.advancePaid)} paid${booking.advanceReceived ? ' (simulated)' : (booking.status === 'CONFIRMED' ? ' · due within 48 hrs' : '')}</strong></div><div class="invoice-row"><span>Remaining balance (80%)</span><strong>${money(amounts.balance)}</strong></div><div class="invoice-row"><span>Amount due now</span><strong>${money(amounts.amountDue)}</strong></div>${amounts.refundNote ? `<div class="invoice-row"><span>Refund note (simulated)</span><strong>${amounts.refundAmount ? `${money(amounts.refundAmount)} · ` : ''}${escapeHTML(amounts.refundNote)}</strong></div>` : ''}</div><p>No real money moves in this college capstone. All advance payments and refunds are simulated records.</p><button class="pill-button" type="button" data-action="print">Print invoice</button>`, 'Invoice');
}

function updateCompareTray() {
  const tray = document.querySelector('#compare-tray');
  tray.hidden = state.compare.length < 2;
  document.querySelector('#compare-content').textContent = `${state.compare.length} selected`;
  if (state.photographers.length) renderPhotographers();
}

function openCompare() {
  const items = state.compare.map((id) => state.photographers.find((item) => item.id === id)).filter(Boolean);
  if (items.length < 2) return;
  showModal(`<p class="eyebrow">Side-by-side</p><h2>Compare photographers.</h2><div class="table-scroll"><table class="compare-table"><thead><tr><th></th>${items.map((item) => `<th>${escapeHTML(item.name)}</th>`).join('')}</tr></thead><tbody><tr><th>City</th>${items.map((item) => `<td>${escapeHTML(item.city)}</td>`).join('')}</tr><tr><th>Style</th>${items.map((item) => `<td>${escapeHTML(item.specialties.join(', '))}</td>`).join('')}</tr><tr><th>Basic · 4 hours</th>${items.map((item) => `<td>${money(item.fromPrice)} / day</td>`).join('')}</tr><tr><th>Rating</th>${items.map((item) => `<td>${item.rating ? `${item.rating} / 5 · ${item.reviewCount} reviews` : 'No reviews yet'}</td>`).join('')}</tr><tr><th>Languages</th>${items.map((item) => `<td>${escapeHTML(item.languages.join(', '))}</td>`).join('')}</tr></tbody></table></div>`, 'Compare photographers');
}

function focusLightbox(index) {
  const photographer = state.selectedPhotographer;
  lightboxOpen = true;
  state.lightboxIndex = Math.max(0, Math.min(index, photographer.portfolio.length - 1));
  showModal(lightboxMarkup(photographer, state.lightboxIndex), 'Portfolio image');
}

document.querySelector('#theme-toggle').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
document.querySelector('#account-button').addEventListener('click', openAccount);
document.querySelector('#modal-close').addEventListener('click', closeModal);
modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });
modal.addEventListener('close', () => { if (location.hash.startsWith('#/')) history.replaceState(null, '', '#home'); });
modal.addEventListener('close', () => { lightboxOpen = false; });
document.querySelector('#compare-open').addEventListener('click', openCompare);
document.querySelector('#compare-clear').addEventListener('click', () => { state.compare = []; saveState(); updateCompareTray(); });
document.querySelector('#clear-filters').addEventListener('click', () => {
  state.filters = { q: '', city: '', event: '', maxBudget: '', sort: 'name', date: '', favoritesOnly: false };
  const saved = document.querySelector('#favorites-only');
  saved.setAttribute('aria-pressed', 'false');
  saved.textContent = '♡ Saved';
  syncFiltersToUI();
});
document.querySelector('#favorites-only').addEventListener('click', (event) => {
  state.filters.favoritesOnly = !state.filters.favoritesOnly;
  event.currentTarget.setAttribute('aria-pressed', String(state.filters.favoritesOnly));
  event.currentTarget.textContent = state.filters.favoritesOnly ? '♥ Saved only' : '♡ Saved';
  renderPhotographers();
});

for (const [selector, field] of [['#grid-query', 'q'], ['#grid-city', 'city'], ['#grid-event', 'event'], ['#grid-budget', 'maxBudget'], ['#grid-sort', 'sort']]) {
  document.querySelector(selector).addEventListener('input', (event) => { state.filters[field] = event.target.value; renderPhotographers(); refreshReveals(); });
}

document.querySelector('#search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  state.filters.event = String(data.get('event') || '');
  state.filters.city = String(data.get('city') || '');
  state.filters.q = String(data.get('q') || '');
  state.filters.date = String(data.get('date') || '');
  syncFiltersToUI();
  document.querySelector('#photographers').scrollIntoView({ behavior: 'smooth' });
});

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  try {
    if (action === 'profile') openProfile(id);
    if (action === 'event-filter') { state.filters.event = button.dataset.event; syncFiltersToUI(); document.querySelector('#photographers').scrollIntoView({ behavior: 'smooth' }); }
    if (action === 'city-filter') { state.filters.city = button.dataset.city; syncFiltersToUI(); document.querySelector('#photographers').scrollIntoView({ behavior: 'smooth' }); }
    if (action === 'favorite') {
      if (state.favorites.has(id)) state.favorites.delete(id); else state.favorites.add(id);
      saveState(); renderPhotographers(); toast(state.favorites.has(id) ? 'Saved to favourites.' : 'Removed from favourites.');
    }
    if (action === 'compare') {
      if (state.compare.includes(id)) state.compare = state.compare.filter((entry) => entry !== id);
      else if (state.compare.length < 3) state.compare.push(id);
      else { toast('Compare up to three photographers at a time.', 'error'); return; }
      saveState(); updateCompareTray();
    }
    if (action === 'choose-package') {
      state.selectedPackage = button.dataset.package;
      if (state.selectedPhotographer) showModal(bookingFormMarkup(state.selectedPhotographer, state.selectedPackage), 'Booking request');
    }
    if (action === 'booking-form') {
      state.selectedPhotographer = state.photographers.find((item) => item.id === id);
      state.selectedPackage = 'basic';
      showModal(bookingFormMarkup(state.selectedPhotographer), 'Booking request');
    }
    if (action === 'lightbox') focusLightbox(Number(button.dataset.index));
    if (action === 'lightbox-prev') focusLightbox((state.lightboxIndex - 1 + state.selectedPhotographer.portfolio.length) % state.selectedPhotographer.portfolio.length);
    if (action === 'lightbox-next') focusLightbox((state.lightboxIndex + 1) % state.selectedPhotographer.portfolio.length);
    if (action === 'auth-mode') renderAuthForm(button.dataset.mode);
    if (action === 'rate') {
      selectedRating = Number(button.dataset.rating);
      document.querySelectorAll('.star-input button').forEach((item) => {
        const active = Number(item.dataset.rating) <= selectedRating;
        item.setAttribute('aria-pressed', String(active)); item.textContent = active ? '★' : '☆';
      });
    }
    if (action === 'record-advance') {
      await post(`/api/bookings/${encodeURIComponent(id)}/record-advance`, {});
      await loadBookings(); renderBookings(); toast('Advance recorded (simulated). Date locked.');
    }
    if (action === 'invoice') await showInvoice(id);
    if (action === 'cancel-booking') {
      if (button.dataset.status === 'CONFIRMED') {
        showModal(`<p class="eyebrow">Cancel booking · ${escapeHTML(id)}</p><h2>Confirm cancellation.</h2><p>Have you informed the photographer about cancelling this confirmed booking?</p><div class="card-bottom"><button class="pill-button" type="button" data-action="confirm-cancel" data-id="${escapeHTML(id)}">Yes, I informed them</button><button class="outline-button" type="button" data-action="back-to-bookings">Keep booking</button></div>`, 'Cancel booking');
        return;
      }
      await post(`/api/bookings/${encodeURIComponent(id)}/cancel`, { photographerInformed: false });
      await loadBookings(); renderBookings(); toast('Booking cancelled.');
    }
    if (action === 'confirm-cancel') {
      await post(`/api/bookings/${encodeURIComponent(id)}/cancel`, { photographerInformed: true });
      await loadBookings(); openBookings(); toast('Booking cancelled.');
    }
    if (action === 'back-to-bookings') openBookings();
    if (action === 'reschedule') {
      const booking = state.bookings.find((item) => item.id === id);
      showModal(`<p class="eyebrow">Reschedule · ${escapeHTML(id)}</p><h2>Choose new dates.</h2><form id="reschedule-form" class="booking-form"><input type="hidden" name="id" value="${escapeHTML(id)}"><label class="form-field">New event date<input name="eventDate" type="date" value="${escapeHTML(booking.eventDate)}" min="${tomorrowString()}" required></label><label class="form-field">Days<select name="days">${[1,2,3,4,5,6,7].map((days) => `<option value="${days}" ${days === booking.days ? 'selected' : ''}>${days} days</option>`).join('')}</select></label>${booking.status === 'CONFIRMED' ? '<label class="form-field full"><span>If the assigned photographer is busy</span><select name="returnToWaitingList"><option value="false">Keep booking and show the conflict</option><option value="true">I agree to return to the waiting list</option></select></label>' : ''}<button class="pill-button full" type="submit">Save new date</button></form>`, 'Reschedule booking');
    }
    if (action === 'admin-assign') {
      const photographerId = document.querySelector(`[data-assign-select="${CSS.escape(id)}"]`).value;
      await post(`/api/admin/bookings/${encodeURIComponent(id)}/assign`, { photographerId }); await openAdmin(); toast('Photographer assigned.');
    }
    if (action === 'admin-advance') { await post(`/api/admin/bookings/${encodeURIComponent(id)}/advance-received`, {}); await openAdmin(); toast('Advance recorded as simulated.'); }
    if (action === 'admin-complete') { await post(`/api/admin/bookings/${encodeURIComponent(id)}/complete`, {}); await openAdmin(); toast('Booking completed.'); }
    if (action === 'unblock-date') { await remove('/api/admin/blocked-dates', { photographerId: button.dataset.photographer, date: button.dataset.date }); await openAdmin(); toast('Date block removed.'); }
    if (action === 'print') window.print();
    if (action === 'logout') {
      await post('/api/auth/logout', {});
      state.user = null;
      state.bookings = [];
      syncAccountButton();
      closeModal();
      toast('Signed out.');
    }
  } catch (error) { toast(error.message, 'error'); }
});

document.addEventListener('submit', async (event) => {
  const form = event.target;
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    if (form.id === 'auth-form') {
      event.preventDefault();
      const registering = Boolean(form.elements.name);
      const result = await post(registering ? '/api/auth/register' : '/api/auth/login', data);
      state.user = result.user; syncAccountButton(); toast(registering ? 'Account created.' : 'Signed in.');
      await loadBookings();
      if (state.user.role === 'ADMIN') await openAdmin(); else openBookings();
    }
    if (form.id === 'booking-form') {
      event.preventDefault();
      if (!state.user) { openAccount(); toast('Sign in before sending a booking request.', 'error'); return; }
      data.days = Number(data.days);
      const result = await post('/api/bookings', data);
      toast(`Request ${result.booking.id} is on the waiting list.`);
      await loadBookings();
      showModal(`<p class="eyebrow">Request received</p><h2>On the waiting list.</h2><p>Your booking ID is ${escapeHTML(result.booking.id)}. Amount due while waiting: ₹0.</p><button class="pill-button" data-action="invoice" data-id="${escapeHTML(result.booking.id)}" type="button">View invoice</button>`, 'Booking waiting list');
    }
    if (form.id === 'review-form') {
      event.preventDefault();
      if (!selectedRating) { toast('Choose a star rating first.', 'error'); return; }
      await post('/api/reviews', { bookingId: data.bookingId, rating: selectedRating, text: data.text });
      selectedRating = 0; await hydrate();
      state.selectedPhotographer = state.photographers.find((item) => item.id === data.photographerId);
      showModal(profileMarkup(state.selectedPhotographer), `${state.selectedPhotographer.name} profile`);
      toast('Review added.');
    }
    if (form.id === 'password-form') {
      event.preventDefault(); await post('/api/auth/change-password', data); state.user = null; syncAccountButton(); closeModal(); toast('Password changed. Sign in again.');
    }
    if (form.id === 'reschedule-form') {
      event.preventDefault(); await post(`/api/bookings/${encodeURIComponent(data.id)}/reschedule`, { eventDate: data.eventDate, days: Number(data.days), returnToWaitingList: data.returnToWaitingList === 'true' });
      await loadBookings(); openBookings(); toast('Booking dates updated.');
    }
    if (form.id === 'block-date-form') {
      event.preventDefault(); await post('/api/admin/blocked-dates', data); await openAdmin(); toast('Date blocked.');
    }
  } catch (error) {
    const note = form.querySelector('#auth-note');
    if (note && error.fields) note.textContent = Object.values(error.fields).join(' ');
    toast(error.message, 'error');
  }
});

document.addEventListener('change', async (event) => {
  const filterFields = { 'grid-city': 'city', 'grid-event': 'event', 'grid-budget': 'maxBudget', 'grid-sort': 'sort' };
  if (filterFields[event.target.id]) {
    state.filters[filterFields[event.target.id]] = event.target.value;
    renderPhotographers();
    refreshReveals();
  }
  if (event.target.id === 'availability-date' && state.selectedPhotographer) {
    const month = event.target.value.slice(0, 7);
    if (!month) return;
    try {
      const result = await get(`/api/photographers/${encodeURIComponent(state.selectedPhotographer.id)}/availability?month=${month}`);
      const chosen = event.target.value;
      document.querySelector('#availability-result').textContent = result.unavailable.includes(chosen) ? 'This photographer is unavailable on that date.' : 'No booked or blocked dates found for that day.';
    } catch (error) { toast(error.message, 'error'); }
  }
  if (event.target.closest('#booking-form')) {
    const form = event.target.closest('#booking-form');
    const packagePrice = Number(form.elements.packageId.selectedOptions[0].dataset.price || 0);
    const total = packagePrice * Number(form.elements.days.value);
    form.querySelector('#booking-estimate').textContent = `Total ${money(total)} · Amount due while waiting: ₹0`;
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'booking-search') renderBookings();
});

document.addEventListener('error', (event) => {
  if (event.target instanceof HTMLImageElement && event.target.hasAttribute('data-fallback')) {
    event.target.classList.add('is-missing');
  }
}, true);
document.addEventListener('load', (event) => {
  if (event.target instanceof HTMLImageElement && event.target.hasAttribute('data-fallback')) event.target.classList.add('is-loaded');
}, true);
const heroCover = document.querySelector('#hero-cover');
if (heroCover) {
  heroCover.addEventListener('load', () => heroCover.classList.add('is-loaded'), { once: true });
  heroCover.addEventListener('error', () => heroCover.classList.add('is-missing'), { once: true });
  if (heroCover.complete) heroCover.classList.add(heroCover.naturalWidth > 0 ? 'is-loaded' : 'is-missing');
}

document.addEventListener('keydown', (event) => {
  if (!modal.open) return;
  if (!lightboxOpen || !state.selectedPhotographer) return;
  if (event.key === 'ArrowRight') focusLightbox((state.lightboxIndex + 1) % state.selectedPhotographer.portfolio.length);
  if (event.key === 'ArrowLeft') focusLightbox((state.lightboxIndex - 1 + state.selectedPhotographer.portfolio.length) % state.selectedPhotographer.portfolio.length);
  if (event.key === 'Home') focusLightbox(0);
  if (event.key === 'End') focusLightbox(state.selectedPhotographer.portfolio.length - 1);
});

window.addEventListener('hashchange', () => {
  const match = location.hash.match(/^#\/profile\/([^/]+)$/);
  if (match && !modal.open) openProfile(decodeURIComponent(match[1]));
});

document.documentElement.dataset.theme = localStorage.getItem('cm-theme') || 'light';
document.querySelector('#search-date')?.setAttribute('min', tomorrowString());
initMotion();
updateCompareTray();
hydrate().catch((error) => {
  document.querySelector('#result-count').textContent = 'Catalog could not load';
  toast(`Could not connect to the local server: ${error.message}`, 'error');
});
