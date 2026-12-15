import { AdminNotice } from "@/components/admin/admin-notice";
import { CategoryImageField } from "@/components/admin/category-image-field";

export const dynamic = "force-dynamic";

export default async function NewCategoryPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  return (
    <div className="admin-catalog">
      <AdminNotice error={params.error} />
      <form className="admin-form" action="/api/admin/categories" method="post" encType="multipart/form-data">
        <input type="hidden" name="_action" value="create" />
        <label>
          Category name
          <input name="name" required maxLength={80} />
        </label>
        <label>
          Slug
          <input name="slug" maxLength={80} placeholder="Generated from the name if left blank" />
        </label>
        <CategoryImageField />
        <label>
          Sort order
          <input name="sortOrder" inputMode="numeric" defaultValue="0" />
        </label>
        <label className="admin-check">
          <input type="hidden" name="active" value="0" />
          <input type="checkbox" name="active" value="1" defaultChecked />
          Active
        </label>
        <div className="admin-form-actions">
          <button className="admin-primary" type="submit">
            Save category
          </button>
          <a href="/admin/categories">Cancel</a>
        </div>
      </form>
    </div>
  );
}
