export const STORE_PICKUP_RETURN = "Store Pickup";

export function repairReturnChoice(address: string | null): "" | "pickup" | "shipping" {
  if (!address) return "";
  return address === STORE_PICKUP_RETURN ? "pickup" : "shipping";
}
