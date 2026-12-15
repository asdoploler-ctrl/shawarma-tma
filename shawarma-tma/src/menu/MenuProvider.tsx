import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../api';
import { useCart } from '../cart/CartContext';
import type { MenuData } from '../types';
import { MenuContext } from './MenuContext';

type MenuState = { requestId: number; menu: MenuData | null; error: string };

export function MenuProvider({ children }: { children: ReactNode }) {
  const [requestId, setRequestId] = useState(0);
  const [state, setState] = useState<MenuState>({ requestId: -1, menu: null, error: '' });
  const { items: cartItems, keepOnly } = useCart();
  const reload = useCallback(() => setRequestId((id) => id + 1), []);
  const loading = state.requestId !== requestId;
  const menu = loading ? null : state.menu;
  const error = loading ? '' : state.error;

  useEffect(() => {
    let active = true;
    api<MenuData>('/api/menu')
      .then((data) => { if (active) setState({ requestId, menu: data, error: '' }); })
      .catch((reason: unknown) => {
        if (active) setState({
          requestId,
          menu: null,
          error: reason instanceof Error && reason.message ? reason.message : 'Не удалось загрузить меню',
        });
      });
    return () => { active = false; };
  }, [requestId]);

  useEffect(() => {
    if (!menu) return;
    const validIds = new Set(menu.items.map((item) => String(item.id)));
    if (Object.keys(cartItems).some((id) => !validIds.has(id))) keepOnly([...validIds]);
  }, [menu, cartItems, keepOnly]);

  const value = useMemo(() => ({ menu, loading, error, reload }), [menu, loading, error, reload]);
  return <MenuContext.Provider value={value}>{children}</MenuContext.Provider>;
}
