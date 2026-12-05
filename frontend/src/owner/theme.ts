/*
  Light or dark, for the owner screens only. A preference the owner makes
  once and the app remembers, not something re-derived from the OS every
  load — so it starts from the system's own preference the first time, then
  from localStorage after that.
*/

import { useEffect, useState } from "react";

export type OwnerTheme = "light" | "dark";

const STORAGE_KEY = "church-ops.owner.theme";

const systemPrefersDark = (): boolean =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-color-scheme: dark)").matches === true;

const readStoredTheme = (): OwnerTheme | null => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === "light" || raw === "dark" ? raw : null;
  } catch {
    return null;
  }
};

const initialTheme = (): OwnerTheme => readStoredTheme() ?? (systemPrefersDark() ? "dark" : "light");

const applyTheme = (theme: OwnerTheme): void => {
  document.documentElement.dataset.ownerTheme = theme;
};

export const useOwnerTheme = (): [OwnerTheme, () => void] => {
  const [theme, setTheme] = useState<OwnerTheme>(initialTheme);

  useEffect(() => {
    applyTheme(theme);
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Storage can be unavailable; the toggle still works for the session.
    }
  }, [theme]);

  const toggle = () => setTheme((current) => (current === "dark" ? "light" : "dark"));

  return [theme, toggle];
};
