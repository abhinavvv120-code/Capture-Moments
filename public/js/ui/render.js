import { html, setHTML, trusted } from '../html.js';
import { state } from '../state.js';

export const money = (amount) => `₹${new Intl.NumberFormat('en-IN').format(amount || 0)}`;

export function fillSelect(select, values, label = (value) => value) {
  const first = select.options[0];
  select.replaceChildren(first);
  values.forEach((value) => {
    const option = document.createElement('option');
    option.value = typeof value === 'string' ? value : value.name;
    option.textContent = label(value);
    select.append(option);
  });
}

export function renderEventControls() {
  const events = state.events.map((item) => item.name);
  const cities = [...new Set(state.photographers.flatMap((item) => [item.city, ...(item.serviceCities || [])]))].sort();
  fillSelect(document.querySelector('#search-event'), events);
  fillSelect(document.querySelector('#grid-event'), events);
  fillSelect(document.querySelector('#search-city'), cities);
  fillSelect(document.querySelector('#grid-city'), cities);
  const marquee = document.querySelector('#event-marquee');
  const row = [...events, ...events].map((event) => html`<button class="event-item" type="button" data-action="event-filter" data-event="${event}">${event}</button>`).join('');
  setHTML(marquee, row);
  const occasions = ['Wedding', 'Engagement', 'Birthday', 'Baby Shower', 'Housewarming', 'Corporate', 'College Fest', 'Portrait', 'Product Shoot', 'Haldi/Mehendi/Sangeet'];
  const occasionPhotos = { Wedding: 'wedding', Engagement: 'engagement', Birthday: 'birthday', 'Baby Shower': 'baby-shower', Housewarming: 'housewarming', Corporate: 'corporate', 'College Fest': 'college-fest', Portrait: 'portrait', 'Product Shoot': 'product-shoot', 'Haldi/Mehendi/Sangeet': 'haldi-mehendi-sangeet' };
  setHTML(document.querySelector('#occasion-grid'), occasions.map((event, index) => html`
    <button class="occasion-tile reveal" type="button" data-action="event-filter" data-event="${event}" aria-label="Browse ${event} photographers">
      <img class="occasion-photo" src="/occasions/${occasionPhotos[event]}.jpg" width="1200" height="900" alt="" loading="lazy" decoding="async">
      <span class="occasion-art occasion-art-${index + 1}" aria-hidden="true"></span>
      <span class="occasion-plate"><strong>${event}</strong><small>Fig. ${String(index + 1).padStart(2, '0')}</small></span>
    </button>`).join(''));
  const counts = cities.map((city) => ({ city, count: state.photographers.filter((item) => item.city === city || (item.serviceCities || []).includes(city)).length }));
  setHTML(document.querySelector('#city-list'), counts.map(({ city, count }) => html`
    <div class="city-row"><button type="button" data-action="city-filter" data-city="${city}">${city}</button><span>${count} ${count === 1 ? 'photographer' : 'photographers'}</span></div>`).join(''));
}

export function filteredPhotographers() {
  let result = [...state.photographers];
  const query = state.filters.q.trim().toLocaleLowerCase('en-IN');
  if (query) result = result.filter((item) => [item.name, item.city, ...(item.serviceCities || []), ...item.languages, ...item.specialties].join(' ').toLocaleLowerCase('en-IN').includes(query));
  if (state.filters.city) result = result.filter((item) => item.city === state.filters.city || (item.serviceCities || []).includes(state.filters.city));
  if (state.filters.event) result = result.filter((item) => item.specialties.includes(state.filters.event));
  if (state.filters.maxBudget) result = result.filter((item) => item.fromPrice <= Number(state.filters.maxBudget));
  if (state.filters.favoritesOnly) result = result.filter((item) => state.favorites.has(item.id));
  if (state.filters.sort === 'price-low') result.sort((a, b) => a.fromPrice - b.fromPrice || (b.rating || 0) - (a.rating || 0));
  else if (state.filters.sort === 'price-high') result.sort((a, b) => b.fromPrice - a.fromPrice || (b.rating || 0) - (a.rating || 0));
  else result.sort((a, b) => (b.rating || 0) - (a.rating || 0) || b.reviewCount - a.reviewCount || a.fromPrice - b.fromPrice);
  return result;
}

export function renderPhotographers() {
  const results = filteredPhotographers();
  document.querySelector('#photographer-grid').setAttribute('aria-busy', 'false');
  document.querySelector('#result-count').textContent = `${results.length} ${results.length === 1 ? 'photographer' : 'photographers'}`;
  const emptyState = document.querySelector('#empty-state');
  emptyState.hidden = results.length !== 0;
  if (results.length === 0) {
    emptyState.querySelector('.serif').textContent = state.filters.favoritesOnly ? 'No saved photographers yet.' : 'No frames found.';
    emptyState.querySelectorAll('p')[1].textContent = state.filters.favoritesOnly
      ? 'Tap the heart on a photographer card to save them here, then use Saved to see only your favourites.'
      : 'Try a different city or occasion.';
  }
  setHTML(document.querySelector('#photographer-grid'), results.map((item) => {
    const image = item.portfolio[0];
    return html`<article class="photographer-card reveal" data-id="${item.id}">
      <div class="card-media"><div class="card-art" aria-hidden="true"></div>
        <img class="card-cover" src="${image.src}" width="${image.width}" height="${image.height}" alt="${image.alt}" loading="lazy" decoding="async" data-fallback>
        <button class="card-open" type="button" data-action="profile" data-id="${item.id}" aria-label="View ${item.name}'s profile"></button>
        <button class="favorite-button" type="button" data-action="favorite" data-id="${item.id}" aria-pressed="${state.favorites.has(item.id)}" aria-label="${state.favorites.has(item.id) ? 'Remove from' : 'Add to'} favourites">${state.favorites.has(item.id) ? '♥' : '♡'}</button>
        <button class="compare-check" type="button" data-action="compare" data-id="${item.id}" aria-pressed="${state.compare.includes(item.id)}" aria-label="${state.compare.includes(item.id) ? 'Remove from' : 'Add to'} compare">${state.compare.includes(item.id) ? '✓' : '+'}</button>
        ${item.verified ? trusted('<span class="verified-label">Identity &amp; portfolio reviewed</span>') : trusted('')}
      </div>
      <div class="card-copy"><h3>${item.name}</h3><p class="card-meta">${item.city} · ${item.specialties.slice(0, 2).join(' · ')} · ${item.rating ? `${item.rating} / 5` : 'New profile'}</p>
        <div class="card-bottom"><p class="card-price">${money(item.fromPrice)}<small> / day · Basic 4 hrs</small></p><button class="outline-button" type="button" data-action="profile" data-id="${item.id}">View profile</button></div></div>
    </article>`;
  }).join(''));
  document.querySelectorAll('.card-cover').forEach((image) => image.addEventListener('error', () => image.classList.add('is-missing'), { once: true }));
  document.querySelectorAll('.card-cover').forEach((image) => image.addEventListener('load', () => image.classList.add('is-loaded'), { once: true }));
}

export function renderRecent() {
  const wrapper = document.querySelector('#recently-viewed');
  const list = document.querySelector('#recent-list');
  const recent = state.recent.map((id) => state.photographers.find((item) => item.id === id)).filter(Boolean);
  wrapper.hidden = recent.length === 0;
  setHTML(list, recent.map((item) => html`<button class="recent-chip" type="button" data-action="profile" data-id="${item.id}">${item.name} · ${item.city}</button>`).join(''));
}

export function updateFooter(version) {
  document.querySelector('#footer-version').textContent = `CAPTUREMOMENTS V7 · AWS + intro build · 22 Dec 2026 · photos v2 (v${version})`;
}
