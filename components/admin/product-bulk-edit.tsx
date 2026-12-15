'use client';

import {useRef, useState} from 'react';
import type {ProductBulkChanges} from '@/lib/catalog/product-bulk';

export type BulkProduct = {id: string; name: string; sku: string; priceCents: number; promotionalPriceCents: number | null; stockQuantity: number; categoryId: string | null; brandId: string | null; published: boolean; featured: boolean; trackInventory: boolean; shortDescription: string; description: string; specificationsJson: string};
type Option = {id: string; name: string};
const fields = ['price', 'salePrice', 'stockQuantity', 'categoryId', 'brandId', 'published', 'featured', 'trackInventory', 'shortDescription', 'description', 'specifications', 'values'] as const;
type Field = typeof fields[number];
type Values = Record<Field, string>;
const labels: Record<Field, string> = {price: 'Price (CAD)', salePrice: 'Sale price (CAD)', stockQuantity: 'Stock', categoryId: 'Category', brandId: 'Brand', published: 'Published', featured: 'Featured', trackInventory: 'Track inventory', shortDescription: 'Short description', description: 'Long description', specifications: 'Specifications (one per line)', values: 'Values (matching lines)'};
function values(product: BulkProduct): Values {
  const specs = Object.entries(JSON.parse(product.specificationsJson || '{}') as Record<string, string>);
  const moneyInput = (value: number) => `${Math.floor(value / 1000)}.${String(value % 1000).padStart(3, '0')}`;
  return {price: moneyInput(product.priceCents), salePrice: product.promotionalPriceCents == null ? '' : moneyInput(product.promotionalPriceCents), stockQuantity: String(product.stockQuantity), categoryId: product.categoryId ?? '', brandId: product.brandId ?? '', published: String(product.published), featured: String(product.featured), trackInventory: String(product.trackInventory !== false), shortDescription: product.shortDescription, description: product.description, specifications: specs.map(([name]) => name).join('\n'), values: specs.map(([, value]) => value).join('\n')};
}

export function ProductBulkEdit({products, categories, brands, onClose, onSaved}: {products: BulkProduct[]; categories: Option[]; brands: Option[]; onClose: () => void; onSaved: () => void}) {
  const [baseline, setBaseline] = useState(() => Object.fromEntries(products.map(p => [p.id, values(p)])));
  const [draft, setDraft] = useState(baseline);
  const [all, setAll] = useState<Partial<Values>>({});
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [summary, setSummary] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  function control(field: Field, value: string, change: (value: string) => void, label: string, template = false) {
    if (['shortDescription', 'description', 'specifications', 'values'].includes(field)) return <textarea aria-label={label} rows={3} maxLength={field === 'shortDescription' ? 240 : field === 'description' ? 5000 : undefined} placeholder={template ? 'Leave unchanged' : undefined} value={value} onChange={event => change(event.target.value)} />;
    const options = field === 'categoryId' ? categories : field === 'brandId' ? brands : null;
    if (options || field === 'published' || field === 'featured' || field === 'trackInventory') return <select aria-label={label} value={value} onChange={event => change(event.target.value)}>
      {template && <option value="__unchanged">Leave unchanged</option>}
      {options ? <><option value="">None</option>{value && value !== '__unchanged' && !options.some(option => option.id === value) && <option value={value}>Current (inactive)</option>}{options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</> : <><option value="true">Yes</option><option value="false">No</option></>}
    </select>;
    return <input aria-label={label} type="number" min="0" step={field === 'stockQuantity' ? '1' : '0.01'} value={value === '__clear' ? '' : value} placeholder={template ? 'Leave unchanged' : field === 'salePrice' ? 'No sale' : ''} onChange={event => change(event.target.value)} />;
  }

  async function save() {
    if (pending.current) return;
    const validationErrors: string[] = [];
    const updates = products.flatMap(product => {
      const changes: Record<string, unknown> = {};
      for (const field of fields) {
        if (field === 'specifications' || field === 'values') continue;
        const value = draft[product.id][field];
        const previous = baseline[product.id][field];
        if (value === previous || ((field === 'price' || field === 'salePrice') && value !== '' && previous !== '' && Number(value) === Number(previous))) continue;
        changes[field] = field === 'published' || field === 'featured' || field === 'trackInventory' ? value === 'true' : field === 'stockQuantity' ? (value === '' ? null : Number(value)) : (field === 'salePrice' || field === 'categoryId' || field === 'brandId') && value === '' ? null : value;
      }
      if (draft[product.id].specifications !== baseline[product.id].specifications || draft[product.id].values !== baseline[product.id].values) {
        const names = draft[product.id].specifications ? draft[product.id].specifications.split('\n').map(name => name.trim()) : [];
        const entries = draft[product.id].values ? draft[product.id].values.split('\n') : names.map(() => '');
        if (names.some(name => !name) || new Set(names).size !== names.length || names.length !== entries.length) validationErrors.push(`${product.name}: Enter unique specification names and one matching value line per name.`);
        else changes.specifications = Object.fromEntries(names.map((name, index) => [name, entries[index]]));
      }
      return Object.keys(changes).length ? [{id: product.id, changes: changes as ProductBulkChanges}] : [];
    });
    if (validationErrors.length) {setErrors(validationErrors); setSummary(''); return;}
    if (!updates.length) {setSummary('No changed fields to save.'); setErrors([]); return;}
    pending.current = true; setBusy(true); setSummary(''); setErrors([]);
    try {
      const response = await fetch('/api/admin/products/bulk', {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({updates})});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Bulk edit failed.');
      setSummary(`${data.updated.length} product(s) saved; ${data.failed.length} failed.`);
      setErrors(data.failed.map((item: {id: string; message: string}) => `${products.find(p => p.id === item.id)?.name ?? item.id}: ${item.message}`));
      setBaseline(current => ({...current, ...Object.fromEntries(data.updated.map((id: string) => [id, {...draft[id]}]))}));
      onSaved();
    } catch (error) {setErrors([error instanceof Error ? error.message : 'Request failed.']);}
    finally {pending.current = false; setBusy(false);}
  }

  return <section className="admin-panel-card admin-bulk-edit" aria-label="Bulk Edit">
    <h2>Bulk Edit</h2>
    <p>Only changed fields are saved. Clear a sale price to remove it. Enter specification names and matching values on separate lines.</p>
    <fieldset disabled={busy}>
      <legend>Apply to all selected products</legend>
      <div className="admin-filters">{fields.map(field => <label key={field}>{labels[field]}{control(field, all[field] ?? (['categoryId', 'brandId', 'published', 'featured', 'trackInventory'].includes(field) ? '__unchanged' : ''), value => setAll(current => ({...current, [field]: value})), `Apply to all: ${labels[field]}`, true)}</label>)}
        <label className="admin-check"><input type="checkbox" checked={all.salePrice === '__clear'} onChange={event => setAll(current => ({...current, salePrice: event.target.checked ? '__clear' : ''}))}/>Remove sale price from all</label>
        <button className="admin-primary" type="button" onClick={() => setDraft(current => Object.fromEntries(Object.entries(current).map(([id, row]) => [id, {...row, ...Object.fromEntries(Object.entries(all).filter(([field, value]) => value !== '__unchanged' && (value !== '' || field === 'categoryId' || field === 'brandId')).map(([field, value]) => [field, value === '__clear' ? '' : value]))}])))}>Apply to all</button>
      </div>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Product</th>{fields.map(field => <th key={field}>{labels[field]}</th>)}</tr></thead>
        <tbody>{products.map(product => <tr key={product.id}><th>{product.name} ({product.sku})</th>{fields.map(field => <td key={field}>{control(field, draft[product.id][field], value => setDraft(current => ({...current, [product.id]: {...current[product.id], [field]: value}})), `${product.name} (${product.sku}): ${labels[field]}`)}</td>)}</tr>)}</tbody>
      </table></div>
      <div className="admin-actions"><button className="admin-primary" type="button" onClick={() => void save()}>{busy ? 'Saving…' : 'Save changes'}</button><button className="admin-quiet" type="button" onClick={onClose}>Close</button></div>
    </fieldset>
    {summary && <p role="status" className="admin-notice">{summary}</p>}
    {errors.length > 0 && <div role="alert" className="admin-notice admin-notice-error">{errors.map((error, index) => <p key={index}>{error}</p>)}</div>}
  </section>;
}
