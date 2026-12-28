// Demo records use the same collections, but explicit tags ensure that expiry
// and demo resets can never match an ordinary account or reservation.
const visibleRecords = (now = new Date()) => ({ $or: [{ isDemo: { $ne: true } }, { isDemo: true, demoExpiresAt: { $gt: now } }] });
const expiredDemoRecords = (now = new Date()) => ({ isDemo: true, demoExpiresAt: { $lte: now } });
const ownedDemoRecords = userId => ({ user: userId, isDemo: true });
const isOwnedDemo = (booking, userId) => booking.isDemo === true && String(booking.user?._id || booking.user) === String(userId);
module.exports = { visibleRecords, expiredDemoRecords, ownedDemoRecords, isOwnedDemo };
