const express = require("express");
const router = express.Router();
const {
  getStats,
  getUsers,
  getAllBookings,
  checkInBooking,
  completeBooking,
  adminCancelBooking,
  markPenaltyPaid,
} = require("../controllers/adminController");
const protect = require("../middleware/auth");
const admin = require("../middleware/admin");
const { validateObjectId } = require("../middleware/validate");

/**
 * Admin Routes
 *
 * ALL routes require authentication + admin role.
 * The middleware chain is: protect → admin → controller
 *
 * GET  /api/admin/stats                — Dashboard statistics
 * GET  /api/admin/users                — List all users
 * GET  /api/admin/bookings             — List all bookings
 * PUT  /api/admin/bookings/:id/complete — Mark booking completed
 * PUT  /api/admin/bookings/:id/cancel   — Admin cancel booking
 */

// All live administrative data is private. Public demos use /api/demo only.
router.get("/stats", protect, admin, getStats);
router.get("/bookings", protect, admin, getAllBookings);

// Protected routes (Only Admins can mutate data or view PII)
router.get("/users", protect, admin, getUsers);
router.put("/bookings/:id/check-in", protect, admin, validateObjectId("id"), checkInBooking);
router.put("/bookings/:id/complete", protect, admin, validateObjectId("id"), completeBooking);
router.put("/bookings/:id/penalty-paid", protect, admin, validateObjectId("id"), markPenaltyPaid);
router.put("/bookings/:id/cancel", protect, admin, validateObjectId("id"), adminCancelBooking);

module.exports = router;
