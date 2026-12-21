const safelyRead = (key, fallback) => {
  try { const value = JSON.parse(localStorage.getItem(key)); return value ?? fallback; }
  catch { return fallback; }
};

export const state = {
  photographers: [],
  events: [],
  user: null,
  favorites: new Set(safelyRead('cm-favorites', [])),
  compare: safelyRead('cm-compare', []),
  recent: safelyRead('cm-recent', []),
  filters: { q: '', city: '', event: '', maxBudget: '', sort: 'rating', date: '', favoritesOnly: false },
  selectedPhotographer: null,
  selectedPackage: 'basic',
  lightboxIndex: 0,
  modalReturnFocus: null
};

export function saveState() {
  localStorage.setItem('cm-favorites', JSON.stringify([...state.favorites]));
  localStorage.setItem('cm-compare', JSON.stringify(state.compare));
  localStorage.setItem('cm-recent', JSON.stringify(state.recent));
}
