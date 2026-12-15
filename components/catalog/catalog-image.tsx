import { ReferenceImage } from "@/components/home/reference-image";
import { FALLBACK_PRODUCT_REGION, type StorefrontImage } from "@/lib/catalog/storefront-types";

export function CatalogImage({
  image,
  label,
  fit = "slice",
  className = "",
}: {
  image?: StorefrontImage;
  label: string;
  fit?: "meet" | "slice";
  className?: string;
}) {
  const alt = (image?.alt?.trim() || label).trim() || "Product photo";
  if (image?.region) return <ReferenceImage className={className} region={image.region} label={alt} fit={fit} />;
  if (image?.url) return <img className={`catalog-photo ${className}`.trim()} src={image.url} alt={alt} />;
  return <ReferenceImage className={className} region={FALLBACK_PRODUCT_REGION} label={alt} fit={fit} />;
}
