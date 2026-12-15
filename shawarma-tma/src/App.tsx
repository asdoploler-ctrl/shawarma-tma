import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router';
import { api, ApiError, type ApiUser } from './api';
import { useCart, useCartTotal } from './cart/CartContext';
import { CartProvider } from './cart/CartProvider';
import { ImageWithPlaceholder } from './components/ImageWithPlaceholder';
import { MainButton } from './components/MainButton';
import { ErrorState, LoadingState } from './components/ScreenStates';
import { useBackButton } from './components/useBackButton';
import { usePollingResource } from './hooks/usePollingResource';
import { useMenu } from './menu/MenuContext';
import { MenuProvider } from './menu/MenuProvider';
import { inTelegram, tg } from './telegram';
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
      {item.isAvailable && <button className="add-button" type="button" aria-label={`Добавить ${item.name}`} disabled={(items[item.id] ?? 0) >= 50} onClick={() => add(item.id)}>+</button>}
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
        ? <button className="primary-button" type="button" disabled={(cart[item.id] ?? 0) >= 50} onClick={() => add(item.id)}>{cart[item.id] ? `Добавить ещё · в корзине ${cart[item.id]}` : 'Добавить в корзину'}</button>
        : <p className="unavailable-label">Нет в наличии</p>}
    </article>
  );
}

function CartScreen() {
  useBackButton();
  const { menu, loading, error, reload } = useMenu();
  const { items, add, removeOne, clear } = useCart();
  const navigate = useNavigate();
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>('pickup');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [comment, setComment] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const sending = useRef(false);
  if (loading || error) return loading ? <LoadingState text="Загружаем корзину…" /> : <ErrorState message={error} onRetry={reload} />;
  if (!menu) return <LoadingState text="Загружаем корзину…" />;

  const menuItems = new Map(menu.items.map((item) => [item.id, item]));
  const lines = Object.entries(items).flatMap(([id, qty]) => {
    const item = menuItems.get(Number(id));
    return item ? [{ item, qty }] : [];
  });
  const total = lines.reduce((sum, line) => sum + line.item.price * line.qty, 0);

  function validateForm() {
    const next: Record<string, string> = {};
    const normalizedPhone = phone.replace(/[^\d+]/g, '');
    if (!/^\+?\d{10,15}$/.test(normalizedPhone)) next.phone = 'Введите телефон: от 10 до 15 цифр, можно с + в начале.';
    if (deliveryType === 'delivery' && address.trim().length < 5) next.address = 'Введите адрес не короче 5 символов.';
    if (comment.length > 500) next.comment = 'Комментарий должен быть не длиннее 500 символов.';
    if (lines.length === 0) next.items = 'Добавьте в корзину хотя бы одно доступное блюдо.';
    if (lines.length > 30) next.items = 'В заказе может быть не больше 30 позиций.';
    if (lines.some(({ qty }) => !Number.isInteger(qty) || qty < 1 || qty > 50)) next.items = 'Количество каждого блюда должно быть от 1 до 50.';
    return next;
  }

  function askPhone() {
    if (!inTelegram || !tg.isVersionAtLeast('6.9')) return;
    tg.requestContact((shared, response) => {
      if (shared && response?.status === 'sent') setPhone(response.responseUnsafe.contact.phone_number);
    });
  }

  async function requestWritePermission() {
    if (!inTelegram || tg.initDataUnsafe.user?.allows_write_to_pm || !tg.isVersionAtLeast('6.9')) return;
    const requestKey = `writeAccessRequested:${tg.initDataUnsafe.user?.id ?? 'telegram-user'}`;
    try {
      if (sessionStorage.getItem(requestKey) === '1') return;
    } catch { /* если хранилище недоступно, всё равно попробуем запросить разрешение */ }
    await new Promise<void>((resolve) => {
      const finish = () => {
        try { sessionStorage.setItem(requestKey, '1'); }
        catch { /* разрешение уже обработано Telegram */ }
        resolve();
      };
      try { tg.requestWriteAccess(finish); }
      catch { finish(); }
    });
  }

  async function submitOrder() {
    if (sending.current) return;
    const nextErrors = validateForm();
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    sending.current = true;
    setSubmitting(true);
    try {
      await requestWritePermission();
      const result = await api<{ order: { id: number } }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: Object.entries(items).map(([itemId, qty]) => ({ itemId: Number(itemId), qty })),
          deliveryType,
          address: deliveryType === 'delivery' ? address.trim() : undefined,
          phone: phone.replace(/[^\d+]/g, ''),
          comment: comment.trim(),
        }),
      });
      clear();
      if (inTelegram) tg.HapticFeedback.notificationOccurred('success');
      navigate(`/orders/${result.order.id}`, { replace: true });
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Не удалось оформить заказ.';
      if (inTelegram) tg.showAlert(message);
      else window.alert(message);
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  }

  function keepFocusedFieldVisible(element: HTMLInputElement | HTMLTextAreaElement) {
    window.setTimeout(() => element.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250);
  }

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
                  <button type="button" aria-label={`Увеличить ${item.name}`} disabled={!item.isAvailable || qty >= 50} onClick={() => add(item.id)}>+</button>
                </div>
                <strong>{formatPrice(item.price * qty)}</strong>
              </li>
            ))}
          </ul>
          <p className="cart-total">Итого: {formatPrice(total)}</p>
          <form className="checkout-form" onSubmit={(event) => { event.preventDefault(); void submitOrder(); }}>
            <fieldset>
              <legend>Способ получения</legend>
              <label className="choice-label">
                <input type="radio" name="deliveryType" value="pickup" checked={deliveryType === 'pickup'} onChange={() => { setDeliveryType('pickup'); setAddress(''); setFieldErrors((current) => ({ ...current, address: '' })); }} />
                Самовывоз
              </label>
              <label className="choice-label">
                <input type="radio" name="deliveryType" value="delivery" checked={deliveryType === 'delivery'} onChange={() => setDeliveryType('delivery')} />
                Доставка
              </label>
            </fieldset>
            {deliveryType === 'delivery' && (
              <label className="form-field">
                <span>Адрес доставки</span>
                <input value={address} onChange={(event) => setAddress(event.target.value)} onFocus={(event) => keepFocusedFieldVisible(event.currentTarget)} autoComplete="street-address" />
                {fieldErrors.address && <small className="field-error">{fieldErrors.address}</small>}
              </label>
            )}
            <label className="form-field">
              <span>Телефон</span>
              <div className="phone-row">
                <input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} onFocus={(event) => keepFocusedFieldVisible(event.currentTarget)} />
                {inTelegram && tg.isVersionAtLeast('6.9') && <button className="secondary-button contact-button" type="button" onClick={askPhone}>Из Telegram</button>}
              </div>
              {fieldErrors.phone && <small className="field-error">{fieldErrors.phone}</small>}
            </label>
            <label className="form-field">
              <span>Комментарий к заказу</span>
              <textarea value={comment} maxLength={500} onChange={(event) => setComment(event.target.value)} onFocus={(event) => keepFocusedFieldVisible(event.currentTarget)} rows={3} />
              <small className={fieldErrors.comment ? 'field-error' : 'field-hint'}>{fieldErrors.comment || `${comment.length}/500`}</small>
            </label>
            {fieldErrors.items && <p className="field-error" role="alert">{fieldErrors.items}</p>}
          </form>
        </>
      )}
      <MainButton text={`Оформить заказ · ${formatPrice(total)}`} onClick={() => void submitOrder()} disabled={!lines.length} loading={submitting} />
    </section>
  );
}

type OrderDetails = {
  id: number;
  phone: string;
  deliveryType: 'delivery' | 'pickup';
  address: string | null;
  comment: string | null;
  status: string;
  total: number;
  createdAt: string;
  items: { itemId: number; name: string; price: number; qty: number }[];
};

function isTerminalOrder(order: OrderDetails) {
  return order.status === 'done' || order.status === 'completed' || order.status === 'cancelled';
}

function orderStatusLabel(order: Pick<OrderDetails, 'status' | 'deliveryType'>) {
  if (order.status === 'new') return { label: 'Новый', className: 'status-new' };
  if (order.status === 'accepted') return { label: 'Принят', className: 'status-accepted' };
  if (order.status === 'preparing') return { label: 'Готовится', className: 'status-preparing' };
  if (order.status === 'ready') {
    return { label: order.deliveryType === 'pickup' ? 'Готов к выдаче' : 'В пути', className: 'status-ready' };
  }
  if (order.status === 'completed' || order.status === 'done') return { label: 'Доставлен', className: 'status-completed' };
  if (order.status === 'cancelled') return { label: 'Отменён', className: 'status-cancelled' };
  return { label: order.status, className: 'status-unknown' };
}

function ResourceRefreshError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="resource-refresh-error" role="status">
      <span>Не удалось обновить данные: {message}</span>
      <button className="secondary-button" type="button" onClick={onRetry}>Повторить</button>
    </div>
  );
}

function OrdersScreen() {
  const loadOrders = useCallback((signal: AbortSignal) =>
    api<{ orders: OrderDetails[] }>('/api/orders', { signal }).then((response) => response.orders), []);
  const { data: orders, loading, error, reload } = usePollingResource('my-orders', loadOrders);

  if (loading) return <LoadingState text="Загружаем ваши заказы…" />;
  if (!orders) return <ErrorState message={error || 'Не удалось загрузить заказы'} onRetry={reload} />;

  return (
    <section>
      <h1>Мои заказы</h1>
      {error && <ResourceRefreshError message={error} onRetry={reload} />}
      {!orders.length ? <p className="empty-state">Заказов пока нет.</p> : (
        <ul className="orders-list">
          {orders.map((order) => {
            const status = orderStatusLabel(order);
            return (
              <li key={order.id}>
                <Link to={`/orders/${order.id}`} className="order-list-card">
                  <span className="order-list-heading">Заказ №{order.id}<time>{new Date(order.createdAt).toLocaleString('ru-RU')}</time></span>
                  <span className={`order-status-badge ${status.className}`}>{status.label}</span>
                  <span>{order.deliveryType === 'pickup' ? 'Самовывоз' : 'Доставка'}</span>
                  <strong>{formatPrice(order.total)}</strong>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function OrderScreen() {
  useBackButton();
  const { id = '' } = useParams();
  const loadOrder = useCallback((signal: AbortSignal) =>
    api<{ order: OrderDetails }>(`/api/orders/${encodeURIComponent(id)}`, { signal }).then((response) => response.order), [id]);
  const { data: order, loading, error, reload } = usePollingResource(`order:${id}`, loadOrder, 5000, isTerminalOrder);

  if (loading) return <LoadingState text="Загружаем заказ…" />;
  if (!order) return <ErrorState message={error || 'Заказ не найден'} onRetry={reload} />;
  const status = orderStatusLabel(order);
  return (
    <section className="order-page">
      <h1>Заказ №{order.id}</h1>
      {error && <ResourceRefreshError message={error} onRetry={reload} />}
      <p className={`order-status-badge ${status.className}`}>{status.label}</p>
      <ul className="order-items">
        {order.items.map((item) => <li key={item.itemId}><span>{item.name} × {item.qty}</span><strong>{formatPrice(item.price * item.qty)}</strong></li>)}
      </ul>
      <p><strong>Итого: {formatPrice(order.total)}</strong></p>
      <p>{order.deliveryType === 'delivery' ? `Доставка: ${order.address}` : 'Самовывоз'}</p>
      <p>Телефон: {order.phone}</p>
      {order.comment && <p>Комментарий: {order.comment}</p>}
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
      <Link to="/orders">Мои заказы</Link>
      {user.isAdmin && <Link to="/admin">Оператор</Link>}
    </nav>
  );
}

function RouteNotFound() {
  return <section><h1>Страница не найдена</h1><Link to="/">Вернуться в меню</Link></section>;
}

function AppContent({ user }: { user: ApiUser }) {
  const navigate = useNavigate();
  const location = useLocation();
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
          <Route path="/orders" element={<OrdersScreen />} />
          <Route path="/orders/:id" element={<OrderScreen />} />
          <Route path="/admin" element={<AdminOnly isAdmin={user.isAdmin}><PlaceholderScreen title="Оператор" /></AdminOnly>} />
          <Route path="/admin/menu" element={<AdminOnly isAdmin={user.isAdmin}><PlaceholderScreen title="Управление меню" back /></AdminOnly>} />
          <Route path="*" element={<RouteNotFound />} />
        </Routes>
      </main>
      {location.pathname !== '/cart' && <MainButton text={`Корзина · ${formatPrice(total)}`} onClick={openCart} disabled={count === 0} loading={loading} />}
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
