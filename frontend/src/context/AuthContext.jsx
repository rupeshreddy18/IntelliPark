import { createContext, useState, useEffect, useContext, useRef } from "react";
import { authAPI, demoAPI, isDemoMode, setDemoMode } from "../services/api";

const AuthContext = createContext(null);
export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [demo, setDemo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [demoVersion, setDemoVersion] = useState(0);
  const [demoNotice, setDemoNotice] = useState("");
  const checked = useRef(false);
  const transition = useRef(false);
  const acceptDemo = data => {
    setDemoMode(true);
    setUser(data.user);
    setDemo({ expiresAt: data.expiresAt, createdAt: data.createdAt });
    setDemoVersion(value => value + 1);
    setDemoNotice("");
    return data;
  };
  const restoreLive = async () => {
    setDemoMode(false);
    setDemo(null);
    try { const result = await authAPI.getMe(); setUser(result.data.user); }
    catch { setUser(null); }
  };
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    const restore = async () => {
      try {
        if (isDemoMode()) {
          try { acceptDemo((await demoAPI.getSession()).data); }
          catch (error) {
            // A returning visitor's expired demo starts fresh. Temporary network
            // problems do not create extra sessions or redirect demo writes.
            if (error.status === 401) {
              acceptDemo((await demoAPI.start()).data);
              setDemoNotice("Your previous demo expired. A fresh 10-day session is ready.");
            } else throw error;
          }
        } else await restoreLive();
      } catch {
        setDemoMode(false);
        setDemo(null);
        setUser(null);
        setDemoNotice("Could not resume the demo. Launch it again to retry.");
      } finally { setLoading(false); }
    };
    restore();
  }, []);

  const startDemo = async () => {
    if (transition.current) throw new Error("A session change is already in progress.");
    transition.current = true;
    try { return acceptDemo((await demoAPI.start()).data); }
    finally { transition.current = false; }
  };
  const switchDemoRole = async role => {
    if (!demo || transition.current) throw new Error("The demo session is not ready.");
    transition.current = true;
    try { return acceptDemo((await demoAPI.switchRole(role)).data); }
    finally { transition.current = false; }
  };
  const resetDemo = async () => {
    if (!demo || transition.current) throw new Error("The demo session is not ready.");
    transition.current = true;
    try { return acceptDemo((await demoAPI.reset()).data); }
    finally { transition.current = false; }
  };
  const exitDemo = async () => {
    if (transition.current) throw new Error("A session change is already in progress.");
    transition.current = true;
    setLoading(true);
    try {
      // Keep the isolated demo cookie and data so the visitor can return.
      // Do not log out a separate real account.
      await restoreLive();
      setDemoVersion(value => value + 1);
      setDemoNotice("");
    } finally { setLoading(false); transition.current = false; }
  };
  const login = async (email, password) => {
    const response = await authAPI.login({ email, password });
    setDemoMode(false); setDemo(null); setUser(response.data.user);
    return response.data;
  };
  const register = async (name, email, password) => {
    const response = await authAPI.register({ name, email, password });
    setDemoMode(false); setDemo(null); setUser(response.data.user);
    return response.data;
  };
  const logout = async () => {
    if (demo) return exitDemo();
    await authAPI.logout(); setUser(null);
  };
  const updateProfile = async data => {
    const response = await authAPI.updateMe(data);
    setUser(response.data.user); return response.data;
  };
  const value = { user, loading, login, register, logout, updateProfile, isAuthenticated: !!user,
    isAdmin: user?.role === "admin", isDemo: !!demo, demo, demoVersion, demoNotice, startDemo, switchDemoRole, resetDemo, exitDemo };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
};
export default AuthContext;
