import { expect, test } from "bun:test";
import { registrationFees } from "./registration.ts";

test("matches published transfer fees, plus one mortgage", () => {
  expect(registrationFees("sa", 650_000)).toBe(6_653 + 204);
  expect(registrationFees("sa", 1_000_000)).toBe(10_328 + 204);
  expect(registrationFees("qld", 800_000)).toBe(Math.round(3_134.76 + 248.04));
  expect(registrationFees("wa", 650_000)).toBe(Math.round(355.1 + 225.1));
  expect(registrationFees("wa", 2_000_000)).toBe(Math.round(615.1 + 225.1));
  expect(registrationFees("vic", 650_000)).toBe(Math.round(1_625.3 + 129.2));
  expect(registrationFees("vic", 5_000_000)).toBe(Math.round(3_614 + 129.2));
  expect(registrationFees("nsw", 650_000)).toBe(365);
});

test("part steps round up", () => {
  expect(registrationFees("qld", 180_001) - registrationFees("qld", 180_000)).toBe(47);
  expect(registrationFees("sa", 0)).toBe(0);
});
