const crypto = require("node:crypto");
const mongoose = require("mongoose");
const AppError = require("./AppError");

// Database-backed locks serialize bookings across both live and demo requests,
// including multiple backend instances. All callers acquire keys in sorted order.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function withLocks(keys, work, collection = mongoose.connection.db.collection("intellipark_locks")) {
  const owner = crypto.randomBytes(16).toString("hex");
  const acquired = [];
  const deadline = Date.now() + 8000;
  try {
    for (const key of [...new Set(keys)].sort()) {
      let locked = false;
      while (!locked && Date.now() < deadline) {
        const now = new Date();
        try {
          const result = await collection.updateOne({ _id: key, expiresAt: { $lte: now } }, { $set: { owner, expiresAt: new Date(now.getTime() + 120000) } }, { upsert: true });
          locked = result.modifiedCount === 1 || result.upsertedCount === 1;
        } catch (error) {
          if (error.code !== 11000) throw error;
        }
        if (!locked) await sleep(40);
      }
      if (!locked) throw new AppError("Another request is updating this reservation. Please try again.", 409);
      acquired.push(key);
    }
    return await work();
  } finally {
    await Promise.allSettled(acquired.map(key => collection.deleteOne({ _id: key, owner })));
  }
}
module.exports = withLocks;
