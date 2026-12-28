import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { useNavigate, useLocation } from "react-router-dom";
import { FiMenu, FiLogOut, FiSun, FiMoon, FiMonitor, FiChevronDown } from "react-icons/fi";

/**
 * Navbar — Top navigation bar.
 */
const Navbar = ({ onMenuToggle }) => {
  const { user, logout, isDemo, startDemo, loading } = useAuth();
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState("");
  const navigate = useNavigate();
  const location = useLocation();

  const { theme, preference, changePreference } = useTheme();

  const launchDemo = async () => {
    setLaunching(true); setLaunchError("");
    try { const result = await startDemo(); navigate(result.user.role === "admin" ? "/admin" : "/dashboard"); }
    catch (error) { setLaunchError(error.message); }
    finally { setLaunching(false); }
  };
  const handleLogout = async () => {
    try {
      await logout();
      navigate(isDemo ? "/parking" : "/login");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const getInitials = (name) => {
    if (!name) return "?";
    return name
      .split(" ")
      .map((word) => word[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  // Helper to get nice page title from path
  const getPageTitle = () => {
    const path = location.pathname;
    if (path === "/dashboard") return "Dashboard";
    if (path === "/parking") return "Live Parking Slots";
    if (path === "/bookings") return "My Bookings";
    if (path === "/profile") return "User Profile";
    if (path === "/admin") return "Admin Dashboard";
    if (path === "/admin/slots") return "Manage Slots";
    if (path === "/admin/bookings") return "Manage Bookings";
    if (path === "/admin/users") return "Manage Users";
    return "IntelliPark";
  };

  return (
    <nav className="navbar">
      <div className="navbar-left">
        <button
          className="menu-toggle"
          onClick={onMenuToggle}
          aria-label="Toggle navigation menu"
        >
          <FiMenu />
        </button>
        <div className="navbar-breadcrumb">
          <span className="breadcrumb-brand">IntelliPark</span>
          <span className="breadcrumb-separator">/</span>
          <span className="breadcrumb-current">{getPageTitle()}</span>
        </div>
      </div>

      <div className="navbar-right">
        {/* The default follows the device; a visitor can explicitly override it. */}
        <span className="navbar-icon-btn navbar-theme-picker" title={preference === "system" ? "Color theme: System (" + theme + ")" : "Color theme: " + preference}>
          <span aria-hidden="true" className="navbar-theme-icon">{preference === "system" ? <FiMonitor /> : theme === "dark" ? <FiMoon /> : <FiSun />}</span>
          <select aria-label="Color theme" value={preference} onChange={event => changePreference(event.target.value)}>
            <option value="system">System (device default)</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </span>

        {user ? (
          <div className="navbar-profile-wrapper">
            <button type="button" aria-label="Account menu" className="navbar-user-pill">
              <div className="navbar-user-avatar">{getInitials(user?.name)}</div>
              <div className="navbar-user-info">
                <span className="navbar-user-name">{user?.name}</span>
                <span className="navbar-user-role">{user?.role}</span>
              </div>
              <FiChevronDown className="navbar-pill-icon" />
            </button>
            
            {/* Hover Dropdown */}
            <div className="navbar-dropdown">
              <button onClick={() => navigate("/profile")} className="dropdown-item">
                Profile Settings
              </button>
              <div className="dropdown-divider"></div>
              <button onClick={handleLogout} className="dropdown-item text-danger">
                <FiLogOut style={{ marginRight: "0.5rem" }} />
                {isDemo ? "Exit demo" : "Logout"}
              </button>
            </div>
          </div>
        ) : (
          <div className="navbar-guest-actions">
            <button type="button" className="btn btn-primary btn-sm navbar-demo-launch" onClick={launchDemo} disabled={loading || launching}>{launching ? "Launching…" : "Try Demo"}</button>
            {launchError && <div className="navbar-demo-error" role="alert">{launchError}</div>}
            <button
              className="btn btn-outline btn-sm"
              onClick={() => navigate("/login")}
            >
              Sign In
            </button>
            <button
              className="btn btn-outline btn-sm navbar-create-account"
              onClick={() => navigate("/register")}
            >
              Create Account
            </button>
          </div>
        )}
      </div>
    </nav>
  );
};

export default Navbar;
