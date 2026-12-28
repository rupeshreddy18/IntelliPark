import { SLOT_STATUS, VEHICLES, vehicleTypeOf } from "../../utils/constants";

/**
 * ParkingSlotCard — Displays a single parking slot with its status.
 *
 * Visual rules:
 *   - AVAILABLE: Green status indicator, booking enabled
 *   - OCCUPIED: Red status indicator, booking disabled
 *   - MAINTENANCE: Amber status indicator, booking disabled
 *
 * Both text AND color are used for status (accessibility).
 */
const ParkingSlotCard = ({ slot, onBook, bookingDisabled = false }) => {
  const statusClass = slot.status.toLowerCase();
  const scheduledBlock = slot.status === SLOT_STATUS.BLOCKED && !!slot.blockedUntil;
  const isBookable = (slot.status === SLOT_STATUS.AVAILABLE || scheduledBlock) && !bookingDisabled;
  const vehicle = VEHICLES[vehicleTypeOf(slot)];

  return (
    <div className={`parking-slot-card ${statusClass}`}>
      <div className="slot-number">{slot.slotNumber}</div>
      <div className="slot-zone">Zone {slot.zone} · {vehicle.label} · {"$"}{slot.hourlyRate ?? vehicle.rate}/hr</div>
      <div className={`slot-status-badge ${statusClass}`}>
        <span className={`slot-status-dot ${statusClass}`}></span>
        {slot.overstaying && slot.status === SLOT_STATUS.OCCUPIED ? "Overstaying" : statusClass.charAt(0).toUpperCase() + statusClass.slice(1)}
      </div>
      {onBook && (
        <button
          className={`btn ${isBookable ? "btn-primary" : "btn-secondary"} btn-sm slot-book-btn`}
          onClick={() => onBook(slot)}
          disabled={!isBookable}
          aria-label={`Book parking slot ${slot.slotNumber}`}
        >
          {slot.status === SLOT_STATUS.AVAILABLE ? "Book slot" : scheduledBlock ? "Check times" : "Unavailable"}
        </button>
      )}
    </div>
  );
};

export default ParkingSlotCard;
