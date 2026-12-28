import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import {
  FiHome,
  FiGrid,
  FiBookOpen,
  FiUser,
  FiSettings,
  FiUsers,
  FiBarChart2,
  FiCalendar,
  FiPlayCircle,
} from "react-icons/fi";

/**
 * Sidebar — Navigation menu for the application.
 *
 * Shows different links based on user role:
 *   - Regular users: Dashboard, Parking Slots, My Bookings, Profile
 *   - Admins: Additional admin management links
 *
 * The active link is highlighted based on the current URL.
 */
const Sidebar = ({ isOpen, onClose }) => {
  const { user, isAdmin, isDemo, startDemo, loading } = useAuth();
  const navigate = useNavigate();
  const [launching, setLaunching] = useState(false);
  const [demoError, setDemoError] = useState("");
  const launch = async () => {
    setLaunching(true); setDemoError("");
    try { const result = await startDemo(); onClose(); navigate(result.user.role === "admin" ? "/admin" : "/dashboard"); }
    catch (error) { setDemoError(error.message); }
    finally { setLaunching(false); }
  };
  const location = useLocation();

  const isActive = (path) => location.pathname === path;

  return (
    <>
      {/* Overlay for mobile */}
      <div
        className={`sidebar-overlay ${isOpen ? "open" : ""}`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className={`sidebar ${isOpen ? "open" : ""}`}>
        {/* Brand */}
        <div className="sidebar-brand">
          <img className="sidebar-brand-icon" src="/intellipark-mark.svg" alt="" aria-hidden="true" />
          <div className="sidebar-brand-text">
            <span className="sidebar-brand-name">IntelliPark</span>
            <span className="sidebar-brand-subtitle">Smart Parking</span>
          </div>
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          <div className="sidebar-section-title">Main Menu</div>

          {user && (
            <>
              {/* Hide User Dashboard for Admins */}
              {!isAdmin && (
                <Link
                  to="/dashboard"
                  className={`sidebar-link ${isActive("/dashboard") ? "active" : ""}`}
                  onClick={onClose}
                >
                  <span className="sidebar-link-icon">
                    <FiHome />
                  </span>
                  Dashboard
                </Link>
              )}

              <Link
                to="/parking"
                className={`sidebar-link ${isActive("/parking") ? "active" : ""}`}
                onClick={onClose}
              >
                <span className="sidebar-link-icon">
                  <FiGrid />
                </span>
                Parking Slots
              </Link>

              {/* Hide My Bookings for Admins */}
              {!isAdmin && (
                <Link
                  to="/bookings"
                  className={`sidebar-link ${isActive("/bookings") ? "active" : ""}`}
                  onClick={onClose}
                >
                  <span className="sidebar-link-icon">
                    <FiBookOpen />
                  </span>
                  My Bookings
                </Link>
              )}

              <Link
                to="/profile"
                className={`sidebar-link ${isActive("/profile") ? "active" : ""}`}
                onClick={onClose}
              >
                <span className="sidebar-link-icon">
                  <FiUser />
                </span>
                Profile
              </Link>
            </>
          )}

          {/* Administration Section - Visible to Admins OR Guests exploring admin pages */}
          {isAdmin && (
            <>
              <div className="sidebar-section-title" style={{ marginTop: user ? "0" : "1rem" }}>Administration</div>

              <Link
                to="/admin"
                className={`sidebar-link ${isActive("/admin") && !isActive("/admin/slots") && !isActive("/admin/bookings") && !isActive("/admin/users") ? "active" : ""}`}
                onClick={onClose}
              >
                <span className="sidebar-link-icon">
                  <FiBarChart2 />
                </span>
                Admin Dashboard
              </Link>

              <Link
                to="/admin/slots"
                className={`sidebar-link ${isActive("/admin/slots") ? "active" : ""}`}
                onClick={onClose}
              >
                <span className="sidebar-link-icon">
                  <FiSettings />
                </span>
                Manage Slots
              </Link>

              <Link to="/admin/bookings" className={"sidebar-link " + (isActive("/admin/bookings") ? "active" : "")} onClick={onClose}><span className="sidebar-link-icon"><FiCalendar /></span>Manage Bookings</Link>

              <Link
                to="/admin/users"
                className={`sidebar-link ${isActive("/admin/users") ? "active" : ""}`}
                onClick={onClose}
              >
                <span className="sidebar-link-icon">
                  <FiUsers />
                </span>
                {isDemo ? "Sample Users" : "Manage Users"}
              </Link>
            </>
          )}

          {!user && (
            <>
              <Link
                to="/parking"
                className={`sidebar-link ${isActive("/parking") ? "active" : ""}`}
                onClick={onClose}
              >
                <span className="sidebar-link-icon">
                  <FiGrid />
                </span>
                Live Parking Slots
              </Link>

              <button type="button" className="sidebar-link sidebar-demo-launch" disabled={loading || launching} onClick={launch}><span className="sidebar-link-icon"><FiPlayCircle /></span>{launching ? "Launching…" : "Try Interactive Demo"}</button>
              {demoError && <p className="sidebar-demo-error" role="alert">{demoError}</p>}
              <div className="sidebar-section-title" style={{ marginTop: "1rem" }}>
                Account
              </div>

              <Link
                to="/login"
                className={`sidebar-link ${isActive("/login") ? "active" : ""}`}
                onClick={onClose}
              >
                <span className="sidebar-link-icon">
                  <FiUser />
                </span>
                Sign In
              </Link>

              <Link
                to="/register"
                className={`sidebar-link ${isActive("/register") ? "active" : ""}`}
                onClick={onClose}
              >
                <span className="sidebar-link-icon">
                  <FiUser />
                </span>
                Create Account
              </Link>
            </>
          )}
        </nav>
      </aside>
    </>
  );
};

export default Sidebar;
