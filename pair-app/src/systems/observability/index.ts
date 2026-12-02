/**
 * Product and execution events (SYS-15). For now they go to the browser console in development only.
 * A privacy filter drops anything that could identify a wallet before an event leaves this function.
 */
const PRIVATE_KEYS = /wallet|address|account|signature|authority|pubkey|key/i;

export function track(eventName: string, properties: Record<string, string | number | boolean> = {}) {
  const safe = Object.fromEntries(Object.entries(properties).filter(([k]) => !PRIVATE_KEYS.test(k)));
  if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) console.debug("[outpace:event]", eventName, safe);
  return safe;
}
