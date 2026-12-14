import { useSyncExternalStore } from "react";

const KEY = "gestao:theme";

function initial(): boolean {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored === "dark") return true;
    if (stored === "light") return false;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  } catch {
    return false;
  }
}

let dark = initial();
const listeners = new Set<() => void>();

function apply() {
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}
apply();

function emit() {
  apply();
  listeners.forEach((listener) => listener());
}

export function setTheme(next: boolean) {
  dark = next;
  try {
    localStorage.setItem(KEY, next ? "dark" : "light");
  } catch {
    /* ignora */
  }
  emit();
}

export function toggleTheme() {
  setTheme(!dark);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme() {
  const isDark = useSyncExternalStore(subscribe, () => dark, () => dark);
  return { dark: isDark, toggle: () => setTheme(!isDark), setDark: setTheme };
}
