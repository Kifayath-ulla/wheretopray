import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_ADDRESS, quickAddAddress } from "./quickAddAddress";

const gpsAddress = { address: "Vittal Mallya Road", area: "Sampangirama Nagar", city: "Bengaluru", state: "Karnataka" };

test("a moved Quick Add pin clears all GPS-derived address fields", () => {
  assert.deepEqual(quickAddAddress(gpsAddress, {}, true), EMPTY_ADDRESS);
});

test("a manually edited or cleared field wins before and after moving the pin", () => {
  const edited = { address: "Gate 2", area: "", city: "Mysuru" };
  assert.deepEqual(quickAddAddress(gpsAddress, edited, false), { ...edited, state: "Karnataka" });
  assert.deepEqual(quickAddAddress(gpsAddress, edited, true), { ...edited, state: "" });
});
