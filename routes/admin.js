/**
 * ============================================================================
 * ADMIN DASHBOARD ROUTES (/api/admin)
 * ============================================================================
 * Protected by requireAdmin (role === 'admin').
 * Provides:
 *   - Revenue stats (total gross, 20% advance collected, pending balance, by city/event)
 *   - Waiting list queue & all bookings view
 *   - Assign cameraman & confirm booking (WAITING_LIST -> CONFIRMED)
 *   - Cancel booking (with photographerInformed confirmation)
 *   - AWS cloud architecture status & SNS/Lambda notification logs
 * ============================================================================
 */

const express = require('express');
const { getDb } = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { getAwsArchitectureStatus } = require('../config/aws');
const { dispatchBookingNotification } = require('../services/notificationService');

const router = express.Router();

router.use(requireAdmin);

router.get('/overview', async (req, res, next) => {
  try {
    const db = getDb();
    const [bookings, cameramen, notifications] = await Promise.all([
      db.getAllBookings(),
      db.getCameramen(),
      db.getRecentNotifications(15),
    ]);

    const activeBookings = bookings.filter((b) => b.status !== 'CANCELLED');
    const confirmedBookings = bookings.filter((b) => b.status === 'CONFIRMED');
    const waitingListBookings = bookings.filter((b) => b.status === 'WAITING_LIST');
    const cancelledBookings = bookings.filter((b) => b.status === 'CANCELLED');

    const totalRevenue = activeBookings.reduce((sum, b) => sum + b.totalPrice, 0);
    const confirmedRevenue = confirmedBookings.reduce((sum, b) => sum + b.totalPrice, 0);
    const advanceCollected = activeBookings.reduce((sum, b) => sum + b.advanceAmount, 0);
    const pendingBalance = activeBookings.reduce((sum, b) => sum + b.balanceAmount, 0);

    const cityBreakdownMap = {};
    const eventBreakdownMap = {};
    for (const b of activeBookings) {
      cityBreakdownMap[b.city] = (cityBreakdownMap[b.city] || 0) + b.totalPrice;
      eventBreakdownMap[b.eventType] = (eventBreakdownMap[b.eventType] || 0) + b.totalPrice;
    }

    const byCity = Object.entries(cityBreakdownMap)
      .map(([name, revenue]) => ({ name, revenue }))
      .sort((a, b) => b.revenue - a.revenue);

    const byEvent = Object.entries(eventBreakdownMap)
      .map(([name, revenue]) => ({ name, revenue }))
      .sort((a, b) => b.revenue - a.revenue);

    res.json({
      stats: {
        totalBookings: bookings.length,
        waitingListCount: waitingListBookings.length,
        confirmedCount: confirmedBookings.length,
        cancelledCount: cancelledBookings.length,
        totalRevenue,
        confirmedRevenue,
        advanceCollected,
        pendingBalance,
      },
      byCity,
      byEvent,
      cameramen,
      notifications,
      awsStatus: getAwsArchitectureStatus(),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/bookings', async (req, res, next) => {
  try {
    const db = getDb();
    const { status = 'ALL' } = req.query;
    let bookings = await db.getAllBookings();
    if (status && status !== 'ALL') {
      bookings = bookings.filter((b) => b.status === status);
    }
    res.json({ bookings });
  } catch (err) {
    next(err);
  }
});

router.patch('/bookings/:id/confirm', async (req, res, next) => {
  try {
    const db = getDb();
    const booking = await db.getBookingById(req.params.id);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }
    if (booking.status === 'CANCELLED') {
      return res.status(400).json({ error: 'Cannot confirm a cancelled booking.' });
    }

    const { cameramanName } = req.body || {};
    const cleanCameraman = String(cameramanName || '').trim();
    if (!cleanCameraman) {
      return res.status(400).json({ error: 'Please select or enter a cameraman name before confirming.' });
    }

    // Re-verify no double-booking conflict before confirming
    const conflict = await db.findBookingConflict(
      booking.photographerId,
      booking.eventDate,
      booking.days,
      booking.id
    );
    if (conflict) {
      return res.status(409).json({
        error: `Date conflict detected on ${conflict.conflictDate} with booking ${conflict.existingBookingCode}.`,
      });
    }

    const updated = await db.updateBooking(booking.id, {
      status: 'CONFIRMED',
      assignedCameraman: cleanCameraman,
    });

    await dispatchBookingNotification(db, 'BOOKING_CONFIRMED', updated);

    return res.json({
      message: `Booking ${updated.bookingCode} is now CONFIRMED with ${cleanCameraman}.`,
      booking: updated,
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/bookings/:id/cancel', async (req, res, next) => {
  try {
    const db = getDb();
    const booking = await db.getBookingById(req.params.id);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }
    if (booking.status === 'CANCELLED') {
      return res.status(400).json({ error: 'Booking is already cancelled.' });
    }
    const { photographerInformed, cancelReason = '' } = req.body || {};
    if (photographerInformed !== true) {
      return res.status(400).json({
        error: 'Admin must also confirm that the photographer has been informed before cancelling.',
      });
    }

    const updated = await db.updateBooking(booking.id, {
      status: 'CANCELLED',
      photographerInformed: true,
      cancelReason: String(cancelReason || 'Cancelled by admin after informing photographer').trim(),
    });

    await dispatchBookingNotification(db, 'BOOKING_CANCELLED', updated);

    return res.json({
      message: `Booking ${updated.bookingCode} cancelled.`,
      booking: updated,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
