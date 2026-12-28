const Booking = require("../models/Booking");
const ParkingSlot = require("../models/ParkingSlot");
const AppError = require("../utils/AppError");
const mongoose = require("mongoose");
const withLocks = require("../utils/bookingLocks");
const { visibleRecords, expiredDemoRecords } = require("../utils/demoRecordFilters");
const { attachBilling } = require("../utils/bookingBilling");
const { bounds, dayStart, shiftDay, parseBookingDate, overlaps, relativeMinutes } = require("../utils/bookingSchedule");

const { validVehicle, typeOf, rateFor } = require("../utils/vehiclePricing");
const { blockedDuring, intervalsForDay } = require("../utils/parkingBlocks");

// Candidate arrivals can precede the requested date by one day or occur
// on the departure date. This includes overnight reservations in either direction.
// Slot and user locks serialize the complete overlap check and insert.
async function checkOverlap(filter, requested) {
  const interval = bounds(requested);
  const candidates = await Booking.find({
    ...visibleRecords(),
    ...filter,
    bookingDate: { $gte: shiftDay(interval.start, -1), $lte: dayStart(interval.end) },
    status: "CONFIRMED",
  }).select("bookingDate startTime endTime").lean();
  return candidates.some(row => overlaps(interval, bounds(row)));
}

/**
 * @route   POST /api/bookings
 * @desc    Create a new booking
 * @access  Private (authenticated user)
 *
 * This is the MOST CRITICAL endpoint in the system.
 *
 * Validation steps (all on the backend):
 *   1. User is authenticated (enforced by auth middleware)
 *   2. Slot exists
 *   3. Slot is not under MAINTENANCE
 *   4. Date is valid and not in the past
 *   5. Valid clock times; end at or before start means next day
 *   6. No overlapping CONFIRMED booking for this slot at this time
 *   7. User doesn't have an overlapping booking (any slot) at this time
 *
 * Double-booking prevention:
 *   - Application-level: overlap check query (step 6)
 *   - Database-level: partial unique index on (parkingSlot, bookingDate, startTime)
 *     where status='CONFIRMED' rejects concurrent duplicates
 */
const createBookingUnlocked = async (req, res, next) => {
  try {
    const { parkingSlotId, bookingDate, startTime, endTime, vehicleType = "CAR" } = req.body;

    // --- Validation ---

    // 1. Validate slot exists
    const slot = await ParkingSlot.findById(parkingSlotId);
    if (!slot) {
      return next(new AppError("Parking slot not found.", 404));
    }

    if (!validVehicle(vehicleType)) return next(new AppError("Choose Car or Bike.", 400));
    if (typeOf(slot) !== vehicleType) return next(new AppError("This parking slot is reserved for a different vehicle type.", 409));
    const hourlyRate = rateFor(vehicleType);

    // 2. Check slot is not under maintenance
    if (slot.status === "MAINTENANCE") {
      return next(
        new AppError(
          "This slot is currently under maintenance and cannot be booked.",
          400,
        ),
      );
    }

    if (req.user.isDemo && (!req.demoSession || req.demoSession.expiresAt <= new Date())) {
      return next(new AppError("Demo expired. Launch a fresh session.", 401));
    }
    if (req.user.isDemo && slot.status !== "AVAILABLE") {
      return next(new AppError("Choose an available slot for your demo booking.", 409));
    }

    const physicalOccupant = await Booking.findOne({ parkingSlot: parkingSlotId, status: "CONFIRMED", isDemo: { $ne: true }, checkedInAt: { $ne: null }, checkedOutAt: null });
    if (physicalOccupant && +new Date() > +bounds(physicalOccupant).end) {
      return next(new AppError("The previous vehicle is overstaying. Choose another slot until its departure is verified.", 409));
    }

    // 3. Parse the arrival date as a calendar date, not a UTC instant.
    const normalizedDate = parseBookingDate(bookingDate);
    if (!normalizedDate) return next(new AppError("Invalid booking date.", 400));
    const today = new Date();
    const todayNormalized = dayStart(today);

    if (normalizedDate < todayNormalized) {
      return next(new AppError("Cannot book a slot in the past.", 400));
    }

    // 5. Validate time format (HH:MM)
    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (typeof startTime !== "string" || typeof endTime !== "string" || !timeRegex.test(startTime) || !timeRegex.test(endTime)) {
      return next(
        new AppError("Time must be in HH:MM format (e.g., 09:00).", 400),
      );
    }

    // 6. An earlier or equal departure clock time means the next day.
    const requested = { bookingDate: normalizedDate, startTime, endTime };
    const interval = bounds(requested);
    const durationMinutes = relativeMinutes(interval.end, normalizedDate) - relativeMinutes(interval.start, normalizedDate);
    if (durationMinutes <= 0 || durationMinutes > 1440) return next(new AppError("Choose a reservation of up to 24 hours.", 400));

    // 7. If booking is today, start time must not be in the past
    if (normalizedDate.getTime() === todayNormalized.getTime()) {
      const currentTime = `${String(today.getHours()).padStart(2, "0")}:${String(today.getMinutes()).padStart(2, "0")}`;
      if (startTime < currentTime) {
        return next(new AppError("Start time cannot be in the past.", 400));
      }
    }

    // Demo reservations share the actual booking inventory, so bound their
    // capacity and lifespan. Ordinary users keep the existing booking rules.
    if (req.user.isDemo) {
      if (!/^(?:[01]\d|2[0-3]):00$/.test(startTime) || !/^(?:[01]\d|2[0-3]):00$/.test(endTime)) return next(new AppError("Choose a whole-hour start and end time.", 400));
      if (durationMinutes > 240) return next(new AppError("Demo reservations can be up to 4 hours.", 400));
      if (interval.end > req.demoSession.expiresAt) return next(new AppError("Choose a time before your demo expires in 10 days.", 400));
      const ownConfirmed = await Booking.find({ user: req.user._id, isDemo: true, status: "CONFIRMED", demoExpiresAt: { $gt: new Date() }, bookingDate: { $gte: shiftDay(todayNormalized, -1) } }).select("bookingDate startTime endTime").lean();
      const existing = ownConfirmed.filter(row => +bounds(row).end > +today).length;
      if (existing >= 2) return next(new AppError("Demo accounts can hold two confirmed reservations. Cancel one to make another.", 409));
    }
    // Release expired demo bookings even if background TTL cleanup has not run.
    await Booking.deleteMany(expiredDemoRecords());

    if (await blockedDuring(parkingSlotId, interval, req.user?.isDemo ? req.user._id : null)) return next(new AppError("This slot is blocked during the selected time.", 409));

    // 8. Check for overlapping bookings on this slot
    const slotOverlap = await checkOverlap({ parkingSlot: parkingSlotId }, requested);
    if (slotOverlap) {
      return next(
        new AppError(
          "This slot is already booked for the selected time period.",
          409,
        ),
      );
    }

    // 9. Check if the USER already has a booking at this time (any slot)
    const userOverlap = await checkOverlap({ user: req.user._id }, requested);

    if (userOverlap) {
      return next(
        new AppError(
          "You already have a booking during this time period.",
          409,
        ),
      );
    }

    // --- Calculate Total Cost ---
    const totalCost = Math.round(durationMinutes * hourlyRate * 100 / 60) / 100;

    // --- Create the booking ---
    // The partial unique index provides database-level double-booking protection
    let booking;
    try {
      booking = await Booking.create({
        user: req.user._id,
        parkingSlot: parkingSlotId,
        bookingDate: normalizedDate,
        startTime,
        endTime,
        vehicleType,
        hourlyRate,
        totalCost,
        status: "CONFIRMED",
        ...(req.user.isDemo ? { isDemo: true, demoExpiresAt: req.demoSession.expiresAt } : {}),
      });
    } catch (error) {
      // If the partial unique index catches a concurrent duplicate
      if (error.code === 11000) {
        return next(
          new AppError(
            "This slot was just booked by someone else. Please try another slot.",
            409,
          ),
        );
      }
      throw error;
    }

    // Scheduled occupancy is derived on read (including overnight). Do not
    // persist a temporary reservation as the physical/manual slot status.

    // Populate slot details for the response
    await booking.populate("parkingSlot", "slotNumber zone status");

    res.status(201).json({
      success: true,
      booking,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   GET /api/bookings/my
 * @desc    Get current user's bookings
 * @access  Private
 *
 * USER DATA ISOLATION: Only returns bookings where booking.user === req.user._id
 * A user can NEVER see another user's bookings through this endpoint.
 */
const createBooking = async (req, res, next) => {
  try {
    const slotId = req.body?.parkingSlotId;
    if (typeof slotId !== "string" || !mongoose.isValidObjectId(slotId)) return next(new AppError("Invalid parking slot.", 400));
    await withLocks(["slot:" + slotId.toLowerCase(), "user:" + req.user._id], () => createBookingUnlocked(req, res, next));
  } catch (error) { next(error); }
};

const getMyBookings = async (req, res, next) => {
  try {
    const bookings = await Booking.find({ user: req.user._id, ...visibleRecords() })
      .populate("parkingSlot", "slotNumber zone status")
      .sort({ bookingDate: -1, startTime: -1 });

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
 * @route   GET /api/bookings/:id
 * @desc    Get a single booking by ID
 * @access  Private
 *
 * USER DATA ISOLATION: The backend verifies that the booking
 * belongs to the requesting user. User A cannot fetch User B's
 * booking by guessing/modifying the booking ID.
 */
const getBooking = async (req, res, next) => {
  try {
    const booking = await Booking.findOne({ _id: req.params.id, ...visibleRecords() }).populate(
      "parkingSlot",
      "slotNumber zone status",
    );

    if (!booking) {
      return next(new AppError("Booking not found.", 404));
    }

    // Ownership check — admin can view any booking
    if (
      booking.user.toString() !== req.user._id.toString() &&
      req.user.role !== "admin"
    ) {
      return next(new AppError("Not authorized to view this booking.", 403));
    }

    res.status(200).json({
      success: true,
      booking: (await attachBilling([booking]))[0],
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   PUT /api/bookings/:id/cancel
 * @desc    Cancel a booking
 * @access  Private (own booking only, or admin)
 *
 * Rules:
 *   - Only CONFIRMED bookings can be cancelled
 *   - Users can only cancel their OWN bookings
 *   - After cancellation, slot status is updated
 */
const cancelBookingUnlocked = async (req, res, next) => {
  try {
    let booking = await Booking.findOne({ _id: req.params.id, ...visibleRecords() });

    if (!booking) {
      return next(new AppError("Booking not found.", 404));
    }

    // Ownership check
    if (
      booking.user.toString() !== req.user._id.toString() &&
      req.user.role !== "admin"
    ) {
      return next(new AppError("Not authorized to cancel this booking.", 403));
    }

    // Status check
    if (booking.status !== "CONFIRMED") {
      return next(
        new AppError(
          `Cannot cancel a booking that is already ${booking.status.toLowerCase()}.`,
          400,
        ),
      );
    }

    // A checked-in vehicle must be checked out by an administrator instead of
    // cancelling to evade an overstay assessment. Atomic condition closes races.
    booking = await Booking.findOneAndUpdate({ _id: booking._id, status: "CONFIRMED", checkedInAt: null }, { $set: { status: "CANCELLED", cancelledAt: new Date() } }, { new: true });
    if (!booking) return next(new AppError("A checked-in or changed booking cannot be cancelled. Ask an administrator to verify checkout.", 409));

    // Read-time availability automatically releases a cancelled reservation.

    await booking.populate("parkingSlot", "slotNumber zone status");

    res.status(200).json({
      success: true,
      booking,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   GET /api/bookings/slot/:slotId?date=YYYY-MM-DD
 * @desc    Get booked times for a specific slot on a specific date
 * @access  Private (any authenticated user)
 */
const getBookedTimesForSlot = async (req, res, next) => {
  try {
    const { slotId } = req.params;
    const { date } = req.query;

    if (!date) {
      return next(new AppError("Date query parameter is required", 400));
    }

    const normalizedDate = parseBookingDate(date);
    if (!normalizedDate) return next(new AppError("Invalid date format", 400));
    // Return busy intervals in minutes from selected midnight, spanning today
    // and tomorrow. A previous-day arrival can still occupy today's early hours.
    const records = await Booking.find({
      ...visibleRecords(),
      parkingSlot: slotId,
      bookingDate: { $gte: shiftDay(normalizedDate, -1), $lte: shiftDay(normalizedDate, 1) },
      status: "CONFIRMED",
    }).select("bookingDate startTime endTime -_id").lean();
    const bookings = records.map(row => {
      const { start, end } = bounds(row);
      return { startTime: row.startTime, endTime: row.endTime,
        startMinute: Math.max(0, relativeMinutes(start, normalizedDate)),
        endMinute: Math.min(2880, relativeMinutes(end, normalizedDate)) };
    }).filter(row => row.startMinute < row.endMinute);

    res.status(200).json({
      success: true,
      bookings: [...bookings, ...await intervalsForDay(slotId, normalizedDate, req.user?.isDemo ? req.user._id : null)],
    });
  } catch (error) {
    next(error);
  }
};

const cancelBooking = async (req, res, next) => {
  try {
    const initial = await Booking.findOne({ _id: req.params.id, ...visibleRecords() });
    if (!initial) return next(new AppError("Booking not found.", 404));
    await withLocks(["slot:" + initial.parkingSlot], () => cancelBookingUnlocked(req, res, next));
  } catch (error) { next(error); }
};

module.exports = {
  createBooking,
  getMyBookings,
  getBooking,
  cancelBooking,
  getBookedTimesForSlot,
};
