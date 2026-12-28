const Booking = require("../models/Booking");
const ParkingSlot = require("../models/ParkingSlot");
const mongoose = require("mongoose");
const AppError = require("./AppError");
const withLocks = require("./bookingLocks");
const { visibleRecords } = require("./demoRecordFilters");
const { bounds, calculateSettlement } = require("./overstayPolicy");
const { shiftDay } = require("./bookingSchedule");
const { creditTotals, attachBilling } = require("./bookingBilling");
const fail = (message, status = 400) => { throw new AppError(message, status); };
const MAX_DEMO_OVERSTAY_MINUTES = 10 * 24 * 60;
const scope = (id, demoUserId) => ({ _id: id, ...visibleRecords(), ...(demoUserId ? { isDemo: true, user: demoUserId } : {}) });
async function forReservation(id, demoUserId, action) {
  if (!mongoose.isValidObjectId(id)) fail("Booking not found.", 404);
  const initial = await Booking.findOne(scope(id, demoUserId));
  if (!initial) fail("Booking not found or not available to this account.", 404);
  return withLocks(["slot:" + initial.parkingSlot], async () => {
    const current = await Booking.findOne(scope(id, demoUserId));
    if (!current) fail("Booking no longer exists.", 404);
    return action(current);
  });
}
async function payload(booking) {
  const populated = await Booking.findOne({ _id: booking._id }).populate("parkingSlot", "slotNumber zone status");
  const [result] = await attachBilling([populated || booking]);
  return result;
}
async function checkInReservation(id, demoUserId, now = new Date()) {
  return forReservation(id, demoUserId, async booking => {
    if (booking.status !== "CONFIRMED" || booking.checkedInAt) fail("Only a confirmed, unchecked-in reservation can check in.", 409);
    const { start, end } = bounds(booking);
    if (!booking.isDemo && (+now < +start || +now >= +end)) fail("Check-in is available during the booked time. Verify the vehicle's arrival.", 409);
    const slot = await ParkingSlot.findById(booking.parkingSlot);
    if (!slot || slot.status === "MAINTENANCE") fail("This slot is not available for check-in.", 409);
    // A physical vehicle must be checked out before a subsequent driver can enter.
    // Demo check-ins are simulations and cannot block physical access.
    const occupying = await Booking.findOne({ ...visibleRecords(), _id: { $ne: booking._id }, parkingSlot: booking.parkingSlot, status: "CONFIRMED", checkedInAt: { $ne: null }, checkedOutAt: null, ...(booking.isDemo ? { isDemo: true, user: booking.user } : { isDemo: { $ne: true } }) });
    if (occupying) fail("The previous vehicle has not checked out. Verify its departure first.", 409);
    const checkedInAt = booking.isDemo ? start : now;
    const updated = await Booking.findOneAndUpdate({ _id: booking._id, status: "CONFIRMED", checkedInAt: null }, { $set: { checkedInAt } }, { new: true });
    if (!updated) fail("Booking changed. Refresh and try again.", 409);
    return payload(updated);
  });
}
async function completeReservation(id, demoUserId, simulatedMinutes = 0, now = new Date()) {
  if (!Number.isInteger(simulatedMinutes) || simulatedMinutes < 0 || simulatedMinutes > MAX_DEMO_OVERSTAY_MINUTES) fail("Invalid overstay duration.", 400);
  return forReservation(id, demoUserId, async booking => {
    if (simulatedMinutes && (!demoUserId || !booking.isDemo)) fail("Manual overstay duration is demo-only.", 403);
    // Repeated confirmation cannot assess the same penalty twice.
    if (booking.status === "COMPLETED" && booking.checkedOutAt) return payload(booking);
    if (booking.status !== "CONFIRMED") fail("Only confirmed bookings can be completed.", 409);
    const { end } = bounds(booking);
    if (!booking.checkedInAt) {
      if (simulatedMinutes) fail("Check in the vehicle before recording an overstay.", 409);
      if (+now < +end) fail("Verify check-in before checkout, or close this reservation after its end time.", 409);
      const closed = await Booking.findOneAndUpdate({ _id: booking._id, status: "CONFIRMED", checkedInAt: null }, { $set: { status: "COMPLETED", noShow: true } }, { new: true });
      if (!closed) fail("Booking changed. Refresh and try again.", 409);
      return payload(closed); // No vehicle arrival was verified, so no overstay penalty.
    }
    const departure = booking.isDemo ? new Date(+end + simulatedMinutes * 60000) : now;
    if (+departure < +new Date(booking.checkedInAt)) fail("Departure cannot precede arrival.", 409);
    const firstDay = shiftDay(end, -1);
    const lastDay = new Date(departure.getFullYear(), departure.getMonth(), departure.getDate());
    const later = +departure > +end ? await Booking.find({ ...visibleRecords(), _id: { $ne: booking._id }, parkingSlot: booking.parkingSlot, bookingDate: { $gte: firstDay, $lte: lastDay }, ...(booking.isDemo ? { isDemo: true, user: booking.user } : { isDemo: { $ne: true } }) }).lean() : [];
    const existingCredits = await creditTotals(later.map(row => row._id));
    const settlement = calculateSettlement(booking, departure, later, existingCredits);
    // Verify departure before committing the assessment; if the settlement write
    // fails, the still-open attendance record keeps the space occupied on reads.
    if (!booking.isDemo) await ParkingSlot.updateOne({ _id: booking.parkingSlot, status: { $ne: "MAINTENANCE" } }, { $set: { status: "AVAILABLE" } });
    const updated = await Booking.findOneAndUpdate({ _id: booking._id, status: "CONFIRMED", checkedInAt: { $ne: null }, checkedOutAt: null }, { $set: { status: "COMPLETED", checkedOutAt: departure, overstay: { ...settlement, settledAt: now } } }, { new: true });
    if (!updated) fail("Booking changed. Refresh and try again.", 409);
    return payload(updated);
  });
}
async function simulateOverstayReservation(id, demoUserId, minutes, now = new Date()) {
  if (!demoUserId) fail("Manual overstay duration is demo-only.", 403);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_DEMO_OVERSTAY_MINUTES) fail("Enter a whole number from 1 to 14400 minutes.", 400);
  return completeReservation(id, demoUserId, minutes, now);
}
module.exports = { checkInReservation, completeReservation, simulateOverstayReservation };
