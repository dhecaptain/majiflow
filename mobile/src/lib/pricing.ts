/**
 * Cart maths, matching the server's rules (src/lib/pricing.ts on the web)
 * to the cent. The server re-prices every order and refuses one whose totals
 * differ, so these must stay in step with it.
 */
const cents = (value: number) => Math.round(value * 100) / 100;

export function lineSubtotal(unitPrice: number, quantity: number) {
  return cents(unitPrice * quantity);
}

export function lineDeposit(depositPerUnit: number | null | undefined, quantity: number) {
  if (!depositPerUnit || !Number.isFinite(depositPerUnit) || depositPerUnit <= 0) return 0;
  return cents(depositPerUnit * quantity);
}

export function deliveryFeeFor(subtotal: number, station: { deliveryFee: number; freeDeliveryAbove: number }) {
  if (subtotal <= 0) return 0;
  const freeFrom = station.freeDeliveryAbove;
  if (Number.isFinite(freeFrom) && freeFrom > 0 && subtotal >= freeFrom) return 0;
  return station.deliveryFee;
}

export interface PricedLine {
  quantity: number;
  unitPrice: number;
  deposit: number | null;
}

export type Fulfilment = "delivery" | "pickup";

export function cartTotals(
  lines: PricedLine[],
  station: { deliveryFee: number; freeDeliveryAbove: number },
  fulfilment: Fulfilment
) {
  let subtotal = 0;
  let deposit = 0;
  for (const line of lines) {
    subtotal = cents(subtotal + lineSubtotal(line.unitPrice, line.quantity));
    deposit = cents(deposit + lineDeposit(line.deposit, line.quantity));
  }
  // Collected orders are collected at the station: never a delivery fee.
  const deliveryFee = fulfilment === "pickup" ? 0 : deliveryFeeFor(subtotal, station);
  return { subtotal, deliveryFee, deposit, total: cents(subtotal + deliveryFee + deposit) };
}
