import {NextResponse} from 'next/server';
import {adminCan} from '@/lib/admin/permissions';
import {adminRequestOriginAllowed} from '@/lib/server/admin/request-origin';
import {getCurrentAdmin} from '@/lib/server/admin-auth';
import {archiveProduct, bulkUpdateProduct} from '@/lib/server/catalog/products';
import {productBulkChanges} from '@/lib/catalog/product-bulk';
import {CatalogError} from '@/lib/server/catalog/errors';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({error: 'Sign in to the admin again.'}, {status: 401});
  if (!adminCan(admin.role, 'catalog')) return NextResponse.json({error: 'Catalog permission is required.'}, {status: 403});
  if (!adminRequestOriginAllowed(request)) return NextResponse.json({error: 'Invalid request origin.'}, {status: 403});
  let updates: unknown;
  try {updates = (await request.json()).updates;} catch {return NextResponse.json({error: 'Invalid updates.'}, {status: 400});}
  if (!Array.isArray(updates) || !updates.length || updates.length > 200 || updates.some(item => !item || typeof item.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(item.id)) || new Set(updates.map(item => item.id)).size !== updates.length) {
    return NextResponse.json({error: 'Send between 1 and 200 unique valid products.'}, {status: 400});
  }
  const updated: string[] = [], failed: {id: string; message: string}[] = [];
  for (const item of updates) {
    const parsed = productBulkChanges.safeParse(item.changes);
    if (!parsed.success) {failed.push({id: item.id, message: parsed.error.issues.map(issue => `${issue.path.join('.') || 'Changes'}: ${issue.message}`).join(' ')}); continue;}
    try {await bulkUpdateProduct(item.id, parsed.data, admin.id); updated.push(item.id);}
    catch (error) {
      const messages: Record<string, string> = {'not-found': 'Product was not found or was archived.', 'invalid-category': 'Choose an active category.', 'invalid-brand': 'Choose an active brand.', 'stock-changed': 'Stock changed while saving. Refresh and retry.'};
      failed.push({id: item.id, message: error instanceof CatalogError ? messages[error.code] || 'Invalid product values.' : 'Could not update this product. Try again.'});
    }
  }
  return NextResponse.json({updated, failed}, {headers: {'Cache-Control': 'no-store'}});
}

export async function POST(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({error: 'Sign in to the admin again.'}, {status: 401});
  if (!adminCan(admin.role, 'catalog')) return NextResponse.json({error: 'Catalog permission is required.'}, {status: 403});
  if (!adminRequestOriginAllowed(request)) return NextResponse.json({error: 'Invalid request origin.'}, {status: 403});
  let ids: unknown;
  try {ids = (await request.json()).ids;} catch {return NextResponse.json({error: 'Invalid product selection.'}, {status: 400});}
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 || ids.some(id => typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id))) {
    return NextResponse.json({error: 'Select between 1 and 200 valid products.'}, {status: 400});
  }
  const deleted: string[] = [], failed: {id: string; message: string}[] = [];
  for (const id of new Set(ids as string[])) {
    const form = new FormData(); form.set('id', id);
    try {await archiveProduct(form); deleted.push(id);}
    catch (error) {
      failed.push({id, message: error instanceof CatalogError && error.code === 'not-found' ? 'Product was not found or was already archived. Refresh the list.' : 'Could not archive this product. Try again.'});
    }
  }
  return NextResponse.json({deleted, failed}, {headers: {'Cache-Control': 'no-store'}});
}
