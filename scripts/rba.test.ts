import { expect, test } from "bun:test";
import { buildRates } from "./rba.ts";

const f6 = `\uFEFFF6 - HOUSING LENDING RATES
Title,"Investment, P&I",IO,Variable,Short,Long
Series ID,FLRHIFP,FLRHIFI,FLRHIFVA,FLRHIFFA,FLRHIFFB
30/09/2026,6.4,6.5,6.4,6.6,7.5
31/10/2026,6.5,6.7,6.6,6.7,7.7
30/11/2026,,,,,
`;
const f1 = `F1
Series ID,FIRMMCRTD
30-Oct-2026,4.60
24-Dec-2026,4.85
29-Dec-2026,
`;

test("uses the latest published month and the cash rate move since", () => {
  const r = buildRates(f6, f1);
  expect(r).toMatchObject({ month: "October 2026", cashRate: 4.85, cashRateChange: 0.25 });
  expect(r.presets.map((p) => p.rate)).toEqual([6.5, 6.7, 6.6, 6.7, 7.7]);
});

test("fails rather than guessing when the table changes", () => {
  expect(() => buildRates(f6.replace("FLRHIFP", "OTHER"), f1)).toThrow("FLRHIFP");
});
