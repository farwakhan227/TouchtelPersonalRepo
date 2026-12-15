import { listVouchers } from '@/lib/server/vouchers';
import { voucherStatus, type VoucherRule } from '@/lib/vouchers/pricing';
import { formatTorontoDateTime, formatTorontoDateTimeLocal } from '@/lib/admin/calendar-date';
import { getCurrentAdmin } from '@/lib/server/admin-auth';
import { adminCan } from '@/lib/admin/permissions';
import { redirectToPublicPage } from '@/lib/server/admin/redirect';

export const dynamic = 'force-dynamic';
const errors: Record<string, string> = {
  'voucher-code': 'Use 3–40 letters, numbers, hyphens or underscores for the code.',
  'voucher-percent': 'Discount must be a whole percentage from 1 to 99.',
  'voucher-dates': 'Choose valid start/end dates or a duration of 1–3650 days.',
  'voucher-options': 'Choose a valid state and applicability.',
  'voucher-duplicate': 'That code already exists.',
  'voucher-cancelled': 'Cancelled vouchers cannot be reactivated.',
  'voucher-missing': 'Voucher not found.',
};
function VoucherForm({ voucher }: { voucher?: VoucherRule & { id: string } }) {
  return <form action="/api/admin/vouchers" method="post" className="admin-form admin-form-grid">
    {voucher && <input type="hidden" name="id" value={voucher.id}/>}
    <label>Code<input name="code" required minLength={3} maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9_-]{2,39}" defaultValue={voucher?.code}/></label>
    <label>Discount %<input name="percent" type="number" min={1} max={99} step={1} required defaultValue={voucher?.percent ?? 10}/></label>
    <label className="admin-span-2">Homepage headline
      <input
        name="headline"
        maxLength={120}
        placeholder="Enjoy 10% off your first online purchase."
        defaultValue={voucher?.headline ?? ''}
      />
      <small className="admin-help">Shown as the single line in the home page discount section. Leave blank to use “Enjoy {'{discount %}'}% off your first online purchase.”</small>
    </label>
    <label>Start (Toronto)<input name="startsAt" type="datetime-local" required defaultValue={formatTorontoDateTimeLocal(voucher?.startsAt ?? new Date().toISOString())}/></label>
    <label>End (Toronto)<input name="endsAt" type="datetime-local" defaultValue={voucher ? formatTorontoDateTimeLocal(voucher.endsAt) : ''}/></label>
    <label>Or duration in days (if end is blank)<input name="durationDays" type="number" min={1} max={3650} step={1} defaultValue={4}/></label>
    <label>Applicability<select name="applicability" defaultValue={voucher?.applicability ?? 'all'}>
      <option value="all">All products — no stacking; sale items must be removed</option>
      <option value="non-sale">Only products without existing discounts</option>
      <option value="stacking">All products — allow stacking on sale prices</option>
    </select></label>
    <label>State<select name="state" defaultValue={voucher?.state ?? 'active'}>
      {voucher?.state !== 'cancelled' && <><option value="active">Activate</option><option value="inactive">Deactivate</option></>}
      <option value="cancelled">Cancel permanently</option>
    </select></label>
    <div className="admin-form-actions"><button className="admin-primary" type="submit">{voucher ? 'Save voucher' : 'Create voucher'}</button></div>
  </form>;
}
export default async function VouchersPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const admin = await getCurrentAdmin();
  if (!admin || !adminCan(admin.role, 'catalog')) redirectToPublicPage('/admin?error=forbidden');
  const params = await searchParams;
  const rows = await listVouchers();
  return <div className="admin-catalog">
    {params.error && <p className="admin-notice" role="alert">{errors[params.error] ?? 'Voucher could not be saved.'}</p>}
    {params.saved && <p className="admin-notice" role="status">Voucher saved.</p>}
    <section className="admin-panel-card"><h2>Create voucher</h2><VoucherForm/></section>
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Code</th><th>Discount</th><th>Status</th><th>Validity (Toronto)</th><th>Manage</th></tr></thead><tbody>
      {rows.map(voucher => <tr key={voucher.id}><td>{voucher.code}</td><td>{voucher.percent}%</td><td>{voucherStatus(voucher)}</td><td>{formatTorontoDateTime(voucher.startsAt)} → {formatTorontoDateTime(voucher.endsAt)}</td><td><details><summary>Edit / change state</summary><VoucherForm voucher={voucher}/></details></td></tr>)}
      {!rows.length && <tr><td colSpan={5}>No vouchers yet.</td></tr>}
    </tbody></table></div>
  </div>;
}
