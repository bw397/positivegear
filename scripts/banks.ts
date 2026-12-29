/** Reads investor home loan rates from the banks' public Consumer Data Right product APIs. */
import type { Offer } from "../src/offers.ts";

export const BANKS = [
  { id: "cba", name: "CommBank", api: "https://api.commbank.com.au/public/cds-au/v1" },
  { id: "wbc", name: "Westpac", api: "https://digital-api.westpac.com.au/cds-au/v1" },
  { id: "nab", name: "NAB", api: "https://openbank.api.nab.com.au/cds-au/v1" },
  { id: "anz", name: "ANZ", api: "https://api.anz/cds-au/v1" },
] as const;

interface Tier { unitOfMeasure?: string; minimumValue?: string | number | null; maximumValue?: string | number | null }
interface LendingRate {
  rate: string; comparisonRate?: string; lendingRateType: string; repaymentType?: string;
  loanPurpose?: string; additionalValue?: string; additionalInfo?: string; tiers?: Tier[];
}
export interface Product { name: string; productCategory?: string; lendingRates?: LendingRate[] }

// Loans an ordinary investor buying a property can't choose.
const SPECIAL = /sustainable|green|bridging|defence|veteran|construction|staff/i;
const TYPICAL_LOAN = 250_000;

const percent = (s: string) => Number((Number(s) * 100).toFixed(2));

/** "P3Y" and "P36M" both mean three years. */
function fixedYears(duration = ""): number | null {
  const m = /^P(\d+)([YM])$/.exec(duration);
  return m ? Number(m[1]) / (m[2] === "M" ? 12 : 1) : null;
}

export function investorOffers(products: Product[]): Offer[] {
  const offers = new Map<string, Offer>();
  for (const product of products) {
    if (SPECIAL.test(product.name)) continue;
    for (const r of product.lendingRates ?? []) {
      const years = r.lendingRateType === "FIXED" ? fixedYears(r.additionalValue) : null;
      if (r.loanPurpose !== "INVESTMENT") continue;
      if (r.lendingRateType !== "VARIABLE" && years === null) continue;
      if (r.repaymentType !== "PRINCIPAL_AND_INTEREST" && r.repaymentType !== "INTEREST_ONLY") continue;
      if (/in advance/i.test(r.additionalInfo ?? "")) continue; // needs a year's interest up front

      const size = r.tiers?.find((t) => t.unitOfMeasure === "DOLLAR");
      if (size && (Number(size.minimumValue ?? 0) > TYPICAL_LOAN || Number(size.maximumValue ?? Infinity) < TYPICAL_LOAN)) continue;
      const lvr = r.tiers?.find((t) => t.unitOfMeasure === "PERCENT");
      const rate = percent(r.rate);
      if (!(rate > 0 && rate < 25)) continue;

      const offer: Offer = {
        product: product.name.split(":")[0]!.replace(/\s*\((Investment|Investor)\)/i, "").trim(),
        repayment: r.repaymentType === "INTEREST_ONLY" ? "io" : "pi",
        fixedYears: years,
        rate,
        comparison: r.comparisonRate ? percent(r.comparisonRate) : null,
        lvr: lvr ? { min: percent(String(lvr.minimumValue ?? 0)), max: lvr.maximumValue == null ? null : percent(String(lvr.maximumValue)) } : null,
      };
      const key = JSON.stringify([offer.repayment, years, offer.lvr]);
      const best = offers.get(key);
      if (!best || rate < best.rate) offers.set(key, offer);
    }
  }
  return [...offers.values()];
}

async function getJson(url: string, version: string) {
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "rates-updater/1.0", "x-v": version, "x-min-v": "4" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return (await res.json() as { data: any }).data;
}

export async function fetchOffers(api: string): Promise<Offer[]> {
  const { products } = await getJson(`${api}/banking/products?product-category=RESIDENTIAL_MORTGAGES&page-size=100`, "5");
  const loans = (products as (Product & { productId: string })[])
    .filter((p) => p.productCategory === "RESIDENTIAL_MORTGAGES" && !SPECIAL.test(p.name));
  const details: Product[] = [];
  for (let i = 0; i < loans.length; i += 4) // a few at a time, to be polite
    details.push(...await Promise.all(loans.slice(i, i + 4).map((p) => getJson(`${api}/banking/products/${encodeURIComponent(p.productId)}`, "7"))));
  const offers = investorOffers(details);
  if (!offers.some((o) => o.fixedYears === null && o.repayment === "pi")) throw new Error("no variable investor rates found");
  return offers;
}
