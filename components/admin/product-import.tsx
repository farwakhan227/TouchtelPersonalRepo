'use client';

import {useRef, useState, type FormEvent} from 'react';
import {ProductListLink} from './product-list-link';
import {Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {CSV_FIELDS, MAX_CSV_BYTES, type ImportPreview, type ImportResult} from '@/lib/catalog/product-import';

export function ProductImport() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [completionOpen, setCompletionOpen] = useState(false);
  const pending = useRef(false);

  async function submit(action: 'preview' | 'import') {
    if (!file || pending.current || (action === 'import' && !preview)) return;
    if (file.size > MAX_CSV_BYTES) { setError('CSV must be at most 2 MB.'); return; }
    pending.current = true; setBusy(true); setError('');
    const form = new FormData();
    form.set('file', file); form.set('action', action);
    if (action === 'import') form.set('confirmed', '1');
    try {
      const response = await fetch('/api/admin/products/import', {method: 'POST', body: form});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Import request failed.');
      if (action === 'preview') { setPreview(data.preview); setResult(null); }
      else { setResult(data.result); setPreview(null); setCompletionOpen(true); }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Request failed.');
    } finally { pending.current = false; setBusy(false); }
  }

  function downloadTemplate() {
    const csv = CSV_FIELDS.join(',') + '\r\nExample Phone,PHONE-001,example-phone,,,used,199.99,249.99,5,"Tested phone, ready to use.",false,false,\r\n';
    const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
    const link = document.createElement('a'); link.href = url; link.download = 'product-import-template.csv'; link.click();
    URL.revokeObjectURL(url);
  }

  return <div className="admin-catalog">
    <section className="admin-panel-card">
      <h2>Import Products</h2>
      <p>Upload a UTF-8 CSV with up to 100 products (2 MB). Preview the rows, then confirm to import. Existing SKUs are skipped.</p>
      <p>Prices are in CAD, without currency symbols. Stock must be a nonnegative integer. Condition: new or used. Published/featured: true/false, yes/no or 1/0 (blank means false). Blank slug is generated from the name. Category and brand may be blank, or match an active existing name/slug.</p>
      <p>Client Excel headings are supported. Extra columns are ignored, and Long Description takes precedence over Description. Without a price column, the selling price uses Online Price, then Retail Price, then Promotional Price.</p>
      <p>Separate image URLs with |. Up to 12 JPEG, PNG or WebP images per product, 5 MB each. Downloads are checked during import. The first successfully downloaded image is primary; failed images are reported.</p>
      <div className="admin-form-actions"><button type="button" className="admin-quiet" onClick={downloadTemplate}>Download CSV template</button><ProductListLink>Back to products</ProductListLink></div>
    </section>
    <form className="admin-form" onSubmit={(event: FormEvent) => {event.preventDefault(); void submit('preview');}}>
      <label>CSV file<input type="file" accept=".csv,text/csv" required disabled={busy} onChange={event => {
        setFile(event.target.files?.[0] ?? null); setPreview(null); setResult(null); setError('');
      }}/></label>
      <div className="admin-form-actions"><button className="admin-primary" type="submit" disabled={!file || busy}>{busy ? 'Processing…' : 'Preview CSV'}</button></div>
    </form>
    {error && <p className="admin-notice admin-notice-error" role="alert">{error}</p>}
    {busy && <p role="status">{preview ? 'Importing products and downloading images. Keep this page open.' : 'Validating CSV…'}</p>}
    {preview && <>
      <section className="admin-panel-card" aria-live="polite">
        <h2>Preview summary</h2>
        <p>Total rows: {preview.total} · Valid rows: {preview.valid} · Duplicate SKUs: {preview.duplicates} · Invalid rows: {preview.invalid} · Image warnings: {preview.imageWarnings}</p>
        <p>Image download failures will appear in the final summary. Duplicate SKUs and invalid rows will be skipped. Catalog matches are checked again at import time.</p>
        <div className="admin-form-actions"><button type="button" className="admin-primary" disabled={busy || !preview.valid} onClick={() => void submit('import')}>Confirm import of {preview.valid} valid products</button></div>
      </section>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>CSV row</th><th>Name / SKU</th><th>Category / brand</th><th>Price / stock</th><th>Images</th><th>Status / issues</th></tr></thead><tbody>
        {preview.rows.map(row => <tr key={row.row}><td>{row.row}</td><td>{row.values.name}<br/>{row.values.sku}</td><td>{row.values.category || '—'}<br/>{row.values.brand || '—'}</td><td>${row.values.price}<br/>{row.values.stock} in stock</td><td>{row.imageUrls.length} URL(s)</td><td>{row.status}{[...row.errors, ...row.imageWarnings].map((message, i) => <p key={i}>{message}</p>)}</td></tr>)}
      </tbody></table></div>
    </>}
    {result && <>
      <Dialog open={completionOpen} onOpenChange={setCompletionOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Import complete</DialogTitle><DialogDescription>Your CSV import has finished. Row details remain on this page.</DialogDescription></DialogHeader>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <dt>Imported</dt><dd>{result.imported}</dd>
            <dt>Skipped</dt><dd>{result.skipped}</dd>
            <dt>Failed</dt><dd>{result.failed}</dd>
            <dt>Images saved</dt><dd>{result.imagesCreated}</dd>
          </dl>
          <DialogFooter><Button variant="outline" onClick={() => setCompletionOpen(false)}>Close</Button><Button asChild><ProductListLink>View Products</ProductListLink></Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <section className="admin-panel-card" aria-live="polite"><h2>Import complete</h2><p>Imported: {result.imported} · Skipped: {result.skipped} · Failed: {result.failed} · Images saved: {result.imagesCreated}</p><ProductListLink>View products</ProductListLink></section>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>CSV row</th><th>SKU</th><th>Result</th><th>Details / image errors</th></tr></thead><tbody>{result.rows.map(row => <tr key={row.row}><td>{row.row}</td><td>{row.sku}</td><td>{row.status}</td><td>{row.messages.length ? row.messages.map((message, i) => <p key={i}>{message}</p>) : 'No errors'}</td></tr>)}</tbody></table></div>
    </>}
  </div>;
}
