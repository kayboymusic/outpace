import { callCardsEnabled } from "../../config/feature-flags";
import type { CallRecord } from "../../domain/contracts";

/** Call cards (SYS-16, P2). Not built yet; the flag keeps any entry point hidden until it is. */
export const sharingAvailable = () => callCardsEnabled;
export type { CallRecord };
