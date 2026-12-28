const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const AppError = require("./AppError");
const { visibleRecords, ownedDemoRecords } = require("./demoRecordFilters");
const { attachBilling } = require("./bookingBilling");

const fail = (message, code) => { throw new AppError(message, code); };
async function recordPayment(id, actorId, demoUserId, method) {
  if (!mongoose.isValidObjectId(id)) fail("Booking not found.", 404);
  if (!mongoose.isValidObjectId(actorId)) fail("Sign in first.", 401);
  // The demo session may only settle its own demo booking. The real admin
  // endpoint can record cash received, never a customer-declared payment.
  const scope = { _id: id, ...visibleRecords(), ...(demoUserId ? ownedDemoRecords(demoUserId) : { isDemo: { $ne: true } }) };
  const booking = await Booking.findOne(scope);
  if (!booking) fail("Booking not found or not available to this account.", 404);
  const amount = booking.overstay?.penaltyCents;
  if (booking.status !== "COMPLETED" || !Number.isInteger(amount) || amount <= 0) fail("This booking has no assessed penalty to pay.", 409);
  // Compare and set: a concurrent or repeated request cannot record a second receipt.
  if (!booking.penaltyPayment?.paidAt) {
    const updated = await Booking.findOneAndUpdate({ ...scope, status: "COMPLETED", "overstay.penaltyCents": amount, "penaltyPayment.paidAt": null }, { $set: { penaltyPayment: { amountCents: amount, method, paidAt: new Date(), recordedBy: actorId } } }, { new: true });
    if (updated) return (await attachBilling([updated]))[0];
  }
  const current = await Booking.findOne(scope);
  if (!current?.penaltyPayment?.paidAt || current.penaltyPayment.amountCents !== amount) fail("Payment record changed. Refresh and ask an administrator to review it.", 409);
  return (await attachBilling([current]))[0];
}
function recordCashPayment(id, adminId, demoUserId) {
  return recordPayment(id, adminId, demoUserId, "CASH");
}
function simulatePenaltyPayment(id, demoUserId) {
  if (!demoUserId) fail("Test payment is demo-only.", 403);
  return recordPayment(id, demoUserId, demoUserId, "DEMO_PAYMENT");
}
module.exports = { recordCashPayment, simulatePenaltyPayment };
