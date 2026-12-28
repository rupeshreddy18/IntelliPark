const withLocks = require("../utils/bookingLocks");
const User = require("../models/User");
const ParkingSlot = require("../models/ParkingSlot");
const Booking = require("../models/Booking");
const AppError = require("../utils/AppError");
const getSharedSlots = require("../utils/sharedAvailability");
const { visibleRecords } = require("../utils/demoRecordFilters");
const { attachBilling } = require("../utils/bookingBilling");
const { recordCashPayment } = require("../utils/penaltyPayments");
const { checkInReservation, completeReservation } = require("../utils/parkingAttendance");

/**
 * @route   GET /api/admin/stats
 * @desc    Get dashboard statistics
 * @access  Admin only
 *
 * All counts are real-time from the database.
 * Nothing is hardcoded or faked.
 */
const getStats = async (req, res, next) => {
  try {
    // Slot statistics
    const slots = await getSharedSlots({},new Date(),req.user?.isDemo ? req.user._id : null);
    const totalSlots = slots.length;
    const availableSlots = slots.filter(slot => slot.status === "AVAILABLE").length;
    const occupiedSlots = slots.filter(slot => slot.status === "OCCUPIED").length;
    const blockedSlots = slots.filter(slot => slot.status === "BLOCKED").length;
    const maintenanceSlots = slots.filter(slot => slot.status === "MAINTENANCE").length;

    // Booking statistics
    const totalBookings = await Booking.countDocuments(visibleRecords());
    const activeBookings = await Booking.countDocuments({
      ...visibleRecords(),
      status: "CONFIRMED",
    });
    const cancelledBookings = await Booking.countDocuments({
      ...visibleRecords(),
      status: "CANCELLED",
    });
    const completedBookings = await Booking.countDocuments({
      ...visibleRecords(),
      status: "COMPLETED",
    });

    // User statistics
    const totalUsers = await User.countDocuments(visibleRecords());
    const adminUsers = await User.countDocuments({ ...visibleRecords(), role: "admin" });

    res.status(200).json({
      success: true,
      stats: {
        slots: {
          total: totalSlots,
          available: availableSlots,
          occupied: occupiedSlots,
          maintenance: maintenanceSlots,
          blocked: blockedSlots,
        },
        bookings: {
          total: totalBookings,
          active: activeBookings,
          cancelled: cancelledBookings,
          completed: completedBookings,
        },
        users: {
          total: totalUsers,
          admins: adminUsers,
          regular: totalUsers - adminUsers,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   GET /api/admin/users
 * @desc    Get all users
 * @access  Admin only
 *
 * Returns user data WITHOUT passwords.
 * Password has `select: false` in the schema, so it's excluded automatically.
 */
const getUsers = async (req, res, next) => {
  try {
    const users = await User.find(visibleRecords()).sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: users.length,
      users,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   GET /api/admin/bookings
 * @desc    Get all bookings (with user and slot details)
 * @access  Admin only
 */
const getAllBookings = async (req, res, next) => {
  try {
    const bookings = await Booking.find(visibleRecords())
      .populate("user", "name email")
      .populate("parkingSlot", "slotNumber zone status")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: bookings.length,
      bookings: await attachBilling(bookings),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   PUT /api/admin/bookings/:id/complete
 * @desc    Mark a booking as completed
 * @access  Admin only
 *
 * Admin manually marks a booking as COMPLETED when the user
 * has finished using the parking slot.
 *
 * Only CONFIRMED bookings can be completed.
 */
const checkInBooking = async (req, res, next) => {
  try { res.json({ success: true, booking: await checkInReservation(req.params.id) }); }
  catch (error) { next(error); }
};
const completeBooking = async (req, res, next) => {
  try { res.json({ success: true, booking: await completeReservation(req.params.id) }); }
  catch (error) { next(error); }
};

/**
 * @route   PUT /api/admin/bookings/:id/cancel
 * @desc    Admin cancel any booking
 * @access  Admin only
 */
const adminCancelBookingUnlocked = async (req, res, next) => {
  try {
    let booking = await Booking.findOne({ _id: req.params.id, ...visibleRecords() });

    if (!booking) {
      return next(new AppError("Booking not found.", 404));
    }

    if (booking.status !== "CONFIRMED") {
      return next(
        new AppError(
          `Cannot cancel a booking that is already ${booking.status.toLowerCase()}.`,
          400,
        ),
      );
    }

    booking = await Booking.findOneAndUpdate({ _id: booking._id, status: "CONFIRMED", checkedInAt: null }, { $set: { status: "CANCELLED", cancelledAt: new Date() } }, { new: true });
    if (!booking) return next(new AppError("A checked-in booking must be checked out instead of cancelled.", 409));

    // Read-time availability automatically releases a cancelled reservation.

    await booking.populate("user", "name email");
    await booking.populate("parkingSlot", "slotNumber zone status");

    res.status(200).json({
      success: true,
      booking,
    });
  } catch (error) {
    next(error);
  }
};

const adminCancelBooking = async (req, res, next) => {
  try {
    const initial = await Booking.findOne({ _id: req.params.id, ...visibleRecords() });
    if (!initial) return next(new AppError("Booking not found.", 404));
    await withLocks(["slot:" + initial.parkingSlot], () => adminCancelBookingUnlocked(req, res, next));
  } catch (error) { next(error); }
};

const markPenaltyPaid = async (req, res, next) => {
  try { res.json({ success: true, booking: await recordCashPayment(req.params.id, req.user._id) }); }
  catch (error) { next(error); }
};

module.exports = {
  markPenaltyPaid,
  getStats,
  getUsers,
  getAllBookings,
  checkInBooking,
  completeBooking,
  adminCancelBooking,
};
