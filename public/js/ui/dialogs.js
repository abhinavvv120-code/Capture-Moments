import { html, setHTML, trusted } from '../html.js';
import { state } from '../state.js';
import { money } from './render.js';

export const modal = document.querySelector('#modal');
const content = document.querySelector('#modal-content');

let savedScrollY = null;
export function showModal(markup, title = 'CaptureMoments') {
  if (!modal.open) savedScrollY = window.scrollY;
  state.modalReturnFocus = document.activeElement;
  setHTML(content, markup);
  const heading = content.querySelector('h2');
  if (heading) { heading.id = 'modal-title'; heading.tabIndex = -1; }
  const ist = new Date(Date.now() + 330 * 60_000);
  ist.setUTCDate(ist.getUTCDate() + 1);
  const minimumDate = ist.toISOString().slice(0, 10);
  content.querySelectorAll('input[type="date"]').forEach((input) => input.setAttribute('min', minimumDate));
  modal.setAttribute('aria-label', title);
  if (!modal.open) modal.showModal();
  heading?.focus({ preventScroll: true });
}
export function closeModal() {
  if (modal.open) modal.close();
  restoreScroll();
  state.modalReturnFocus?.focus?.({ preventScroll: true });
}
function restoreScroll() {
  // Closing a dialog must return to the exact place on the page (also on Esc,
  // which fires the dialog 'close' event without calling closeModal).
  if (savedScrollY !== null && Math.abs(window.scrollY - savedScrollY) > 2) {
    window.scrollTo({ top: savedScrollY, behavior: 'instant' });
  }
  savedScrollY = null;
}
modal.addEventListener('close', restoreScroll);

export function profileMarkup(photographer) {
  const packageCards = photographer.packages.map((item) => html`<article class="package-card">
    <h3>${item.name}</h3><p>${item.hours} hours of coverage</p><strong>${money(item.price)} / day</strong>
    <ul>${trusted(item.deliverables.map((deliverable) => html`<li>${deliverable}</li>`).join(''))}</ul>
    <p>Teaser within 48 hours · Gallery in ${item.galleryWeeks} weeks · ${item.albumIncluded ? 'Album included' : 'Optional album'} in ${item.albumWeeks} weeks</p>
    <button class="outline-button" type="button" data-action="choose-package" data-package="${item.id}">Choose ${item.name}</button>
  </article>`).join('');
  const portfolio = photographer.portfolio.map((photo, index) => html`<button class="portfolio-item" type="button" data-action="lightbox" data-index="${index}" aria-label="Open image ${index + 1}: ${photo.caption}">
    <span class="portfolio-art portfolio-art-${index + 1}" aria-hidden="true"></span><img src="${photo.src}" width="${photo.width}" height="${photo.height}" alt="${photo.alt}" loading="lazy" decoding="async" data-fallback><span>${photo.caption}</span></button>`).join('');
  const reviews = photographer.reviews.map((review) => html`<article class="review-card"><p>${'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)} · ${review.author || 'Sample customer'}</p><p>${review.text}</p><small>${review.sample ? 'Sample review' : 'Customer review'}</small></article>`).join('');
  const rating = photographer.rating ? `${photographer.rating} / 5 from ${photographer.reviewCount} reviews` : 'No reviews yet';
  const verified = photographer.verified ? '<p class="eyebrow">Identity and portfolio reviewed by an admin</p>' : '';
  const canReview = state.user && state.bookings?.some((booking) => booking.assignedPhotographerId === photographer.id && ['CONFIRMED', 'COMPLETED'].includes(booking.status));
  const reviewOptions = (state.bookings || []).filter((booking) => booking.assignedPhotographerId === photographer.id && ['CONFIRMED', 'COMPLETED'].includes(booking.status)).map((booking) => html`<option value="${booking.id}">${booking.id}</option>`).join('');
  const reviewForm = canReview ? trusted(`<form id="review-form" class="review-form"><input type="hidden" name="photographerId" value="${escapeValue(photographer.id)}"><label class="form-field">Your booking<select name="bookingId" required>${reviewOptions}</select></label><div class="form-field"><span>Rating</span><div class="star-input" role="group" aria-label="Choose a rating">${[1,2,3,4,5].map((value) => `<button type="button" data-action="rate" data-rating="${value}" aria-pressed="false" aria-label="${value} stars">☆</button>`).join('')}</div></div><label class="form-field">Review<textarea name="text" minlength="5" maxlength="1200" required></textarea></label><button class="pill-button" type="submit">Submit review</button></form>`) : trusted('');
  const cover = photographer.portfolio[0];
  return html`<div class="modal-hero"><span class="modal-hero-art" aria-hidden="true"></span><img class="profile-cover" src="${cover.src}" width="${cover.width}" height="${cover.height}" alt="${cover.alt}" decoding="async" data-fallback><span class="profile-cover-caption">${cover.caption}</span></div>
    <p class="eyebrow">${photographer.city}${photographer.serviceCities?.length ? ` · also serves ${photographer.serviceCities.join(', ')}` : ''} · ${photographer.specialties.join(' · ')}</p><h2>${photographer.name}</h2>${trusted(verified)}
    <p>${photographer.bio}</p><p class="card-meta">${photographer.languages.join(' · ')} · ${photographer.responseTime}</p><p>${photographer.equipment}</p><p>${rating}</p>
    <section class="modal-section"><p class="eyebrow">Portfolio · ${photographer.portfolio.length} photos</p><div class="portfolio-grid">${trusted(portfolio)}</div></section>
    <section class="modal-section"><p class="eyebrow">Packages</p><div class="package-grid">${trusted(packageCards)}</div></section>
    <section class="modal-section"><p class="eyebrow">Availability</p><label class="form-field">Check a date<input id="availability-date" type="date"></label><p id="availability-result" aria-live="polite">Choose a date to check this photographer's calendar.</p></section>
    <section class="modal-section"><p class="eyebrow">Reviews · sample data</p>${trusted(reviews)}
      ${reviewForm}
    </section>
    <section class="modal-section"><button class="pill-button" type="button" data-action="booking-form" data-id="${photographer.id}">Request this photographer</button></section>`;
}

export function bookingFormMarkup(photographer, packageId = 'basic') {
  const specialties = photographer.specialties.map((event) => html`<option>${event}</option>`).join('');
  const packages = photographer.packages.map((item) => html`<option value="${item.id}" data-price="${item.price}" ${item.id === packageId ? 'selected' : ''}>${item.name} · ${money(item.price)} / day</option>`).join('');
  const days = [1,2,3,4,5,6,7].map((count) => html`<option value="${count}">${count} ${count === 1 ? 'day' : 'days'}</option>`).join('');
  return html`<p class="eyebrow">Request a booking · waiting list</p><h2>Tell us about your day.</h2><p>${photographer.name} · ${photographer.city}</p>
    <form id="booking-form" class="booking-form"><input type="hidden" name="preferredPhotographerId" value="${photographer.id}">
      <label class="form-field">Occasion<select name="eventType" required>${trusted(specialties)}</select></label>
      <label class="form-field">Package<select name="packageId">${trusted(packages)}</select></label>
      <label class="form-field">Event date<input name="eventDate" type="date" value="${state.filters.date || ''}" required></label>
      <label class="form-field">Days<select name="days">${trusted(days)}</select></label>
      <label class="form-field full">A note for the photographer<textarea name="notes" maxlength="1000"></textarea></label>
      <p class="full" id="booking-estimate">Total ${money(photographer.packages.find((item) => item.id === packageId)?.price || 0)} · Amount due while waiting: ₹0</p><button class="pill-button full" type="submit">Send booking request</button>
    </form>`;
}

function escapeValue(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

export function lightboxMarkup(photographer, index) {
  const photo = photographer.portfolio[index];
  return html`<p class="eyebrow">${photographer.name} · ${index + 1} / ${photographer.portfolio.length}</p><h2>${photo.caption}</h2><div class="modal-hero"><span class="modal-hero-art portfolio-art-${index + 1}" aria-hidden="true"></span><img class="lightbox-image" src="${photo.src}" width="${photo.width}" height="${photo.height}" alt="${photo.alt}" data-fallback></div><p>${photo.credit}</p><div class="modal-section"><button class="outline-button" data-action="lightbox-prev" type="button">← Previous</button> <button class="outline-button" data-action="lightbox-next" type="button">Next →</button></div>`;
}
