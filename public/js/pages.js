import { get, post, remove } from './api.js';
import { escapeHTML, html, setHTML, trusted } from './html.js';

const page = document.body.dataset.page;
const money = (amount) => `₹${new Intl.NumberFormat('en-IN').format(amount || 0)}`;

document.documentElement.dataset.theme = localStorage.getItem('cm-theme') || 'light';
document.querySelector('#theme-toggle')?.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('cm-theme', next);
});

function toast(message, kind = 'success') {
  const item = document.createElement('div');
  item.className = `toast glass ${kind}`;
  item.textContent = message;
  document.querySelector('#toast-region')?.append(item);
  setTimeout(() => item.remove(), 4200);
}

async function syncAccountLink() {
  try {
    const { user } = await get('/api/auth/me');
    const link = document.querySelector('#account-link');
    if (link && user) {
      link.textContent = user.role === 'ADMIN' ? 'Admin desk' : 'My account';
      link.href = user.role === 'ADMIN' ? '/admin' : '/';
    }
    return user;
  } catch { return null; }
}

/* ---------- login / signup ---------- */
function showFieldErrors(form, fields = {}) {
  form.querySelectorAll('[data-error-for]').forEach((slot) => {
    const message = fields[slot.dataset.errorFor] || '';
    slot.textContent = message;
    slot.classList.toggle('is-shown', Boolean(message));
    const input = form.elements[slot.dataset.errorFor];
    if (input) input.setAttribute('aria-invalid', message ? 'true' : 'false');
  });
}
function showAlert(form, message) {
  const alert = form.querySelector('#form-alert');
  alert.textContent = message || '';
  alert.classList.toggle('is-shown', Boolean(message));
}
function validateAuthForm(form, registering) {
  const data = Object.fromEntries(new FormData(form).entries());
  const fields = {};
  if (registering && String(data.name || '').trim().length < 2) fields.name = 'Enter your name (at least 2 characters).';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email || '').trim())) fields.email = 'Enter a valid email address.';
  if (registering) {
    if (!(String(data.password || '').length >= 8 && /[A-Za-z]/.test(data.password) && /\d/.test(data.password))) {
      fields.password = 'Use at least 8 characters with a letter and a number.';
    }
  } else if (!data.password) fields.password = 'Enter your password.';
  return { data, fields };
}

function initAuthForm() {
  const registering = page === 'signup';
  const form = document.querySelector(registering ? '#signup-form' : '#login-form');
  if (!form) return;
  form.addEventListener('input', () => { showAlert(form, ''); });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { data, fields } = validateAuthForm(form, registering);
    showFieldErrors(form, fields);
    if (Object.keys(fields).length) { showAlert(form, 'Please fix the highlighted fields.'); return; }
    const button = form.querySelector('#submit-button');
    button.disabled = true;
    button.textContent = registering ? 'Creating account…' : 'Signing in…';
    try {
      const payload = registering
        ? { name: String(data.name).trim(), email: String(data.email).trim(), password: data.password }
        : { email: String(data.email).trim(), password: data.password };
      const result = await post(registering ? '/api/auth/register' : '/api/auth/login', payload);
      toast(registering ? 'Account created. Welcome to CaptureMoments.' : 'Signed in.');
      const next = new URLSearchParams(location.search).get('next');
      const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
      location.href = safeNext || (result.user.role === 'ADMIN' ? '/admin' : '/#photographers');
    } catch (error) {
      button.disabled = false;
      button.textContent = registering ? 'Create account' : 'Sign in';
      if (error.code === 'EMAIL_EXISTS') {
        showFieldErrors(form, { email: 'An account with this email already exists. Try signing in instead.' });
        showAlert(form, 'That email is already registered.');
      } else if (error.fields && typeof error.fields === 'object' && !Array.isArray(error.fields)) {
        showFieldErrors(form, error.fields);
        showAlert(form, error.message);
      } else {
        // Wrong password / unknown email: one clear message inside the page.
        showAlert(form, error.message || 'Something went wrong. Please try again.');
        if (!registering) showFieldErrors(form, { password: 'Check your email and password, then try again.' });
      }
    }
  });
}

/* ---------- admin ---------- */
let photographers = [];

async function renderAdmin() {
  const root = document.querySelector('#admin-root');
  const sub = document.querySelector('#admin-sub');
  const user = await syncAccountLink();
  if (!user) {
    sub.textContent = 'Sign in with a team (admin) account to open the booking desk.';
    setHTML(root, `<section class="auth-card denied-card">
      <p class="eyebrow">Admin sign-in</p>
      <h2 class="page-title">Team members <i>only.</i></h2>
      <p class="page-sub">You are not signed in. Admin access is given to the emails listed in <strong>ADMIN_EMAILS</strong> when they register. If the list is empty, the first registered account is the admin.</p>
      <div class="admin-actions center"><a class="pill-button intro-cta" href="/login?next=/admin">Sign in as admin</a><a class="outline-button intro-cta-ghost" href="/signup">Create account</a></div>
    </section>`);
    return;
  }
  if (user.role !== 'ADMIN') {
    sub.textContent = `Signed in as ${user.email}.`;
    setHTML(root, `<section class="auth-card denied-card">
      <p class="eyebrow">Access denied</p>
      <h2 class="page-title">This desk is <i>not yours.</i></h2>
      <p class="page-sub">Your account (${escapeHTML(user.email)}) is a customer account, so admin data is not shown. If you are a team member, ask for your email to be added to <strong>ADMIN_EMAILS</strong>, then sign in again — you will be promoted automatically.</p>
      <div class="admin-actions center"><a class="pill-button intro-cta" href="/#photographers">Browse photographers</a><button class="outline-button intro-cta-ghost" type="button" id="admin-logout">Sign out</button></div>
    </section>`);
    document.querySelector('#admin-logout')?.addEventListener('click', logout);
    return;
  }
  sub.textContent = `Signed in as admin · ${user.email} · sample data`;
  const [catalog, stats, bookings, notices, blocked, aws] = await Promise.all([
    get('/api/photographers'), get('/api/admin/stats'), get('/api/admin/bookings'),
    get('/api/admin/notifications'), get('/api/admin/blocked-dates'), get('/api/admin/aws-status')
  ]);
  photographers = catalog.photographers;
  const statCards = Object.entries(stats.stats).map(([key, value]) =>
    html`<div class="admin-stat"><strong>${value}</strong><span>${key}</span></div>`).join('');
  const bookingRows = bookings.bookings.map((booking) => html`<article class="review-card">
      <p><strong>${booking.id}</strong> · ${booking.status} · ${booking.eventType} · ${booking.eventDate}</p>
      <p>Customer ${booking.customerId} · ${booking.days} day(s) · ${money(booking.pricing.total)}</p>
      ${booking.status === 'WAITING_LIST' ? trusted(`<label class="form-field">Assign photographer<select data-assign-select="${escapeHTML(booking.id)}">${photographers.map((item) => `<option value="${escapeHTML(item.id)}">${escapeHTML(item.name)} · ${escapeHTML(item.city)}</option>`).join('')}</select></label>
      <div class="admin-actions"><button class="outline-button" type="button" data-admin-action="assign" data-id="${escapeHTML(booking.id)}">Assign and confirm</button></div>`) : trusted('')}
      ${booking.status === 'CONFIRMED' ? trusted(`<p>Advance deadline ${escapeHTML(booking.advanceDueBy || '')} · ${booking.advanceReceived ? 'Received (simulated)' : 'Not yet recorded'}</p>
      <div class="admin-actions"><button class="outline-button" type="button" data-admin-action="advance" data-id="${escapeHTML(booking.id)}">Mark advance received</button><button class="outline-button" type="button" data-admin-action="complete" data-id="${escapeHTML(booking.id)}">Mark completed</button></div>`) : trusted('')}
    </article>`).join('');
  const blockedRows = blocked.blockedDates.map((item) => html`<p>${photographers.find((photo) => photo.id === item.photographerId)?.name || item.photographerId} · ${item.date} ${item.reason}
    <button class="quiet-button" type="button" data-admin-action="unblock" data-photographer="${item.photographerId}" data-date="${item.date}">Remove block</button></p>`).join('');
  const awsRows = aws.services.map((service) => html`<tr>
      <td><strong>${service.name}</strong></td><td>${service.role}</td>
      <td><span class="aws-state ${service.state}">${service.state === 'configured' ? 'Configured' : 'Simulated locally'}</span><br><small>${service.detail}</small></td>
    </tr>`).join('');
  const tomorrow = new Date(Date.now() + 330 * 60_000 + 86_400_000).toISOString().slice(0, 10);
  setHTML(root, `<div class="admin-shell">
    <section class="admin-card"><p class="eyebrow">Overview</p><h2>At a glance.</h2>
      <div class="admin-stats">${statCards}</div>
      <div class="admin-actions"><button class="outline-button" type="button" id="admin-logout">Sign out</button><a class="outline-button intro-cta-ghost" href="/">View website</a></div>
    </section>
    <section class="admin-card"><p class="eyebrow">Bookings</p><h2>Waiting list and active bookings.</h2>
      ${bookingRows || '<p>No booking requests yet.</p>'}</section>
    <section class="admin-card"><p class="eyebrow">Availability</p><h2>Block a photographer date.</h2>
      <form id="block-date-form" class="booking-form">
        <label class="form-field">Photographer<select name="photographerId">${photographers.map((item) => `<option value="${escapeHTML(item.id)}">${escapeHTML(item.name)} · ${escapeHTML(item.city)}</option>`).join('')}</select></label>
        <label class="form-field">Date<input type="date" name="date" required min="${tomorrow}"></label>
        <label class="form-field full">Reason<input name="reason" maxlength="200"></label>
        <button class="pill-button full" type="submit">Block date</button>
      </form>${blockedRows || '<p>No blocked dates.</p>'}</section>
    <section class="admin-card"><p class="eyebrow">Notifications · SNS + Lambda</p><h2>Notification log.</h2>
      ${notices.notifications.map((item) => `<p>${escapeHTML(item.event)} · ${escapeHTML(item.timestamp)} · ${escapeHTML(item.payload.bookingId)} · ${escapeHTML(item.delivery || 'simulated')}</p>`).join('') || '<p>No notifications yet. Booking events will appear here, and publish to SNS when it is configured.</p>'}</section>
    <section class="admin-card"><p class="eyebrow">Amazon AWS · region ${escapeHTML(aws.region)}</p><h2>AWS services status.</h2>
      <p class="auth-note">Honest status: “Simulated locally” means the code and configuration are ready, but no real AWS resource is connected yet. Nothing here shows secrets or keys. Deployment steps: <strong>AWS-DEPLOYMENT.md</strong> in the project folder.</p>
      <div class="table-scroll"><table class="aws-table"><thead><tr><th>Service</th><th>Role in CaptureMoments</th><th>State</th></tr></thead><tbody>${awsRows}</tbody></table></div>
    </section>
  </div>`);
  document.querySelector('#admin-logout')?.addEventListener('click', logout);
  document.querySelector('#block-date-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try { await post('/api/admin/blocked-dates', data); toast('Date blocked.'); await renderAdmin(); }
    catch (error) { toast(error.message, 'error'); }
  });
}

async function logout() {
  await post('/api/auth/logout', {});
  toast('Signed out.');
  location.href = '/login';
}

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-admin-action]');
  if (!button) return;
  const { adminAction, id } = button.dataset;
  try {
    if (adminAction === 'assign') {
      const photographerId = document.querySelector(`[data-assign-select="${CSS.escape(id)}"]`).value;
      await post(`/api/admin/bookings/${encodeURIComponent(id)}/assign`, { photographerId });
      toast('Photographer assigned.');
    }
    if (adminAction === 'advance') { await post(`/api/admin/bookings/${encodeURIComponent(id)}/advance-received`, {}); toast('Advance recorded as simulated.'); }
    if (adminAction === 'complete') { await post(`/api/admin/bookings/${encodeURIComponent(id)}/complete`, {}); toast('Booking completed.'); }
    if (adminAction === 'unblock') { await remove('/api/admin/blocked-dates', { photographerId: button.dataset.photographer, date: button.dataset.date }); toast('Date block removed.'); }
    await renderAdmin();
  } catch (error) { toast(error.message, 'error'); }
});

if (page === 'login' || page === 'signup') { initAuthForm(); syncAccountLink(); }
if (page === 'admin') renderAdmin().catch((error) => {
  document.querySelector('#admin-sub').textContent = 'Could not load the admin desk.';
  setHTML(document.querySelector('#admin-root'), `<section class="auth-card denied-card"><p class="form-alert is-shown">${escapeHTML(error.message)}</p><div class="admin-actions center"><a class="pill-button intro-cta" href="/login?next=/admin">Sign in</a></div></section>`);
});
