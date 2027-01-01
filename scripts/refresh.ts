/** Retry and fallback rules for refreshing rates, kept apart from the network code so they can be tested. */
import type { Bank, Offer } from "../src/offers.ts";
import type { Rates } from "./rba.ts";

export interface RatesFile { banks: Bank[]; rba?: Rates }

const DAY = 86_400_000;

/** Try again after each wait; the last error is thrown if every attempt fails. */
export async function retry<T>(work: () => Promise<T>, waits = [5_000, 15_000]): Promise<T> {
  for (const wait of waits) {
    try {
      return await work();
    } catch {
      await Bun.sleep(wait);
    }
  }
  return work();
}

/** The most recently checked copy of a bank's rates. */
export function latestGood(id: string, copies: RatesFile[]): Bank | undefined {
  return copies
    .flatMap((c) => c.banks.filter((b) => b.id === id))
    .reduce<Bank | undefined>((best, b) => (!best || b.checked > best.checked ? b : best), undefined);
}

/**
 * Banks sometimes answer with part of their list. Reject one without the basic loans, or one less
 * than half the size of the last good copy. After a week a smaller list is taken as a real change.
 */
export function checkComplete(offers: Offer[], last: Bank | undefined, now = Date.now()) {
  for (const repayment of ["pi", "io"] as const)
    if (!offers.some((o) => o.fixedYears === null && o.repayment === repayment)) throw new Error(`no variable investor rates (${repayment}) found`);
  if (last && now - Date.parse(last.checked) < 7 * DAY && offers.length < last.offers.length / 2)
    throw new Error(`only ${offers.length} rates returned, down from ${last.offers.length}`);
}
