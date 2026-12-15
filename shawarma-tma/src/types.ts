export type Category = {
  id: number;
  name: string;
  sort: number;
  isHidden: boolean;
};

export type MenuItem = {
  id: number;
  categoryId: number;
  name: string;
  description: string | null;
  photoUrl: string | null;
  price: number;
  isAvailable: boolean;
  isHidden: boolean;
  sort: number;
};

export type MenuData = { categories: Category[]; items: MenuItem[] };
