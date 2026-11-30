export const EMPTY_ADDRESS = { address: "", area: "", city: "", state: "" };

export function quickAddAddress(
  automatic: typeof EMPTY_ADDRESS,
  edited: Partial<typeof EMPTY_ADDRESS>,
  pinMoved: boolean,
) {
  return { ...(pinMoved ? EMPTY_ADDRESS : automatic), ...edited };
}
