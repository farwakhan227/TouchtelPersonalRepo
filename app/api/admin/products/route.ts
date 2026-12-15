import { archiveProduct, createProduct, updateProduct } from "@/lib/server/catalog/products";
import { catalogPost, type CatalogPostResult } from "@/lib/server/catalog/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return catalogPost(request, "catalog", async (adminId, formData): Promise<CatalogPostResult> => {
    const action = String(formData.get("_action") ?? "create");
    if (action === "archive") return archiveProduct(formData);
    if (action === "update") {
      const redirectTo = await updateProduct(formData, adminId);
      return { redirectTo, params: { updated: "1" } };
    }
    const redirectTo = await createProduct(formData, adminId);
    return { redirectTo, params: { created: "1" } };
  });
}
