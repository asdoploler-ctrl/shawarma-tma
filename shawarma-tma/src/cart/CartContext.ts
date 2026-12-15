import { createContext, useContext, useMemo } from 'react';
import type { MenuData } from '../types';

export type CartItems = Record<number, number>;

export type CartContextValue = {
  items: CartItems;
  add: (itemId: number) => void;
  removeOne: (itemId: number) => void;
  clear: () => void;
  keepOnly: (validIds: string[]) => void;
};

export const CartContext = createContext<CartContextValue | null>(null);

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart должен использоваться внутри CartProvider');
  return context;
}

export function useCartTotal(menu: MenuData | null) {
  const { items } = useCart();
  return useMemo(() => {
    if (!menu) return 0;
    const prices = new Map(menu.items.map((item) => [item.id, item.price]));
    return Object.entries(items).reduce((total, [id, qty]) => total + (prices.get(Number(id)) ?? 0) * qty, 0);
  }, [items, menu]);
}
