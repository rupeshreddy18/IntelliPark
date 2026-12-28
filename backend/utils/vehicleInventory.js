const mongoose = require("mongoose");
const ParkingSlot = require("../models/ParkingSlot");
const withLocks = require("./bookingLocks");
// One-time upgrade. Existing slots and bookings retain their identity and rate.
module.exports = async function ensureVehicleInventory() {
  await withLocks(["inventory:vehicle-types-v1"], async () => {
    const migrations = mongoose.connection.db.collection("intellipark_migrations");
    const key = "vehicle-types-v1";
    if (await migrations.findOne({ _id: key })) return;
    await ParkingSlot.updateMany({ vehicleType: { $exists: false } }, { $set: { vehicleType: "CAR" } });
    for (let n = 1; n <= 8; n++) {
        await ParkingSlot.updateOne({ slotNumber: "MOTO-" + String(n).padStart(2, "0") }, {
          $setOnInsert: { zone: "M", status: "AVAILABLE", vehicleType: "BIKE" },
        }, { upsert: true });
    }
    await migrations.updateOne({ _id: key }, { $set: { completedAt: new Date() } }, { upsert: true });
  });
};
