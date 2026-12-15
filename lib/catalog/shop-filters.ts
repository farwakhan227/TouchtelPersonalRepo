import { storefrontConditionLabels } from "@/lib/catalog/product-condition";

export function readShopFilters(search: string) {
  const params = new URLSearchParams(search);
  const page = Number(params.get('page'));
  const conditionParam = params.get('condition') || '';
  return {
    query: params.get('q') || '', category: params.get('category') || 'All',
    condition: storefrontConditionLabels.includes(conditionParam as (typeof storefrontConditionLabels)[number])
      ? conditionParam
      : 'All',
    max: params.get('max') || '',
    sort: ['price-low', 'price-high', 'name'].includes(params.get('sort') || '') ? params.get('sort')! : 'featured',
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

export function updateShopFilters(search: string, changes: Record<string, string | number>) {
  const params = new URLSearchParams(search);
  for (const [key, value] of Object.entries(changes)) {
    if (value === '' || value === 'All' || (key === 'sort' && value === 'featured') || (key === 'page' && value === 1)) params.delete(key);
    else params.set(key, String(value));
  }
  return params.toString();
}
