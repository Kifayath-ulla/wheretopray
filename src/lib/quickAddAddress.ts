export const EMPTY_ADDRESS = { address: "", area: "", city: "", state: "" };

export function quickAddAddress(
  automatic: typeof EMPTY_ADDRESS,
  edited: Partial<typeof EMPTY_ADDRESS>,
  pinMoved: boolean,
) {
  const address = pinMoved ? { ...automatic, address: "", area: "" } : automatic;
  return { ...address, ...edited };
}
