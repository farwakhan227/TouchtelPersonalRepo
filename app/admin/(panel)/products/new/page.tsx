import { defaultTaxRate } from '@/lib/server/catalog/settings';
import { AdminNotice } from "@/components/admin/admin-notice";
import { ProductForm } from "@/components/admin/product-form";
import { listBrandOptions } from "@/lib/server/catalog/brands";
import { listCategoryOptions } from "@/lib/server/catalog/categories";

export const dynamic = "force-dynamic";

export default async function NewProductPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const [categories, brands] = await Promise.all([listCategoryOptions(), listBrandOptions()]);
  return (
    <div className="admin-catalog">
      <AdminNotice error={params.error} />
      <ProductForm actionName="create" categories={categories} brands={brands} defaultTaxRate={await defaultTaxRate()} />
    </div>
  );
}
