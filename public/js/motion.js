let frame = 0;
let targetY = 0;
let currentY = 0;
let heroVisible = true;
const hero = document.querySelector('#hero-art');
const ribbon = document.querySelector('#photo-ribbon');
const title = document.querySelector('.display-title');
const cards = [];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let heroTop = 0;
let heroHeight = 1;

function cacheHeroSize() {
  if (!hero) return;
  const rect = hero.getBoundingClientRect();
  heroTop = rect.top + window.scrollY;
  heroHeight = Math.max(rect.height, 1);
}

function setRevealDelays(root) {
  root.querySelectorAll('.reveal').forEach((element, index) => {
    element.style.setProperty('--reveal-delay', `${Math.min(index, 8) * 50}ms`);
  });
}

function initIntroMotion() {
  const intro = document.querySelector('.intro');
  const inner = document.querySelector('#intro-inner');
  if (!intro || !inner || reduced) return;
  let frameId = 0;
  let progress = 0;
  let target = 0;
  let visible = true;
  const letters = inner.querySelectorAll('.intro-letter');
  const cue = intro.querySelector('.intro-scroll-cue');
  function measure() {
    const height = Math.max(intro.offsetHeight, 1);
    target = Math.max(0, Math.min(1, window.scrollY / height));
  }
  function tickIntro() {
    frameId = 0;
    progress += (target - progress) * 0.09; // fluid lerp, transform/opacity only
    const p = progress;
    inner.style.transform = `translate3d(0, ${p * -90}px, 0) scale(${1 - p * 0.08})`;
    inner.style.opacity = String(1 - p * 0.92);
    letters.forEach((letter, index) => {
      letter.style.translate = `0 ${p * (index % 2 ? -46 : -26)}px`;
    });
    if (cue) cue.style.opacity = String(Math.max(0, 1 - p * 3));
    if (Math.abs(target - progress) > 0.001 && visible) frameId = requestAnimationFrame(tickIntro);
  }
  function queue() { measure(); if (!frameId && visible) frameId = requestAnimationFrame(tickIntro); }
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) queue(); }, { threshold: 0 }).observe(intro);
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue, { passive: true });
  queue();
}

export function initMotion() {
  initIntroMotion();
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  document.querySelectorAll('.reveal, .section-heading').forEach((element) => {
    element.classList.add('reveal');
    revealObserver.observe(element);
  });
  setRevealDelays(document);
  document.body.classList.add('is-ready');

  if (ribbon) {
    const ribbonPhotos = ['/hero/ribbon-01.jpg', '/hero/ribbon-02.jpg', '/hero/ribbon-03.jpg', '/hero/ribbon-04.jpg', '/hero/ribbon-05.jpg', '/hero/ribbon-06.jpg', '/hero/ribbon-07.jpg'];
    for (let index = 0; index < 7; index += 1) {
      const card = document.createElement('div');
      card.className = 'ribbon-card';
      const art = document.createElement('div');
      art.className = `ribbon-art ribbon-art-${index + 1}`;
      const img = document.createElement('img');
      img.src = ribbonPhotos[index];
      img.alt = '';
      img.loading = index < 2 ? 'eager' : 'lazy';
      img.decoding = 'async';
      img.addEventListener('error', () => img.remove(), { once: true });
      art.append(img);
      card.append(art);
      ribbon.append(card);
      cards.push(card);
    }
  }

  if (!reduced && hero) {
    cacheHeroSize();
    const observer = new IntersectionObserver(([entry]) => { heroVisible = entry.isIntersecting; }, { threshold: 0 });
    observer.observe(hero);
    window.addEventListener('scroll', () => {
      targetY = Math.max(-1, Math.min(1, (window.scrollY - heroTop) / heroHeight));
      if (!frame && heroVisible) frame = requestAnimationFrame(tick);
    }, { passive: true });
    window.addEventListener('resize', () => { cacheHeroSize(); if (heroVisible && !frame) frame = requestAnimationFrame(tick); }, { passive: true });
  }

  document.addEventListener('pointermove', (event) => {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const target = event.target.closest('.glass');
    if (!target) return;
    const rect = target.getBoundingClientRect();
    target.style.setProperty('--pointer-x', `${event.clientX - rect.left}px`);
    target.style.setProperty('--pointer-y', `${event.clientY - rect.top}px`);
  }, { passive: true });
}

function tick() {
  frame = 0;
  currentY += (targetY - currentY) * 0.08;
  cards.forEach((card, index) => {
    const arc = Math.sin((index / cards.length) * Math.PI * 1.5 + currentY * 2.3);
    const y = arc * 45 - currentY * 90;
    const rotate = arc * 8 - currentY * (index % 2 ? 9 : -9);
    card.style.transform = `translate3d(0, ${y}px, 0) rotate(${rotate}deg)`;
  });
  if (title) title.style.transform = `translate3d(0, ${currentY * -22}px, 0)`;
  if (Math.abs(targetY - currentY) > 0.004 && heroVisible) frame = requestAnimationFrame(tick);
}

export function refreshReveals(root = document) {
  if (reduced) return;
  setRevealDelays(root);
  const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
  }), { threshold: 0.1 });
  root.querySelectorAll('.reveal:not(.is-visible)').forEach((element) => observer.observe(element));
}
