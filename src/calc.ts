/** Pure cash flow model. All money is in dollars, all rates are percentages (6.5 = 6.5%). */

export type Frequency = "week" | "month" | "quarter" | "year";
export const PER_YEAR: Record<Frequency, number> = { week: 52, month: 12, quarter: 4, year: 1 };

export type Repayment = "pi" | "io";
export type PropertyKind = "established" | "new";

export interface Cost {
  name: string;
  amount: number;
  frequency: Frequency;
}

export interface Inputs {
  price: number;
  deposit: number;
  weeklyRent: number;
  vacancyWeeks: number;
  managementPct: number;
  costs: Cost[];
  rate: number;
  repayment: Repayment;
  termYears: number;
  /** Interest-only period; ignored for principal and interest loans. */
  ioYears: number;
  rentGrowth: number;
  costGrowth: number;
  /** Marginal tax rate including Medicare levy. 0 leaves tax out. */
  taxRate: number;
  propertyKind: PropertyKind;
  /** What-if: established homes can deduct rental losses from other income again. */
  gearingRestored: boolean;
}

/** Can a rental loss reduce tax on other income in the year it happens? */
export const lossDeductible = (i: Pick<Inputs, "propertyKind" | "gearingRestored">) => i.propertyKind === "new" || i.gearingRestored;

export interface YearResult {
  year: number;
  /** Rent if let all year. */
  grossRent: number;
  vacancy: number;
  management: number;
  /** Same order as Inputs.costs. */
  costs: number[];
  interest: number;
  principal: number;
  /** Rent less running costs and interest: positive means positively geared. */
  net: number;
  /** net less principal repayments: what actually leaves or enters your pocket, before tax. */
  cashFlow: number;
  /** Tax effect: positive is a refund, negative is tax payable. */
  tax: number;
  afterTax: number;
  loanBalance: number;
}

export const loanAmount = (i: Pick<Inputs, "price" | "deposit">) => Math.max(0, i.price - i.deposit);

/** Total cash pays the upfront costs first; what is left is the deposit. */
export function splitCash(cash: number, upfrontCosts: number, price: number) {
  const left = cash - upfrontCosts;
  return {
    deposit: Math.min(price, Math.max(0, left)),
    /** Extra cash needed just to cover the upfront costs. */
    shortfall: Math.max(0, -left),
    /** Cash left after buying outright. */
    spare: Math.max(0, left - price),
  };
}

/** Level monthly repayment that clears `balance` over `months`. */
export function monthlyRepayment(balance: number, annualRate: number, months: number): number {
  if (balance <= 0 || months <= 0) return 0;
  const r = annualRate / 100 / 12;
  return r === 0 ? balance / months : (balance * r) / (1 - (1 + r) ** -months);
}

export function project(i: Inputs): YearResult[] {
  const totalMonths = Math.round(i.termYears * 12);
  const ioMonths = i.repayment === "io" ? Math.min(Math.round(i.ioYears * 12), totalMonths) : 0;
  const repayment = monthlyRepayment(loanAmount(i), i.rate, totalMonths - ioMonths);
  const monthlyRate = i.rate / 100 / 12;
  const occupied = 1 - Math.min(52, Math.max(0, i.vacancyWeeks)) / 52;

  let balance = loanAmount(i);
  let carriedLoss = 0;
  const years: YearResult[] = [];

  for (let year = 1; year <= i.termYears; year++) {
    const rentFactor = (1 + i.rentGrowth / 100) ** (year - 1);
    const costFactor = (1 + i.costGrowth / 100) ** (year - 1);

    const grossRent = i.weeklyRent * 52 * rentFactor;
    const vacancy = grossRent * (1 - occupied);
    const management = (grossRent - vacancy) * (i.managementPct / 100);
    const costs = i.costs.map((c) => c.amount * PER_YEAR[c.frequency] * costFactor);

    let interest = 0;
    let principal = 0;
    for (let m = (year - 1) * 12; m < year * 12; m++) {
      const monthInterest = balance * monthlyRate;
      const monthPrincipal = m < ioMonths ? 0 : Math.min(balance, repayment - monthInterest);
      interest += monthInterest;
      principal += monthPrincipal;
      balance -= monthPrincipal;
    }

    const net = grossRent - vacancy - management - costs.reduce((a, b) => a + b, 0) - interest;
    const cashFlow = net - principal;

    // New builds can offset a rental loss against other income. For an established property
    // (unless the restored what-if is on) the loss is quarantined: it carries forward and reduces later taxable rental profit.
    let taxable = net;
    if (!lossDeductible(i)) {
      if (net < 0) {
        carriedLoss -= net;
        taxable = 0;
      } else {
        const used = Math.min(carriedLoss, net);
        carriedLoss -= used;
        taxable = net - used;
      }
    }
    const tax = taxable === 0 ? 0 : -taxable * (i.taxRate / 100);

    years.push({
      year, grossRent, vacancy, management, costs, interest, principal,
      net, cashFlow, tax, afterTax: cashFlow + tax,
      loanBalance: Math.max(0, balance),
    });
  }
  return years;
}

export type Crossover =
  /** Positive from this year to the end of the loan. */
  | { kind: "from"; year: number }
  /** Positive for a while, then negative again (for example when interest-only ends). */
  | { kind: "temporary"; first: number; last: number }
  | { kind: "never" };

/** When does a series of yearly results turn, and stay, at or above zero? */
export function crossover(values: number[]): Crossover {
  const ok = values.map((v) => v >= -0.005);
  const lastBad = ok.lastIndexOf(false);
  if (lastBad < ok.length - 1) return { kind: "from", year: lastBad + 2 };
  const first = ok.indexOf(true);
  if (first === -1) return { kind: "never" };
  const end = ok.indexOf(false, first);
  return { kind: "temporary", first: first + 1, last: end };
}

/** Weekly rent at which year one is neither gain nor loss, before principal or after it. */
export function breakEvenRent(i: Inputs, measure: "net" | "cashFlow"): number | null {
  const at = (weeklyRent: number) => project({ ...i, weeklyRent })[0]![measure];
  const base = at(0);
  const perDollar = at(1) - base; // the model is linear in rent
  return perDollar > 0 ? Math.max(0, -base / perDollar) : null;
}
