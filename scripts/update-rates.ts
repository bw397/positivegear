import { buildRates } from "./rba.ts";

const get = async (table: string) => {
  const res = await fetch(`https://www.rba.gov.au/statistics/tables/csv/${table}-data.csv`, {
    // The RBA's CDN refuses Bun's default user agent.
    headers: { "User-Agent": "rates-updater/1.0" },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`RBA table ${table}: HTTP ${res.status}`);
  return res.text();
};

const [f6, f1] = await Promise.all([get("f6"), get("f1")]);
const rates = buildRates(f6, f1);
await Bun.write(new URL("../src/rates.json", import.meta.url), JSON.stringify(rates, null, 2) + "\n");
console.log(rates);
