export function quoteOrderCharges(subtotalCents: number, taxCents = 0, shipping = false,
  settings = { freeShippingThresholdCents: 50000, deliveryFeeCents: 10000, deliveryRuleEnabled: true }) {
  const deliveryCents = shipping && settings.deliveryRuleEnabled && subtotalCents < settings.freeShippingThresholdCents ? settings.deliveryFeeCents : 0;
  return { deliveryCents, taxCents, totalCents: subtotalCents + deliveryCents + taxCents };
}
