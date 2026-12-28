const ParkingSlot = require("../models/ParkingSlot");
const Booking = require("../models/Booking");
const AppError = require("../utils/AppError");
const getSharedSlots = require("../utils/sharedAvailability");
const { visibleRecords } = require("../utils/demoRecordFilters");
const { validVehicle, typeOf } = require("../utils/vehiclePricing");
const Block = require("../models/ParkingBlock");
const { listBlocks, createBlock, removeBlock } = require("../utils/parkingBlocks");
const withLocks = require("../utils/bookingLocks");

/**
 * @route   GET /api/parking
 * @desc    Get all parking slots
 * @access  Private (any authenticated user)
 *
 * Returns all slots sorted by zone and slot number.
 * This is how the frontend gets the current state of all parking slots.
 * The database is the SINGLE SOURCE OF TRUTH — no hardcoded data in React.
 */
const getSlots = async (req, res, next) => {
  try {
    const slots = await getSharedSlots({},new Date(),req.user?.isDemo ? req.user._id : null);

    res.status(200).json({
      success: true,
      count: slots.length,
      slots,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   GET /api/parking/:id
 * @desc    Get a single parking slot by ID
 * @access  Private
 */
const getSlot = async (req, res, next) => {
  try {
    const [slot] = await getSharedSlots({ _id: req.params.id },new Date(),req.user?.isDemo ? req.user._id : null);

    if (!slot) {
      return next(new AppError("Parking slot not found.", 404));
    }

    res.status(200).json({
      success: true,
      slot,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   POST /api/parking
 * @desc    Create a new parking slot
 * @access  Admin only
 *
 * Admin provides slotNumber and zone. Status defaults to AVAILABLE.
 */
const createSlot = async (req, res, next) => {
  try {
    const { slotNumber, zone, status, vehicleType = "CAR" } = req.body;
    if (!validVehicle(vehicleType)) return next(new AppError("Choose Car or Bike.", 400));

    // Check if slot number already exists
    const existingSlot = await ParkingSlot.findOne({
      slotNumber: slotNumber.toUpperCase().trim(),
    });
    if (existingSlot) {
      return next(new AppError("A slot with this number already exists.", 409));
    }

    const slot = await ParkingSlot.create({
      slotNumber,
      zone,
      status: status || "AVAILABLE",
      vehicleType,
    });

    res.status(201).json({
      success: true,
      slot,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   PUT /api/parking/:id
 * @desc    Update a parking slot (zone, status)
 * @access  Admin only
 *
 * Used to change a slot's status (e.g., set to MAINTENANCE).
 * If setting to MAINTENANCE, we don't cancel existing bookings automatically
 * — the admin should manage those separately.
 */
const updateSlotUnlocked = async (req, res, next) => {
  try {
    const { slotNumber, zone, status, vehicleType } = req.body;
    if (vehicleType !== undefined && !validVehicle(vehicleType)) return next(new AppError("Choose Car or Bike.", 400));

    const slot = await ParkingSlot.findById(req.params.id);
    if (!slot) {
      return next(new AppError("Parking slot not found.", 404));
    }

    // If changing slotNumber, check for duplicates
    if (slotNumber && slotNumber.toUpperCase().trim() !== slot.slotNumber) {
      const duplicate = await ParkingSlot.findOne({
        slotNumber: slotNumber.toUpperCase().trim(),
      });
      if (duplicate) {
        return next(
          new AppError("A slot with this number already exists.", 409),
        );
      }
    }

    if (vehicleType && vehicleType !== typeOf(slot)) {
      const active = await Booking.countDocuments({...visibleRecords(),parkingSlot:slot._id,status:"CONFIRMED"});
      if (active) return next(new AppError("Cannot change the vehicle type while confirmed bookings exist.",409));
      slot.vehicleType=vehicleType;
    }
    // Update fields
    if (slotNumber) slot.slotNumber = slotNumber;
    if (zone) slot.zone = zone;
    if (status) slot.status = status;

    await slot.save();

    res.status(200).json({
      success: true,
      slot,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   DELETE /api/parking/:id
 * @desc    Delete a parking slot
 * @access  Admin only
 *
 * SAFETY: Cannot delete a slot that has active (CONFIRMED) bookings.
 * This prevents orphaned booking records pointing to a deleted slot.
 */
const deleteSlotUnlocked = async (req, res, next) => {
  try {
    const slot = await ParkingSlot.findById(req.params.id);
    if (!slot) {
      return next(new AppError("Parking slot not found.", 404));
    }

    // Check for active bookings
    const activeBookings = await Booking.countDocuments({
      ...visibleRecords(),
      parkingSlot: slot._id,
      status: "CONFIRMED",
    });

    if (activeBookings > 0) {
      return next(
        new AppError(
          `Cannot delete this slot. It has ${activeBookings} active booking(s). Cancel them first.`,
          409,
        ),
      );
    }

    await ParkingSlot.findByIdAndDelete(req.params.id);
    await Block.deleteMany({parkingSlot:slot._id});

    res.status(200).json({
      success: true,
      message: "Parking slot deleted successfully.",
    });
  } catch (error) {
    next(error);
  }
};

const updateSlot = async (req,res,next) => {
  try { await withLocks(["slot:"+req.params.id.toLowerCase()],()=>updateSlotUnlocked(req,res,next)); } catch(e){next(e);}
};
const deleteSlot = async (req,res,next) => {
  try { await withLocks(["slot:"+req.params.id.toLowerCase()],()=>deleteSlotUnlocked(req,res,next)); } catch(e){next(e);}
};
const listSlotBlocks = async (req,res,next) => {
  try{ res.json({success:true,blocks:await listBlocks(req.params.id,req.user.isDemo?req.user._id:null)}); }catch(e){next(e);}
};
const createSlotBlock = async (req,res,next) => {
  try{ const block=await createBlock(req.params.id,req.body,req.user._id,req.user.isDemo?req.demoSession:null); res.status(201).json({success:true,block}); }catch(e){next(e);}
};
const unblockSlot = async (req,res,next) => {
  try{ await removeBlock(req.params.id,req.params.blockId,req.user.isDemo?req.user._id:null); res.json({success:true}); }catch(e){next(e);}
};
module.exports = { getSlots, getSlot, createSlot, updateSlot, deleteSlot, listSlotBlocks, createSlotBlock, unblockSlot };

