import { createBlogPost, deleteBlogPost, updateBlogPost } from "@/lib/server/blog/posts";
import { catalogPost } from "@/lib/server/catalog/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return catalogPost(request, "blog", async (_adminId, formData) => {
    const action = String(formData.get("_action") ?? "create");
    if (action === "delete") return deleteBlogPost(formData);
    if (action === "update") return updateBlogPost(formData);
    return createBlogPost(formData);
  });
}
