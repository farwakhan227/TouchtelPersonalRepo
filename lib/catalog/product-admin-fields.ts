/** Optional admin metadata; it does not set storefront prices, tax or inventory behavior. */
export type ProductAdminMetadata = {
  device: string | null;
  supplier: string | null;
  supplierSkus: string | null;
  upcBarcode: string | null;
  physicalLocation: string | null;
  warranty: string | null;
  warrantyTimeFrame: string | null;
  taxClass: string | null;
  costPriceCents: number | null;
  retailPriceCents: number | null;
  onlinePriceCents: number | null;
  promotionalPriceCents: number | null;
  minimumPriceCents: number | null;
  commissionAmountCents: number | null;
  serialTracking: boolean | null;
  stockWarning: boolean | null;
  displayOnPos: boolean | null;
  reorderLevel: number | null;
  commissionPercentBps: number | null;
};
export const productAdminTextFields = [["device","Device",120],["supplier","Supplier",200],["supplierSkus","Supplier SKUs",1000],["upcBarcode","UPC/Barcode",80],["physicalLocation","Physical Location",200],["warranty","Warranty",500],["warrantyTimeFrame","Warranty Time Frame",120],["taxClass","Tax Class",120]] as const;
export const productAdminMoneyFields = [["costPrice","Cost Price"],["retailPrice","Retail Price"],["onlinePrice","Online Price"],["promotionalPrice","Promotional Price"],["minimumPrice","Minimum Price"],["commissionAmount","Commission Amount"]] as const;
export const productAdminFlagFields = [["serialTracking","Serial Tracking"],["stockWarning","Stock Warning"],["displayOnPos","Display on POS"]] as const;
