const money = cents => "$" + (Number(cents || 0) / 100).toFixed(2);
const time = value => new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export default function BookingBilling({ booking, compact = false }) {
  const b = booking.billing;
  const financial = !!(b?.penaltyCents || b?.creditCents);
  if (!booking.checkedInAt && !booking.noShow && !financial && !b?.waitingForDeparture) return null;
  return <div className={"booking-billing" + (compact ? " compact" : "")}>
    {booking.checkedInAt && !booking.checkedOutAt && <span className={b?.currentlyOverdue ? "booking-attendance-warning" : "booking-attendance-ok"}>{b?.currentlyOverdue ? "Overstay ongoing" : "Vehicle checked in"} · {time(booking.checkedInAt)}</span>}
    {booking.checkedOutAt && <span className="booking-attendance-ok">Checked out · {time(booking.checkedOutAt)}</span>}
    {booking.noShow && <span className="ledger-caption">Closed without verified arrival</span>}
    {b?.waitingForDeparture && <span className="booking-attendance-warning">Previous vehicle still present · compensation pending verified checkout</span>}
    {b?.overdueMinutes > 0 && <span className="booking-attendance-warning">Late departure · {b.overdueMinutes} min{!b.penaltyCents ? " (grace period)" : ""}</span>}
    {financial && <>
      <div className="ledger-line"><span>Reservation</span><strong>{money(b.baseCents)}</strong></div>
      {!!b.penaltyCents && <div className="ledger-line penalty"><span>Overstay penalty</span><strong>+{money(b.penaltyCents)}</strong></div>}
      {!!b.creditCents && <div className="ledger-line credit"><span>Compensation credit</span><strong>−{money(b.creditCents)}</strong></div>}
      <div className="ledger-line ledger-total"><span>Net assessment</span><strong>{money(b.netCents)}</strong></div>
      {!!b.creditIssuedCents && <span className="ledger-caption">{money(b.creditIssuedCents)} allocated to affected bookings.</span>}
      {b.penaltyPaymentStatus === "DUE" && <div className="penalty-payment-state due"><strong>Penalty payment due</strong><strong>{money(b.penaltyDueCents)}</strong></div>}
      {b.penaltyPaymentStatus === "PAID" && <div className="penalty-payment-state paid"><strong>{b.penaltyPaymentMethod === "CASH" ? "Paid cash" : "Paid"}</strong><strong>{money(b.penaltyPaidCents)}</strong></div>}
      {booking.isDemo && <span className="ledger-caption">Demo only — no real money collected.</span>}
    </>}
  </div>;
}
