import { env } from "../../config/environment";
import { createLimiter } from "../../shared/limit";

/** At most 4 Phoenix REST requests in flight per tab: the home page loads many histories at once (spec §10.1). */
const limit = createLimiter(4);

export class PhoenixHttpError extends Error {
  constructor(message: string, readonly status: number | null) { super(message); this.name = "PhoenixHttpError"; }
}

/** GET from Phoenix's public API. Honors 429 + retry-after, retries a few times, and never exceeds the in-flight limit. */
export async function phoenixGet<T>(path: string, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    let r: Response | null = null;
    try { r = await limit(() => fetch(env.VITE_PHOENIX_API_URL + path, { signal: AbortSignal.timeout(15_000) })); }
    catch { if (i >= tries) throw new PhoenixHttpError("Can't reach Phoenix right now", null); }
    if (r?.ok) return r.json() as Promise<T>;
    const retryable = !r || r.status === 429 || r.status >= 500;
    if (!retryable || i >= tries) throw new PhoenixHttpError(r?.status === 429 ? "Phoenix is limiting requests right now" : "Phoenix data is unavailable", r?.status ?? null);
    const after = Number(r?.headers.get("retry-after"));
    await new Promise((res) => setTimeout(res, Math.min(10_000, after > 0 ? after * 1000 : 1200 * i)));
  }
}
