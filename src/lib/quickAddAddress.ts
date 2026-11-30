export const EMPTY_ADDRESS = { address: "", area: "", city: "", state: "" };

export function clearAddressDetails(address: typeof EMPTY_ADDRESS) {
  return { ...address, address: "", area: "" };
}

export function quickAddAddress(automatic: typeof EMPTY_ADDRESS, edited: Partial<typeof EMPTY_ADDRESS>) {
  return { ...automatic, ...edited };
}
