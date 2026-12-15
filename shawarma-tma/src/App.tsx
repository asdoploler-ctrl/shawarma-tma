import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router';
import { api, ApiError, type ApiUser } from './api';
import { useCart, useCartTotal } from './cart/CartContext';
import { CartProvider } from './cart/CartProvider';
import { ImageWithPlaceholder } from './components/ImageWithPlaceholder';
import { MainButton } from './components/MainButton';
import { ErrorState, LoadingState } from './components/ScreenStates';
import { useBackButton } from './components/useBackButton';
import { useMenu } from './menu/MenuContext';
import { MenuProvider } from './menu/MenuProvider';
import type { MenuItem } from './types';
import './App.css';

function formatPrice(price: number) {
  return `${new Intl.NumberFormat('ru-RU').format(price)} ₽`;
}

function MenuLoadingOrError() {
  const { loading, error, reload } = useMenu();
  if (loading) return <LoadingState text="Загружаем меню…" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return null;
}

function DishCard({ item }: { item: MenuItem }) {
  const { items, add } = useCart();
  return (
    <article className={`dish-card${item.isAvailable ? '' : ' unavailable'}`}>
      <Link className="dish-card-link" to={`/item/${item.id}`} aria-label={`Открыть блюдо ${item.name}`}>
        <ImageWithPlaceholder src={item.photoUrl} alt={item.name} />
        <div className="dish-card-copy">
          <h3>{item.name}</h3>
          <p className="dish-price">{formatPrice(item.price)}</p>
          {!item.isAvailable && <p className="unavailable-label">Нет в наличии</p>}
          {item.isAvailable && items[item.id] > 0 && <p className="in-cart-label">В корзине: {items[item.id]}</p>}
        </div>
      </Link>
      {item.isAvailable && <button className="add-button" type="button" aria-label={`Добавить ${item.name}`} onClick={() => add(item.id)}>+</button>}
    </article>
  );
}

function MenuScreen() {
  const { menu } = useMenu();
  if (!menu) return <MenuLoadingOrError />;
  if (!menu.categories.length) return <><h1>Меню</h1><p className="empty-state">Меню пока пусто.</p></>;
  return (
    <>
      <h1>Меню</h1>
      {menu.categories.map((category) => {
        const items = menu.items.filter((item) => item.categoryId === category.id);
        if (!items.length) return null;
        return (
          <section className="menu-category" key={category.id}>
            <h2>{category.name}</h2>
            <div className="dish-grid">{items.map((item) => <DishCard item={item} key={item.id} />)}</div>
          </section>
        );
      })}
    </>
  );
}

function ItemScreen() {
  useBackButton();
  const { id } = useParams();
  const { menu } = useMenu();
  const { items: cart, add } = useCart();
  const item = menu?.items.find((entry) => entry.id === Number(id));
  if (!menu) return <MenuLoadingOrError />;
  if (!item) return <section><h1>Блюдо не найдено</h1><Link to="/">Вернуться в меню</Link></section>;
  return (
    <article className={`item-detail${item.isAvailable ? '' : ' unavailable'}`}>
      <ImageWithPlaceholder src={item.photoUrl} alt={item.name} />
      <h1>{item.name}</h1>
      <p className="detail-price">{formatPrice(item.price)}</p>
      {item.description && <p className="item-description">{item.description}</p>}
      {item.isAvailable
        ? <button className="primary-button" type="button" onClick={() => add(item.id)}>{cart[item.id] ? `Добавить ещё · в корзине ${cart[item.id]}` : 'Добавить в корзину'}</button>
        : <p className="unavailable-label">Нет в наличии</p>}
    </article>
  );
}

function CartScreen() {
  useBackButton();
  const { menu, loading, error, reload } = useMenu();
  const { items, add, removeOne } = useCart();
  if (loading || error) return loading ? <LoadingState text="Загружаем корзину…" /> : <ErrorState message={error} onRetry={reload} />;
  if (!menu) return <LoadingState text="Загружаем корзину…" />;

  const menuItems = new Map(menu.items.map((item) => [item.id, item]));
  const lines = Object.entries(items).flatMap(([id, qty]) => {
    const item = menuItems.get(Number(id));
    return item ? [{ item, qty }] : [];
  });
  const total = lines.reduce((sum, line) => sum + line.item.price * line.qty, 0);

  return (
    <section>
      <h1>Корзина</h1>
      {!lines.length ? <p className="empty-state">Корзина пуста.</p> : (
        <>
          <ul className="cart-list">
            {lines.map(({ item, qty }) => (
              <li className="cart-line" key={item.id}>
                <Link to={`/item/${item.id}`}><span>{item.name}</span><small>{formatPrice(item.price)} за шт.</small></Link>
                <div className="quantity-control">
                  <button type="button" aria-label={`Уменьшить ${item.name}`} onClick={() => removeOne(item.id)}>−</button>
                  <span>{qty}</span>
                  <button type="button" aria-label={`Увеличить ${item.name}`} disabled={!item.isAvailable} onClick={() => add(item.id)}>+</button>
                </div>
                <strong>{formatPrice(item.price * qty)}</strong>
              </li>
            ))}
          </ul>
          <p className="cart-total">Итого: {formatPrice(total)}</p>
        </>
      )}
    </section>
  );
}

function PlaceholderScreen({ title, back = false }: { title: string; back?: boolean }) {
  useBackButton(back);
  return <section><h1>{title}</h1><p className="empty-state">Этот раздел будет добавлен на следующем этапе.</p></section>;
}

function AdminOnly({ isAdmin, children }: { isAdmin: boolean; children: ReactNode }) {
  return isAdmin ? <>{children}</> : <Navigate to="/" replace />;
}

function OperatorNav({ user }: { user: ApiUser }) {
  return (
    <nav className="app-tabs" aria-label="Разделы приложения">
      <Link to="/">Меню</Link>
      {user.isAdmin && <Link to="/admin">Оператор</Link>}
    </nav>
  );
}

function RouteNotFound() {
  return <section><h1>Страница не найдена</h1><Link to="/">Вернуться в меню</Link></section>;
}

function AppContent({ user }: { user: ApiUser }) {
  const navigate = useNavigate();
  const { menu, loading } = useMenu();
  const total = useCartTotal(menu);
  const { items } = useCart();
  const count = useMemo(() => Object.values(items).reduce((sum, qty) => sum + qty, 0), [items]);
  const openCart = useCallback(() => navigate('/cart'), [navigate]);

  return (
    <div className="app-shell">
      <OperatorNav user={user} />
      <main className="app-content">
        <Routes>
          <Route path="/" element={<MenuScreen />} />
          <Route path="/item/:id" element={<ItemScreen />} />
          <Route path="/cart" element={<CartScreen />} />
          <Route path="/orders" element={<PlaceholderScreen title="Мои заказы" />} />
          <Route path="/orders/:id" element={<PlaceholderScreen title="Заказ" back />} />
          <Route path="/admin" element={<AdminOnly isAdmin={user.isAdmin}><PlaceholderScreen title="Оператор" /></AdminOnly>} />
          <Route path="/admin/menu" element={<AdminOnly isAdmin={user.isAdmin}><PlaceholderScreen title="Управление меню" back /></AdminOnly>} />
          <Route path="*" element={<RouteNotFound />} />
        </Routes>
      </main>
      <MainButton text={`Корзина · ${formatPrice(total)}`} onClick={openCart} disabled={count === 0} loading={loading} />
    </div>
  );
}

function AuthGate({ user, loading, error, retry }: { user: ApiUser | null; loading: boolean; error: string; retry: () => void }) {
  if (loading) return <LoadingState text="Подключаемся…" />;
  if (error || !user) return <ErrorState message={error || 'Не удалось определить пользователя'} onRetry={retry} />;
  return <CartProvider><MenuProvider><AppContent user={user} /></MenuProvider></CartProvider>;
}

function App() {
  const [retryId, setRetryId] = useState(0);
  const [authState, setAuthState] = useState<{ requestId: number; user: ApiUser | null; error: string }>({
    requestId: -1,
    user: null,
    error: '',
  });
  const authLoading = authState.requestId !== retryId;
  const user = authLoading ? null : authState.user;
  const authError = authLoading ? '' : authState.error;

  useEffect(() => {
    let active = true;
    api<{ user: ApiUser }>('/api/me')
      .then(({ user: currentUser }) => { if (active) setAuthState({ requestId: retryId, user: currentUser, error: '' }); })
      .catch((error: unknown) => {
        if (active) setAuthState({
          requestId: retryId,
          user: null,
          error: error instanceof ApiError ? error.message : 'Не удалось связаться с сервером',
        });
      });
    return () => { active = false; };
  }, [retryId]);

  return (
    <BrowserRouter>
      <AuthGate user={user} loading={authLoading} error={authError} retry={() => setRetryId((id) => id + 1)} />
    </BrowserRouter>
  );
}

export default App;
