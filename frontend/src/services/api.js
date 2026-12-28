/**
 * Centralized API Service
 *
 * All HTTP requests go through this single axios instance.
 * This ensures consistent:
 *   - Base URL configuration
 *   - Credentials (cookies) sent with every request
 *   - Error handling
 *   - No duplicate fetch/axios code in components
 *
 * In development: Vite proxy sends /api requests to localhost:5000
 * In production: VITE_API_URL points to the deployed backend
 */
import axios from "axios";

// We intentionally omit VITE_API_URL here.
// By setting baseURL to '/api', we force all requests to go through
// the local reverse proxy (Vite in development, Vercel in production).
// This ensures the browser treats requests as SAME-ORIGIN, preventing
// strict 3rd-party cookie blocking policies (Safari, Brave, Incognito) 
// from dropping the authentication token.
const api = axios.create({
  baseURL: "/api",
  withCredentials: true, // Send cookies with every request
  headers: {
    "Content-Type": "application/json",
  },
});

/**
 * Response interceptor: Handle common errors globally.
 *
 * If a 401 (Unauthenticated) response comes back, the user's
 * session has expired. We could redirect to login here, but
 * we handle it in the AuthContext instead for better UX.
 */
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Extract the error message from the backend response
    const message =
      error.response?.data?.message ||
      error.message ||
      "An unexpected error occurred";

    // Create a cleaner error object
    const enhancedError = new Error(message);
    enhancedError.status = error.response?.status;
    enhancedError.originalError = error;

    return Promise.reject(enhancedError);
  },
);

// This is a routing preference, not a credential. Only the backend's separate
// HttpOnly demo session cookie authorizes demo operations. Never fall back to live
// writes if a demo request fails.
let demoActive = false;
try { demoActive = localStorage.getItem("intellipark.demo.active") === "1"; } catch { /* storage unavailable */ }
export const isDemoMode = () => demoActive;
export function setDemoMode(active) {
  demoActive = active;
  try { if (active) localStorage.setItem("intellipark.demo.active", "1"); else localStorage.removeItem("intellipark.demo.active"); } catch { /* optional persistence */ }
}
const scoped = url => demoActive ? "/demo" + url : url;
export const demoAPI = {
  start: () => api.post("/demo/session"),
  getSession: () => api.get("/demo/session"),
  switchRole: role => api.put("/demo/session/role", { role }),
  reset: () => api.post("/demo/session/reset"),
};

// ========================================
// AUTH API
// ========================================

export const authAPI = {
  register: (data) => api.post("/users/register", data),
  login: (data) => api.post("/users/login", data),
  logout: () => api.post("/users/logout"),
  getMe: () => api.get("/users/me"),
  updateMe: (data) => api.put(scoped("/users/me"), data),
};

// ========================================
// PARKING API
// ========================================

export const parkingAPI = {
  getAll: () => api.get(scoped("/parking")),
  getOne: (id) => api.get(scoped(`/parking/${id}`)),
  create: (data) => api.post(scoped("/parking"), data),
  update: (id, data) => api.put(scoped(`/parking/${id}`), data),
  delete: (id) => api.delete(scoped(`/parking/${id}`)),
  getBlocks: (id) => api.get(scoped(`/parking/${id}/blocks`)),
  createBlock: (id, data) => api.post(scoped(`/parking/${id}/blocks`), data),
  removeBlock: (id, blockId) => api.delete(scoped(`/parking/${id}/blocks/${blockId}`)),
};

// ========================================
// BOOKING API
// ========================================

export const bookingAPI = {
  create: (data) => api.post(scoped("/bookings"), data),
  getMyBookings: () => api.get(scoped("/bookings/my")),
  getOne: (id) => api.get(scoped(`/bookings/${id}`)),
  cancel: (id) => api.put(scoped(`/bookings/${id}/cancel`)),
  simulatePenaltyPayment: (id) => api.put(`/demo/bookings/${id}/pay-penalty`),
  getBookedTimesForSlot: (slotId, date) => api.get(scoped(`/bookings/slot/${slotId}?date=${date}`)),
};

// ========================================
// ADMIN API
// ========================================

export const adminAPI = {
  getStats: () => api.get(scoped("/admin/stats")),
  getUsers: () => api.get(scoped("/admin/users")),
  getBookings: () => api.get(scoped("/admin/bookings")),
  checkInBooking: (id) => api.put(scoped(`/admin/bookings/${id}/check-in`)),
  simulateOverstay: (id, minutes) => api.put(`/demo/admin/bookings/${id}/simulate-overstay`, { minutes }),
  completeBooking: (id) => api.put(scoped(`/admin/bookings/${id}/complete`)),
  cancelBooking: (id) => api.put(scoped(`/admin/bookings/${id}/cancel`)),
  markPenaltyPaid: (id) => api.put(scoped(`/admin/bookings/${id}/penalty-paid`)),
};

export default api;
