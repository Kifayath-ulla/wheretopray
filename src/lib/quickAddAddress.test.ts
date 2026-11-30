import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_ADDRESS, clearAddressDetails, mergeAddressLookup, quickAddAddress } from "./quickAddAddress";

const gpsAddress = { address: "Vittal Mallya Road", area: "Sampangirama Nagar", city: "Bengaluru", state: "Karnataka" };

test("a moved Quick Add pin keeps the last known locality while the new address is unavailable", () => {
  assert.deepEqual(clearAddressDetails(gpsAddress), { ...EMPTY_ADDRESS, city: "Bengaluru", state: "Karnataka" });
});

test("a manually edited or cleared field wins before and after moving the pin", () => {
  const edited = { address: "Gate 2", area: "", city: "Mysuru" };
  assert.deepEqual(quickAddAddress(gpsAddress, edited), { ...edited, state: "Karnataka" });
  const newAddress = { address: "Market Road", area: "Old Town", city: "Hosur", state: "Tamil Nadu" };
  assert.deepEqual(quickAddAddress(newAddress, edited), { ...edited, state: "Tamil Nadu" });
});

test("a partial lookup adds current details without dropping the last known city or state", () => {
  const previous = clearAddressDetails(gpsAddress);
  assert.deepEqual(mergeAddressLookup(previous, { ...EMPTY_ADDRESS, address: "New Road" }), {
    ...previous, address: "New Road",
  });
});
