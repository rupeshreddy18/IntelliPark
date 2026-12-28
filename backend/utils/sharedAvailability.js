const Booking = require("../models/Booking");
const ParkingSlot = require("../models/ParkingSlot");
const { visibleRecords } = require("./demoRecordFilters");
const { bounds, dayStart, shiftDay, activeAt } = require("./bookingSchedule");
const { visibleBlocks, until } = require("./parkingBlocks");
const { typeOf, rateFor } = require("./vehiclePricing");

// Physical/manual status is preserved. Overlay current reservations (including
// demo bookings) at read time. Demo expiry never writes a real slot's status.
async function getSharedSlots(filter = {}, now = new Date(), demoUserId = null) {
  const day = dayStart(now);
  const slots = await ParkingSlot.find(filter).sort({ zone: 1, slotNumber: 1 }).lean();
  if (!slots.length) return slots;
  const scheduled = await Booking.find({ ...visibleRecords(now), parkingSlot: { $in: slots.map(s => s._id) }, bookingDate: { $gte: shiftDay(day, -1), $lte: day }, status: "CONFIRMED" }).select("parkingSlot bookingDate startTime endTime").lean();
  const ids = new Set(scheduled.filter(row => activeAt(row, now)).map(row => String(row.parkingSlot)));
  const physical = await Booking.find({ parkingSlot: { $in: slots.map(s => s._id) }, isDemo: { $ne: true }, status: "CONFIRMED", checkedInAt: { $ne: null }, checkedOutAt: null }).select("parkingSlot bookingDate startTime endTime").lean();
  const overdueSlots = new Set();
  for (const booking of physical) {
    ids.add(String(booking.parkingSlot));
    if (+now > +bounds(booking).end) overdueSlots.add(String(booking.parkingSlot));
  }
  const blocks = await visibleBlocks({parkingSlot:{$in:slots.map(s=>s._id)},startAt:{$lte:now}},demoUserId,now);
  const activeBlocks = new Map();
  for (const block of blocks.filter(b=>until(b)>+now)) {
    const key=String(block.parkingSlot), previous=activeBlocks.get(key);
    if (!previous || until(block)>until(previous)) activeBlocks.set(key,block);
  }
  return slots.map(slot => {
    const block=activeBlocks.get(String(slot._id));
    const status=slot.status === "AVAILABLE" ? (ids.has(String(slot._id)) ? "OCCUPIED" : block ? "BLOCKED" : "AVAILABLE") : slot.status;
    return {...slot, vehicleType:typeOf(slot), hourlyRate:rateFor(typeOf(slot)), physicalStatus:slot.status, status, blockedUntil:block?.endAt || null, overstaying:overdueSlots.has(String(slot._id))};
  });
}
module.exports = getSharedSlots;
