import { expect, test } from "bun:test";
import { STATES, stampDuty, type StateCode } from "./duty.ts";

test("matches published worked examples", () => {
  expect(stampDuty("nsw", 950_000)).toBe(36_937);
  expect(stampDuty("nsw", 1_000_000)).toBe(39_187);
  expect(stampDuty("vic", 500_000)).toBe(25_070);
  expect(stampDuty("vic", 1_000_000)).toBe(55_000);
  expect(stampDuty("qld", 850_000)).toBe(31_275); // Queensland Revenue Office
  expect(stampDuty("act", 580_000)).toBe(14_856); // ACT 2026-27 instrument
  expect(stampDuty("nt", 60_000)).toBe(1_137); // Territory Revenue Office
});

test("bands join up: duty never falls or jumps as the price rises", () => {
  for (const state of Object.keys(STATES) as StateCode[]) {
    let last = stampDuty(state, 1_000);
    for (let price = 2_000; price <= 2_900_000; price += 1_000) {
      const duty = stampDuty(state, price);
      expect(duty).toBeGreaterThanOrEqual(last - 15); // ACT's top flat rate starts $13 lower
      expect(duty - last).toBeLessThan(250); // at most 7% of $1,000, plus Victoria's step at $960,000
      last = duty;
    }
  }
});

test("no price means no duty", () => expect(stampDuty("nsw", 0)).toBe(0));
