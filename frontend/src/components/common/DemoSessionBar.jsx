import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiPlayCircle, FiRefreshCw, FiLogOut } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import ConfirmDialog from "./ConfirmDialog";
import ErrorMessage from "./ErrorMessage";

export default function DemoSessionBar() {
  const { isDemo, isAdmin, demo, demoNotice, switchDemoRole, resetDemo, startDemo, exitDemo } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showReset, setShowReset] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!isDemo) return;
    const timer = setInterval(() => setNow(Date.now()), 30000);
    const update = () => setNow(Date.now());
    window.addEventListener("focus", update);
    return () => { clearInterval(timer); window.removeEventListener("focus", update); };
  }, [isDemo]);
  if (!isDemo) return demoNotice ? <div className="demo-session-bar"><p className="demo-session-notice" role="status">{demoNotice}</p></div> : null;
  const expired = new Date(demo.expiresAt).getTime() <= now;
  const expiry = new Date(demo.expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const perform = async (action, destination) => {
    setBusy(true); setError("");
    try { const result = await action(); setShowReset(false); navigate(destination ?? (result?.user?.role === "admin" ? "/admin" : "/dashboard")); }
    catch (err) { setError(err.message || "Demo action failed. Try again."); }
    finally { setBusy(false); setNow(Date.now()); }
  };
  return <section className="demo-session-bar" aria-label="Demo session controls">
    <div className="demo-session-panel">
      <div className="demo-session-info"><strong><FiPlayCircle aria-hidden="true" /> Demo Mode</strong><span>{expired ? "Session expired. Start a fresh demo." : <>Shared parking · Demo data · Resets {expiry} · No real payments</>}</span></div>
      <div className="demo-session-controls">
        <div className="demo-role-switch" aria-label="Demo perspective">
          <button type="button" aria-pressed={!isAdmin} disabled={busy || expired || !isAdmin} onClick={() => perform(() => switchDemoRole("user"), "/dashboard")}>User View</button>
          <button type="button" aria-pressed={isAdmin} disabled={busy || expired || isAdmin} onClick={() => perform(() => switchDemoRole("admin"), "/admin")}>Admin View</button>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => expired ? perform(startDemo, "/dashboard") : setShowReset(true)}><FiRefreshCw aria-hidden="true" /> {expired ? "Start fresh" : "Reset demo"}</button>
        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => perform(exitDemo, "/parking")}><FiLogOut aria-hidden="true" /> Exit demo</button>
      </div>
    </div>
    {demoNotice && <p className="demo-session-notice" role="status">{demoNotice}</p>}
    <ErrorMessage message={error} />
    <ConfirmDialog isOpen={showReset} title="Reset this demo?" message="Your demo reservations and profile changes will be cleared. A fresh 10-day session will start. Other users and their bookings will not be affected." confirmText="Reset demo" onConfirm={() => perform(resetDemo, "/dashboard")} onClose={() => setShowReset(false)} loading={busy} variant="warning" />
  </section>;
}
