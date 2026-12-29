/**
 * Stamp duty (transfer duty) on an established or new home bought as an investment by an
 * Australian buyer. No first home, owner-occupier or off-the-plan concessions, and no
 * foreign buyer surcharge. Rates for contracts signed in 2026-27; most states index or
 * review them each 1 July, so check this file yearly.
 */
export const DUTY_YEAR = "2026-27";

/** [value above which the band applies, duty at that point, percent on the excess] */
type Band = [from: number, base: number, pct: number];

const banded = (bands: Band[]) => (price: number) => {
  const value = Math.ceil(price / 100) * 100; // charged per $100 or part of $100
  const [from, base, pct] = bands.findLast((b) => value > b[0]) ?? [0, 0, 0];
  return base + ((value - from) * pct) / 100;
};

const nsw = banded([
  [0, 0, 1.25], [18_000, 225, 1.5], [38_000, 525, 1.75], [103_000, 1_662, 3.5],
  [387_000, 11_602, 4.5], [1_290_000, 52_237, 5.5], [3_870_000, 194_137, 7],
]);
const act = banded([
  [0, 0, 1.2], [200_000, 2_400, 2.2], [300_000, 4_600, 3.4], [500_000, 11_400, 4.32],
  [750_000, 22_200, 5.9], [1_000_000, 36_950, 6.4],
]);
const tas = banded([
  [0, 50, 0], [3_000, 50, 1.75], [25_000, 435, 2.25], [75_000, 1_560, 3.5],
  [200_000, 5_935, 4], [375_000, 12_935, 4.25], [725_000, 27_810, 4.5],
]);

export const STATES = {
  nsw: { name: "New South Wales", duty: (p: number) => Math.max(20, nsw(p)) },
  vic: {
    name: "Victoria",
    duty: (p: number) =>
      p <= 25_000 ? p * 0.014
      : p <= 130_000 ? 350 + (p - 25_000) * 0.024
      : p <= 960_000 ? 2_870 + (p - 130_000) * 0.06
      : p <= 2_000_000 ? p * 0.055
      : 110_000 + (p - 2_000_000) * 0.065,
  },
  qld: { name: "Queensland", duty: banded([[5_000, 0, 1.5], [75_000, 1_050, 3.5], [540_000, 17_325, 4.5], [1_000_000, 38_025, 5.75]]) },
  wa: { name: "Western Australia", duty: banded([[0, 0, 1.9], [120_000, 2_280, 2.85], [150_000, 3_135, 3.8], [360_000, 11_115, 4.75], [725_000, 28_453, 5.15]]) },
  sa: {
    name: "South Australia",
    duty: banded([
      [0, 0, 1], [12_000, 120, 2], [30_000, 480, 3], [50_000, 1_080, 3.5], [100_000, 2_830, 4],
      [200_000, 6_830, 4.25], [250_000, 8_955, 4.75], [300_000, 11_330, 5], [500_000, 21_330, 5.5],
    ]),
  },
  tas: { name: "Tasmania", duty: tas },
  act: { name: "Australian Capital Territory", duty: (p: number) => (p > 1_455_000 ? p * 0.0454 : act(p)) },
  nt: {
    name: "Northern Territory",
    duty: (p: number) => {
      const v = p / 1000;
      return p <= 525_000 ? 0.06571441 * v * v + 15 * v
        : p < 3_000_000 ? p * 0.0495
        : p < 5_000_000 ? p * 0.0575
        : p * 0.0595;
    },
  },
} satisfies Record<string, { name: string; duty: (price: number) => number }>;

export type StateCode = keyof typeof STATES;

export const stampDuty = (state: StateCode, price: number) => (price > 0 ? Math.round(STATES[state].duty(price)) : 0);
