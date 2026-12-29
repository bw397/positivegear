/**
 * Government fees to register the transfer and one mortgage, for electronic lodgement in
 * 2026-27. Every registry reviews these each 1 July, so check this file yearly along with duty.ts.
 */
import type { StateCode } from "./duty.ts";

/** Number of whole or part steps by which the price exceeds a threshold. */
const steps = (price: number, above: number, size: number) => Math.max(0, Math.ceil((price - above) / size));

const FEES: Record<StateCode, { transfer: (price: number) => number; mortgage: number }> = {
  nsw: { transfer: () => 182.73, mortgage: 182.73 },
  vic: { transfer: (p) => Math.min(3614, 104.3 + 2.34 * Math.floor(p / 1000)), mortgage: 129.2 },
  qld: { transfer: (p) => 248.04 + 46.56 * steps(p, 180_000, 10_000), mortgage: 248.04 },
  wa: {
    transfer: (p) => (p <= 85_000 ? 225.1 : p <= 120_000 ? 235.1 : 255.1 + 20 * steps(p, 200_000, 100_000)),
    mortgage: 225.1,
  },
  sa: {
    transfer: (p) => (p <= 5_000 ? 204 : p <= 20_000 ? 228 : p <= 40_000 ? 251 : 353 + 105 * steps(p, 50_000, 10_000)),
    mortgage: 204,
  },
  tas: { transfer: () => 256.76, mortgage: 167.58 },
  act: { transfer: () => 496, mortgage: 184 },
  nt: { transfer: () => 181, mortgage: 181 },
};

export const registrationFees = (state: StateCode, price: number) =>
  price > 0 ? Math.round(FEES[state].transfer(price) + FEES[state].mortgage) : 0;
