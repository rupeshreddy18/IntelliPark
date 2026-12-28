const express = require("express");
const rateLimit = require("express-rate-limit");
const d = require("../utils/demoSession");
const withLocks = require("../utils/bookingLocks");
const User = require("../models/User");
const parking = require("../controllers/parkingController");
const booking = require("../controllers/bookingController");
const { checkInReservation, completeReservation, simulateOverstayReservation } = require("../utils/parkingAttendance");
const admin = require("../controllers/adminController");
const { recordCashPayment, simulatePenaltyPayment } = require("../utils/penaltyPayments");
const { validate, validateObjectId } = require("../middleware/validate");

const COOKIE = "intellipark_demo";
const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/demo" };
const tokenOf = req => req.cookies?.[COOKIE];
const respond = (res, token, data, status = 200) => {
  if (token) res.cookie(COOKIE, token, { ...options, expires: data.session.expiresAt });
  return res.status(status).json(d.sessionInfo(data.session, data.user));
};
const wrap = handler => (req, res, next) => Promise.resolve().then(() => handler(req, res, next)).catch(next);
function createDemoRouter() {
  const router = express.Router();
  const scoped = (role, mutate, handler) => wrap(async (req, res, next) => {
    const token = tokenOf(req), id = d.tokenHash(token);
    if (!id) d.fail("Demo session expired. Launch a new demo.", 401);
    const execute = async () => {
      const collection = await d.getDemoCollection();
      const data = await d.loadSession(collection, token);
      if (!data) d.fail("Demo session expired. Launch a new demo.", 401);
      d.requireRole(data.session, role);
      // Only a real USER document is supplied to shared controllers, never an admin role.
      req.user = data.user;
      req.demoSession = data.session;
      return handler(req, res, next, data, collection);
    };
    return mutate ? withLocks(["demo:" + id], execute) : execute();
  });
  const read = (role, handler) => scoped(role, false, handler);
  const write = (role, handler) => scoped(role, true, handler);
  router.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  router.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false, message: { message: "Demo request limit reached. Try again shortly." } }));
  const launchLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false, message: { message: "Too many demo launches. Try again in a few minutes." } });
  router.post("/session", launchLimiter, wrap(async (req, res) => {
    const collection = await d.getDemoCollection();
    const existing = await d.loadSession(collection, tokenOf(req));
    if (existing) return respond(res, null, existing);
    const token = d.newToken();
    respond(res, token, await d.createSession(collection, token), 201);
  }));
  router.get("/session", read(null, (req, res, next, data) => respond(res, null, data)));
  router.put("/session/role", write(null, async (req, res, next, data, collection) => {
    const role = req.body?.role;
    if (!["user", "admin"].includes(role)) d.fail("Invalid demo role.");
    await collection.updateOne({ _id: data.session._id, userId: data.user._id }, { $set: { role } });
    data.session.role = role;
    respond(res, null, data);
  }));
  router.post("/session/reset", write(null, async (req, res, next, data, collection) => respond(res, tokenOf(req), await d.resetSession(collection, data.session))));
  router.get("/users/me", read(null, (req, res, next, data) => respond(res, null, data)));
  router.put("/users/me", write(null, async (req, res, next, data) => {
    const name = req.body?.name;
    if (typeof name !== "string" || !name.trim() || name.trim().length > 50) d.fail("Enter a name of up to 50 characters.");
    data.user = await User.findOneAndUpdate({ _id: data.user._id, isDemo: true }, { $set: { name: name.trim() } }, { new: true, runValidators: true });
    respond(res, null, data);
  }));
  router.get("/parking", read(null, parking.getSlots));
  router.get("/parking/:id", validateObjectId("id"), read(null, parking.getSlot));
  router.get("/parking/:id/blocks", read("admin", parking.listSlotBlocks));
  router.post("/parking/:id/blocks", write("admin", parking.createSlotBlock));
  router.delete("/parking/:id/blocks/:blockId", write("admin", parking.unblockSlot));
  // Shared infrastructure stays read-only; demo blocks are scoped to the session.
  const slotsReadOnly = read("admin", () => d.fail("Shared parking slots are read-only in Demo Mode. Sign in as a real administrator to edit them.", 403));
  router.post("/parking", slotsReadOnly);
  router.put("/parking/:id", slotsReadOnly);
  router.delete("/parking/:id", slotsReadOnly);
  router.get("/bookings/my", read(null, booking.getMyBookings));
  router.get("/bookings/slot/:slotId", validateObjectId("slotId"), read(null, booking.getBookedTimesForSlot));
  router.get("/bookings/:id", validateObjectId("id"), read(null, booking.getBooking));
  router.post("/bookings", validate(["parkingSlotId", "bookingDate", "startTime", "endTime"]), write("user", booking.createBooking));
  router.put("/bookings/:id/pay-penalty", write("user", async (req, res) => res.json({ success: true, booking: await simulatePenaltyPayment(req.params.id, req.user._id) })));
  router.put("/bookings/:id/cancel", write("user", async (req, res) => res.json({ success: true, booking: await d.finishDemoBooking(req.params.id, req.user._id, "CANCELLED") })));
  router.get("/admin/stats", read("admin", admin.getStats));
  router.get("/admin/users", read("admin", (req, res, next, data) => res.json({ success: true, users: [d.sessionInfo({ ...data.session, role: "user" }, data.user).user] })));
  router.get("/admin/bookings", read("admin", async (req, res) => res.json({ success: true, bookings: await d.listAdminBookings(req.user._id) })));
  router.put("/admin/bookings/:id/check-in", write("admin", async (req, res) => res.json({ success: true, booking: await checkInReservation(req.params.id, req.user._id) })));
  router.put("/admin/bookings/:id/complete", write("admin", async (req, res) => res.json({ success: true, booking: await completeReservation(req.params.id, req.user._id) })));
  router.put("/admin/bookings/:id/simulate-overstay", write("admin", async (req, res) => res.json({ success: true, booking: await simulateOverstayReservation(req.params.id, req.user._id, req.body?.minutes) })));
  router.put("/admin/bookings/:id/penalty-paid", write("admin", async (req, res) => res.json({ success: true, booking: await recordCashPayment(req.params.id, req.user._id, req.user._id) })));
  router.put("/admin/bookings/:id/cancel", write("admin", async (req, res) => res.json({ success: true, booking: await d.finishDemoBooking(req.params.id, req.user._id, "CANCELLED") })));
  return router;
}
module.exports = createDemoRouter;
