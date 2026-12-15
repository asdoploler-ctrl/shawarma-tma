import { createContext, useContext } from 'react';
import type { MenuData } from '../types';

export type MenuContextValue = {
  menu: MenuData | null;
  loading: boolean;
  error: string;
  reload: () => void;
};

export const MenuContext = createContext<MenuContextValue | null>(null);

export function useMenu() {
  const context = useContext(MenuContext);
  if (!context) throw new Error('useMenu должен использоваться внутри MenuProvider');
  return context;
}
