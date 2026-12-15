import { AdminNotice } from "@/components/admin/admin-notice";
import { BlogDeleteButton } from "@/components/admin/blog-delete-button";
import { listBlogPosts } from "@/lib/server/blog/posts";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Blog · Admin" };

export const dynamic = "force-dynamic";

export default async function AdminBlogPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const params = await searchParams;
  const rows = await listBlogPosts();

  return (
    <div className="admin-catalog admin-blog">
      <div className="admin-toolbar">
        <p className="admin-help">Articles marked “On the website” appear on the public blog with the same formatting you enter.</p>
        <Link className="admin-primary admin-link-button" href="/admin/blog/new">
          Add article
        </Link>
      </div>
      <AdminNotice error={params.error} saved={params.saved} />
      {rows.length === 0 ? (
        <section className="admin-panel-card">
          <p>No articles yet.</p>
        </section>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Category</th>
                <th>Address</th>
                <th>Website</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.title}</td>
                  <td>{row.category}</td>
                  <td>{row.slug}</td>
                  <td>{row.published ? "On the website" : "Hidden"}</td>
                  <td className="admin-actions">
                    <Link href={`/admin/blog/${row.id}`}>Edit</Link>
                    <BlogDeleteButton id={row.id} title={row.title} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
