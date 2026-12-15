import { NextResponse } from 'next/server';
import { adminCan } from '@/lib/admin/permissions';
import { MAX_CSV_BYTES } from '@/lib/catalog/product-import';
import { adminRequestOriginAllowed } from '@/lib/server/admin/request-origin';
import { getCurrentAdmin } from '@/lib/server/admin-auth';
import { previewProductImport, importProducts } from '@/lib/server/catalog/product-import';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const admin = await getCurrentAdmin();
    if (!admin) return NextResponse.json({error: 'Sign in to the admin again.'}, {status: 401});
    if (!adminCan(admin.role, 'catalog')) return NextResponse.json({error: 'Catalog permission is required.'}, {status: 403});
    if (!adminRequestOriginAllowed(request)) return NextResponse.json({error: 'Invalid request origin.'}, {status: 403});
    if (Number(request.headers.get('content-length') ?? 0) > MAX_CSV_BYTES + 65536) return NextResponse.json({error: 'CSV must be at most 2 MB.'}, {status: 413});
    const reader = request.body?.getReader();
    if (!reader) return NextResponse.json({error: 'Upload a CSV file.'}, {status: 400});
    const chunks: Uint8Array[] = []; let size = 0;
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_CSV_BYTES + 65536) { await reader.cancel(); return NextResponse.json({error: 'CSV must be at most 2 MB.'}, {status: 413}); }
      chunks.push(value);
    }
    const body = Buffer.concat(chunks);
    let form: FormData;
    try { form = await new Request(request.url, {method: 'POST', headers: request.headers, body}).formData(); }
    catch { return NextResponse.json({error: 'Upload a valid CSV form.'}, {status: 400}); }
    const file = form.get('file');
    const action = form.get('action');
    if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.csv') || !file.size || file.size > MAX_CSV_BYTES) {
      return NextResponse.json({error: 'Upload a nonempty CSV file, at most 2 MB.'}, {status: 400});
    }
    if (!['preview', 'import'].includes(String(action))) return NextResponse.json({error: 'Invalid action.'}, {status: 400});
    const csv = await file.text();
    // Parsing/validation errors are safe to show; DB/storage errors are not.
    const {parseCsv} = await import('@/lib/catalog/product-import');
    try { parseCsv(csv); } catch (error) { return NextResponse.json({error: (error as Error).message}, {status: 400}); }
    if (action === 'import' && form.get('confirmed') !== '1') return NextResponse.json({error: 'Preview and confirm the import first.'}, {status: 400});
    return NextResponse.json(action === 'preview' ? {preview: await previewProductImport(csv)} : {result: await importProducts(csv, admin.id)}, {headers: {'Cache-Control': 'no-store'}});
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith('CSV ') || error.message.startsWith('Import at most'))) return NextResponse.json({error: error.message}, {status: 400});
    console.error('CSV import request failed');
    return NextResponse.json({error: 'Import service unavailable. Check Products before retrying; already imported SKUs will be skipped.'}, {status: 500});
  }
}
