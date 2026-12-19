/**
 * ============================================================================
 * AWS RDS MYSQL DATABASE ADAPTER (Production Switch via DB_DRIVER=mysql)
 * ============================================================================
 * Connects to Amazon RDS for MySQL using connection pooling and parameterized
 * SQL queries. Automatically ensures schema & initial photographer seed exist.
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const dbConfig = require('../config/db');
const { CAMERAMEN_ROSTER, PHOTOGRAPHERS, INITIAL_REVIEWS } = require('./seedData');
const { expandDateRange } = require('./jsonAdapter');

function mapPhotographerRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    specialization: row.specialization,
    events: typeof row.events_json === 'string' ? JSON.parse(row.events_json) : row.events_json,
    rating: Number(row.rating),
    reviewsCount: Number(row.reviews_count),
    verified: Boolean(row.verified),
    pricePerDay: Number(row.price_per_day),
    experienceYears: Number(row.experience_years),
    photo: row.photo,
    bio: row.bio,
    languages: typeof row.languages_json === 'string' ? JSON.parse(row.languages_json) : row.languages_json,
    packages: typeof row.packages_json === 'string' ? JSON.parse(row.packages_json) : row.packages_json,
    portfolio: typeof row.portfolio_json === 'string' ? JSON.parse(row.portfolio_json) : row.portfolio_json,
  };
}

function mapBookingRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    bookingCode: row.booking_code,
    userId: row.user_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    photographerId: row.photographer_id,
    photographerName: row.photographer_name,
    city: row.city,
    eventType: row.event_type,
    packageTier: row.package_tier,
    eventDate: row.event_date instanceof Date ? row.event_date.toISOString().slice(0, 10) : String(row.event_date).slice(0, 10),
    days: Number(row.days),
    venue: row.venue,
    notes: row.notes || '',
    packagePricePerDay: Number(row.package_price_per_day),
    totalPrice: Number(row.total_price),
    advanceAmount: Number(row.advance_amount),
    balanceAmount: Number(row.balance_amount),
    status: row.status,
    assignedCameraman: row.assigned_cameraman || '',
    photographerInformed: Boolean(row.photographer_informed),
    cancelReason: row.cancel_reason || '',
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

class MysqlAdapter {
  constructor() {
    this.pool = null;
  }

  async init() {
    this.pool = mysql.createPool({
      ...dbConfig.mysql,
      multipleStatements: true,
    });

    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await this.pool.query(schemaSql);

    const [[{ count }]] = await this.pool.query('SELECT COUNT(*) AS count FROM photographers');
    if (count === 0) {
      for (const p of PHOTOGRAPHERS) {
        await this.pool.query(
          `INSERT INTO photographers
           (id, name, city, specialization, events_json, rating, reviews_count, verified, price_per_day, experience_years, photo, bio, languages_json, packages_json, portfolio_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            p.id,
            p.name,
            p.city,
            p.specialization,
            JSON.stringify(p.events),
            p.rating,
            p.reviewsCount,
            p.verified ? 1 : 0,
            p.pricePerDay,
            p.experienceYears,
            p.photo,
            p.bio,
            JSON.stringify(p.languages),
            JSON.stringify(p.packages),
            JSON.stringify(p.portfolio),
          ]
        );
      }

      for (const r of INITIAL_REVIEWS) {
        await this.pool.query(
          `INSERT INTO reviews (id, photographer_id, user_id, author_name, event_type, rating, comment, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [r.id, r.photographerId, r.userId, r.authorName, r.eventType, r.rating, r.comment, new Date(r.createdAt)]
        );
      }
    }
  }

  async countAdmins() {
    const [[{ count }]] = await this.pool.query("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'");
    return Number(count);
  }

  async findUserByEmail(email) {
    const [rows] = await this.pool.query('SELECT * FROM users WHERE email = ? LIMIT 1', [String(email || '').trim().toLowerCase()]);
    if (!rows.length) return null;
    const u = rows[0];
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      passwordHash: u.password_hash,
      role: u.role,
      createdAt: new Date(u.created_at).toISOString(),
    };
  }

  async findUserById(id) {
    const [rows] = await this.pool.query('SELECT * FROM users WHERE id = ? LIMIT 1', [id]);
    if (!rows.length) return null;
    const u = rows[0];
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      passwordHash: u.password_hash,
      role: u.role,
      createdAt: new Date(u.created_at).toISOString(),
    };
  }

  async createUser(user) {
    await this.pool.query(
      'INSERT INTO users (id, name, email, phone, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [user.id, user.name, user.email, user.phone || '', user.passwordHash, user.role, new Date(user.createdAt)]
    );
    return user;
  }

  async getPhotographers({ search = '', city = '', event = '', maxBudget = 0, sort = 'rating_desc' } = {}) {
    const [rows] = await this.pool.query('SELECT * FROM photographers');
    let list = rows.map(mapPhotographerRow);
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
    if (Number(maxBudget) > 0) {
      list = list.filter((p) => p.pricePerDay <= Number(maxBudget));
    }

    if (sort === 'price_asc') list.sort((a, b) => a.pricePerDay - b.pricePerDay);
    else if (sort === 'price_desc') list.sort((a, b) => b.pricePerDay - a.pricePerDay);
    else if (sort === 'reviews_desc') list.sort((a, b) => b.reviewsCount - a.reviewsCount);
    else list.sort((a, b) => b.rating - a.rating || b.reviewsCount - a.reviewsCount);

    return list;
  }

  async getPhotographerById(id) {
    const [rows] = await this.pool.query('SELECT * FROM photographers WHERE id = ? LIMIT 1', [id]);
    return rows.length ? mapPhotographerRow(rows[0]) : null;
  }

  async getReviewsByPhotographer(photographerId) {
    const [rows] = await this.pool.query('SELECT * FROM reviews WHERE photographer_id = ? ORDER BY created_at DESC', [photographerId]);
    return rows.map((r) => ({
      id: r.id,
      photographerId: r.photographer_id,
      userId: r.user_id,
      authorName: r.author_name,
      eventType: r.event_type,
      rating: Number(r.rating),
      comment: r.comment,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async addReview(review) {
    await this.pool.query(
      'INSERT INTO reviews (id, photographer_id, user_id, author_name, event_type, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [review.id, review.photographerId, review.userId, review.authorName, review.eventType, review.rating, review.comment, new Date(review.createdAt)]
    );
    const photographer = await this.getPhotographerById(review.photographerId);
    if (photographer) {
      const nextCount = photographer.reviewsCount + 1;
      const nextRating = Number((((photographer.rating * photographer.reviewsCount) + review.rating) / nextCount).toFixed(2));
      await this.pool.query('UPDATE photographers SET rating = ?, reviews_count = ? WHERE id = ?', [nextRating, nextCount, photographer.id]);
      photographer.rating = nextRating;
      photographer.reviewsCount = nextCount;
    }
    return { review, photographer };
  }

  async getUserFavourites(userId) {
    const [rows] = await this.pool.query('SELECT photographer_id FROM favourites WHERE user_id = ?', [userId]);
    return rows.map((r) => r.photographer_id);
  }

  async toggleFavourite(userId, photographerId) {
    const [rows] = await this.pool.query('SELECT 1 FROM favourites WHERE user_id = ? AND photographer_id = ?', [userId, photographerId]);
    const exists = rows.length > 0;
    if (exists) {
      await this.pool.query('DELETE FROM favourites WHERE user_id = ? AND photographer_id = ?', [userId, photographerId]);
    } else {
      await this.pool.query('INSERT INTO favourites (user_id, photographer_id, created_at) VALUES (?, ?, ?)', [userId, photographerId, new Date()]);
    }
    const favourites = await this.getUserFavourites(userId);
    return { isFavourite: !exists, favourites };
  }

  async getBookedDatesForPhotographer(photographerId, excludeBookingId = null) {
    const [rows] = await this.pool.query(
      "SELECT id, event_date, days FROM bookings WHERE photographer_id = ? AND status != 'CANCELLED'",
      [photographerId]
    );
    const dates = new Set();
    for (const row of rows) {
      if (excludeBookingId && row.id === excludeBookingId) continue;
      const dateStr = row.event_date instanceof Date ? row.event_date.toISOString().slice(0, 10) : String(row.event_date).slice(0, 10);
      for (const d of expandDateRange(dateStr, row.days)) {
        dates.add(d);
      }
    }
    return Array.from(dates).sort();
  }

  async findBookingConflict(photographerId, eventDate, days = 1, excludeBookingId = null) {
    const [rows] = await this.pool.query(
      "SELECT id, booking_code, event_date, days FROM bookings WHERE photographer_id = ? AND status != 'CANCELLED'",
      [photographerId]
    );
    const requested = new Set(expandDateRange(eventDate, days));
    for (const row of rows) {
      if (excludeBookingId && row.id === excludeBookingId) continue;
      const dateStr = row.event_date instanceof Date ? row.event_date.toISOString().slice(0, 10) : String(row.event_date).slice(0, 10);
      const overlap = expandDateRange(dateStr, row.days).find((d) => requested.has(d));
      if (overlap) {
        return { conflictDate: overlap, existingBookingCode: row.booking_code };
      }
    }
    return null;
  }

  async createBooking(bookingInput) {
    const [[{ count }]] = await this.pool.query('SELECT COUNT(*) AS count FROM bookings');
    const year = new Date().getFullYear();
    const bookingCode = `CM-${year}-${1001 + Number(count)}`;
    await this.pool.query(
      `INSERT INTO bookings (
        id, booking_code, user_id, customer_name, customer_email, customer_phone,
        photographer_id, photographer_name, city, event_type, package_tier,
        event_date, days, venue, notes, package_price_per_day, total_price,
        advance_amount, balance_amount, status, assigned_cameraman,
        photographer_informed, cancel_reason, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        bookingInput.id,
        bookingCode,
        bookingInput.userId,
        bookingInput.customerName,
        bookingInput.customerEmail,
        bookingInput.customerPhone,
        bookingInput.photographerId,
        bookingInput.photographerName,
        bookingInput.city,
        bookingInput.eventType,
        bookingInput.packageTier,
        bookingInput.eventDate,
        bookingInput.days,
        bookingInput.venue,
        bookingInput.notes || '',
        bookingInput.packagePricePerDay,
        bookingInput.totalPrice,
        bookingInput.advanceAmount,
        bookingInput.balanceAmount,
        bookingInput.status,
        bookingInput.assignedCameraman || '',
        bookingInput.photographerInformed ? 1 : 0,
        bookingInput.cancelReason || '',
        new Date(bookingInput.createdAt),
        new Date(bookingInput.updatedAt),
      ]
    );
    return { ...bookingInput, bookingCode };
  }

  async getBookingById(id) {
    const [rows] = await this.pool.query('SELECT * FROM bookings WHERE id = ? OR booking_code = ? LIMIT 1', [id, id]);
    return rows.length ? mapBookingRow(rows[0]) : null;
  }

  async getBookingsByUser(userId) {
    const [rows] = await this.pool.query('SELECT * FROM bookings WHERE user_id = ? ORDER BY created_at DESC', [userId]);
    return rows.map(mapBookingRow);
  }

  async getAllBookings() {
    const [rows] = await this.pool.query('SELECT * FROM bookings ORDER BY created_at DESC');
    return rows.map(mapBookingRow);
  }

  async updateBooking(id, patch) {
    const current = await this.getBookingById(id);
    if (!current) return null;
    const merged = { ...current, ...patch, updatedAt: new Date().toISOString() };
    await this.pool.query(
      `UPDATE bookings SET
        status = ?, assigned_cameraman = ?, photographer_informed = ?, cancel_reason = ?, updated_at = ?
       WHERE id = ?`,
      [
        merged.status,
        merged.assignedCameraman || '',
        merged.photographerInformed ? 1 : 0,
        merged.cancelReason || '',
        new Date(merged.updatedAt),
        id,
      ]
    );
    return merged;
  }

  async getCameramen() {
    return CAMERAMEN_ROSTER;
  }

  async addNotification(record) {
    await this.pool.query(
      `INSERT INTO notifications_log (id, event_type, booking_code, recipient_email, subject, message, channel, aws_targets_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.eventType,
        record.bookingCode,
        record.recipientEmail,
        record.subject,
        record.message,
        record.channel,
        JSON.stringify(record.awsTargets || {}),
        new Date(record.createdAt),
      ]
    );
    return record;
  }

  async getRecentNotifications(limit = 20) {
    const [rows] = await this.pool.query('SELECT * FROM notifications_log ORDER BY created_at DESC LIMIT ?', [Number(limit)]);
    return rows.map((r) => ({
      id: r.id,
      eventType: r.event_type,
      bookingCode: r.booking_code,
      recipientEmail: r.recipient_email,
      subject: r.subject,
      message: r.message,
      channel: r.channel,
      awsTargets: typeof r.aws_targets_json === 'string' ? JSON.parse(r.aws_targets_json) : r.aws_targets_json,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }
}

module.exports = { MysqlAdapter };
