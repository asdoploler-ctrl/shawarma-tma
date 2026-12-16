import { authenticate, HttpError, requireAdmin } from '../server/auth.js';
import { sql } from '../server/db.js';
import { json, readJson, withErrors } from '../server/http.js';
import { env } from 'node:process';
import { sendTelegramMessage } from '../server/telegram.js';

async function notifyOperators(order: Record<string, unknown>) {
  const operatorIds = [...new Set((env.ADMIN_IDS ?? '')
    .split(',')
    .map((value) => Number(value.trim()))
    .filter((id) => Number.isSafeInteger(id) && id > 0))];
  if (!operatorIds.length) {
    console.error('[orders] cannot notify operators: ADMIN_IDS is empty or invalid');
    return;
  }

  const lines = Array.isArray(order.items)
    ? order.items.map((item) => {
      const row = item as { name?: unknown; qty?: unknown };
      return `• ${String(row.name ?? 'Блюдо')} × ${String(row.qty ?? 1)}`;
    })
    : [];
  const delivery = order.deliveryType === 'pickup'
    ? 'Самовывоз'
    : `Доставка: ${String(order.address ?? 'адрес не указан')}`;
  const text = [
    `🛎 Новый заказ №${String(order.id)}`,
    `Клиент: ${String(order.customerName || 'Имя не указано')}`,
    `Телефон: ${String(order.phone ?? 'не указан')}`,
    delivery,
    ...lines,
    `Итого: ${String(order.total)} ₽`,
    order.comment ? `Комментарий: ${String(order.comment)}` : '',
  ].filter(Boolean).join('\n');

  await Promise.all(operatorIds.map(async (operatorId) => {
    const result = await sendTelegramMessage(operatorId, text);
    if (!result.ok) console.error('[orders] operator notification failed', { orderId: order.id, operatorId, error: result.error });
  }));
}

const orderListSelect = `select o.id, o.tg_user_id as "tgUserId", o.customer_name as "customerName", o.phone,
  o.delivery_type as "deliveryType", o.address, o.comment, o.status, o.total,
  o.created_at as "createdAt", o.updated_at as "updatedAt", o.notify_error as "notifyError" from orders o`;

export const GET = withErrors(async (req) => {
  const user = authenticate(req);
  const params = new URL(req.url).searchParams;
  const scope = params.get('scope');
  if (scope && scope !== 'all') throw new HttpError(400, 'Недопустимая область заказов');
  if (scope === 'all') requireAdmin(req);
  const status = params.get('status');
  const statuses = ['new', 'accepted', 'cooking', 'delivering', 'done', 'cancelled'];
  if (status && status !== 'active' && !statuses.includes(status)) throw new HttpError(400, 'Неизвестный статус заказа');
  const rows = scope === 'all'
    ? status === 'active'
      ? await sql`${sql.unsafe(orderListSelect)} where o.status in ('new','accepted','cooking','delivering') order by o.created_at desc`
      : status
        ? await sql`${sql.unsafe(orderListSelect)} where o.status = ${status} order by o.created_at desc`
        : await sql`${sql.unsafe(orderListSelect)} order by o.created_at desc`
    : status === 'active'
      ? await sql`${sql.unsafe(orderListSelect)} where o.tg_user_id = ${user.id} and o.status in ('new','accepted','cooking','delivering') order by o.created_at desc`
      : status
        ? await sql`${sql.unsafe(orderListSelect)} where o.tg_user_id = ${user.id} and o.status = ${status} order by o.created_at desc`
        : await sql`${sql.unsafe(orderListSelect)} where o.tg_user_id = ${user.id} order by o.created_at desc`;
  if (!rows.length) return json({ orders: [] });

  const ids = rows.map((order) => order.id as number);
  const items = await sql`select order_id as "orderId", item_id as "itemId", name, price, qty
    from order_items where order_id = any(${ids}::int[]) order by order_id, item_id`;
  const itemsByOrder = new Map<number, typeof items>();
  for (const item of items) {
    const orderItems = itemsByOrder.get(item.orderId) ?? [];
    orderItems.push(item);
    itemsByOrder.set(item.orderId, orderItems);
  }
  return json({ orders: rows.map((order) => ({ ...order, items: itemsByOrder.get(order.id) ?? [] })) });
});

export const POST = withErrors(async (req) => {
  const user = authenticate(req);
  const body = await readJson(req);
  if (!Array.isArray(body.items) || body.items.length === 0) throw new HttpError(400, 'Корзина пуста');
  if (body.items.length > 30) throw new HttpError(400, 'В заказе может быть не больше 30 позиций');
  const items = body.items.map((raw) => {
    if (typeof raw !== 'object' || raw === null) throw new HttpError(400, 'Некорректная позиция');
    const row = raw as Record<string, unknown>;
    if (!Number.isSafeInteger(row.itemId) || (row.itemId as number) <= 0 || (row.itemId as number) > 2147483647)
      throw new HttpError(400, 'Неверный номер блюда');
    if (!Number.isSafeInteger(row.qty) || (row.qty as number) < 1 || (row.qty as number) > 50)
      throw new HttpError(400, 'Количество блюда должно быть от 1 до 50');
    return { itemId: row.itemId as number, qty: row.qty as number };
  });
  if (new Set(items.map((x) => x.itemId)).size !== items.length) throw new HttpError(400, 'Повторяющиеся блюда в корзине');
  if (body.deliveryType !== 'pickup' && body.deliveryType !== 'delivery') throw new HttpError(400, 'Выберите способ получения');
  const address = typeof body.address === 'string' ? body.address.trim() : '';
  if (body.deliveryType === 'delivery' && address.length < 5) throw new HttpError(400, 'Адрес доставки должен содержать не меньше 5 символов');
  if (typeof body.phone !== 'string') throw new HttpError(400, 'Укажите телефон');
  const phone = body.phone.replace(/[^\d+]/g, '');
  if (!/^\+?\d{10,15}$/.test(phone)) throw new HttpError(400, 'Введите корректный телефон: от 10 до 15 цифр, можно с + в начале');
  if (body.comment !== undefined && typeof body.comment !== 'string') throw new HttpError(400, 'Комментарий должен быть текстом');
  const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
  if (comment.length > 500) throw new HttpError(400, 'Комментарий должен быть не длиннее 500 символов');

  const ids = items.map((item) => item.itemId);
  const quantities = items.map((item) => item.qty);
  const [result] = await sql`
    with requested as (
      select * from unnest(${ids}::int[], ${quantities}::int[]) as request(item_id, qty)
    ), priced as (
      select requested.item_id, requested.qty, mi.id, mi.name, mi.price, mi.is_available, mi.is_hidden,
        c.is_hidden as category_is_hidden
      from requested left join menu_items mi on mi.id = requested.item_id
        left join categories c on c.id = mi.category_id
    ), unavailable as (
      select coalesce(
        array_agg(coalesce(name, 'Блюдо #' || item_id::text) order by item_id)
          filter (where id is null or is_available = false or is_hidden = true or category_is_hidden = true),
        array[]::text[]
      ) as names
      from priced
    ), new_order as (
      insert into orders (tg_user_id, customer_name, phone, delivery_type, address, comment, total)
      select ${user.id}, ${user.firstName}, ${phone}, ${body.deliveryType},
        case when ${body.deliveryType} = 'delivery' then ${address} else null end,
        ${comment || null},
        sum(priced.price * priced.qty)::int
      from priced
      where priced.id is not null and priced.is_available = true and priced.is_hidden = false
        and priced.category_is_hidden = false
        and cardinality((select names from unavailable)) = 0
      having count(*) = ${items.length}
      returning *
    ), saved_items as (
      insert into order_items (order_id, item_id, name, price, qty)
      select new_order.id, priced.id, priced.name, priced.price, priced.qty
      from new_order cross join priced
      returning order_id, item_id, name, price, qty
    )
    select new_order.id, new_order.tg_user_id as "tgUserId", new_order.customer_name as "customerName",
      new_order.phone, new_order.delivery_type as "deliveryType", new_order.address, new_order.comment,
      new_order.status, new_order.total, new_order.created_at as "createdAt", new_order.updated_at as "updatedAt",
      coalesce((select json_agg(json_build_object('itemId', item_id, 'name', name, 'price', price, 'qty', qty) order by item_id)
        from saved_items), '[]'::json) as items,
      unavailable.names, (select count(*)::int from saved_items) as "savedCount"
    from unavailable left join new_order on true`;
  if (!result.id) {
    const names = Array.isArray(result.names) ? result.names.join(', ') : 'одно из блюд';
    throw new HttpError(409, `Больше недоступно: ${names}`);
  }
  if (result.savedCount !== items.length) throw new HttpError(500, 'Не удалось сохранить позиции заказа');
  const order = Object.fromEntries(Object.entries(result).filter(([key]) => key !== 'names' && key !== 'savedCount'));
  await notifyOperators(order);
  return json({ order }, 201);
});
