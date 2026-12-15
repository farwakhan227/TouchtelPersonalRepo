import { archiveBrand, createBrand, updateBrand } from "@/lib/server/catalog/brands";
import { catalogPost } from "@/lib/server/catalog/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return catalogPost(request, "catalog", async (_adminId, formData) => {
    const action = String(formData.get("_action") ?? "create");
    if (action === "archive") return archiveBrand(formData);
    if (action === "update") return updateBrand(formData);
    return createBrand(formData);
  });
}
