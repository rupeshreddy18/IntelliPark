import { useState, useEffect, useRef } from "react";
import { FiX, FiCalendar, FiClock, FiCheckCircle, FiAlertCircle } from "react-icons/fi";
import { TIME_SLOTS, VEHICLES, vehicleTypeOf } from "../../utils/constants";
import { getTodayDate, formatTime } from "../../utils/helpers";
import { bookingAPI } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { getAvailableEndTimes, durationHours, endsNextDay } from "../../utils/reservationTimes";

const BookingModal = ({ slot, vehicleType = vehicleTypeOf(slot), onSubmit, onClose, loading }) => {
  const rate = slot.hourlyRate ?? VEHICLES[vehicleType].rate;
  const { isDemo } = useAuth();
  const maxHours = isDemo ? 4 : 24;
  const [bookingDate, setBookingDate] = useState(getTodayDate);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [bookedIntervals, setBookedIntervals] = useState([]);
  const [availability, setAvailability] = useState("loading");
  const [retry, setRetry] = useState(0);
  const [submitError, setSubmitError] = useState("");
  const dialog = useRef(null);
  const dateInput = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    dateInput.current?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setAvailability("loading");
    setBookedIntervals([]);
    setStartTime("");
    setEndTime("");
    if (!bookingDate || bookingDate < getTodayDate()) {
      setAvailability("idle");
      return;
    }
    bookingAPI.getBookedTimesForSlot(slot._id, bookingDate).then(res => {
      if (!Array.isArray(res.data?.bookings) || res.data.bookings.some(row => !Number.isFinite(row.startMinute) || !Number.isFinite(row.endMinute))) throw new Error("Invalid availability response");
      if (!cancelled) { setBookedIntervals(res.data.bookings); setAvailability("ready"); }
    }).catch(() => { if (!cancelled) setAvailability("error"); });
    return () => { cancelled = true; };
  }, [slot._id, bookingDate, retry]);

  const now = new Date();
  const currentTime = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
  const startChoices = TIME_SLOTS.filter(time =>
    (bookingDate !== getTodayDate() || time >= currentTime) && getAvailableEndTimes(time, bookedIntervals, maxHours).length > 0
  );
  const endChoices = startTime ? getAvailableEndTimes(startTime, bookedIntervals, maxHours) : [];
  const valid = availability === "ready" && startChoices.includes(startTime) && endChoices.includes(endTime);
  const duration = valid ? durationHours(startTime, endTime) : 0;
  const close = () => { if (!loading) onClose(); };
  const handleSubmit = async e => {
    e.preventDefault();
    if (!valid || loading) return;
    setSubmitError("");
    try { await onSubmit({ parkingSlotId: slot._id, bookingDate, startTime, endTime, vehicleType }); }
    catch (err) { setSubmitError(err.message || "Booking failed. Try again."); }
  };
  const handleKeyDown = e => {
    if (e.key === "Escape") { e.preventDefault(); close(); }
    if (e.key === "Tab") {
      const focusable = Array.from(dialog.current.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]"));
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
  };

  return (
    <div className="modal-overlay" onClick={close}>
      <div ref={dialog} className="modal reservation-modal" role="dialog" aria-modal="true" aria-labelledby="reservation-title" onKeyDown={handleKeyDown} onClick={e => e.stopPropagation()}>
        <div className="modal-header"><div><h2 id="reservation-title">Reserve parking</h2><p className="modal-subtitle">Open 24 hours. Choose your arrival date and time.</p></div><button type="button" className="modal-close" aria-label="Close reservation" onClick={close} disabled={loading}><FiX /></button></div>
        <div className="reservation-slot"><div><span className="reservation-slot-label">Selected space</span><strong>{slot.slotNumber}</strong><span>Zone {slot.zone} · {VEHICLES[vehicleType].label}</span></div><div className="reservation-rate"><strong>{"$"}{rate}</strong><span>per hour</span></div></div>
        <form className="auth-form reservation-form" onSubmit={handleSubmit}>
          <div className="form-group"><label htmlFor="booking-date" className="form-label"><FiCalendar aria-hidden="true" /> Date</label><input ref={dateInput} type="date" id="booking-date" className="form-input" min={getTodayDate()} value={bookingDate} onChange={e => { setBookingDate(e.target.value); setAvailability("loading"); setStartTime(""); setEndTime(""); setSubmitError(""); }} required disabled={loading} /></div>
          <div className="reservation-availability" aria-live="polite">
            {availability === "loading" ? <span><FiClock aria-hidden="true" /> Checking available times…</span> : availability === "error" ? <div className="reservation-availability-error"><span><FiAlertCircle aria-hidden="true" /> Could not check availability.</span><button type="button" className="btn btn-secondary btn-sm" onClick={() => { setAvailability("loading"); setRetry(n => n + 1); }}>Retry</button></div> : availability === "ready" ? <span>{startChoices.length ? <><FiCheckCircle aria-hidden="true" /> Available start times: {startChoices.length}</> : "No remaining times for this date. Choose another date."}</span> : <span>Select a valid date.</span>}
          </div>
          <div className="form-row">
            <div className="form-group"><label htmlFor="start-time" className="form-label">Start time</label><select id="start-time" className="form-select" value={startTime} onChange={e => { setStartTime(e.target.value); setEndTime(""); setSubmitError(""); }} required disabled={availability !== "ready" || !startChoices.length || loading}><option value="">Select start</option>{TIME_SLOTS.map(time => <option key={time} value={time} disabled={!startChoices.includes(time)}>{formatTime(time)}{startChoices.includes(time) ? "" : " — unavailable"}</option>)}</select></div>
            <div className="form-group"><label htmlFor="end-time" className="form-label">End time</label><select id="end-time" className="form-select" value={endTime} onChange={e => { setEndTime(e.target.value); setSubmitError(""); }} required disabled={availability !== "ready" || !startTime || loading}><option value="">Select end</option>{endChoices.map(time => <option key={time} value={time}>{formatTime(time)}{endsNextDay(startTime, time) ? " (next day)" : ""}</option>)}</select></div>
          </div>
          <div className="reservation-total" aria-live="polite"><div><strong>Estimated total</strong><span>{valid ? duration + (duration === 1 ? " hour" : " hours") + " × $" + rate + "/hour" : "Select a time range"}</span></div><strong>{valid ? "$" + (duration * rate).toFixed(2) : "—"}</strong></div>
          <p className="overstay-policy-note">Verified late departure: 1.5× hourly rate, with five minutes grace unless another booking is affected. Affected customers receive a proportional booking credit. Amounts are recorded only; no payment is collected here.</p>
          {submitError && <div className="alert alert-error" role="alert">{submitError}</div>}
          <div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={close} disabled={loading}>Cancel</button><button type="submit" className="btn btn-primary" disabled={!valid || loading}>{loading ? "Reserving…" : "Confirm booking"}</button></div>
        </form>
      </div>
    </div>
  );
};
export default BookingModal;
