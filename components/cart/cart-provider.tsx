'use client';
import { taxTotals } from '@/lib/catalog/tax';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CART_STORAGE_KEY, readCart, reconcileCart, toCartItem, type CartItem } from '@/lib/catalog/cart-item';
import { stockLimit, type StorefrontProduct } from '@/lib/catalog/storefront-types';
import type { PublicCategory } from '@/lib/catalog/public-categories';

type AddResult = 'added' | 'out' | 'limit';

const CartContext = createContext<{
  items: CartItem[];
  ready: boolean;
  add: (product: StorefrontProduct, quantity?: number) => AddResult;
  update: (id: string, quantity: number) => void;
  clear: () => void;
}>({ items: [], ready: false, add: () => 'out', update: () => {}, clear: () => {} });

export function CartProvider({ catalog, children }: { catalog: StorefrontProduct[]; children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;
  const itemsRef = useRef(items);
  itemsRef.current = items;

  function persist(next: CartItem[]) {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* The cart still works for this visit if storage is unavailable. */
    }
  }

  useEffect(() => {
    try {
      const stored = localStorage.getItem(CART_STORAGE_KEY);
      const loaded = readCart(stored ? JSON.parse(stored) : [], catalogRef.current);
      itemsRef.current = loaded;
      setItems(loaded);
    } catch {
      itemsRef.current = [];
      setItems([]);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    setItems((current) => {
      const next = reconcileCart(current, catalog);
      itemsRef.current = next;
      persist(next);
      return next;
    });
  }, [catalog, ready]);

  function add(product: StorefrontProduct, quantity = 1): AddResult {
    const stock = stockLimit(product);
    if (stock <= 0) return 'out';
    const amount = Math.max(1, Math.floor(quantity) || 1);
    const current = itemsRef.current;
    const existing = current.find((item) => item.id === product.id);
    const used = existing && existing.stockQuantity > 0 ? existing.quantity : 0;
    if (used >= stock) return 'limit';
    const line = toCartItem(product, Math.min(stock, used + amount));
    const next = existing ? current.map((item) => (item.id === product.id ? line : item)) : [...current, line];
    itemsRef.current = next;
    persist(next);
    setItems(next);
    return 'added';
  }

  function update(id: string, quantity: number) {
    const current = itemsRef.current;
    const next = quantity < 1
      ? current.filter((item) => item.id !== id)
      : current.map((item) => {
          if (item.id !== id) return item;
          if (item.stockQuantity <= 0) return item;
          return { ...item, quantity: Math.min(item.stockQuantity, Math.max(1, Math.floor(quantity) || 1)) };
        });
    itemsRef.current = next;
    persist(next);
    setItems(next);
  }

  function clear() {
    itemsRef.current = [];
    persist([]);
    setItems([]);
  }

  return <CartContext.Provider value={{ items, ready, add, update, clear }}>{children}</CartContext.Provider>;
}

export function useCart() {
  const cart = useContext(CartContext);
  const payable = cart.items.filter((item) => item.stockQuantity > 0);
  const count = payable.reduce((sum, item) => sum + item.quantity, 0);
  return { ...cart, count, ...taxTotals(payable) };
}

const CatalogContext = createContext<StorefrontProduct[]>([]);
const PublicCategoryContext = createContext<PublicCategory[]>([]);

export function usePublicCategories() {
  return useContext(PublicCategoryContext);
}

export function StorefrontCatalogProvider({ catalog, categories = [], children }: { catalog: StorefrontProduct[]; categories?: PublicCategory[]; children: ReactNode }) {
  return <PublicCategoryContext.Provider value={categories}><CatalogContext.Provider value={catalog}><CartProvider catalog={catalog}>{children}</CartProvider></CatalogContext.Provider></PublicCategoryContext.Provider>;
}
