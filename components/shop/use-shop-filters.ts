'use client';

import {useSyncExternalStore} from 'react';
import {readShopFilters, updateShopFilters} from '@/lib/catalog/shop-filters';

function subscribe(callback: () => void) {
  window.addEventListener('popstate', callback);
  window.addEventListener('shop-filters', callback);
  return () => {window.removeEventListener('popstate', callback); window.removeEventListener('shop-filters', callback);};
}
export function useShopFilters(initialSearch: string) {
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => initialSearch);
  function update(changes: Record<string, string | number>, paginate = false) {
    const query = updateShopFilters(window.location.search, changes);
    const url = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    if (paginate) window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
    window.dispatchEvent(new Event('shop-filters'));
  }
  return {filters: readShopFilters(search), update};
}
