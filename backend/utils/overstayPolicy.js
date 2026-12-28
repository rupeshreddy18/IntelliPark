// Money is calculated in integer cents. These are ledger assessments, not payments.
const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const GRACE_MINUTES = 5;
const PENALTY_CENTS_PER_HOUR = 750; // 1.5 times the existing $5/hour parking rate
const POLICY_VERSION = "overstay-v1";
const cents = amount => Math.max(0, Math.round((Number(amount) || 0) * 100));
const { scheduledAt, bounds } = require("./bookingSchedule");
const { bookingRate } = require("./vehiclePricing");
function calculateSettlement(source, checkout, laterBookings, priorCredits = new Map()) {
  const { end } = bounds(source);
  const overdueMs = Math.max(0, +new Date(checkout) - +end);
  const credits = [];
  let affectedMs = 0;
  if (overdueMs) {
    for (const target of laterBookings) {
      if (String(target._id) === String(source._id)) continue;
      // Demonstrations cannot assess or credit a real visitor, or another demo session.
      if (!!source.isDemo !== !!target.isDemo || (source.isDemo && String(source.user) !== String(target.user))) continue;
      if (!["CONFIRMED", "COMPLETED", "CANCELLED"].includes(target.status)) continue;
      const { start, end: targetEnd } = bounds(target);
      // A booking cancelled before its reserved interval was not deprived of paid time.
      if (target.status === "CANCELLED" && !target.cancelledAt) continue;
      const availabilityEnd = target.status === "CANCELLED" ? Math.min(+targetEnd, +new Date(target.cancelledAt)) : +targetEnd;
      const blocked = Math.max(0, Math.min(+new Date(checkout), availabilityEnd) - Math.max(+end, +start));
      if (!blocked) continue;
      affectedMs += blocked;
      const baseCents = cents(target.totalCost);
      const remaining = Math.max(0, baseCents - (priorCredits.get(String(target._id)) || 0));
      const amountCents = Math.min(remaining, Math.round(baseCents * blocked / Math.max(1, +targetEnd - +start)));
      if (amountCents) credits.push({ bookingId: target._id, amountCents, blockedMinutes: Math.ceil(blocked / MINUTE) });
    }
  }
  const chargeableMs = affectedMs ? overdueMs : Math.max(0, overdueMs - GRACE_MINUTES * MINUTE);
  const creditCents = credits.reduce((sum, credit) => sum + credit.amountCents, 0);
  const penaltyCents = Math.max(creditCents, Math.round(bookingRate(source) * 150 * chargeableMs / HOUR));
  return { policyVersion: POLICY_VERSION, overdueMinutes: Math.ceil(overdueMs / MINUTE), billableMinutes: Math.ceil(chargeableMs / MINUTE), penaltyCents, credits };
}
module.exports = { GRACE_MINUTES, PENALTY_CENTS_PER_HOUR, POLICY_VERSION, scheduledAt, bounds, cents, calculateSettlement };
