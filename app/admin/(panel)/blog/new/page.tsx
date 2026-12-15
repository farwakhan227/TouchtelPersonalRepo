import { AdminNotice } from "@/components/admin/admin-notice";
import { BlogForm } from "@/components/admin/blog-form";

export const dynamic = "force-dynamic";

export default async function NewBlogPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  return (
    <div className="admin-catalog">
      <AdminNotice error={params.error} />
      <BlogForm error={params.error} />
    </div>
  );
}
