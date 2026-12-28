// A booking date is the local calendar date of arrival; departure may be on
// that date or the next one. Equal clock times represent a full 24-hour booking.
const DAY_MINUTES = 1440;
function dayStart(value) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}
function shiftDay(value, days) {
  const date = dayStart(value);
  date.setDate(date.getDate() + days);
  return date;
}
function parseBookingDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}
function scheduledAt(booking, time) {
  const date = new Date(booking.bookingDate);
  const [hours, minutes] = String(time).split(":").map(Number);
  date.setHours(hours, minutes, 0, 0);
  return date;
}
function bounds(booking) {
  const start = scheduledAt(booking, booking.startTime);
  const end = scheduledAt(booking, booking.endTime);
  if (booking.endTime <= booking.startTime) end.setDate(end.getDate() + 1);
  return { start, end };
}
function overlaps(a, b) { return +a.start < +b.end && +a.end > +b.start; }
function activeAt(booking, now) {
  const { start, end } = bounds(booking);
  return +start <= +now && +now < +end;
}
function relativeMinutes(value, origin) {
  const date = new Date(value);
  const utcDay = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return (utcDay(date) - utcDay(origin)) / 86400000 * DAY_MINUTES + date.getHours() * 60 + date.getMinutes();
}
module.exports = { dayStart, shiftDay, parseBookingDate, scheduledAt, bounds, overlaps, activeAt, relativeMinutes };
