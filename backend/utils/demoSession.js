const crypto = require("node:crypto");
const mongoose = require("mongoose");
const User = require("../models/User");
const Booking = require("../models/Booking");
const Block = require("../models/ParkingBlock");
const AppError = require("./AppError");
const withLocks = require("./bookingLocks");
const { attachBilling } = require("./bookingBilling");
const { visibleRecords, expiredDemoRecords, ownedDemoRecords, isOwnedDemo } = require("./demoRecordFilters");

const DEMO_TTL_MS = 10 * 24 * 60 * 60 * 1000;
const fail = (message, status = 400) => { throw new AppError(message, status); };
const newToken = () => crypto.randomBytes(32).toString("hex");
const tokenHash = token => typeof token === "string" && /^[0-9a-f]{64}$/.test(token) ? crypto.createHash("sha256").update(token).digest("hex") : null;
const expiresFrom = now => new Date(now.getTime() + DEMO_TTL_MS);
let collectionPromise;
function getDemoCollection() {
  if (!collectionPromise) collectionPromise = (async () => {
    // Same, existing MongoDB database; no separate useDb or connection.
    const collection = mongoose.connection.db.collection("demo_sessions");
    await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    return collection;
  })().catch(error => { collectionPromise = null; throw error; });
  return collectionPromise;
}
const requireRole = (session, role) => { if (role && session.role !== role) fail("Switch to the demo " + role + " view to use this feature.", 403); };
function sessionInfo(session, user) {
  return { success: true, user: { _id: user._id, name: user.name, email: user.email, role: session.role, createdAt: user.createdAt, isDemo: true }, expiresAt: session.expiresAt, createdAt: session.createdAt };
}
async function loadSession(collection, token, now = new Date()) {
  const id = tokenHash(token);
  if (!id) return null;
  const session = await collection.findOne({ _id: id, expiresAt: { $gt: now } });
  if (!session) return null;
  const user = await User.findOne({ _id: session.userId, isDemo: true, demoExpiresAt: { $gt: now } });
  return user ? { session, user } : null;
}
async function createSession(collection, token, now = new Date()) {
  const expiresAt = expiresFrom(now);
  // This password is never returned, and real auth explicitly rejects demo users.
  const user = await User.create({ name: "Demo Visitor", email: "demo-" + crypto.randomBytes(12).toString("hex") + "@intellipark.invalid", password: newToken(), role: "user", isDemo: true, demoExpiresAt: expiresAt });
  const session = { _id: tokenHash(token), userId: user._id, role: "user", createdAt: now, expiresAt };
  try { await collection.insertOne(session); }
  catch (error) { await User.deleteOne({ _id: user._id, isDemo: true }); throw error; }
  return { session, user };
}
async function resetSession(collection, session, now = new Date()) {
  const expiresAt = expiresFrom(now);
  await Booking.deleteMany(ownedDemoRecords(session.userId));
  await Block.deleteMany(ownedDemoRecords(session.userId));
  const user = await User.findOneAndUpdate({ _id: session.userId, isDemo: true, demoExpiresAt: { $gt: now } }, { $set: { name: "Demo Visitor", demoExpiresAt: expiresAt } }, { new: true, runValidators: true });
  if (!user) fail("Demo expired. Launch a new demo.", 401);
  const updated = { ...session, role: "user", createdAt: now, expiresAt };
  await collection.updateOne({ _id: session._id, userId: user._id }, { $set: { role: updated.role, createdAt: now, expiresAt } });
  return { session: updated, user };
}
async function cleanupExpiredDemoData(now = new Date()) {
  const filter = expiredDemoRecords(now);
  await Booking.deleteMany(filter);
  await Block.deleteMany(filter);
  await User.deleteMany(filter);
  // MongoDB TTL also removes expired sessions even while the service sleeps.
}
function redactBooking(booking, userId) {
  const canManage = isOwnedDemo(booking, userId);
  // Do not return actual IDs or customer names/emails for another person's row.
  const _id = canManage ? booking._id : "readonly-" + crypto.createHash("sha256").update(String(booking._id)).digest("hex").slice(0, 24);
  const driver = canManage ? "Your demo account" : booking.isDemo ? "Demo visitor" : "Registered user";
  return { _id, bookingDate: booking.bookingDate, startTime: booking.startTime, endTime: booking.endTime, vehicleType: booking.vehicleType || "CAR", status: booking.status, ...(canManage ? { checkedInAt: booking.checkedInAt, checkedOutAt: booking.checkedOutAt, noShow: booking.noShow, billing: booking.billing } : {}), isDemo: booking.isDemo === true, canManage, user: { name: driver }, parkingSlot: booking.parkingSlot ? { slotNumber: booking.parkingSlot.slotNumber, zone: booking.parkingSlot.zone, status: booking.parkingSlot.status } : null };
}
async function listAdminBookings(userId) {
  const bookings = await Booking.find(visibleRecords()).populate("parkingSlot", "slotNumber zone status").sort({ createdAt: -1 }).lean();
  const own = await attachBilling(bookings.filter(booking => isOwnedDemo(booking, userId)));
  const ownById = new Map(own.map(booking => [String(booking._id), booking]));
  return bookings.map(booking => redactBooking(ownById.get(String(booking._id)) || booking, userId));
}
async function finishDemoBooking(id, userId, status, now = new Date()) {
  if (!mongoose.isValidObjectId(id)) fail("Demo booking not found.", 404);
  const initial = await Booking.findOne({ _id: id, ...ownedDemoRecords(userId), demoExpiresAt: { $gt: now }, status: "CONFIRMED" });
  if (!initial) fail("You can cancel only your own confirmed demo bookings.", 403);
  return withLocks(["slot:" + initial.parkingSlot], async () => {
  const booking = await Booking.findOneAndUpdate({ _id: id, ...ownedDemoRecords(userId), demoExpiresAt: { $gt: now }, status: "CONFIRMED", checkedInAt: null }, { $set: { status, ...(status === "CANCELLED" ? { cancelledAt: now } : {}) } }, { new: true }).populate("parkingSlot", "slotNumber zone status");
  if (!booking) fail("You can cancel only your own confirmed demo bookings that have not checked in.", 403);
    return booking;
  });
}
module.exports = { DEMO_TTL_MS, expiresFrom, getDemoCollection, newToken, tokenHash, loadSession, createSession, resetSession, cleanupExpiredDemoData, sessionInfo, requireRole, redactBooking, listAdminBookings, finishDemoBooking, fail };
