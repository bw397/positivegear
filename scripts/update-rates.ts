/** Refreshes src/rates.json. A source that fails keeps its previous figures and date. */
import type { Bank } from "../src/offers.ts";
import { BANKS, fetchOffers } from "./banks.ts";
import { buildRates, type Rates } from "./rba.ts";

const file = Bun.file(new URL("../src/rates.json", import.meta.url));
const previous: { banks: Bank[]; rba?: Rates } = await file.json().catch(() => ({ banks: [] }));

function warn(source: string, error: unknown) {
  const text = `${source} rates not updated: ${error instanceof Error ? error.message : error}`;
  console.log(process.env.GITHUB_ACTIONS ? `::warning::${text}` : text);
}

async function table(name: string) {
  const res = await fetch(`https://www.rba.gov.au/statistics/tables/csv/${name}-data.csv`, {
    headers: { "User-Agent": "rates-updater/1.0" }, // the RBA's CDN refuses Bun's default
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

const [rba, ...banks] = await Promise.all([
  Promise.all([table("f6"), table("f1")]).then(([f6, f1]) => buildRates(f6, f1)).catch((e) => (warn("RBA", e), previous.rba)),
  ...BANKS.map(async ({ id, name, api }): Promise<Bank | undefined> => {
    try {
      return { id, name, checked: new Date().toISOString(), offers: await fetchOffers(api) };
    } catch (e) {
      warn(name, e);
      return previous.banks?.find((b) => b.id === id);
    }
  }),
]);

if (!rba) throw new Error("No RBA rates, and none saved from before");
await Bun.write(file, JSON.stringify({ banks: banks.filter((b) => b !== undefined), rba }, null, 1) + "\n");
for (const b of banks) if (b) console.log(b.name, b.checked, `${b.offers.length} rates`);
console.log("RBA", rba.month, `cash rate ${rba.cashRate}%`);
