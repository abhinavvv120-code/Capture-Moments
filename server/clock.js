'use strict';

// All business dates are interpreted in India Standard Time (UTC+05:30).
let currentClock = () => new Date();
const IST_OFFSET_MS = 330 * 60 * 1000;

function now() { return new Date(currentClock().getTime()); }
function setClockForTests(clockFn) {
  if (typeof clockFn !== 'function') throw new TypeError('Clock must be a function');
  currentClock = clockFn;
}
function resetClock() { currentClock = () => new Date(); }
function istDateString(date = now()) {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}
function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function isTomorrowOrLater(value, reference = now()) {
  return isValidDateString(value) && value > istDateString(reference);
}
function addDays(dateString, amount) {
  if (!isValidDateString(dateString) || !Number.isInteger(amount)) throw new TypeError('Invalid date or day count');
  const date = new Date(`${dateString}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}
function dateRange(startDate, days) {
  if (!Number.isInteger(days) || days < 1 || days > 7) throw new RangeError('Days must be from 1 to 7');
  return Array.from({ length: days }, (_, index) => addDays(startDate, index));
}

module.exports = { now, setClockForTests, resetClock, istDateString, isValidDateString, isTomorrowOrLater, addDays, dateRange };
