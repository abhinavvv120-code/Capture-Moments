'use strict';

const { dateRange } = require('./clock');

function findPackage(photographer, packageId) {
  const item = photographer && Array.isArray(photographer.packages)
    ? photographer.packages.find((candidate) => candidate.id === packageId)
    : null;
  if (!item || !Number.isSafeInteger(item.price) || item.price < 0) {
    const error = new Error('The selected package is unavailable.');
    error.status = 422;
    error.code = 'INVALID_PACKAGE';
    throw error;
  }
  return item;
}

function calculate(photographer, packageId, startDate, days) {
  if (!Number.isInteger(days) || days < 1 || days > 7) {
    const error = new Error('Booking length must be between 1 and 7 days.');
    error.status = 422;
    error.code = 'INVALID_DAYS';
    throw error;
  }
  const packageInfo = findPackage(photographer, packageId);
  const total = packageInfo.price * days;
  if (!Number.isSafeInteger(total)) throw new RangeError('Booking total is too large');
  return { packageId: packageInfo.id, packageName: packageInfo.name, unitPrice: packageInfo.price,
    days, dates: dateRange(startDate, days), total, advance: Math.round(total * 0.2), dueWhileWaiting: 0 };
}

function formatRupees(amount) {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new TypeError('Amount must be a non-negative integer');
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(amount)}`;
}

function bookingAmounts(booking) {
  const total = booking.pricing.total;
  const scheduledAdvance = booking.pricing.advance;
  if (booking.status === 'WAITING_LIST') {
    return { total, advance: 0, advancePaid: 0, balance: total, amountDue: 0, refundAmount: 0, refundNote: '' };
  }
  if (booking.status === 'CANCELLED') {
    const advancePaid = booking.advanceReceived ? scheduledAdvance : 0;
    return {
      total,
      advance: advancePaid,
      advancePaid,
      balance: 0,
      amountDue: 0,
      refundAmount: booking.refundAmount || 0,
      refundNote: booking.refundNote || ''
    };
  }
  const advancePaid = booking.advanceReceived ? scheduledAdvance : 0;
  const balance = total - scheduledAdvance;
  if (booking.status === 'COMPLETED') {
    return {
      total,
      advance: scheduledAdvance,
      advancePaid,
      balance,
      amountDue: booking.advanceReceived ? balance : total,
      refundAmount: 0,
      refundNote: ''
    };
  }
  return {
    total,
    advance: scheduledAdvance,
    advancePaid,
    balance,
    amountDue: booking.advanceReceived ? 0 : scheduledAdvance,
    refundAmount: 0,
    refundNote: ''
  };
}

module.exports = { calculate, findPackage, formatRupees, bookingAmounts };
