import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { inTelegram, tg } from '../telegram';
import { CartContext, type CartItems } from './CartContext';

function readCart(): CartItems {
  try {
    const value: unknown = JSON.parse(localStorage.getItem('cart') ?? '{}');
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(([id, qty]) =>
        Number.isSafeInteger(Number(id)) && Number(id) > 0
        && Number.isSafeInteger(qty) && Number(qty) > 0,
      ),
    ) as CartItems;
  } catch {
    return {};
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItems>(readCart);

  useEffect(() => {
    localStorage.setItem('cart', JSON.stringify(items));
  }, [items]);

  const add = useCallback((itemId: number) => {
    setItems((current) => {
      if ((current[itemId] ?? 0) >= 50) return current;
      return { ...current, [itemId]: (current[itemId] ?? 0) + 1 };
    });
    if (inTelegram) tg.HapticFeedback.impactOccurred('light');
  }, []);

  const removeOne = useCallback((itemId: number) => {
    setItems((current) => {
      const qty = current[itemId] ?? 0;
      if (qty <= 1) {
        const next = { ...current };
        delete next[itemId];
        return next;
      }
      return { ...current, [itemId]: qty - 1 };
    });
  }, []);

  const clear = useCallback(() => setItems({}), []);
  const keepOnly = useCallback((validIds: string[]) => {
    const valid = new Set(validIds);
    setItems((current) => Object.fromEntries(Object.entries(current).filter(([id]) => valid.has(id))));
  }, []);
  const value = useMemo(() => ({ items, add, removeOne, clear, keepOnly }), [items, add, removeOne, clear, keepOnly]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
