import { archiveCategory, createCategory, updateCategory } from "@/lib/server/catalog/categories";
import { catalogPost } from "@/lib/server/catalog/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return catalogPost(request, "catalog", async (_adminId, formData) => {
    const action = String(formData.get("_action") ?? "create");
    if (action === "archive") return archiveCategory(formData);
    if (action === "update") return updateCategory(formData);
    return createCategory(formData);
  });
}
