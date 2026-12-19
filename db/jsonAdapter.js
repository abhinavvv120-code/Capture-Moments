/**
 * ============================================================================
 * LOCAL JSON DATABASE ADAPTER (Default Zero-Config Mode)
 * ============================================================================
 * Stores all application data in data/db.json with atomic writes so the app
 * runs immediately with one command ("npm start") and no external DB setup.
 * Switch to AWS RDS MySQL anytime by setting DB_DRIVER=mysql in .env.
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');
const {
  CITIES,
  EVENTS,
  CAMERAMEN_ROSTER,
  PHOTOGRAPHERS,
  INITIAL_REVIEWS,
} = require('./seedData');

function expandDateRange(startDateStr, days = 1) {
  const [y, m, d] = startDateStr.split('-').map(Number);
  const dates = [];
  const count = Math.max(1, Number(days) || 1);
  for (let i = 0; i < count; i += 1) {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    dates.push(dt.toISOString().slice(0, 10));
  }
  return dates;
}

class JsonAdapter {
  constructor(customPath) {
    this.filePath = customPath || path.join(__dirname, '..', 'data', 'db.json');
    this.data = null;
  }

  async init() {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (fs.existsSync(this.filePath)) {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      this.data = JSON.parse(raw);
      // Ensure new collections exist if upgrading an older file
      this.data.users = this.data.users || [];
      this.data.photographers = this.data.photographers?.length ? this.data.photographers : PHOTOGRAPHERS;
      this.data.reviews = this.data.reviews || INITIAL_REVIEWS;
      this.data.bookings = this.data.bookings || [];
      this.data.favourites = this.data.favourites || {};
      this.data.notifications = this.data.notifications || [];
      this.data.cameramen = this.data.cameramen?.length ? this.data.cameramen : CAMERAMEN_ROSTER;
      this.data.bookingSeq = this.data.bookingSeq || 1000;
    } else {
      this.data = {
        meta: {
          cities: CITIES,
          events: EVENTS,
          seededAt: new Date().toISOString(),
        },
        bookingSeq: 1000,
        users: [],
        photographers: JSON.parse(JSON.stringify(PHOTOGRAPHERS)),
        cameramen: JSON.parse(JSON.stringify(CAMERAMEN_ROSTER)),
        reviews: JSON.parse(JSON.stringify(INITIAL_REVIEWS)),
        bookings: [],
        favourites: {},
        notifications: [],
      };
      this._persist();
    }
  }

  _persist() {
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  // ---- Users & Auth ----
  async countAdmins() {
    return this.data.users.filter((u) => u.role === 'admin').length;
  }

  async findUserByEmail(email) {
    const normalized = String(email || '').trim().toLowerCase();
    return this.data.users.find((u) => u.email === normalized) || null;
  }

  async findUserById(id) {
    return this.data.users.find((u) => u.id === id) || null;
  }

  async createUser(user) {
    this.data.users.push(user);
    this._persist();
    return user;
  }

  // ---- Photographers ----
  async getPhotographers({ search = '', city = '', event = '', maxBudget = 0, sort = 'rating_desc' } = {}) {
    let list = [...this.data.photographers];
    const q = String(search || '').trim().toLowerCase();

    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q) ||
          p.specialization.toLowerCase().includes(q) ||
          p.bio.toLowerCase().includes(q) ||
          p.events.some((e) => e.toLowerCase().includes(q))
      );
    }

    if (city && city !== 'ALL') {
      list = list.filter((p) => p.city.toLowerCase() === city.toLowerCase());
    }

    if (event && event !== 'ALL') {
      list = list.filter((p) => p.events.some((e) => e.toLowerCase() === event.toLowerCase()));
    }

    const budgetNum = Number(maxBudget);
    if (budgetNum > 0) {
      list = list.filter((p) => p.pricePerDay <= budgetNum);
    }

    if (sort === 'price_asc') {
      list.sort((a, b) => a.pricePerDay - b.pricePerDay);
    } else if (sort === 'price_desc') {
      list.sort((a, b) => b.pricePerDay - a.pricePerDay);
    } else if (sort === 'reviews_desc') {
      list.sort((a, b) => b.reviewsCount - a.reviewsCount);
    } else {
      list.sort((a, b) => b.rating - a.rating || b.reviewsCount - a.reviewsCount);
    }

    return list;
  }

  async getPhotographerById(id) {
    return this.data.photographers.find((p) => p.id === id) || null;
  }

  async getReviewsByPhotographer(photographerId) {
    return this.data.reviews
      .filter((r) => r.photographerId === photographerId)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async addReview(review) {
    this.data.reviews.unshift(review);
    const photographer = this.data.photographers.find((p) => p.id === review.photographerId);
    if (photographer) {
      const prevCount = photographer.reviewsCount || 0;
      const prevTotal = (photographer.rating || 4.8) * prevCount;
      const nextCount = prevCount + 1;
      photographer.reviewsCount = nextCount;
      photographer.rating = Number(((prevTotal + review.rating) / nextCount).toFixed(2));
    }
    this._persist();
    return { review, photographer };
  }

  // ---- Favourites ----
  async getUserFavourites(userId) {
    return this.data.favourites[userId] || [];
  }

  async toggleFavourite(userId, photographerId) {
    const current = this.data.favourites[userId] || [];
    const exists = current.includes(photographerId);
    const next = exists
      ? current.filter((id) => id !== photographerId)
      : [...current, photographerId];
    this.data.favourites[userId] = next;
    this._persist();
    return { isFavourite: !exists, favourites: next };
  }

  // ---- Bookings & Availability ----
  async getBookedDatesForPhotographer(photographerId, excludeBookingId = null) {
    const dates = new Set();
    for (const b of this.data.bookings) {
      if (b.photographerId !== photographerId) continue;
      if (b.status === 'CANCELLED') continue;
      if (excludeBookingId && b.id === excludeBookingId) continue;
      for (const d of expandDateRange(b.eventDate, b.days)) {
        dates.add(d);
      }
    }
    return Array.from(dates).sort();
  }

  async findBookingConflict(photographerId, eventDate, days = 1, excludeBookingId = null) {
    const requestedDates = new Set(expandDateRange(eventDate, days));
    for (const b of this.data.bookings) {
      if (b.photographerId !== photographerId) continue;
      if (b.status === 'CANCELLED') continue;
      if (excludeBookingId && b.id === excludeBookingId) continue;
      const existingDates = expandDateRange(b.eventDate, b.days);
      const overlap = existingDates.find((d) => requestedDates.has(d));
      if (overlap) {
        return { conflictDate: overlap, existingBookingCode: b.bookingCode };
      }
    }
    return null;
  }

  async createBooking(bookingInput) {
    this.data.bookingSeq += 1;
    const year = new Date().getFullYear();
    const bookingCode = `CM-${year}-${this.data.bookingSeq}`;
    const booking = {
      ...bookingInput,
      bookingCode,
    };
    this.data.bookings.unshift(booking);
    this._persist();
    return booking;
  }

  async getBookingById(id) {
    return this.data.bookings.find((b) => b.id === id || b.bookingCode === id) || null;
  }

  async getBookingsByUser(userId) {
    return this.data.bookings
      .filter((b) => b.userId === userId)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async getAllBookings() {
    return [...this.data.bookings].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async updateBooking(id, patch) {
    const idx = this.data.bookings.findIndex((b) => b.id === id);
    if (idx === -1) return null;
    this.data.bookings[idx] = {
      ...this.data.bookings[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this._persist();
    return this.data.bookings[idx];
  }

  async getCameramen() {
    return this.data.cameramen || CAMERAMEN_ROSTER;
  }

  // ---- Notifications ----
  async addNotification(record) {
    this.data.notifications.unshift(record);
    if (this.data.notifications.length > 100) {
      this.data.notifications = this.data.notifications.slice(0, 100);
    }
    this._persist();
    return record;
  }

  async getRecentNotifications(limit = 20) {
    return this.data.notifications.slice(0, limit);
  }
}

module.exports = { JsonAdapter, expandDateRange };
