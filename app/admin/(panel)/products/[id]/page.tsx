import { AdminNotice } from "@/components/admin/admin-notice";
import { ArchiveButton } from "@/components/admin/archive-button";
import { ProductCreatedDialog } from "@/components/admin/product-created-dialog";
import { ProductForm } from "@/components/admin/product-form";
import { listBrandOptions } from "@/lib/server/catalog/brands";
import { listCategoryOptions } from "@/lib/server/catalog/categories";
import { getProductEditor } from "@/lib/server/catalog/products";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string; created?: string; updated?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const editor = await getProductEditor(id);
  if (!editor || editor.product.archivedAt) notFound();
  const [categories, brands] = await Promise.all([
    listCategoryOptions(editor.product.categoryId),
    listBrandOptions(editor.product.brandId),
  ]);
  const justCreated = query.created === "1";
  const justUpdated = query.updated === "1" || (!justCreated && query.saved === "1");

  return (
    <div className="admin-catalog">
      <ProductCreatedDialog
        open={justCreated || justUpdated}
        mode={justCreated ? "created" : "updated"}
        productId={editor.product.id}
      />
      <AdminNotice error={query.error} />
      <ProductForm
        actionName="update"
        product={editor.product}
        images={editor.images}
        categories={categories}
        brands={brands}
      />
      <ArchiveButton action="/api/admin/products" id={editor.product.id} label={editor.product.name} />
    </div>
  );
}
