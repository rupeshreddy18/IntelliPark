import { useState, useEffect, useRef } from "react";
import { adminAPI } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import Loading from "../../components/common/Loading";
import ErrorMessage from "../../components/common/ErrorMessage";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import AdminGuestModal from "../../components/admin/AdminGuestModal";
import { formatDate, formatTime } from "../../utils/helpers";
import { BOOKING_STATUS, VEHICLES, vehicleTypeOf } from "../../utils/constants";
import BookingBilling from "../../components/booking/BookingBilling";

/**
 * ManageBookingsPage — Admin view of all bookings with actions.
 */
const ManageBookingsPage = () => {
  const { isAdmin, isDemo } = useAuth();
  const requestId = useRef(0);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [filter, setFilter] = useState("ALL");

  // Guest Protection
  const [guestAction, setGuestAction] = useState("");
  const [showGuestModal, setShowGuestModal] = useState(false);

  const requireAdmin = (action) => {
    if (!isAdmin) {
      setGuestAction(action);
      setShowGuestModal(true);
      return false;
    }
    return true;
  };

  // Action states
  const [actionId, setActionId] = useState(null);
  const [actionType, setActionType] = useState(null); // 'complete' or 'cancel'
  const [actionLoading, setActionLoading] = useState(false);
  const [overstayMinutes, setOverstayMinutes] = useState("20");
  const duration = Number(overstayMinutes);
  const validDuration = Number.isInteger(duration) && duration >= 1 && duration <= 14400;

  useEffect(() => {
    fetchBookings();
    const refresh = () => { if (!document.hidden) fetchBookings(false); };
    const timer = window.setInterval(refresh, 20000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); requestId.current++; };
  }, [isDemo]);

  const fetchBookings = async (foreground = true) => {
    const seq = ++requestId.current;
    if (foreground) { setLoading(true); setError(""); }
    try {
      const response = await adminAPI.getBookings();
      if (seq === requestId.current) setBookings(response.data.bookings);
    } catch (err) {
      if (foreground && seq === requestId.current) setError(err.message || "Failed to load bookings.");
    } finally {
      if (seq === requestId.current) setLoading(false);
    }
  };

  const handleAction = async () => {
    if (!actionId || !actionType || (actionType === "simulate" && !validDuration)) return;
    setActionLoading(true);
    setError("");
    setSuccess("");

    try {
      if (actionType === "check-in") {
        await adminAPI.checkInBooking(actionId);
        setSuccess("Check-in recorded.");
      } else if (actionType === "simulate") {
        await adminAPI.simulateOverstay(actionId, duration);
        setSuccess("Overstay recorded. Review the penalty and compensation credit.");
      } else if (actionType === "mark-paid") {
        const response = await adminAPI.markPenaltyPaid(actionId);
        setSuccess(response.data.booking.billing.penaltyPaymentMethod === "CASH" ? "Cash payment recorded." : "This penalty is already paid.");
      } else if (actionType === "complete" || actionType === "no-show") {
        await adminAPI.completeBooking(actionId);
        setSuccess(actionType === "no-show" ? "Reservation closed without a verified arrival." : "Departure verified. Any overstay and compensation have been recorded.");
      } else {
        await adminAPI.cancelBooking(actionId);
        setSuccess("Booking cancelled.");
      }
      setActionId(null);
      setActionType(null);
      await fetchBookings();
    } catch (err) {
      setError(err.message || "Action failed.");
      setActionId(null);
      setActionType(null);
    } finally {
      setActionLoading(false);
    }
  };

  const actionBooking = bookings.find(b => b._id === actionId);
  const dueAmount = "$" + ((actionBooking?.billing?.penaltyDueCents || 0) / 100).toFixed(2);
  const filteredBookings =
    filter === "ALL" ? bookings : bookings.filter((b) => b.status === filter);

  if (loading) return <Loading message="Loading bookings..." variant="table" />;

  return (
    <div className="page-container">
      <AdminGuestModal 
        isOpen={showGuestModal} 
        onClose={() => setShowGuestModal(false)} 
        actionName={guestAction} 
      />

      <div className="page-header">
        <h1>Manage Bookings</h1>
        <p>{isDemo ? "Shared reservations · only your demo bookings can be changed" : "View and manage all system bookings"}</p>
      </div>

      {success && <div className="alert alert-success">{success}</div>}
      <ErrorMessage message={error} onRetry={fetchBookings} />

      <div className="attendance-note card"><strong>Vehicle attendance</strong><p>Confirm check-in when the vehicle arrives and check-out when it leaves. Overstay penalties and compensation are calculated from verified departure. Record cash payments after they are received.</p></div>
      {/* Filter */}
      <div className="zone-filter">
        {[
          { key: "ALL", label: "All" },
          { key: BOOKING_STATUS.CONFIRMED, label: "Active" },
          { key: BOOKING_STATUS.COMPLETED, label: "Completed" },
          { key: BOOKING_STATUS.CANCELLED, label: "Cancelled" },
        ].map(({ key, label }) => (
          <button
            key={key}
            className={`zone-filter-btn ${filter === key ? "active" : ""}`}
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
          >
            {label}{" "}
            {key !== "ALL" &&
              `(${bookings.filter((b) => b.status === key).length})`}
          </button>
        ))}
      </div>

      {/* Bookings Table */}
      <div className="table-container" tabIndex={0} role="region" aria-label="Scrollable data table">
        <table className="table">
          <thead>
            <tr>
              <th>User</th>
              <th>Slot</th>
              <th>Date</th>
              <th>Time</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredBookings.length === 0 ? (
              <tr>
                <td
                  colSpan="6"
                  style={{ textAlign: "center", padding: "2rem" }}
                >
                  {error ? "Bookings could not be loaded." : "No bookings match this filter."}
                </td>
              </tr>
            ) : (
              filteredBookings.map((booking) => (
                <tr key={booking._id}>
                  <td>
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        {booking.user?.name || "N/A"}
                      </div>
                      <div
                        style={{
                          fontSize: "var(--font-size-xs)",
                          color: "var(--text-muted)",
                        }}
                      >
                        {booking.isDemo ? "Demo booking" : booking.user?.email || ""}{isDemo && !booking.canManage ? " · Read-only" : ""}
                      </div>
                    </div>
                  </td>
                  <td style={{ fontWeight: 600 }}>
                    {booking.parkingSlot?.slotNumber || "N/A"}<div style={{fontSize:"var(--font-size-xs)",color:"var(--text-secondary)"}}>{VEHICLES[vehicleTypeOf(booking)].label}</div>
                  </td>
                  <td>{formatDate(booking.bookingDate)}</td>
                  <td>
                    {formatTime(booking.startTime)} —{" "}
                    {formatTime(booking.endTime)}{booking.endTime <= booking.startTime ? " (next day)" : ""}
                  </td>
                  <td>
                    <span
                      className={`booking-status ${booking.status.toLowerCase()}`}
                    >
                      {booking.status}
                    </span>
                    <BookingBilling booking={booking} compact />
                  </td>
                  <td>
                    {booking.billing?.penaltyDueCents > 0 && (isDemo ? booking.canManage : !booking.isDemo) && <button className="btn btn-success btn-sm" onClick={() => { setActionId(booking._id); setActionType("mark-paid"); }}>Mark paid (cash)</button>}
                    {booking.status === BOOKING_STATUS.CONFIRMED && (!isDemo || booking.canManage) && (
                      <div className="attendance-actions">
                        {!booking.checkedInAt ? <>
                          <button className="btn btn-primary btn-sm" onClick={() => { setActionId(booking._id); setActionType("check-in"); }}>Check in</button>
                          <button className="btn btn-secondary btn-sm" onClick={() => { setActionId(booking._id); setActionType("no-show"); }}>Close no-show</button>
                          <button className="btn btn-danger btn-sm" onClick={() => { setActionId(booking._id); setActionType("cancel"); }}>Cancel</button>
                        </> : <>
                          <button className="btn btn-success btn-sm" onClick={() => { setActionId(booking._id); setActionType("complete"); }}>Check out</button>
                          {isDemo && booking.isDemo && <button className="btn btn-secondary btn-sm" onClick={() => { setActionId(booking._id); setOverstayMinutes("20"); setActionType("simulate"); }}>Record overstay</button>}
                        </>}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Action Confirmation */}
      <ConfirmDialog
        isOpen={!!actionId}
        title={{ "check-in": "Verify vehicle arrival?", complete: "Verify vehicle departure?", simulate: "Record overstay", "mark-paid": "Confirm cash received?", "no-show": "Close as no-show?", cancel: "Cancel booking?" }[actionType] || "Confirm action"}
        message={{ "check-in": actionBooking?.isDemo ? "Confirm arrival for this demo booking." : "Confirm that the vehicle is physically present.", complete: actionBooking?.isDemo ? "Record the vehicle’s departure at the scheduled end time." : "Confirm the vehicle has left. Any late departure and eligible compensation will be recorded automatically.", simulate: "Enter the total time the vehicle stayed beyond its reservation. Penalties and eligible compensation will be calculated automatically.", "mark-paid": isDemo ? `Confirm the ${dueAmount} cash payment for this demo booking. No real money is collected.` : `Confirm only after receiving ${dueAmount} in cash. This will clear the customer’s outstanding penalty.`, "no-show": "Only close a booking after its reserved time ends if no arrival was verified. No overstay penalty will be charged.", cancel: "Cancel this unchecked-in booking?" }[actionType]}
        confirmText={{ "check-in": "Confirm check-in", complete: "Confirm checkout", simulate: "Record overstay", "mark-paid": "Mark paid (cash)", "no-show": "Close booking", cancel: "Cancel booking" }[actionType]}
        variant={actionType === "cancel" ? "danger" : "warning"}
        onConfirm={handleAction}
        onClose={() => {
          setActionId(null);
          setActionType(null);
        }}
        loading={actionLoading}
        confirmDisabled={(actionType === "simulate" && !validDuration) || (actionType === "mark-paid" && !actionBooking?.billing?.penaltyDueCents)}
      >
        {actionType === "simulate" && (
          <div className="form-group" style={{ textAlign: "left" }}>
            <label className="form-label" htmlFor="overstay-duration">Total overstay (minutes)</label>
            <input id="overstay-duration" className="form-input" type="number" inputMode="numeric" min={1} max={14400} step={1} value={overstayMinutes} onChange={(e) => setOverstayMinutes(e.target.value)} disabled={actionLoading} aria-describedby="overstay-duration-help" aria-invalid={!validDuration} />
            <p id="overstay-duration-help" style={{ marginTop: ".5rem", marginBottom: 0, fontSize: "var(--font-size-xs)" }}>{validDuration ? `${Math.floor(duration / 60)} h ${duration % 60} min after scheduled end` : "Enter a whole number from 1 to 14,400 minutes (10 days)."}</p>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
};

export default ManageBookingsPage;
