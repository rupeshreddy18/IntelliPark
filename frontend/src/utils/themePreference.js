// Only explicit visitor selections are stored. The old "theme" key was
// written automatically by the navbar, so it cannot identify a real override.
export const THEME_STORAGE_KEY = "intellipark.theme.preference";
export const DEVICE_THEME_QUERY = "(prefers-color-scheme: dark)";

export function normalizePreference(value) {
  return value === "dark" || value === "light" ? value : "system";
}

export function readThemePreference(browser) {
  try {
    return normalizePreference(browser.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function saveThemePreference(browser, value) {
  const preference = normalizePreference(value);
  try {
    if (preference === "system") browser.localStorage.removeItem(THEME_STORAGE_KEY);
    else browser.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // The current tab can still change its theme when storage is blocked.
  }
  return preference;
}

export function getDeviceTheme(browser) {
  return browser.matchMedia?.(DEVICE_THEME_QUERY).matches ? "dark" : "light";
}

export function resolveTheme(preference, deviceTheme) {
  const mode = normalizePreference(preference);
  return mode === "system" ? (deviceTheme === "dark" ? "dark" : "light") : mode;
}

export function applyTheme(theme, doc) {
  doc.body.classList.toggle("dark-theme", theme === "dark");
  doc.documentElement.style.colorScheme = theme;
}
