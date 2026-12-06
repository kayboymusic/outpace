import { useAppStore, type Theme } from "../../stores/appStore";

export function ThemeControl() {
  const { theme, setTheme } = useAppStore();
  return (
    <label className="theme">
      <span className="visually-hidden">Theme</span>
      <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" /><path d="M8 1.75a6.25 6.25 0 0 1 0 12.5z" /></svg>
      <select value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
        <option value="system">Auto</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
