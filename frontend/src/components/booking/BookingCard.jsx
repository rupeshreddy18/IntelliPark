import { formatDate, formatTime } from "../../utils/helpers";
import { BOOKING_STATUS, VEHICLES, vehicleTypeOf } from "../../utils/constants";
import BookingBilling from "./BookingBilling";

/**
 * BookingCard — Displays a single booking with its details and actions.
 */
const BookingCard = ({ booking, onCancel, onPayPenalty, showUser = false }) => {
  const statusClass = booking.status.toLowerCase();
  const isCancellable = booking.status === BOOKING_STATUS.CONFIRMED && !booking.checkedInAt;

  return (
    <div className="booking-card">
      <div className="booking-slot-info">
        <span className="booking-slot-number">
          {booking.parkingSlot?.slotNumber || "Deleted slot"}
        </span>
        <span className="booking-slot-zone">
          {booking.parkingSlot?.zone ? "Zone " + booking.parkingSlot.zone : "No longer listed"}
        </span>
      </div>

      <div className="booking-details">
        {showUser && booking.user && (
          <div
            style={{
              fontSize: "var(--font-size-xs)",
              color: "var(--text-muted)",
            }}
          >
            {booking.user.name} ({booking.user.email})
          </div>
        )}
        <div className="booking-date">{VEHICLES[vehicleTypeOf(booking)].label} · {"$"}{booking.hourlyRate ?? VEHICLES[vehicleTypeOf(booking)].rate}/hr</div>
        <div className="booking-date">{formatDate(booking.bookingDate)}</div>
        <div className="booking-time">
          {formatTime(booking.startTime)} — {formatTime(booking.endTime)}{booking.endTime <= booking.startTime ? " (next day)" : ""}
        </div>
        {booking.totalCost !== undefined && !booking.billing?.penaltyCents && !booking.billing?.creditCents && (
          <div className="booking-cost">
            Total: ${booking.totalCost}
          </div>
        )}
        <BookingBilling booking={booking} />
        <div style={{ marginTop: "0.5rem" }}>
          <span className={`booking-status ${statusClass}`}>
            {booking.status}
          </span>
        </div>
      </div>

      <div className="booking-actions">
        {booking.billing?.penaltyDueCents > 0 && onPayPenalty && <button className="btn btn-primary btn-sm" onClick={() => onPayPenalty(booking)}>Pay penalty</button>}
        {onCancel && isCancellable && (
          <button
            className="btn btn-danger btn-sm"
            onClick={() => onCancel(booking._id)}
            aria-label={`Cancel booking for slot ${booking.parkingSlot?.slotNumber}`}
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
};

export default BookingCard;
