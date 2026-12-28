import useCursorWake from "./useCursorWake";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { Fragment, useState } from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import ProtectedRoute from "./components/routing/ProtectedRoute";
import AdminRoute from "./components/routing/AdminRoute";
import Navbar from "./components/common/Navbar";
import Sidebar from "./components/common/Sidebar";
import DemoSessionBar from "./components/common/DemoSessionBar";
import Loading from "./components/common/Loading";

// Auth pages
import LoginPage from "./pages/auth/LoginPage";
import RegisterPage from "./pages/auth/RegisterPage";

// User pages
import Dashboard from "./pages/user/Dashboard";
import ParkingSlotsPage from "./pages/user/ParkingSlotsPage";
import MyBookingsPage from "./pages/user/MyBookingsPage";
import ProfilePage from "./pages/user/ProfilePage";

// Admin pages
import AdminDashboard from "./pages/admin/AdminDashboard";
import ManageSlotsPage from "./pages/admin/ManageSlotsPage";
import ManageBookingsPage from "./pages/admin/ManageBookingsPage";
import ManageUsersPage from "./pages/admin/ManageUsersPage";

import "./App.css";

/**
 * AppLayout — Wraps authenticated pages with Navbar + Sidebar.
 *
 * The layout only renders for logged-in users.
 * Login and Register pages render without the layout.
 */
const AppLayout = ({ children }) => {
  const { loading, isDemo, demoVersion } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  useCursorWake();

  return (
    <div className={desktopSidebarOpen ? "app-layout" : "app-layout sidebar-collapsed"}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="main-content">
        <Navbar onMenuToggle={() => window.matchMedia("(max-width: 768px)").matches ? setSidebarOpen(open => !open) : setDesktopSidebarOpen(open => !open)} />
        <DemoSessionBar />
        {loading ? <Loading message="Checking session…" /> : <Fragment key={(isDemo ? "demo" : "live") + demoVersion}>{children}</Fragment>}
      </div>
    </div>
  );
};

/**
 * App — Root component with routing configuration.
 *
 * Route structure:
 *   /login       → Public (redirects if logged in)
 *   /register    → Public (redirects if logged in)
 *   /dashboard   → Protected (any authenticated user)
 *   /parking     → Protected
 *   /bookings    → Protected
 *   /profile     → Protected
 *   /admin/*     → Admin only (protected + admin role check)
 *   /            → Redirects to /dashboard
 *   *            → Redirects to /dashboard
 */
const App = () => {
  return (
    <Router>
      <AuthProvider>
        <Routes>
          {/* Public routes — No layout */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          {/* Parking Slots — Accessible to both guests and logged-in users */}
          <Route
            path="/parking"
            element={
              <AppLayout>
                <ParkingSlotsPage />
              </AppLayout>
            }
          />

          {/* Protected user routes — With layout */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <Dashboard />
                </AppLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/bookings"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <MyBookingsPage />
                </AppLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <ProfilePage />
                </AppLayout>
              </ProtectedRoute>
            }
          />

          {/* Admin routes — Public for Guest Demo */}
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <AppLayout>
                <AdminDashboard />
              </AppLayout>
              </AdminRoute>
            }
          />
          <Route
            path="/admin/slots"
            element={
              <AdminRoute>
                <AppLayout>
                <ManageSlotsPage />
              </AppLayout>
              </AdminRoute>
            }
          />
          <Route
            path="/admin/bookings"
            element={
              <AdminRoute>
                <AppLayout>
                <ManageBookingsPage />
              </AppLayout>
              </AdminRoute>
            }
          />
          <Route
            path="/admin/users"
            element={
              <AdminRoute>
                <AppLayout>
                <ManageUsersPage />
              </AppLayout>
              </AdminRoute>
            }
          />

          {/* Default redirects */}
          <Route path="/" element={<Navigate to="/parking" replace />} />
          <Route path="*" element={<Navigate to="/parking" replace />} />
        </Routes>
      </AuthProvider>
    </Router>
  );
};

export default App;
