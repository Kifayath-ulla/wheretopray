export const EMPTY_ADDRESS = { address: "", area: "", city: "", state: "" };

export function clearAddressDetails(address: typeof EMPTY_ADDRESS) {
  return { ...address, address: "", area: "" };
}

export function mergeAddressLookup(previous: typeof EMPTY_ADDRESS, lookup: typeof EMPTY_ADDRESS) {
  return {
    address: lookup.address || previous.address,
    area: lookup.area || previous.area,
    city: lookup.city || previous.city,
    state: lookup.state || previous.state,
  };
}

export function quickAddAddress(automatic: typeof EMPTY_ADDRESS, edited: Partial<typeof EMPTY_ADDRESS>) {
  return { ...automatic, ...edited };
}
