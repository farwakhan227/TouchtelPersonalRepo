import { AdminNotice } from "@/components/admin/admin-notice";
import { CategoryImageField } from "@/components/admin/category-image-field";
import { ArchiveButton } from "@/components/admin/archive-button";
import { getCategory } from "@/lib/server/catalog/categories";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function EditCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const category = await getCategory(id);
  if (!category || category.archivedAt) notFound();

  return (
    <div className="admin-catalog">
      <AdminNotice error={query.error} saved={query.saved} />
      <form className="admin-form" action="/api/admin/categories" method="post" encType="multipart/form-data">
        <input type="hidden" name="_action" value="update" />
        <input type="hidden" name="id" value={category.id} />
        <label>
          Category name
          <input name="name" required maxLength={80} defaultValue={category.name} />
        </label>
        <label>
          Slug
          <input name="slug" required maxLength={80} defaultValue={category.slug} />
        </label>
        <CategoryImageField currentUrl={category.imageUrl} />
        <label>
          Sort order
          <input name="sortOrder" inputMode="numeric" defaultValue={String(category.sortOrder)} />
        </label>
        <label className="admin-check">
          <input type="hidden" name="active" value="0" />
          <input type="checkbox" name="active" value="1" defaultChecked={category.active} />
          Active
        </label>
        <div className="admin-form-actions">
          <button className="admin-primary" type="submit">
            Save changes
          </button>
          <a href="/admin/categories">Back</a>
        </div>
      </form>
      <ArchiveButton action="/api/admin/categories" id={category.id} label={category.name} />
    </div>
  );
}
