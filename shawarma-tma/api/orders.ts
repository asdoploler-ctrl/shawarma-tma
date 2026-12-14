import { authenticate, HttpError, requireAdmin } from '../server/auth.js';
import { sql } from '../server/db.js';
import { json, readJson, withErrors } from '../server/http.js';

const orderSelect = `select o.id, o.tg_user_id as "tgUserId", o.customer_name as "customerName", o.phone,
  o.delivery_type as "deliveryType", o.address, o.comment, o.status, o.total,
  o.created_at as "createdAt", o.updated_at as "updatedAt",
  coalesce((select json_agg(json_build_object('itemId', oi.item_id, 'name', oi.name, 'price', oi.price, 'qty', oi.qty) order by oi.item_id)
    from order_items oi where oi.order_id = o.id), '[]'::json) as items from orders o`;

export const GET = withErrors(async (req) => {
  const user = authenticate(req);
  const params = new URL(req.url).searchParams;
  const scope = params.get('scope');
  if (scope && scope !== 'all') throw new HttpError(400, 'Недопустимая область заказов');
  if (scope === 'all') requireAdmin(req);
  const status = params.get('status');
  const statuses = ['new', 'accepted', 'preparing', 'ready', 'completed', 'cancelled'];
  if (status && status !== 'active' && !statuses.includes(status)) throw new HttpError(400, 'Неизвестный статус заказа');
  const rows = scope === 'all'
    ? status === 'active'
      ? await sql`${sql.unsafe(orderSelect)} where o.status in ('new','accepted','preparing','ready') order by o.created_at desc`
      : status
        ? await sql`${sql.unsafe(orderSelect)} where o.status = ${status} order by o.created_at desc`
        : await sql`${sql.unsafe(orderSelect)} order by o.created_at desc`
    : status === 'active'
      ? await sql`${sql.unsafe(orderSelect)} where o.tg_user_id = ${user.id} and o.status in ('new','accepted','preparing','ready') order by o.created_at desc`
      : status
        ? await sql`${sql.unsafe(orderSelect)} where o.tg_user_id = ${user.id} and o.status = ${status} order by o.created_at desc`
        : await sql`${sql.unsafe(orderSelect)} where o.tg_user_id = ${user.id} order by o.created_at desc`;
  return json({ orders: rows });
});

export const POST = withErrors(async (req) => {
  const user = authenticate(req);
  const body = await readJson(req);
  if (!Array.isArray(body.items) || body.items.length === 0) throw new HttpError(400, 'Корзина пуста');
  if (body.items.length > 100) throw new HttpError(400, 'Слишком много позиций');
  const items = body.items.map((raw) => {
    if (typeof raw !== 'object' || raw === null) throw new HttpError(400, 'Некорректная позиция');
    const row = raw as Record<string, unknown>;
    if (!Number.isSafeInteger(row.itemId) || (row.itemId as number) <= 0 || !Number.isSafeInteger(row.qty) || (row.qty as number) <= 0 || (row.qty as number) > 99)
      throw new HttpError(400, 'Некорректное блюдо или количество');
    return { itemId: row.itemId as number, qty: row.qty as number };
  });
  if (new Set(items.map((x) => x.itemId)).size !== items.length) throw new HttpError(400, 'Повторяющиеся блюда в корзине');
  if (typeof body.phone !== 'string' || !body.phone.trim()) throw new HttpError(400, 'Укажите телефон');
  if (body.deliveryType !== 'pickup' && body.deliveryType !== 'delivery') throw new HttpError(400, 'Выберите способ получения');
  const address = typeof body.address === 'string' ? body.address.trim() : '';
  if (body.deliveryType === 'delivery' && !address) throw new HttpError(400, 'Укажите адрес доставки');
  if (body.comment !== undefined && typeof body.comment !== 'string') throw new HttpError(400, 'Комментарий должен быть текстом');

  const ids = items.map((x) => x.itemId);
  const available = await sql`select id from menu_items where id = any(${ids}) and is_available = true and is_hidden = false`;
  if (available.length !== items.length) throw new HttpError(409, 'Одно из блюд больше недоступно');

  const payload = JSON.stringify(items);
  const created = await sql`
    with requested as (
      select * from jsonb_to_recordset(${payload}::jsonb) as x("itemId" int, qty int)
    ), new_order as (
      insert into orders (tg_user_id, customer_name, phone, delivery_type, address, comment, total)
      select ${user.id}, ${user.firstName}, ${body.phone.trim()}, ${body.deliveryType},
        case when ${body.deliveryType} = 'delivery' then ${address} else null end,
        ${typeof body.comment === 'string' ? body.comment.trim() : null},
        sum(mi.price * requested.qty)
      from requested join menu_items mi on mi.id = requested."itemId"
      where mi.is_available = true and mi.is_hidden = false
      having count(*) = ${items.length}
      returning *
    ), saved_items as (
      insert into order_items (order_id, item_id, name, price, qty)
      select new_order.id, mi.id, mi.name, mi.price, requested.qty
      from new_order cross join requested join menu_items mi on mi.id = requested."itemId"
      returning order_id
    ) select id from new_order`;
  if (!created.length) throw new HttpError(409, 'Одно из блюд больше недоступно');
  const [order] = await sql`${sql.unsafe(orderSelect)} where o.id = ${created[0].id}`;
  return json({ order }, 201);
});
