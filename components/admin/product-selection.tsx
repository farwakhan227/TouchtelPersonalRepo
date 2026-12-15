'use client';

import {createContext, useContext, useEffect, useRef, useState, type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {ProductBulkEdit, type BulkProduct} from './product-bulk-edit';
import {PRODUCT_FILTER_KEY} from './product-list-link';

type Selection = {ids: string[]; selected: string[]; busy: boolean; toggle: (id: string) => void; toggleAll: () => void};
const ProductSelectionContext = createContext<Selection | null>(null);

export function ProductSelection({products, categories, brands, children}: {products: BulkProduct[]; categories: {id: string; name: string}[]; brands: {id: string; name: string}[]; children: ReactNode}) {
  const router = useRouter();
  const [selection, setSelection] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<BulkProduct[] | null>(null);
  const pending = useRef(false);
  const [notice, setNotice] = useState('');
  const [failures, setFailures] = useState<{name: string; message: string}[]>([]);
  const ids = products.map(product => product.id);
  const selected = selection.filter(id => ids.includes(id));
  useEffect(() => {
    const filters = new URLSearchParams(window.location.search);
    for (const key of [...filters.keys()]) if (!['q', 'categoryId', 'brandId', 'published', 'status', 'from', 'to'].includes(key)) filters.delete(key);
    try {
      sessionStorage.setItem(PRODUCT_FILTER_KEY, filters.toString());
      window.dispatchEvent(new Event('admin-product-filters'));
    } catch { /* URL filters still work when browser storage is unavailable. */ }
    setSelection(current => {
      const visible = current.filter(id => products.some(product => product.id === id));
      return visible.length === current.length ? current : visible;
    });
  }, [products]);

  async function deleteSelected() {
    if (pending.current || !selected.length) return;
    if (!window.confirm(`Delete ${selected.length} selected product(s)? They will be archived and hidden from the catalog.`)) return;
    pending.current = true; setBusy(true); setNotice(''); setFailures([]);
    try {
      const response = await fetch('/api/admin/products/bulk', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ids: selected})});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Products could not be deleted.');
      const failed = data.failed as {id: string; message: string}[];
      setSelection(failed.map(item => item.id));
      setFailures(failed.map(item => {
        const product = products.find(product => product.id === item.id);
        return {name: product ? `${product.name} (${product.sku})` : item.id, message: item.message};
      }));
      setNotice(`${data.deleted.length} product(s) deleted (archived).${failed.length ? ` ${failed.length} failed; details below.` : ''}`);
      router.refresh();
    } catch (error) {
      setFailures([{name: 'Selected products', message: error instanceof Error ? error.message : 'Request failed. Refresh the list before retrying.'}]);
      router.refresh();
    } finally {pending.current = false; setBusy(false);}
  }

  return <ProductSelectionContext.Provider value={{ids, selected, busy,
    toggle: id => setSelection(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]),
    toggleAll: () => setSelection(selected.length === ids.length ? [] : ids),
  }}>
    {selected.length > 0 && <div className="admin-actions"><span>{selected.length} selected</span><button type="button" className="admin-primary" disabled={busy || Boolean(editing)} onClick={() => setEditing(products.filter(product => selected.includes(product.id)))}>Bulk Edit</button><button type="button" className="admin-danger" disabled={busy || Boolean(editing)} onClick={() => void deleteSelected()}>{busy ? 'Deleting…' : 'Delete selected'}</button></div>}
    {editing && <ProductBulkEdit products={editing} categories={categories} brands={brands} onClose={() => setEditing(null)} onSaved={() => router.refresh()} />}
    {notice && <p className="admin-notice" role="status">{notice}</p>}
    {failures.length > 0 && <div className="admin-notice admin-notice-error" role="alert">{failures.map((failure, index) => <p key={index}>{failure.name}: {failure.message}</p>)}</div>}
    {children}
  </ProductSelectionContext.Provider>;
}

export function ProductSelectCheckbox({id, label}: {id?: string; label: string}) {
  const context = useContext(ProductSelectionContext);
  const ref = useRef<HTMLInputElement>(null);
  const partial = Boolean(context && !id && context.selected.length > 0 && context.selected.length < context.ids.length);
  useEffect(() => {if (ref.current) ref.current.indeterminate = partial;}, [partial]);
  if (!context) return null;
  return <input ref={ref} type="checkbox" aria-label={label} disabled={context.busy}
    checked={id ? context.selected.includes(id) : context.ids.length > 0 && context.selected.length === context.ids.length}
    onChange={() => id ? context.toggle(id) : context.toggleAll()}/>;
}
