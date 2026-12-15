import { and, desc, eq, gt, lte } from 'drizzle-orm';
import { getDb, type DatabaseTransaction } from '@/db';
import { vouchers } from '@/db/schema';
import { isDuplicateKey } from '@/db/result';
import { parseTorontoDateTimeLocal } from '@/lib/admin/calendar-date';
import { CatalogError } from '@/lib/server/catalog/errors';
import { OrderError } from '@/lib/server/orders/errors';
import { voucherError } from '@/lib/vouchers/pricing';

export function normalizeVoucherCode(value: unknown) {
  if (typeof value !== 'string') throw new OrderError('voucher-invalid');
  const code = value.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(code)) throw new OrderError('voucher-invalid');
  return code;
}

export async function findVoucher(code: string, tx?: DatabaseTransaction, lock = false) {
  const query = (tx ?? getDb()).select().from(vouchers).where(eq(vouchers.code, normalizeVoucherCode(code))).limit(1);
  const [voucher] = await (lock ? query.for('update') : query);
  const error = voucherError(voucher ?? null);
  if (error) throw new OrderError(error);
  return voucher!;
}

export async function activeWelcomeVoucher() {
  const now = new Date().toISOString();
  const [voucher] = await getDb().select({
    code: vouchers.code,
    percent: vouchers.percent,
    headline: vouchers.headline,
    applicability: vouchers.applicability,
    endsAt: vouchers.endsAt,
  })
    .from(vouchers).where(and(eq(vouchers.state, 'active'), lte(vouchers.startsAt, now), gt(vouchers.endsAt, now)))
    .orderBy(desc(vouchers.createdAt), desc(vouchers.id)).limit(1);
  return voucher ?? null;
}

export function listVouchers() { return getDb().select().from(vouchers).orderBy(desc(vouchers.createdAt)); }

function adminDate(value: FormDataEntryValue | null) {
  const iso = parseTorontoDateTimeLocal(String(value ?? ''));
  if (!iso) throw new CatalogError('voucher-dates', '/admin/vouchers');
  return iso;
}

export function readVoucherForm(form: FormData) {
  let code: string;
  try { code = normalizeVoucherCode(form.get('code')); } catch { throw new CatalogError('voucher-code', '/admin/vouchers'); }
  const percentText = String(form.get('percent') ?? '');
  if (!/^\d{1,2}$/.test(percentText) || Number(percentText) < 1 || Number(percentText) > 99) throw new CatalogError('voucher-percent', '/admin/vouchers');
  const headline = String(form.get('headline') ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
  const startsAt = adminDate(form.get('startsAt'));
  let endsAt: string;
  if (form.get('endsAt')) endsAt = adminDate(form.get('endsAt'));
  else {
    const days = String(form.get('durationDays') ?? '');
    if (!/^\d{1,4}$/.test(days) || Number(days) < 1 || Number(days) > 3650) throw new CatalogError('voucher-dates', '/admin/vouchers');
    endsAt = new Date(Date.parse(startsAt) + Number(days) * 86400000).toISOString();
  }
  if (endsAt <= startsAt) throw new CatalogError('voucher-dates', '/admin/vouchers');
  const applicability = String(form.get('applicability'));
  const state = String(form.get('state'));
  if (!['all', 'non-sale', 'stacking'].includes(applicability) || !['active', 'inactive', 'cancelled'].includes(state)) throw new CatalogError('voucher-options', '/admin/vouchers');
  return {
    code,
    percent: Number(percentText),
    headline: headline || null,
    startsAt,
    endsAt,
    applicability: applicability as 'all' | 'non-sale' | 'stacking',
    state: state as 'active' | 'inactive' | 'cancelled',
  };
}

export async function saveVoucher(_adminId: string, form: FormData) {
  const values = readVoucherForm(form);
  const id = String(form.get('id') ?? '');
  const now = new Date().toISOString();
  try {
    await getDb().transaction(async tx => {
      if (id) {
        const [existing] = await tx.select().from(vouchers).where(eq(vouchers.id, id)).limit(1).for('update');
        if (!existing) throw new CatalogError('voucher-missing', '/admin/vouchers');
        if (existing.state === 'cancelled' && values.state !== 'cancelled') throw new CatalogError('voucher-cancelled', '/admin/vouchers');
        await tx.update(vouchers).set({ ...values, updatedAt: now }).where(eq(vouchers.id, id));
      } else await tx.insert(vouchers).values({ id: crypto.randomUUID(), ...values, createdAt: now, updatedAt: now });
    });
  } catch (error) {
    if (isDuplicateKey(error)) throw new CatalogError('voucher-duplicate', '/admin/vouchers');
    throw error;
  }
  return '/admin/vouchers';
}
