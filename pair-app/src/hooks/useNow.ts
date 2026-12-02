import { useEffect, useState } from "react";

/** A clock that re-renders every `ms`, for freshness checks. */
export function useNow(ms = 2_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
