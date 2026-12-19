/**
 * ============================================================================
 * BOOKING ROUTES (/api/bookings)
 * ============================================================================
 * Enforces:
 *   - All bookings enter WAITING_LIST first (never immediately CONFIRMED)
 *   - Live price + 20% advance calculation verified server-side
 *   - Zero double-booking for the same photographer on overlapping dates
 *   - Cancellation allowed ONLY when photographerInformed === true
 *   - Triggers AWS SNS/Lambda notification log on booking & cancellation
 * ============================================================================
 */

const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { dispatchBookingNotification } = require('../services/notificationService');

const router = express.Router();

function isValidIsoDate(str) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(str || ''));
}

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const {
      photographerId,
      eventType,
      city,
      eventDate,
      days = 1,
      packageTier = 'Basic',
      venue = '',
      customerPhone = '',
      notes = '',
    } = req.body || {};

    const photographer = await db.getPhotographerById(photographerId);
    if (!photographer) {
      return res.status(404).json({ error: 'Selected photographer was not found.' });
    }

    if (!isValidIsoDate(eventDate)) {
      return res.status(400).json({ error: 'Please select a valid event date (YYYY-MM-DD).' });
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    if (eventDate < todayStr) {
      return res.status(400).json({ error: 'Event date cannot be in the past.' });
    }

    const numDays = Math.min(14, Math.max(1, parseInt(days, 10) || 1));
    const selectedPkg = (photographer.packages || []).find((p) => p.tier === packageTier);
    if (!selectedPkg) {
      return res.status(400).json({ error: 'Invalid package tier. Choose Basic, Standard, or Premium.' });
    }

    const cleanPhone = String(customerPhone || '').trim();
    if (cleanPhone.length < 8) {
      return res.status(400).json({ error: 'Please provide a valid contact phone number.' });
    }

    // Double-booking prevention check across the full multi-day range
    const conflict = await db.findBookingConflict(photographer.id, eventDate, numDays);
    if (conflict) {
      return res.status(409).json({
        error: `${photographer.name} is already booked on ${conflict.conflictDate} (Ref: ${conflict.existingBookingCode}). Please choose another date or photographer.`,
        conflict,
      });
    }

    const totalPrice = selectedPkg.pricePerDay * numDays;
    const advanceAmount = Math.round(totalPrice * 0.2);
    const balanceAmount = totalPrice - advanceAmount;
    const now = new Date().toISOString();

    const booking = await db.createBooking({
      id: `bk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: req.user.sub,
      customerName: req.user.name,
      customerEmail: req.user.email,
      customerPhone: cleanPhone,
      photographerId: photographer.id,
      photographerName: photographer.name,
      photographerPhoto: photographer.photo,
      city: String(city || photographer.city),
      eventType: String(eventType || photographer.events[0] || 'Wedding'),
      packageTier: selectedPkg.tier,
      eventDate,
      days: numDays,
      venue: String(venue || '').trim(),
      notes: String(notes || '').trim(),
      packagePricePerDay: selectedPkg.pricePerDay,
      totalPrice,
      advanceAmount,
      balanceAmount,
      status: 'WAITING_LIST',
      assignedCameraman: '',
      photographerInformed: false,
      cancelReason: '',
      createdAt: now,
      updatedAt: now,
    });

    await dispatchBookingNotification(db, 'BOOKING_WAITING_LIST', booking);

    return res.status(201).json({
      message: `Booking ${booking.bookingCode} submitted! Placed in Waiting List awaiting cameraman assignment.`,
      booking,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/my', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const bookings = await db.getBookingsByUser(req.user.sub);
    res.json({ bookings });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const booking = await db.getBookingById(req.params.id);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }
    if (booking.userId !== req.user.sub && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'You do not have permission to view this booking.' });
    }
    return res.json({ booking });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const booking = await db.getBookingById(req.params.id);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }
    if (booking.userId !== req.user.sub && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'You can only cancel your own bookings.' });
    }
    if (booking.status === 'CANCELLED') {
      return res.status(400).json({ error: 'This booking is already cancelled.' });
    }

    const { photographerInformed, cancelReason = '' } = req.body || {};
    if (photographerInformed !== true) {
      return res.status(400).json({
        error: 'Cancellation is only allowed after confirming you have informed the photographer.',
      });
    }

    const updated = await db.updateBooking(booking.id, {
      status: 'CANCELLED',
      photographerInformed: true,
      cancelReason: String(cancelReason || 'Customer requested cancellation after informing photographer').trim(),
    });

    await dispatchBookingNotification(db, 'BOOKING_CANCELLED', updated);

    return res.json({
      message: `Booking ${updated.bookingCode} has been cancelled. The date is now released.`,
      booking: updated,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
