import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { applyTheme, DEVICE_THEME_QUERY, getDeviceTheme, readThemePreference, resolveTheme, saveThemePreference, THEME_STORAGE_KEY } from "../src/utils/themePreference.js";

function mockBrowser(dark = false, entries = []) {
  const values = new Map(entries);
  return {
    values,
    matchMedia(query) {
      assert.equal(query, DEVICE_THEME_QUERY);
      return { matches: dark };
    },
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key),
    },
  };
}

function mockDocument() {
  const classes = new Set();
  return {
    classes,
    body: { classList: { toggle(name, active) { if (active) classes.add(name); else classes.delete(name); } } },
    documentElement: { style: {} },
  };
}

test("new visits use the device setting and ignore the legacy automatically saved value", () => {
  for (const prefersDark of [false, true]) {
    const browser = mockBrowser(prefersDark, [["theme", prefersDark ? "light" : "dark"]]);
    assert.equal(readThemePreference(browser), "system");
    assert.equal(resolveTheme(readThemePreference(browser), getDeviceTheme(browser)), prefersDark ? "dark" : "light");
    assert.equal(browser.values.has(THEME_STORAGE_KEY), false);
  }
});

test("an explicit override persists, and selecting System clears it", () => {
  const browser = mockBrowser(true);
  assert.equal(saveThemePreference(browser, "light"), "light");
  assert.equal(readThemePreference(browser), "light");
  assert.equal(resolveTheme(readThemePreference(browser), getDeviceTheme(browser)), "light");
  assert.equal(saveThemePreference(browser, "system"), "system");
  assert.equal(browser.values.has(THEME_STORAGE_KEY), false);
  assert.equal(resolveTheme(readThemePreference(browser), getDeviceTheme(browser)), "dark");
});

test("device changes apply in System mode, not in manual mode", () => {
  assert.equal(resolveTheme("system", "light"), "light");
  assert.equal(resolveTheme("system", "dark"), "dark");
  assert.equal(resolveTheme("dark", "light"), "dark");
  assert.equal(resolveTheme("light", "dark"), "light");
});

test("unavailable storage is harmless", () => {
  const browser = { get localStorage() { throw new Error("blocked"); } };
  assert.equal(readThemePreference(browser), "system");
  assert.equal(saveThemePreference(browser, "dark"), "dark");
  assert.equal(getDeviceTheme(browser), "light");
});

test("theme updates the existing body class and native control color scheme", () => {
  const doc = mockDocument();
  applyTheme("dark", doc);
  assert.equal(doc.classes.has("dark-theme"), true);
  assert.equal(doc.documentElement.style.colorScheme, "dark");
  applyTheme("light", doc);
  assert.equal(doc.classes.has("dark-theme"), false);
  assert.equal(doc.documentElement.style.colorScheme, "light");
});

test("the pre-render theme agrees with the React theme for all preferences", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const script = html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  for (const stored of [null, "light", "dark", "unexpected"]) {
    for (const prefersDark of [false, true]) {
      const browser = mockBrowser(prefersDark, stored === null ? [] : [[THEME_STORAGE_KEY, stored]]);
      const document = mockDocument();
      runInNewContext(script, { window: browser, localStorage: browser.localStorage, document });
      const expected = resolveTheme(readThemePreference(browser), getDeviceTheme(browser));
      assert.equal(document.documentElement.style.colorScheme, expected);
      assert.equal(document.classes.has("dark-theme"), expected === "dark");
    }
  }
});
