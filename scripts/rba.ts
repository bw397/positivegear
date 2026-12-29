/** Turns the RBA's published CSV tables into the rates the app shows. */

export interface Rates {
  /** Month the lending rates cover, e.g. "October 2026". */
  month: string;
  cashRate: number;
  /** Percentage points the cash rate has moved since the end of that month. */
  cashRateChange: number;
  presets: { id: string; label: string; rate: number; repayment: "pi" | "io" }[];
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** RBA tables use both 31/10/2026 and 24-Dec-2026. */
function parseDate(s: string): number {
  const [d, m, y] = s.split(/[/-]/);
  const month = /^\d+$/.test(m ?? "") ? Number(m) - 1 : MONTHS.findIndex((n) => n.startsWith(m ?? "?"));
  return month < 0 ? NaN : Date.UTC(Number(y), month, Number(d));
}

function splitRow(line: string): string[] {
  return [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1]?.replaceAll('""', '"') ?? m[2] ?? "").trim());
}

/** All dated, non-empty values of one series, oldest first. */
export function series(csv: string, id: string): { date: number; value: number }[] {
  const rows = csv.replace(/^\uFEFF/, "").split(/\r?\n/).map(splitRow);
  const col = rows.find((r) => r[0] === "Series ID")?.indexOf(id) ?? -1;
  if (col < 1) throw new Error(`Series ${id} not found`);
  return rows
    .filter((r) => /^\d/.test(r[0] ?? "") && r[col])
    .map((r) => ({ date: parseDate(r[0]!), value: Number(r[col]) }))
    .filter((p) => Number.isFinite(p.date) && Number.isFinite(p.value));
}

export function buildRates(f6: string, f1: string): Rates {
  const latest = (id: string) => {
    const p = series(f6, id).at(-1);
    if (!p || p.value <= 0 || p.value > 25) throw new Error(`No usable value for ${id}`);
    return p;
  };
  // New investor loans funded in the month, all institutions.
  const pi = latest("FLRHIFP");
  const cash = series(f1, "FIRMMCRTD");
  const now = cash.at(-1);
  const then = cash.findLast((p) => p.date <= pi.date);
  if (!now || !then) throw new Error("Cash rate history does not cover the lending rate month");
  const month = new Date(pi.date);
  return {
    month: `${MONTHS[month.getUTCMonth()]} ${month.getUTCFullYear()}`,
    cashRate: now.value,
    cashRateChange: Number((now.value - then.value).toFixed(2)),
    presets: [
      { id: "pi", label: "average, principal + interest", rate: pi.value, repayment: "pi" },
      { id: "io", label: "average, interest only", rate: latest("FLRHIFI").value, repayment: "io" },
      { id: "variable", label: "average variable", rate: latest("FLRHIFVA").value, repayment: "pi" },
      { id: "fixed-short", label: "average fixed, up to 3 years", rate: latest("FLRHIFFA").value, repayment: "pi" },
      { id: "fixed-long", label: "average fixed, over 3 years", rate: latest("FLRHIFFB").value, repayment: "pi" },
    ],
  };
}
