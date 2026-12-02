import { useAppStore, type Theme } from "../../stores/appStore";

export function ThemeControl() {
  const { theme, setTheme } = useAppStore();
  return (
    <label className="theme">
      <span className="visually-hidden">Theme</span>
      <select value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
        <option value="system">System theme</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
