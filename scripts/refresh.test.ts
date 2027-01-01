import { expect, test } from "bun:test";
import type { Bank, Offer } from "../src/offers.ts";
import { checkComplete, latestGood, retry } from "./refresh.ts";

const offer = (repayment: "pi" | "io", fixedYears: number | null = null): Offer => ({ product: "x", repayment, fixedYears, rate: 6, comparison: null, lvr: null });
const full = [offer("pi"), offer("io"), ...[1, 2, 3, 4].map((y) => offer("pi", y))];
const bank = (checked: string, offers = full): Bank => ({ id: "wbc", name: "Westpac", checked, offers });

test("retries, then gives up with the last error", async () => {
  let calls = 0;
  const failing = (times: number) => async () => { if (++calls <= times) throw new Error(`fail ${calls}`); return "ok"; };
  expect(await retry(failing(2), [0, 0])).toBe("ok");
  calls = 0;
  expect(retry(failing(9), [0, 0])).rejects.toThrow("fail 3");
});

test("falls back to the newest copy, wherever it is", () => {
  const old = { banks: [bank("2026-12-29T01:00:00Z")] };
  const fresh = { banks: [bank("2027-01-01T21:00:00Z")] };
  expect(latestGood("wbc", [fresh, old])!.checked).toBe("2027-01-01T21:00:00Z");
  expect(latestGood("wbc", [old, fresh])!.checked).toBe("2027-01-01T21:00:00Z");
  expect(latestGood("cba", [old])).toBeUndefined();
});

test("rejects partial lists, but accepts a smaller one after a week", () => {
  const last = bank("2027-01-01T00:00:00Z");
  const at = (day: number) => Date.UTC(2027, 0, day);
  expect(() => checkComplete([], last, at(2))).toThrow("no variable");
  expect(() => checkComplete([offer("pi")], undefined)).toThrow("(io)");
  expect(() => checkComplete([offer("pi"), offer("io")], last, at(2))).toThrow("only 2 rates");
  expect(() => checkComplete([offer("pi"), offer("io")], last, at(9))).not.toThrow();
  expect(() => checkComplete(full, last, at(2))).not.toThrow();
});
