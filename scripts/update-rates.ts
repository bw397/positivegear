/** Refreshes src/rates.json. A source that keeps failing uses its most recent good figures and their date. */
import type { Bank } from "../src/offers.ts";
import { BANKS, fetchOffers } from "./banks.ts";
import { buildRates } from "./rba.ts";
import { checkComplete, latestGood, retry, type RatesFile } from "./refresh.ts";

// Each deploy publishes its rates, so the live site holds the newest good copy.
const PUBLISHED = "https://bw397.github.io/positivegear/rates.json";
const file = Bun.file(new URL("../src/rates.json", import.meta.url));
const headers = { "User-Agent": "rates-updater/1.0" }; // the RBA's CDN refuses Bun's default

const get = async (url: string) => {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res;
};

function warn(source: string, error: unknown) {
  const text = `${source} rates not updated: ${error instanceof Error ? error.message : error}`;
  console.log(process.env.GITHUB_ACTIONS ? `::warning::${text}` : text);
}

const copies: RatesFile[] = [];
for (const read of [async () => (await get(PUBLISHED)).json(), () => file.json()]) {
  const copy = await read().catch(() => null) as RatesFile | null;
  if (Array.isArray(copy?.banks)) copies.push(copy);
}

const table = async (name: string) => (await get(`https://www.rba.gov.au/statistics/tables/csv/${name}-data.csv`)).text();

const [rba, ...banks] = await Promise.all([
  retry(async () => buildRates(...await Promise.all([table("f6"), table("f1")])))
    .catch((e) => (warn("RBA", e), copies.find((c) => c.rba)?.rba)),
  ...BANKS.map(async ({ id, name, api }): Promise<Bank | undefined> => {
    const last = latestGood(id, copies);
    try {
      const offers = await retry(async () => {
        const found = await fetchOffers(api);
        checkComplete(found, last);
        return found;
      });
      return { id, name, checked: new Date().toISOString(), offers };
    } catch (e) {
      warn(name, e);
      return last;
    }
  }),
]);

if (!rba) throw new Error("No RBA rates, and none saved from before");
await Bun.write(file, JSON.stringify({ banks: banks.filter((b) => b !== undefined), rba }, null, 1) + "\n");
for (const b of banks) if (b) console.log(b.name, b.checked, `${b.offers.length} rates`);
console.log("RBA", rba.month, `cash rate ${rba.cashRate}%`);
