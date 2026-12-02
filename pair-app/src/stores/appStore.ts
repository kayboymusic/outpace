import { create } from "zustand";
import { browserStore, readJson, writeJson } from "../infrastructure/storage/local-storage";
import { keys } from "../systems/persistence/repository";

export type Theme = "system" | "light" | "dark";
const store = browserStore();
const saved = (() => { try { return (store && (readJson(store, keys.preferences) as { theme?: Theme } | undefined)?.theme) || "system"; } catch { return "system"; } })();

function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}
applyTheme(saved);

export const useAppStore = create<{ theme: Theme; setTheme: (t: Theme) => void }>((set) => ({
  theme: saved,
  setTheme: (theme) => { applyTheme(theme); if (store) writeJson(store, keys.preferences, { theme }); set({ theme }); },
}));
