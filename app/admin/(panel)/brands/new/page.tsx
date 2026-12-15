import { AdminNotice } from "@/components/admin/admin-notice";

export const dynamic = "force-dynamic";

export default async function NewBrandPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  return (
    <div className="admin-catalog">
      <AdminNotice error={params.error} />
      <form className="admin-form" action="/api/admin/brands" method="post">
        <input type="hidden" name="_action" value="create" />
        <label>
          Name
          <input name="name" required maxLength={80} />
        </label>
        <label>
          Slug
          <input name="slug" maxLength={80} placeholder="Generated from the name if left blank" />
        </label>
        <label className="admin-check">
          <input type="hidden" name="active" value="0" />
          <input type="checkbox" name="active" value="1" defaultChecked />
          Active
        </label>
        <div className="admin-form-actions">
          <button className="admin-primary" type="submit">
            Save brand
          </button>
          <a href="/admin/brands">Cancel</a>
        </div>
      </form>
    </div>
  );
}
