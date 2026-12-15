import { AdminNotice } from "@/components/admin/admin-notice";
import { ArchiveButton } from "@/components/admin/archive-button";
import { getBrand } from "@/lib/server/catalog/brands";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function EditBrandPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const brand = await getBrand(id);
  if (!brand || brand.archivedAt) notFound();

  return (
    <div className="admin-catalog">
      <AdminNotice error={query.error} saved={query.saved} />
      <form className="admin-form" action="/api/admin/brands" method="post">
        <input type="hidden" name="_action" value="update" />
        <input type="hidden" name="id" value={brand.id} />
        <label>
          Name
          <input name="name" required maxLength={80} defaultValue={brand.name} />
        </label>
        <label>
          Slug
          <input name="slug" required maxLength={80} defaultValue={brand.slug} />
        </label>
        <label className="admin-check">
          <input type="hidden" name="active" value="0" />
          <input type="checkbox" name="active" value="1" defaultChecked={brand.active} />
          Active
        </label>
        <div className="admin-form-actions">
          <button className="admin-primary" type="submit">
            Save changes
          </button>
          <a href="/admin/brands">Back</a>
        </div>
      </form>
      <ArchiveButton action="/api/admin/brands" id={brand.id} label={brand.name} />
    </div>
  );
}
