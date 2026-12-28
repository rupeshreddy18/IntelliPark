const Booking = require("../models/Booking");
const { visibleRecords } = require("./demoRecordFilters");
const { bounds, cents } = require("./overstayPolicy");

// The departing booking owns a single immutable settlement with credit entries.
// Deriving credits from this one record prevents partial multi-document payments
// or duplicate compensation on checkout retries.
async function creditTotals(ids) {
  const totals = new Map();
  if (!ids.length) return totals;
  const keys = new Set(ids.map(String));
  const sources = await Booking.find({ ...visibleRecords(), "overstay.credits.bookingId": { $in: ids } }).select("overstay.credits").lean();
  for (const source of sources) for (const credit of source.overstay?.credits || []) {
    const key = String(credit.bookingId);
    if (keys.has(key)) totals.set(key, (totals.get(key) || 0) + credit.amountCents);
  }
  return totals;
}
function billingView(booking, creditCents = 0, now = new Date()) {
  const baseCents = cents(booking.totalCost);
  const penaltyCents = booking.overstay?.penaltyCents || 0;
  const cappedCredit = Math.min(baseCents, creditCents);
  const paid = penaltyCents > 0 && booking.penaltyPayment?.paidAt && booking.penaltyPayment.amountCents === penaltyCents;
  const penaltyDueCents = paid ? 0 : penaltyCents;
  const realOverdue = booking.checkedInAt && !booking.checkedOutAt && booking.status === "CONFIRMED" && !booking.isDemo && +now > +bounds(booking).end;
  return { baseCents, penaltyCents, creditCents: cappedCredit, netCents: Math.max(0, baseCents + penaltyCents - cappedCredit), penaltyDueCents, penaltyPaidCents: paid ? penaltyCents : 0, penaltyPaymentStatus: paid ? "PAID" : penaltyCents ? "DUE" : "NOT_REQUIRED", penaltyPaymentMethod: paid ? booking.penaltyPayment.method : null, penaltyPaidAt: paid ? booking.penaltyPayment.paidAt : null, overdueMinutes: booking.overstay?.overdueMinutes || 0, billableMinutes: booking.overstay?.billableMinutes || 0, currentlyOverdue: !!realOverdue, creditIssuedCents: (booking.overstay?.credits || []).reduce((sum, credit) => sum + credit.amountCents, 0), ledgerOnly: true };
}
async function attachBilling(bookings) {
  const totals = await creditTotals(bookings.map(b => b._id));
  const now = new Date();
  const slotKey = booking => booking.parkingSlot?._id || booking.parkingSlot;
  const slotIds = bookings.map(slotKey).filter(Boolean);
  const open = slotIds.length ? await Booking.find({ parkingSlot: { $in: slotIds }, status: "CONFIRMED", isDemo: { $ne: true }, checkedInAt: { $ne: null }, checkedOutAt: null }).select("parkingSlot bookingDate startTime endTime").lean() : [];
  return bookings.map(booking => {
    const row = typeof booking.toObject === "function" ? booking.toObject() : { ...booking };
    row.billing = billingView(row, totals.get(String(row._id)) || 0, now);
    const target = bounds(row);
    row.billing.waitingForDeparture = !row.isDemo && !row.checkedInAt && ["CONFIRMED", "COMPLETED"].includes(row.status) && open.some(source => String(source._id) !== String(row._id) && String(slotKey(source)) === String(slotKey(row)) && Math.min(+now, +target.end) > Math.max(+bounds(source).end, +target.start));
    // Reservation owners do not get other customers' booking IDs.
    if (row.overstay) { const { credits, ...summary } = row.overstay; row.overstay = summary; }
    delete row.penaltyPayment; // Do not expose the administrator’s internal ID.
    return row;
  });
}
module.exports = { creditTotals, billingView, attachBilling };
