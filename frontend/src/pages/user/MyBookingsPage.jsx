import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { FiCalendar } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import { bookingAPI } from "../../services/api";
import BookingCard from "../../components/booking/BookingCard";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import Loading from "../../components/common/Loading";
import ErrorMessage from "../../components/common/ErrorMessage";
import { BOOKING_STATUS } from "../../utils/constants";

/**
 * MyBookingsPage — View and manage the current user's bookings.
 *
 * Features:
 *   - Filter by status (All, Active, Completed, Cancelled)
 *   - Cancel confirmed bookings with confirmation dialog
 *   - Empty state when no bookings exist
 */
const MyBookingsPage = () => {
  const { isDemo } = useAuth();
  const requestId = useRef(0);
  const [payBooking, setPayBooking] = useState(null);
  const [paying, setPaying] = useState(false);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [cancelId, setCancelId] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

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
      const response = await bookingAPI.getMyBookings();
      if (seq === requestId.current) setBookings(response.data.bookings);
    } catch (err) {
      if (foreground && seq === requestId.current) setError(err.message || "Failed to load bookings.");
    } finally {
      if (seq === requestId.current) setLoading(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!cancelId) return;
    setCancelling(true);
    setError("");
    try {
      await bookingAPI.cancel(cancelId);
      setSuccessMessage("Booking cancelled successfully.");
      setCancelId(null);
      await fetchBookings();
    } catch (err) {
      setError(err.message || "Failed to cancel booking.");
      setCancelId(null);
    } finally {
      setCancelling(false);
    }
  };

  const handlePayPenalty = async () => {
    if (!payBooking) return;
    if (!isDemo || !payBooking.isDemo) { setPayBooking(null); return; }
    setPaying(true); setError("");
    try {
      const response = await bookingAPI.simulatePenaltyPayment(payBooking._id);
      setSuccessMessage(response.data.booking.billing.penaltyPaymentMethod === "CASH" ? "This penalty was already marked paid in cash." : "Penalty paid. No real money was collected in Demo Mode.");
      setPayBooking(null);
      await fetchBookings();
    } catch (err) { setError(err.message || "Payment could not be recorded."); setPayBooking(null); }
    finally { setPaying(false); }
  };

  const dueTotal = bookings.reduce((sum, b) => sum + (b.billing?.penaltyDueCents || 0), 0);
  const filteredBookings =
    filter === "ALL" ? bookings : filter === "UNPAID" ? bookings.filter(b => b.billing?.penaltyDueCents > 0) : bookings.filter((b) => b.status === filter);

  if (loading) return <Loading message="Loading your bookings..." variant="list" />;

  return (
    <div className="page-container">
      <div className="page-header">
        <h1>My Bookings</h1>
        <p>View and manage your parking reservations</p>
      </div>

      {successMessage && (
        <div className="alert alert-success">{successMessage}</div>
      )}
      <ErrorMessage message={error} onRetry={fetchBookings} />
      {dueTotal > 0 && <div className="penalty-due-summary" role="status"><span>Outstanding overstay penalties <strong>${(dueTotal / 100).toFixed(2)}</strong></span><button className="btn btn-secondary btn-sm" onClick={() => setFilter("UNPAID")}>View unpaid</button></div>}

      {/* Filter */}
      <div className="zone-filter">
        {[
          { key: "ALL", label: "All" },
          { key: BOOKING_STATUS.CONFIRMED, label: "Active" },
          { key: BOOKING_STATUS.COMPLETED, label: "Completed" },
          { key: BOOKING_STATUS.CANCELLED, label: "Cancelled" },
          { key: "UNPAID", label: "Payment due" },
        ].map(({ key, label }) => (
          <button
            key={key}
            className={`zone-filter-btn ${filter === key ? "active" : ""}`}
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
          >
            {label}{" "}
            {key !== "ALL" &&
              `(${bookings.filter((b) => key === "UNPAID" ? b.billing?.penaltyDueCents > 0 : b.status === key).length})`}
          </button>
        ))}
      </div>

      {/* Bookings List */}
      {filteredBookings.length === 0 && error ? null : filteredBookings.length === 0 ? (
        <div className="empty-state product-empty">
          <FiCalendar className="empty-state-icon" aria-hidden="true" />
          <h3>{filter === "ALL" ? "No bookings yet" : "No matching bookings"}</h3>
          <p>
            {filter === "ALL"
              ? "Find a space and reserve it to see your bookings here."
              : filter === "UNPAID" ? "All assessed penalties have been paid." : `No ${filter.toLowerCase()} bookings.`}
          </p>
          {filter === "ALL" ? <Link to="/parking" className="btn btn-primary btn-sm">Browse parking</Link> : <button className="btn btn-secondary btn-sm" onClick={() => setFilter("ALL")}>Show all bookings</button>}
        </div>
      ) : (
        <div
          className="booking-list"
        >
          {filteredBookings.map((booking) => (
            <BookingCard
              key={booking._id}
              booking={booking}
              onCancel={(id) => setCancelId(id)}
              onPayPenalty={setPayBooking}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={!!payBooking}
        title="Pay overstay penalty"
        message={payBooking ? (isDemo && payBooking.isDemo ? `Confirm the ${(payBooking.billing.penaltyDueCents / 100).toFixed(2)} penalty payment. Demo Mode — no real money will be collected.` : `Pay ${(payBooking.billing.penaltyDueCents / 100).toFixed(2)} at the parking desk. An administrator will mark the penalty as paid after receiving cash. Online payments are not connected.`) : ""}
        confirmText={isDemo ? "Confirm payment" : "Understood"}
        onConfirm={handlePayPenalty}
        onClose={() => setPayBooking(null)}
        loading={paying}
      />
      {/* Cancel Confirmation */}
      <ConfirmDialog
        isOpen={!!cancelId}
        title="Cancel Booking?"
        message="Are you sure you want to cancel this booking? This action cannot be undone."
        confirmText="Yes, Cancel Booking"
        variant="danger"
        onConfirm={handleCancelBooking}
        onClose={() => setCancelId(null)}
        loading={cancelling}
      />
    </div>
  );
};

export default MyBookingsPage;
