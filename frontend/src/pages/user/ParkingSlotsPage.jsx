import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { parkingAPI, bookingAPI } from "../../services/api";
import ParkingSlotCard from "../../components/parking/ParkingSlotCard";
import BookingModal from "../../components/parking/BookingModal";
import Loading from "../../components/common/Loading";
import ErrorMessage from "../../components/common/ErrorMessage";
import { FiRefreshCw, FiLogIn, FiX, FiSearch, FiMapPin, FiLock, FiArrowRight, FiCheck } from "react-icons/fi";
import { PiCarProfileLight, PiMotorcycleLight } from "react-icons/pi";
import { SLOT_STATUS, VEHICLES, vehicleTypeOf } from "../../utils/constants";

const ParkingSlotsPage = () => {
  const { isAuthenticated, isDemo, isAdmin } = useAuth();
  const navigate = useNavigate();
  const requestId = useRef(0);
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [vehicleType, setVehicleType] = useState("");
  const [selectedZone, setSelectedZone] = useState("ALL");
  const [slotQuery, setSlotQuery] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  const fetchSlots = useCallback(async (foreground = true) => {
    const id = ++requestId.current;
    if (foreground) { setLoading(true); setFetchError(""); }
    try {
      const response = await parkingAPI.getAll();
      if (!Array.isArray(response.data?.slots)) throw new Error("Invalid parking data received.");
      if (id !== requestId.current) return;
      setSlots(response.data.slots);
      setFetchError("");
      setLastUpdated(new Date());
      setSelectedZone(zone => zone === "ALL" || response.data.slots.some(s => s.zone === zone) ? zone : "ALL");
    } catch (err) {
      if (id === requestId.current) setFetchError(err.message || "Failed to load parking slots.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSlots();
    const refresh=()=>{if(!document.hidden)fetchSlots(false);};
    const timer=window.setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return () => {window.clearInterval(timer);window.removeEventListener("focus",refresh);requestId.current += 1;};
  }, [fetchSlots,isDemo]);

  const handleBookingSubmit = async (bookingData) => {
    setBookingLoading(true);
    try {
      await bookingAPI.create(bookingData);
      setSelectedSlot(null);
      setSuccessMessage("Booking confirmed.");
      await fetchSlots();
    } finally {
      setBookingLoading(false);
    }
  };

  const vehicleSlots = slots.filter(s => vehicleTypeOf(s) === vehicleType);
  const zones = ["ALL", ...new Set(vehicleSlots.map(s => s.zone).sort())];
  const totalSlots = vehicleSlots.length;
  const totalAvailable = vehicleSlots.filter(s => s.status === SLOT_STATUS.AVAILABLE).length;
  const totalOccupied = vehicleSlots.filter(s => s.status === SLOT_STATUS.OCCUPIED).length;
  const totalMaintenance = vehicleSlots.filter(s => s.status === SLOT_STATUS.MAINTENANCE).length;
  const totalBlocked = vehicleSlots.filter(s => s.status === SLOT_STATUS.BLOCKED).length;
  const filteredSlots = vehicleSlots.filter(s =>
    (selectedZone === "ALL" || s.zone === selectedZone) &&
    (!availableOnly || s.status === SLOT_STATUS.AVAILABLE) &&
    String(s.slotNumber ?? "").toLowerCase().includes(slotQuery.trim().toLowerCase())
  ).sort((a, b) => String(a.slotNumber).localeCompare(String(b.slotNumber), undefined, { numeric: true }));
  const visibleZones = zones.slice(1).filter(zone => filteredSlots.some(s => s.zone === zone));
  const zoneAvailable = zone => zone === "ALL" ? totalAvailable : vehicleSlots.filter(s => s.zone === zone && s.status === SLOT_STATUS.AVAILABLE).length;
  const hasFilters = selectedZone !== "ALL" || availableOnly || !!slotQuery.trim();
  const clearFilters = () => { setSlotQuery(""); setAvailableOnly(false); setSelectedZone("ALL"); };

  return (
    <div className="page-container parking-page">
      <div className="page-header parking-page-header">
        <div><h1>{isDemo ? "Demo Parking Slots" : "Live Parking Slots"}</h1><p>{isDemo && isAdmin ? "Review shared parking availability. Switch to User View to make a demo reservation." : "Find an available parking space and reserve your time."}</p></div>
        <div className="parking-refresh">
          {lastUpdated && <span className="last-updated" aria-live="polite">{loading ? "Refreshing…" : <>Updated <time dateTime={lastUpdated.toISOString()}>{lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></>}</span>}
          <button type="button" className="btn btn-secondary" onClick={fetchSlots} disabled={loading}><FiRefreshCw className={loading ? "refreshing-icon" : ""} /> {loading ? "Refreshing" : "Refresh"}</button>
        </div>
      </div>
      {successMessage && <div className="alert alert-success" role="status">{successMessage} <Link className="inline-action" to="/bookings">View my bookings</Link></div>}
      <ErrorMessage message={fetchError && (lastUpdated ? "Could not refresh. Showing last loaded availability; refresh before booking. " + fetchError : "Parking availability could not be loaded. " + fetchError)} onRetry={fetchSlots} />
      <section className="vehicle-picker" aria-label="Select vehicle type">
        <h2>Select your vehicle</h2>
        <div className="vehicle-options">
          {Object.entries(VEHICLES).map(([type, info]) => {
            const selected = vehicleType === type;
            const matchingSlots = slots.filter(slot => vehicleTypeOf(slot) === type);
            const available = matchingSlots.filter(slot => slot.status === SLOT_STATUS.AVAILABLE).length;
            const total = matchingSlots.length;
            const hasAvailability = !!lastUpdated && !fetchError;
            const VehicleIcon = type === "BIKE" ? PiMotorcycleLight : PiCarProfileLight;
            return (
              <button
                type="button"
                key={type}
                className={"vehicle-option vehicle-option-" + type.toLowerCase() + (selected ? " active" : "")}
                aria-pressed={selected}
                onClick={() => { setVehicleType(type); clearFilters(); setSelectedSlot(null); }}
              >
                <span className="vehicle-option-heading">
                  <span className="vehicle-option-icon" aria-hidden="true"><VehicleIcon /></span>
                  <span className="vehicle-option-copy">
                    <strong className="vehicle-option-title">{info.label} parking</strong>
                    <small className="vehicle-option-size">{info.size}</small>
                  </span>
                  <span className="vehicle-option-rate"><strong>{"$"}{info.rate}</strong><small>/hour</small></span>
                </span>
                <span className="vehicle-option-footer">
                  <span className="vehicle-option-capacity">
                    <span className={"vehicle-option-availability" + (hasAvailability && available > 0 ? " has-spaces" : "")}>
                      <span className="vehicle-option-dot" aria-hidden="true" />
                      {hasAvailability ? (total ? available + " of " + total + " spaces available" : "No spaces configured") : fetchError ? "Availability unavailable" : "Checking availability…"}
                    </span>
                    {hasAvailability && total > 0 && (
                      <span className="vehicle-option-meter" aria-hidden="true">
                        <span style={{ width: (available / total) * 100 + "%" }} />
                      </span>
                    )}
                  </span>
                  <span className="vehicle-option-arrow" aria-hidden="true">{selected ? <FiCheck /> : <FiArrowRight />}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
      {!lastUpdated ? (loading ? <Loading message="Loading parking availability…" variant="parking" /> : null) : !vehicleType ? null : <>
        <section className="card availability-panel" aria-label="Parking availability">
          <div className="availability-summary">
            <div className="availability-label">{fetchError ? "Last known availability" : "Parking availability"}</div>
            <div className="availability-count"><strong>{totalAvailable}</strong><span>of {totalSlots} slots available</span></div>
            <div className="availability-meter" role="img" aria-label={totalAvailable + " available, " + totalOccupied + " occupied, " + totalMaintenance + " in maintenance, " + totalBlocked + " blocked"}>
              {[["available", totalAvailable], ["occupied", totalOccupied], ["maintenance", totalMaintenance], ["blocked", totalBlocked]].map(([status, count]) => <span key={status} className={status} style={{ width: totalSlots ? (count / totalSlots) * 100 + "%" : "0%" }} />)}
            </div>
          </div>
          <div className="availability-breakdown with-blocked">
            {[["available", "Available", totalAvailable], ["occupied", "Occupied", totalOccupied], ["maintenance", "Maintenance", totalMaintenance], ["blocked", "Blocked", totalBlocked]].map(([status, label, count]) => <div className="availability-stat" key={status}><div className="availability-stat-label"><span className={"slot-status-dot " + status} aria-hidden="true" />{label}</div><strong>{count}</strong></div>)}
          </div>
        </section>
        <div className="zone-filter" aria-label="Filter by zone">
          {zones.map(zone => <button type="button" key={zone} className={"zone-filter-btn " + (selectedZone === zone ? "active" : "")} onClick={() => setSelectedZone(zone)} aria-pressed={selectedZone === zone}>{zone === "ALL" ? "All Zones" : "Zone " + zone}<span className="zone-count">{zoneAvailable(zone)} left</span></button>)}
        </div>
        <div className="slot-toolbar">
          <label className="slot-search"><span>Slot number</span><div className="slot-search-field"><FiSearch aria-hidden="true" /><input className="form-input" type="search" value={slotQuery} onChange={e => setSlotQuery(e.target.value)} placeholder="Search slots" /></div></label>
          <label className="slot-available-toggle"><input type="checkbox" checked={availableOnly} onChange={e => setAvailableOnly(e.target.checked)} /> Available only</label>
          <span className="slot-result-count" aria-live="polite">{filteredSlots.length} {filteredSlots.length === 1 ? "slot" : "slots"} shown</span>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!hasFilters} onClick={clearFilters}>Clear filters</button>
        </div>
        {filteredSlots.length === 0 ? <div className="empty-state product-empty"><FiMapPin className="empty-state-icon" aria-hidden="true" /><h3>{totalSlots ? "No matching slots" : "No parking slots yet"}</h3><p>{totalSlots ? "Try another zone, slot number, or availability filter." : "No spaces have been added to this parking facility."}</p>{hasFilters && <button className="btn btn-secondary btn-sm" onClick={clearFilters}>Clear filters</button>}</div> : <div className="parking-zones">
          {visibleZones.map(zone => { const all = vehicleSlots.filter(s => s.zone === zone); const shown = filteredSlots.filter(s => s.zone === zone); return <section className="parking-zone" key={zone}><header className="parking-zone-heading"><h2>Zone {zone}</h2><span>{zoneAvailable(zone)} available <span className="zone-summary-separator">/</span> {all.length} total{shown.length !== all.length && " · " + shown.length + " shown"}</span></header><div className="parking-grid">{shown.map(slot => <ParkingSlotCard key={slot._id} slot={slot} bookingDisabled={loading || !!fetchError || (isDemo && isAdmin)} onBook={s => { setSelectedSlot(s); setSuccessMessage(""); }} />)}</div></section>; })}
        </div>}
      </>}
      {selectedSlot && isAuthenticated && <BookingModal vehicleType={vehicleType} slot={selectedSlot} onSubmit={handleBookingSubmit} onClose={() => setSelectedSlot(null)} loading={bookingLoading} />}
      {selectedSlot && !isAuthenticated && <div className="modal-overlay" onClick={() => setSelectedSlot(null)}><div className="modal guest-booking-modal" role="dialog" aria-modal="true" aria-labelledby="guest-booking-title" onClick={e => e.stopPropagation()}><div className="modal-header"><h2 id="guest-booking-title">Sign in to reserve</h2><button type="button" className="modal-close" onClick={() => setSelectedSlot(null)} aria-label="Close"><FiX /></button></div><div className="guest-booking-details"><FiLock aria-hidden="true" /><p>Sign in or create an account to reserve slot <strong>{selectedSlot.slotNumber}</strong>.</p></div><div className="guest-booking-actions"><button className="btn btn-primary" onClick={() => navigate("/login")}><FiLogIn /> Sign in</button><button className="btn btn-outline" onClick={() => navigate("/register")}>Create account</button><button className="btn btn-secondary" onClick={() => setSelectedSlot(null)}>Continue browsing</button></div></div></div>}
    </div>
  );
};

export default ParkingSlotsPage;
