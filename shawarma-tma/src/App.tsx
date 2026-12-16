import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router';
import { api, ApiError, type ApiUser } from './api';
import { useCart, useCartTotal } from './cart/CartContext';
import { CartProvider } from './cart/CartProvider';
import { ImageWithPlaceholder } from './components/ImageWithPlaceholder';
import { MainButton } from './components/MainButton';
import { ErrorState, LoadingSpinner, LoadingState } from './components/ScreenStates';
import { useBackButton } from './components/useBackButton';
import { usePollingResource } from './hooks/usePollingResource';
import { useMenu } from './menu/MenuContext';
import { MenuProvider } from './menu/MenuProvider';
import { hapticImpact, hapticNotification, hapticSelection, inTelegram, tg } from './telegram';
import type { Category, MenuData, MenuItem } from './types';
import './App.css';

function formatPrice(price: number) {
  return `${new Intl.NumberFormat('ru-RU').format(price)} ₽`;
}

function MenuLoadingOrError() {
  const { loading, error, reload } = useMenu();
  if (loading) return <LoadingState text="Сейчас откроем меню…" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return null;
}

function DishCard({ item }: { item: MenuItem }) {
  const { items, add } = useCart();
  return (
    <article className={`dish-card${item.isAvailable ? '' : ' unavailable'}`}>
      <Link className="dish-card-link" to={`/item/${item.id}`} aria-label={`Открыть блюдо ${item.name}`} onClick={hapticSelection}>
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
  if (!menu.categories.length) return <><h1>Меню</h1><p className="empty-state">Мы пока наполняем меню. Загляните чуть позже — скоро здесь появятся блюда.</p></>;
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
  if (!item) return <section><h1>Не нашли это блюдо</h1><p className="empty-state">Возможно, его уже убрали из меню.</p><Link to="/" onClick={hapticSelection}>Вернуться в меню</Link></section>;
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
  if (loading || error) return loading ? <LoadingState text="Подготовим вашу корзину…" /> : <ErrorState message={error} onRetry={reload} />;
  if (!menu) return <LoadingState text="Подготовим вашу корзину…" />;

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
    hapticImpact();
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
      hapticNotification('success');
      navigate(`/orders/${result.order.id}`, { replace: true });
    } catch (reason) {
      hapticNotification('error');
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
      {!lines.length ? <p className="empty-state">Пока здесь пусто. Добавьте что-нибудь вкусное из меню — и возвращайтесь оформить заказ.</p> : (
        <>
          <ul className="cart-list">
            {lines.map(({ item, qty }) => (
              <li className="cart-line" key={item.id}>
                <Link to={`/item/${item.id}`} onClick={hapticSelection}><span>{item.name}</span><small>{formatPrice(item.price)} за шт.</small></Link>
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
                <input type="radio" name="deliveryType" value="pickup" checked={deliveryType === 'pickup'} onChange={() => { hapticSelection(); setDeliveryType('pickup'); setAddress(''); setFieldErrors((current) => ({ ...current, address: '' })); }} />
                Самовывоз
              </label>
              <label className="choice-label">
                <input type="radio" name="deliveryType" value="delivery" checked={deliveryType === 'delivery'} onChange={() => { hapticSelection(); setDeliveryType('delivery'); }} />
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
                {inTelegram && tg.isVersionAtLeast('6.9') && <button className="secondary-button contact-button" type="button" onClick={() => { hapticSelection(); askPhone(); }}>Из Telegram</button>}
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
      <MainButton text={`Оформить заказ · ${formatPrice(total)}`} loadingText="Оформляем заказ…" onClick={() => void submitOrder()} disabled={!lines.length} loading={submitting} />
    </section>
  );
}

type OrderDetails = {
  id: number;
  customerName?: string;
  phone: string;
  deliveryType: 'delivery' | 'pickup';
  address: string | null;
  comment: string | null;
  status: string;
  total: number;
  createdAt: string;
  items: { itemId: number; name: string; price: number; qty: number }[];
  notifyError?: string | null;
};

function isTerminalOrder(order: OrderDetails) {
  return order.status === 'done' || order.status === 'completed' || order.status === 'cancelled';
}

function orderStatusLabel(order: Pick<OrderDetails, 'status' | 'deliveryType'>) {
  if (order.status === 'new') return { label: 'Новый', className: 'status-new' };
  if (order.status === 'accepted') return { label: 'Принят', className: 'status-accepted' };
  if (order.status === 'cooking' || order.status === 'preparing') return { label: 'Готовится', className: 'status-preparing' };
  if (order.status === 'delivering' || order.status === 'ready') {
    return { label: order.deliveryType === 'pickup' ? 'Готов к выдаче' : 'В пути', className: 'status-ready' };
  }
  if (order.status === 'completed' || order.status === 'done') return { label: 'Доставлен', className: 'status-completed' };
  if (order.status === 'cancelled') return { label: 'Отменён', className: 'status-cancelled' };
  return { label: order.status, className: 'status-unknown' };
}

function ResourceRefreshError({ message, onRetry, refreshing = false }: { message: string; onRetry: () => void; refreshing?: boolean }) {
  return (
    <div className="resource-refresh-error" role="status">
      <span>Не удалось обновить данные: {message}</span>
      <button className="secondary-button" type="button" onClick={() => { hapticSelection(); onRetry(); }} disabled={refreshing} aria-busy={refreshing}>
        {refreshing && <LoadingSpinner small />}{refreshing ? 'Обновляем…' : 'Попробовать ещё раз'}
      </button>
    </div>
  );
}

function OrdersScreen() {
  const loadOrders = useCallback((signal: AbortSignal) =>
    api<{ orders: OrderDetails[] }>('/api/orders', { signal }).then((response) => response.orders), []);
  const { data: orders, loading, error, reload, refreshing } = usePollingResource('my-orders', loadOrders);

  if (loading) return <LoadingState text="Собираем ваши заказы…" />;
  if (!orders) return <ErrorState message={error || 'Не удалось загрузить заказы'} onRetry={reload} />;

  return (
    <section>
      <h1>Мои заказы</h1>
      {error && <ResourceRefreshError message={error} onRetry={reload} refreshing={refreshing} />}
      {!orders.length ? <p className="empty-state">Пока заказов нет. Как только оформите первый, он появится здесь.</p> : (
        <ul className="orders-list">
          {orders.map((order) => {
            const status = orderStatusLabel(order);
            return (
              <li key={order.id}>
                <Link to={`/orders/${order.id}`} className="order-list-card" onClick={hapticSelection}>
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
  const { data: order, loading, error, reload, refreshing } = usePollingResource(`order:${id}`, loadOrder, 5000, isTerminalOrder);

  if (loading) return <LoadingState text="Открываем детали заказа…" />;
  if (!order) return <ErrorState message={error || 'Не получилось найти заказ'} onRetry={reload} />;
  const status = orderStatusLabel(order);
  return (
    <section className="order-page">
      <h1>Заказ №{order.id}</h1>
      {error && <ResourceRefreshError message={error} onRetry={reload} refreshing={refreshing} />}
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

const ORDER_STEPS: Record<string, { next: string; label: string }> = {
  new: { next: 'accepted', label: 'Принять заказ' },
  accepted: { next: 'cooking', label: 'Готовится' },
  cooking: { next: 'delivering', label: 'В путь' },
  delivering: { next: 'done', label: 'Доставлен' },
};

function OperatorOrdersScreen() {
  useBackButton(false);
  const [filter, setFilter] = useState('active');
  const [pendingOrderId, setPendingOrderId] = useState<number | null>(null);
  const load = useCallback((signal: AbortSignal) => api<{ orders: OrderDetails[] }>(`/api/orders?scope=all&status=${filter}`, { signal }).then((r) => r.orders), [filter]);
  const { data, loading, error, reload, refreshing } = usePollingResource(`operator-orders:${filter}`, load, 7000);
  const update = async (id: number, status: string) => {
    if (pendingOrderId !== null) return;
    hapticImpact();
    setPendingOrderId(id);
    try { await api(`/api/orders/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); hapticNotification('success'); reload(); }
    catch (reason) { hapticNotification('error'); window.alert(reason instanceof Error ? reason.message : 'Не удалось изменить заказ'); }
    finally { setPendingOrderId(null); }
  };
  if (loading) return <LoadingState text="Загружаем новые заказы…" />;
  if (!data) return <ErrorState message={error || 'Не удалось загрузить заказы'} onRetry={reload} />;
  const filters = [['active', 'Активные'], ['new', 'Новые'], ['accepted', 'Принятые'], ['cooking', 'Готовятся'], ['delivering', 'В пути'], ['done', 'Доставленные'], ['cancelled', 'Отменённые']];
  return <section><h1>Заказы</h1><div className="admin-chips">{filters.map(([value, label]) => <button key={value} type="button" className={filter === value ? 'selected' : ''} onClick={() => { hapticSelection(); setFilter(value); }}>{label}</button>)}</div>
    {error && <ResourceRefreshError message={error} onRetry={reload} refreshing={refreshing} />}
    {!data.length ? <p className="empty-state">Здесь пока тихо — новые заказы появятся автоматически.</p> : <ul className="admin-order-list">{data.map((order) => <li className="admin-order" key={order.id}>
      <header><strong>Заказ №{order.id}</strong><time>{new Date(order.createdAt).toLocaleString('ru-RU')}</time></header>
      <p>{order.items.map((item) => `${item.name} × ${item.qty}`).join(', ')}</p><p><strong>{formatPrice(order.total)}</strong> · {order.customerName || 'Клиент'}</p>
      <p><a href={`tel:${order.phone}`}>{order.phone}</a></p><p>{order.deliveryType === 'pickup' ? 'Самовывоз' : `Адрес: ${order.address || 'не указан'}`}</p>
      {order.comment && <p>Комментарий: {order.comment}</p>}
      {order.notifyError && <p className="notify-error">Бот не доставил уведомление: {order.notifyError}</p>}
      <div className="admin-actions">{ORDER_STEPS[order.status] && <button className="primary-button" type="button" disabled={pendingOrderId !== null} aria-busy={pendingOrderId === order.id} onClick={() => void update(order.id, ORDER_STEPS[order.status].next)}>{pendingOrderId === order.id && <LoadingSpinner small />}{pendingOrderId === order.id ? 'Сохраняем…' : ORDER_STEPS[order.status].label}</button>}{ORDER_STEPS[order.status] && <button className="secondary-button" type="button" disabled={pendingOrderId !== null} onClick={() => void update(order.id, 'cancelled')}>{pendingOrderId === order.id ? 'Сохраняем…' : 'Отменить'}</button>}</div>
    </li>)}</ul>}</section>;
}

function AdminMenuScreen() {
  useBackButton();
  const [version, setVersion] = useState(0);
  const [errorText, setErrorText] = useState('');
  const [saving, setSaving] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [newItem, setNewItem] = useState({ categoryId: '', name: '', description: '', photoUrl: '', price: '', isAvailable: true });
  const load = useCallback((signal: AbortSignal) => api<MenuData>('/api/menu?all=1', { signal }), []);
  const { data, loading, error, reload } = usePollingResource(`admin-menu:${version}`, load);
  const refresh = () => setVersion((v) => v + 1);
  const save = async (path: string, method: string, body: unknown) => {
    setSaving(true);
    hapticImpact();
    try { await api(path, { method, body: JSON.stringify(body) }); hapticNotification('success'); setErrorText(''); refresh(); return true; }
    catch (reason) { hapticNotification('error'); setErrorText(reason instanceof Error ? reason.message : 'Не удалось сохранить изменения'); return false; }
    finally { setSaving(false); }
  };
  if (loading) return <LoadingState text="Открываем редактор меню…" />;
  if (!data) return <ErrorState message={error || 'Не удалось загрузить меню'} onRetry={reload} />;
  return <section><h1>Управление меню</h1>{(errorText || error) && <p className="field-error" role="alert">{errorText || error}</p>}
    <h2>Категории</h2><ul className="admin-entity-list">{data.categories.map((category: Category) => <li key={category.id}>
      <input aria-label={`Название категории ${category.name}`} defaultValue={category.name} onBlur={(e) => { if (e.target.value.trim() && e.target.value !== category.name) void save(`/api/admin/categories/${category.id}`, 'PATCH', { name: e.target.value }); }} />
      <label>Порядок <input type="number" defaultValue={category.sort} onBlur={(e) => { const sort = Number(e.target.value); if (Number.isInteger(sort) && sort !== category.sort) void save(`/api/admin/categories/${category.id}`, 'PATCH', { sort }); }} /></label>
      <button className="secondary-button" type="button" disabled={saving} onClick={() => void save(`/api/admin/categories/${category.id}`, 'PATCH', { isHidden: !category.isHidden })}>{saving ? <><LoadingSpinner small /> Сохраняем…</> : category.isHidden ? 'Показать' : 'Скрыть'}</button>
    </li>)}</ul>
    <form className="admin-create" onSubmit={(e) => { e.preventDefault(); if (newCategory.trim()) void save('/api/admin/categories', 'POST', { name: newCategory.trim() }).then((ok) => { if (ok) setNewCategory(''); }); }}><h3>Новая категория</h3><input required value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="Название" /><button className="primary-button" disabled={saving}>{saving ? <><LoadingSpinner small /> Сохраняем…</> : 'Создать'}</button></form>
    <h2>Блюда</h2><ul className="admin-entity-list">{data.items.map((item: MenuItem) => <ItemEditor key={item.id} item={item} categories={data.categories} saving={saving} onSave={(body) => save(`/api/admin/items/${item.id}`, 'PATCH', body)} />)}</ul>
    <form className="admin-create" onSubmit={(e) => { e.preventDefault(); void save('/api/admin/items', 'POST', { ...newItem, categoryId: Number(newItem.categoryId), price: Number(newItem.price) }).then((ok) => { if (ok) setNewItem({ categoryId: '', name: '', description: '', photoUrl: '', price: '', isAvailable: true }); }); }}>
      <h3>Новое блюдо</h3><select required value={newItem.categoryId} onChange={(e) => setNewItem({ ...newItem, categoryId: e.target.value })}><option value="">Категория</option>{data.categories.filter((c) => !c.isHidden).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <input required placeholder="Название" value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} /><textarea placeholder="Описание" value={newItem.description} onChange={(e) => setNewItem({ ...newItem, description: e.target.value })} />
      <input type="number" min="0" required placeholder="Цена" value={newItem.price} onChange={(e) => setNewItem({ ...newItem, price: e.target.value })} /><input type="url" placeholder="Фото (HTTPS URL)" value={newItem.photoUrl} onChange={(e) => setNewItem({ ...newItem, photoUrl: e.target.value })} />
      <label><input type="checkbox" checked={newItem.isAvailable} onChange={(e) => setNewItem({ ...newItem, isAvailable: e.target.checked })} /> В наличии</label><button className="primary-button" disabled={saving}>{saving ? <><LoadingSpinner small /> Сохраняем…</> : 'Создать блюдо'}</button>
    </form></section>;
}

function ItemEditor({ item, categories, saving, onSave }: { item: MenuItem; categories: Category[]; saving: boolean; onSave: (body: Record<string, unknown>) => Promise<boolean> }) {
  const [draft, setDraft] = useState({ categoryId: item.categoryId, name: item.name, description: item.description || '', photoUrl: item.photoUrl || '', price: item.price, isAvailable: item.isAvailable, isHidden: item.isHidden, sort: item.sort });
  return <li className="admin-item-editor"><input aria-label="Название блюда" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /><select value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: Number(e.target.value) })}>{categories.map((c) => <option value={c.id} key={c.id}>{c.name}{c.isHidden ? ' (скрыта)' : ''}</option>)}</select>
    <textarea aria-label="Описание" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /><input aria-label="Цена" type="number" min="0" value={draft.price} onChange={(e) => setDraft({ ...draft, price: Number(e.target.value) })} /><input aria-label="HTTPS URL фото" value={draft.photoUrl} onChange={(e) => setDraft({ ...draft, photoUrl: e.target.value })} />
    <label><input type="checkbox" checked={draft.isAvailable} onChange={(e) => setDraft({ ...draft, isAvailable: e.target.checked })} /> В наличии</label><label><input type="checkbox" checked={draft.isHidden} onChange={(e) => setDraft({ ...draft, isHidden: e.target.checked })} /> Скрыто</label><label>Порядок<input aria-label="Порядок" type="number" value={draft.sort} onChange={(e) => setDraft({ ...draft, sort: Number(e.target.value) })} /></label>
    <button className="primary-button" type="button" disabled={saving} aria-busy={saving} onClick={() => void onSave(draft)}>{saving ? <><LoadingSpinner small /> Сохраняем…</> : 'Сохранить'}</button><button className="secondary-button" type="button" disabled={saving} onClick={() => void onSave({ isHidden: !draft.isHidden })}>{draft.isHidden ? 'Показать' : 'Скрыть'}</button></li>;
}

function AdminOnly({ isAdmin, children }: { isAdmin: boolean; children: ReactNode }) {
  return isAdmin ? <>{children}</> : <Navigate to="/" replace />;
}

function NavigationIcon({ name }: { name: 'menu' | 'orders' | 'operator' }) {
  if (name === 'menu') return <svg className="app-nav-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m3.5 10 8.5-7 8.5 7v10.5H14v-6h-4v6H3.5V10Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>;
  if (name === 'orders') return <svg className="app-nav-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="3.5" width="14" height="17" rx="2.5" stroke="currentColor" strokeWidth="1.7" /><path d="M9 8h6M9 12h6M9 16h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>;
  return <svg className="app-nav-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="7" width="17" height="13.5" rx="2.5" stroke="currentColor" strokeWidth="1.7" /><path d="M8 7V5.5A1.5 1.5 0 0 1 9.5 4h5A1.5 1.5 0 0 1 16 5.5V7M3.5 12h17M10 12v2h4v-2" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>;
}

function OperatorNav({ user }: { user: ApiUser }) {
  const location = useLocation();
  const [operatorMenuPath, setOperatorMenuPath] = useState<string | null>(null);
  const operatorMenuOpen = operatorMenuPath === location.pathname;
  const operatorMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!operatorMenuOpen) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (!operatorMenuRef.current?.contains(event.target as Node)) setOperatorMenuPath(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOperatorMenuPath(null);
    };
    document.addEventListener('pointerdown', closeOnOutsidePress);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePress);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [operatorMenuOpen]);

  return (
    <nav className="app-tabs" aria-label="Разделы приложения">
      <Link className={`app-nav-link${location.pathname === '/' || location.pathname.startsWith('/item/') ? ' is-active' : ''}`} to="/" aria-current={location.pathname === '/' || location.pathname.startsWith('/item/') ? 'page' : undefined} onClick={hapticSelection}>
        <NavigationIcon name="menu" /><span>Меню</span>
      </Link>
      <Link className={`app-nav-link${location.pathname.startsWith('/orders') ? ' is-active' : ''}`} to="/orders" aria-current={location.pathname.startsWith('/orders') ? 'page' : undefined} onClick={hapticSelection}>
        <NavigationIcon name="orders" /><span>Мои заказы</span>
      </Link>
      {user.isAdmin && (
        <div className="operator-menu-wrap" ref={operatorMenuRef}>
          <button
            className={`operator-menu-trigger${location.pathname.startsWith('/admin') ? ' is-active' : ''}`}
            type="button"
            aria-haspopup="menu"
            aria-expanded={operatorMenuOpen}
            aria-current={location.pathname.startsWith('/admin') ? 'page' : undefined}
            onClick={() => { hapticSelection(); setOperatorMenuPath((path) => path === location.pathname ? null : location.pathname); }}
          >
            <NavigationIcon name="operator" />
            <span className="operator-trigger-label">Оператор<svg className="operator-menu-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
          </button>
          {operatorMenuOpen && (
            <div className="operator-menu-popover" role="menu" aria-label="Разделы оператора">
              <Link role="menuitem" to="/admin" aria-current={location.pathname === '/admin' ? 'page' : undefined} onClick={() => { hapticSelection(); setOperatorMenuPath(null); }}><NavigationIcon name="orders" /><span>Заказы</span></Link>
              <Link role="menuitem" to="/admin/menu" aria-current={location.pathname === '/admin/menu' ? 'page' : undefined} onClick={() => { hapticSelection(); setOperatorMenuPath(null); }}><NavigationIcon name="menu" /><span>Меню</span></Link>
            </div>
          )}
        </div>
      )}
    </nav>
  );
}

function RouteNotFound() {
  return <section><h1>Страница не найдена</h1><Link to="/" onClick={hapticSelection}>Вернуться в меню</Link></section>;
}

function AppContent({ user }: { user: ApiUser }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { menu, loading } = useMenu();
  const total = useCartTotal(menu);
  const { items } = useCart();
  const count = useMemo(() => Object.values(items).reduce((sum, qty) => sum + qty, 0), [items]);
  const openCart = useCallback(() => { hapticSelection(); navigate('/cart'); }, [navigate]);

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
          <Route path="/admin" element={<AdminOnly isAdmin={user.isAdmin}><OperatorOrdersScreen /></AdminOnly>} />
          <Route path="/admin/menu" element={<AdminOnly isAdmin={user.isAdmin}><AdminMenuScreen /></AdminOnly>} />
          <Route path="*" element={<RouteNotFound />} />
        </Routes>
      </main>
      {location.pathname !== '/cart' && <MainButton kind="cart" text={`Корзина · ${formatPrice(total)}`} onClick={openCart} disabled={count === 0} loading={loading} />}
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
