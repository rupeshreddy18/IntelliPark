const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  parkingSlot: { type: mongoose.Schema.Types.ObjectId, ref: "ParkingSlot", required: true },
  startAt: { type: Date, required: true },
  endAt: { type: Date, default: null }, // null = until unblocked
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  isDemo: { type: Boolean, default: false },
  demoExpiresAt: { type: Date, required: function () { return this.isDemo; } },
}, { timestamps: true });
schema.index({ parkingSlot: 1, startAt: 1 });
schema.index({ demoExpiresAt: 1 }, { expireAfterSeconds: 0, partialFilterExpression: { isDemo: true } });
module.exports = mongoose.model("ParkingBlock", schema);
