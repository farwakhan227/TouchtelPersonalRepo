import {ProductDescriptionEditor} from './product-description-editor';
import { productAdminTextFields, productAdminMoneyFields, productAdminFlagFields, type ProductAdminMetadata } from '@/lib/catalog/product-admin-fields';
import { ProductTaxFields } from '@/components/admin/product-tax-fields';
import { ProductImages } from "@/components/admin/product-images";
import { ProductNameSlug } from "@/components/admin/product-name-slug";
import { SpecificationFields } from "@/components/admin/specification-fields";
import { centsToInput, specificationRows } from "@/lib/server/catalog/text";
import {ProductListLink} from './product-list-link';
import { AdminFormSubmit } from "@/components/admin/admin-form-submit";

type Choice = { id: string; name: string };

export function ProductForm({
  defaultTaxRate = 0,
  actionName,
  product,
  images = [],
  categories,
  brands,
}: {
  defaultTaxRate?: number;
  actionName: "create" | "update";
  product?: Partial<ProductAdminMetadata> & {
    id: string;
    name: string;
    slug: string;
    shortDescription: string;
    description: string;
    condition: string;
    priceCents: number;
    taxRate: number;
    taxIncluded: boolean;
    compareAtPriceCents: number | null;
    sku: string;
    stockQuantity: number;
    lowStockThreshold: number;
    featured: boolean;
    trackInventory?: boolean;
    published: boolean;
    specificationsJson: string;
    categoryId: string | null;
    brandId: string | null;
  };
  images?: { id: string; imageUrl: string; altText: string | null; isPrimary: boolean }[];
  categories: Choice[];
  brands: Choice[];
}) {
  return (
    <form className="admin-form" action="/api/admin/products" method="post" encType="multipart/form-data">
      <input type="hidden" name="_action" value={actionName} />
      {product ? <input type="hidden" name="id" value={product.id} /> : null}
      <div className="admin-form-grid">
        <ProductNameSlug defaultName={product?.name ?? ""} defaultSlug={product?.slug ?? ""} />
        <label>
          SKU
          <input name="sku" required maxLength={40} defaultValue={product?.sku ?? ""} />
        </label>
        <label>
          Condition
          <select name="condition" defaultValue={product?.condition ?? "new"}>
            <option value="new">New</option>
            <option value="used">Used</option>
            <option value="open-box">Open Box</option>
            <option value="mint">Mint Condition</option>
            <option value="refurbished">Refurbished</option>
            <option value="for-parts">For Parts</option>
          </select>
        </label>
        <div className="admin-wide">
          <label className="admin-check">
            <input type="hidden" name="includeConditionInTitle" value="0" />
            <input
              type="checkbox"
              name="includeConditionInTitle"
              value="1"
              defaultChecked={product ? /^(new|used|open box|mint|refurbished|for parts)\b/i.test(product.name.trim()) : true}
            />
            Add condition to the product name
          </label>
          <small>Leave checked for phones and goods. Uncheck for services so the title stays plain (e.g. Screen Replacement).</small>
        </div>
<ProductTaxFields priceCents={product?.priceCents} onlinePriceCents={product?.onlinePriceCents} promotionalPriceCents={product?.promotionalPriceCents} compareAtPriceCents={product?.compareAtPriceCents} taxRate={product?.taxRate ?? defaultTaxRate} taxIncluded={product?.taxIncluded} />
        <label>
          Category
          <select name="categoryId" defaultValue={product?.categoryId ?? ""}>
            <option value="">No category</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Brand
          <select name="brandId" defaultValue={product?.brandId ?? ""}>
            <option value="">No brand</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Stock quantity
          <input name="stockQuantity" inputMode="numeric" defaultValue={String(product?.stockQuantity ?? 0)} />
          {product ? <input type="hidden" name="stockBaseline" value={String(product.stockQuantity)} /> : null}
        </label>
        <label>
          Low-stock threshold
          <input name="lowStockThreshold" inputMode="numeric" defaultValue={String(product?.lowStockThreshold ?? 5)} />
        </label>
        <label className="admin-wide">
          Short description
          <input name="shortDescription" maxLength={240} defaultValue={product?.shortDescription ?? ""} />
        </label>
        <ProductDescriptionEditor initialValue={product?.description ?? ""} />
      </div>
      <fieldset>
        <legend>Client product details</legend>
        <p>Optional admin records. These fields do not change the selling price, tax calculation, stock alerts or publishing settings.</p>
        <div className="admin-form-grid">
          {productAdminTextFields.map(([key, label, maxLength]) => <label key={key}>{label}<input name={key} maxLength={maxLength} defaultValue={product?.[key] ?? ''}/></label>)}
          {productAdminMoneyFields.filter(([key]) => key !== 'onlinePrice' && key !== 'promotionalPrice').map(([key, label]) => <label key={key}>{label} (CAD)<input name={key} inputMode="decimal" defaultValue={centsToInput(product?.[`${key}Cents`] ?? null)}/></label>)}
          <label>Commission %<input name="commissionPercent" inputMode="decimal" defaultValue={centsToInput(product?.commissionPercentBps ?? null)}/></label>
          <label>Reorder Level<input name="reorderLevel" inputMode="numeric" defaultValue={product?.reorderLevel ?? ''}/></label>
          {productAdminFlagFields.map(([key, label]) => <label key={key}>{label}<select name={key} defaultValue={product?.[key] == null ? '' : product[key] ? '1' : '0'}><option value="">Not specified</option><option value="1">Yes</option><option value="0">No</option></select></label>)}
        </div>
      </fieldset>
      <ProductImages
        initial={images.map((image) => ({
          id: image.id,
          imageUrl: image.imageUrl,
          altText: image.altText ?? "",
          isPrimary: image.isPrimary,
        }))}
      />
      <SpecificationFields initial={specificationRows(product?.specificationsJson ?? "{}")} />
      <label className="admin-check">
        <input type="hidden" name="trackInventory" value="0" />
        <input type="checkbox" name="trackInventory" value="1" defaultChecked={product?.trackInventory ?? true} />
        Track inventory
      </label>
      <label className="admin-check">
        <input type="hidden" name="featured" value="0" />
        <input type="checkbox" name="featured" value="1" defaultChecked={product?.featured ?? false} />
        Featured
      </label>
      <label className="admin-check">
        <input type="hidden" name="published" value="0" />
        <input type="checkbox" name="published" value="1" defaultChecked={product?.published ?? false} />
        Published
      </label>
      <div className="admin-form-actions">
        <AdminFormSubmit
          idleLabel={product ? "Save changes" : "Create product"}
          busyLabel={product ? "Saving…" : "Creating product…"}
        />
        <ProductListLink>Back to products</ProductListLink>
      </div>
    </form>
  );
}
