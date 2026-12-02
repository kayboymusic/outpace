/**
 * Estimated dollars per day at the current yearly rates. Positive = you pay.
 * Phoenix convention (docs, funding page): a positive rate means longs pay shorts.
 * An estimate only: never shown as realized income.
 */
export const fundingPerDay = (longUsd: number, shortUsd: number, longRatePctYear: number, shortRatePctYear: number) =>
  (longUsd * longRatePctYear - shortUsd * shortRatePctYear) / 100 / 365;
