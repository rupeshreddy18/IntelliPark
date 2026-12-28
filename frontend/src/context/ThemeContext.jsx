import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState } from "react";
import { applyTheme, DEVICE_THEME_QUERY, getDeviceTheme, readThemePreference, resolveTheme, saveThemePreference, THEME_STORAGE_KEY } from "../utils/themePreference";

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [preference, setPreference] = useState(() => readThemePreference(window));
  const [deviceTheme, setDeviceTheme] = useState(() => getDeviceTheme(window));
  const theme = resolveTheme(preference, deviceTheme);

  useLayoutEffect(() => {
    applyTheme(theme, document);
  }, [theme]);

  useEffect(() => {
    const media = window.matchMedia?.(DEVICE_THEME_QUERY);
    const updateDevice = () => setDeviceTheme(getDeviceTheme(window));
    const updatePreference = event => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) {
        setPreference(readThemePreference(window));
      }
    };
    if (media?.addEventListener) media.addEventListener("change", updateDevice);
    else media?.addListener?.(updateDevice);
    window.addEventListener("storage", updatePreference);
    updateDevice();
    return () => {
      if (media?.removeEventListener) media.removeEventListener("change", updateDevice);
      else media?.removeListener?.(updateDevice);
      window.removeEventListener("storage", updatePreference);
    };
  }, []);

  const changePreference = useCallback(value => {
    setPreference(saveThemePreference(window, value));
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, preference, changePreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
