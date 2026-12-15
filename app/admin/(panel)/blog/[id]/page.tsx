import { AdminNotice } from "@/components/admin/admin-notice";
import { BlogForm } from "@/components/admin/blog-form";
import { getBlogPost } from "@/lib/server/blog/posts";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function EditBlogPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const post = await getBlogPost(id);
  if (!post) notFound();

  return (
    <div className="admin-catalog">
      <AdminNotice error={query.error} saved={query.saved} />
      <BlogForm error={query.error} post={post} />
    </div>
  );
}
