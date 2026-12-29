import type { Repayment } from "./calc.ts";

export interface Offer {
  product: string;
  repayment: Repayment;
  /** null for a variable rate. */
  fixedYears: number | null;
  rate: number;
  comparison: number | null;
  /** Loan-to-value band in percent. null when the bank doesn't state one. */
  lvr: { min: number; max: number | null } | null;
}

export interface Bank { id: string; name: string; checked: string; offers: Offer[] }

/** A bank's lowest advertised rate for this loan type and loan-to-value ratio. */
export function bestOffer(bank: Bank, repayment: Repayment, fixedYears: number | null, lvr: number): Offer | null {
  const type = bank.offers.filter((o) => o.repayment === repayment && o.fixedYears === fixedYears);
  const banded = type.filter((o) => o.lvr);
  // Banks write adjoining bands as 60 to 60.01 or 60.1, so allow a small gap at the bottom.
  const fits = banded.filter((o) => lvr >= o.lvr!.min - 0.11 && (o.lvr!.max === null || lvr <= o.lvr!.max));
  const pool = banded.length ? fits : type;
  return pool.reduce<Offer | null>((best, o) => (!best || o.rate < best.rate ? o : best), null);
}

export interface Choice {
  id: string;
  group: string;
  label: string;
  rate: number;
  repayment: Repayment;
  note: string;
}

const TYPES: { key: string; title: string; repayment: Repayment; fixedYears: number | null }[] = [
  { key: "pi", title: "Variable, principal and interest", repayment: "pi", fixedYears: null },
  { key: "io", title: "Variable, interest only", repayment: "io", fixedYears: null },
  { key: "fixed2", title: "Fixed 2 years, principal and interest", repayment: "pi", fixedYears: 2 },
  { key: "fixed3", title: "Fixed 3 years, principal and interest", repayment: "pi", fixedYears: 3 },
  { key: "fixed5", title: "Fixed 5 years, principal and interest", repayment: "pi", fixedYears: 5 },
];

export const DEFAULT_CHOICE = "big4:pi";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Sydney" });

/** Every rate on offer at this loan-to-value ratio, in display order. */
export function choices(banks: Bank[], lvr: number): Choice[] {
  return TYPES.flatMap(({ key, title, repayment, fixedYears }) => {
    const found = banks.flatMap((bank) => {
      const offer = bestOffer(bank, repayment, fixedYears, lvr);
      return offer ? [{ bank, offer }] : [];
    });
    const each = found.map(({ bank, offer }): Choice => ({
      id: `${bank.id}:${key}`, group: title, label: bank.name, rate: offer.rate, repayment,
      note: `${bank.name} ${offer.product}` +
        (offer.comparison === null ? "" : `, comparison rate ${offer.comparison.toFixed(2)}%`) +
        `. ${bank.name}'s lowest advertised investor rate for this deposit on ${day(bank.checked)}. Conditions and fees may apply.`,
    }));
    if (found.length < 2) return each;
    const average = Number((found.reduce((sum, f) => sum + f.offer.rate, 0) / found.length).toFixed(2));
    const oldest = found.map((f) => f.bank.checked).sort()[0]!;
    return [{
      id: `big4:${key}`, group: title, label: `Average of ${found.length === 4 ? "the big four" : `${found.length} big banks`}`, rate: average, repayment,
      note: `Average of the lowest advertised investor rates at ${found.map((f) => f.bank.name).join(", ")} for this deposit, checked ${day(oldest)}.`,
    }, ...each];
  });
}
