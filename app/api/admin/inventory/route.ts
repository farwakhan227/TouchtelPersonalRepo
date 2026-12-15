import { adjustStock } from "@/lib/server/catalog/inventory";
import { catalogPost } from "@/lib/server/catalog/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return catalogPost(request, "inventory", async (adminId, formData) => adjustStock(formData, adminId));
}
