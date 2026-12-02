import type { ReactNode } from "react";

/** Inline status message. Errors are announced immediately; other tones politely. */
export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "done" | "warning"; children: ReactNode }) {
  return <p className={`msg ${tone}`} role={tone === "error" ? "alert" : "status"}>{children}</p>;
}
