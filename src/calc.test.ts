import { describe, expect, test } from "bun:test";
import { breakEvenRent, crossover, monthlyRepayment, project, splitCash, type Inputs } from "./calc.ts";

const base: Inputs = {
  price: 600_000, deposit: 120_000, weeklyRent: 600, vacancyWeeks: 2, managementPct: 7,
  costs: [
    { name: "Council", amount: 500, frequency: "quarter" },
    { name: "Insurance", amount: 1800, frequency: "year" },
  ],
  rate: 6, repayment: "pi", termYears: 30, ioYears: 5,
  rentGrowth: 3, costGrowth: 3, taxRate: 0, propertyKind: "established", gearingRestored: false,
};

describe("loan", () => {
  test("matches the standard repayment on $480k at 6% over 30 years", () => {
    expect(monthlyRepayment(480_000, 6, 360)).toBeCloseTo(2877.84, 2);
  });
  test("handles a zero rate", () => expect(monthlyRepayment(360_000, 0, 360)).toBe(1000));
  test("is fully repaid at the end of the term, with or without interest-only", () => {
    for (const repayment of ["pi", "io"] as const) {
      const years = project({ ...base, repayment });
      expect(years.at(-1)!.loanBalance).toBeCloseTo(0, 2);
      expect(years.reduce((s, y) => s + y.principal, 0)).toBeCloseTo(480_000, 2);
    }
  });
  test("pays no principal during the interest-only period", () => {
    const years = project({ ...base, repayment: "io" });
    expect(years[4]!.principal).toBe(0);
    expect(years[4]!.interest).toBeCloseTo(28_800, 4);
    expect(years[5]!.principal).toBeGreaterThan(0);
  });
  test("a deposit covering the whole price means no loan", () => {
    const y = project({ ...base, deposit: 700_000 })[0]!;
    expect(y.interest).toBe(0);
    expect(y.principal).toBe(0);
  });
});

describe("yearly result", () => {
  test("first year adds up by hand", () => {
    const y = project({ ...base, repayment: "io" })[0]!;
    // 600*50 = 30,000 collected; less 2,100 management, 3,800 costs, 28,800 interest
    expect(y.grossRent - y.vacancy).toBeCloseTo(30_000, 6);
    expect(y.management).toBeCloseTo(2100, 6);
    expect(y.net).toBeCloseTo(-4700, 6);
    expect(y.cashFlow).toBeCloseTo(-4700, 6);
  });
  test("rent and costs grow from year two", () => {
    const [a, b] = project(base);
    expect(b!.grossRent).toBeCloseTo(a!.grossRent * 1.03, 6);
    expect(b!.costs[0]).toBeCloseTo(2060, 6);
  });
  test("break-even rent produces a zero result", () => {
    for (const m of ["net", "cashFlow"] as const) {
      const weeklyRent = breakEvenRent(base, m)!;
      expect(project({ ...base, weeklyRent })[0]![m]).toBeCloseTo(0, 6);
    }
    expect(breakEvenRent({ ...base, vacancyWeeks: 52 }, "net")).toBeNull();
  });
});

describe("tax", () => {
  const io = { ...base, repayment: "io", taxRate: 39 } as const;
  test("new builds deduct the loss from other income", () => {
    expect(project({ ...io, propertyKind: "new" })[0]!.tax).toBeCloseTo(4700 * 0.39, 6);
  });
  test("restoring negative gearing treats an established home like a new build", () => {
    const restored = project({ ...io, gearingRestored: true });
    expect(restored[0]!.tax).toBeCloseTo(4700 * 0.39, 6);
    expect(restored).toEqual(project({ ...io, propertyKind: "new" }));
  });
  test("established losses give no refund and shelter later profits", () => {
    const years = project(io);
    expect(years[0]!.tax).toBe(0);
    const firstProfit = years.find((y) => y.net > 0)!;
    expect(firstProfit.tax).toBe(0);
    const totalNet = years.reduce((s, y) => s + y.net, 0);
    expect(years.reduce((s, y) => s + y.tax, 0)).toBeCloseTo(-totalNet * 0.39, 4);
  });
});

describe("crossover", () => {
  test("finds the year it turns for good", () => {
    expect(crossover([-2, -1, 1, 2])).toEqual({ kind: "from", year: 3 });
    expect(crossover([1, 2])).toEqual({ kind: "from", year: 1 });
    expect(crossover([-1, 1, -1, 1])).toEqual({ kind: "from", year: 4 });
  });
  test("reports a temporary or missing positive spell", () => {
    expect(crossover([-1, 1, 1, -1])).toEqual({ kind: "temporary", first: 2, last: 3 });
    expect(crossover([-1, -1])).toEqual({ kind: "never" });
  });
});

test("upfront costs come out of the cash before the deposit", () => {
  expect(splitCash(155_000, 24_937, 650_000)).toEqual({ deposit: 130_063, shortfall: 0, spare: 0 });
  expect(splitCash(20_000, 24_937, 650_000)).toEqual({ deposit: 0, shortfall: 4_937, spare: 0 });
  expect(splitCash(700_000, 24_937, 650_000)).toEqual({ deposit: 650_000, shortfall: 0, spare: 25_063 });
});
