import { afterEach, expect, it } from "vitest";
import { hostCurveFor, setHostCurves } from "../../dist/index.mjs";

afterEach(() => setHostCurves(new Map()));

it("reads current host curves from the built package entry point", () => {
  const curve = { notes: [[42, "note"]] };
  setHostCurves(new Map([["row", curve]]));
  expect(hostCurveFor("row")).toBe(curve);
  expect(hostCurveFor("missing")).toBeUndefined();
  setHostCurves(new Map());
  expect(hostCurveFor("row")).toBeUndefined();
});
