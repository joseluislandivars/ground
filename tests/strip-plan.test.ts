import { expect, it } from "vitest";
import { stripPlan } from "@/lib/strip-plan";

it("keeps small images and limited machines on one lane", () => {
  expect(stripPlan(470, 380, 256, 16, 8).lanes).toBe(1);
  expect(stripPlan(6000, 6000, 256).lanes).toBe(1);
  expect(stripPlan(6000, 6000, 256, 2, 8).lanes).toBe(1);
  expect(stripPlan(6144, 6144, 256, 2, 4)).toEqual({ rows: 256, lanes: 1 });
  const low = stripPlan(18575, 12624, 256, 16, 4);
  expect(low.lanes).toBe(1);
  expect(low.rows * 18575).toBeLessThanOrEqual(2_000_000);
});

it("caps CPU use, respects whole tile rows and uses conservative memory defaults", () => {
  expect(stripPlan(6144, 6144, 256, 32, 8)).toEqual({ rows: 256, lanes: 4 });
  expect(stripPlan(6144, 6144, 256, 8).lanes).toBe(2);
  expect(stripPlan(6144, 6144, 256, 6, 8).lanes).toBe(3);
  expect(stripPlan(18575, 12624, 256, 16, 8)).toEqual({ rows: 256, lanes: 2 });
  expect(stripPlan(40000, 60, 1, 32, 8).lanes).toBe(1);
});
