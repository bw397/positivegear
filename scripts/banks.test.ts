import { expect, test } from "bun:test";
import { bestOffer, choices, type Bank } from "../src/offers.ts";
import { investorOffers } from "./banks.ts";

const band = (min: string, max: string | null) => [{ unitOfMeasure: "PERCENT", minimumValue: min, maximumValue: max }];
const loan = (rate: string, extra = {}) => ({ rate, lendingRateType: "VARIABLE", repaymentType: "PRINCIPAL_AND_INTEREST", loanPurpose: "INVESTMENT", ...extra });
const offers = investorOffers([
  { name: "Sustainable Upgrades Investment Loan", lendingRates: [loan("0.0499")] },
  { name: "Simple: cheap (Investment)", lendingRates: [
    loan("0.0719", { tiers: band("0.7001", "0.80"), comparisonRate: "0.0733" }),
    loan("0.0679", { tiers: band("0.7001", "0.80"), comparisonRate: "0.0681" }),
    loan("0.0709", { tiers: band("0", "0.70") }),
    loan("0.0600"),
    loan("0.0010", { lendingRateType: "DISCOUNT" }),
    loan("0.0500", { loanPurpose: "OWNER_OCCUPIED" }),
    loan("0.0550", { tiers: [{ unitOfMeasure: "DOLLAR", minimumValue: "0", maximumValue: "49999" }] }),
    loan("0.0654", { lendingRateType: "FIXED", additionalValue: "P36M" }),
    loan("0.0600", { lendingRateType: "FIXED", additionalValue: "P3Y", additionalInfo: "Interest in Advance" }),
  ] },
]);
const bank = (id: string, extra = 0): Bank => ({ id, name: id, checked: "2026-12-29T00:00:00Z", offers: offers.map((o) => ({ ...o, rate: o.rate + extra })) });

test("ignores special purpose loans, discounts, owner-occupier, tiny-loan and interest-in-advance rates", () => {
  expect(offers.map((o) => o.rate).sort()).toEqual([6, 6.54, 6.79, 7.09]);
  expect(offers.find((o) => o.fixedYears === 3)?.rate).toBe(6.54);
});

test("picks the band that matches the deposit", () => {
  expect(bestOffer(bank("a"), "pi", null, 80)).toMatchObject({ rate: 6.79, comparison: 6.81, product: "Simple" });
  expect(bestOffer(bank("a"), "pi", null, 65)?.rate).toBe(7.09);
  expect(bestOffer(bank("a"), "pi", null, 70.005)?.rate).toBe(6.79);
  expect(bestOffer(bank("a"), "pi", null, 97)).toBeNull();
});

test("averages the banks and skips types nobody offers", () => {
  const list = choices([bank("a"), bank("b", 0.2)], 80);
  expect(list.find((c) => c.id === "big4:pi")?.rate).toBe(6.89);
  expect(list.some((c) => c.id.endsWith(":io"))).toBe(false);
});
