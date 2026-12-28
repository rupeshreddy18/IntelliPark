import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { FiEye, FiEyeOff } from "react-icons/fi";

/**
 * LoginPage — User authentication form.
 *
 * If already logged in, redirects to dashboard.
 * On submit, calls the auth context login function.
 * Displays backend error messages on failure.
 */
const LoginPage = () => {
  const { login, isAuthenticated, isAdmin, startDemo, loading: checkingSession } = useAuth();
  const [launchingDemo, setLaunchingDemo] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // If already authenticated, redirect
  if (isAuthenticated) {
    return <Navigate to={isAdmin ? "/admin" : "/dashboard"} replace />;
  }

  const launchDemo = async () => {
    setLaunchingDemo(true); setError("");
    try { await startDemo(); }
    catch (error) { setError(error.message || "Could not start demo."); }
    finally { setLaunchingDemo(false); }
  };
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      await login(email, password);
      // AuthContext will update, ProtectedRoute will grant access
    } catch (err) {
      setError(err.message || "Login failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-brand">
          <img className="auth-brand-icon" src="/intellipark-mark.svg" alt="" aria-hidden="true" />
          <h1>IntelliPark</h1>
          <p>Smart Parking Slot Management</p>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">
              Email Address
            </label>
            <input
              type="email"
              id="login-email"
              className="form-input"
              placeholder="Enter your email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="off"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="login-password">
              Password
            </label>
            <div style={{ position: "relative" }}>
              <input
                type={showPassword ? "text" : "password"}
                id="login-password"
                className="form-input"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="new-password"
                style={{ paddingRight: "2.5rem" }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: "absolute",
                  right: "10px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--text-secondary)",
                  display: "flex",
                  alignItems: "center"
                }}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <FiEyeOff /> : <FiEye />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={loading || launchingDemo || checkingSession}
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div className="auth-footer">
          Don't have an account? <Link to="/register">Create one</Link>
          <div className="auth-demo-entry">
            <strong>Explore before signing in</strong>
            <p>Try user and restricted admin features with shared parking availability. Your demo data resets after 10 days. No credentials required.</p>
            <button type="button" className="btn btn-outline btn-sm" disabled={loading || launchingDemo || checkingSession} onClick={launchDemo}>{launchingDemo ? "Launching demo…" : "Launch Interactive Demo"}</button>
            <Link to="/parking">Browse actual live slots</Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
