import { getDb } from '@/db';
import { storeSettings } from '@/db/schema';
import { eq } from 'drizzle-orm';
export async function defaultTaxRate() {
  const [settings] = await getDb().select().from(storeSettings).where(eq(storeSettings.id, 1)).limit(1);
  return settings?.defaultTaxRate ?? 0;
}
export async function invoiceFooters() {
  const [settings] = await getDb().select().from(storeSettings).where(eq(storeSettings.id, 1)).limit(1);
  return { salesInvoiceFooter: settings?.salesInvoiceFooter ?? '', repairInvoiceFooter: settings?.repairInvoiceFooter ?? '' };
}

export async function deliverySettings() {
  const [settings] = await getDb().select().from(storeSettings).where(eq(storeSettings.id, 1)).limit(1);
  return { freeShippingThresholdCents: settings?.freeShippingThresholdCents ?? 50000,
    deliveryFeeCents: settings?.deliveryFeeCents ?? 10000, deliveryRuleEnabled: settings?.deliveryRuleEnabled ?? true };
}
