/** Run at most `max` async tasks at once; the rest wait in order. Keeps bursts under provider rate limits. */
export function createLimiter(max: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  const next = () => { active--; queue.shift()?.(); };
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((resolve) => queue.push(resolve));
    active++;
    try { return await task(); } finally { next(); }
  };
}
