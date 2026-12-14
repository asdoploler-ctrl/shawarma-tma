import { authenticate, HttpError, requireAdmin } from '../../server/auth.js';
import { sql } from '../../server/db.js';
import { json, positiveId, readJson, withErrors } from '../../server/http.js';

function getId(req: Request) {
  const url = new URL(req.url);
  return positiveId(url.searchParams.get('id') ?? url.pathname.split('/').pop() ?? null);
}

const selectOrder = `select o.id, o.tg_user_id as "tgUserId", o.customer_name as "customerName", o.phone,
  o.delivery_type as "deliveryType", o.address, o.comment, o.status, o.total,
  o.created_at as "createdAt", o.updated_at as "updatedAt",
  coalesce((select json_agg(json_build_object('itemId', oi.item_id, 'name', oi.name, 'price', oi.price, 'qty', oi.qty) order by oi.item_id)
    from order_items oi where oi.order_id = o.id), '[]'::json) as items from orders o`;

export const GET = withErrors(async (req) => {
  const user = authenticate(req);
  const id = getId(req);
  const rows = user.isAdmin
    ? await sql`${sql.unsafe(selectOrder)} where o.id = ${id}`
    : await sql`${sql.unsafe(selectOrder)} where o.id = ${id} and o.tg_user_id = ${user.id}`;
  if (!rows.length) throw new HttpError(404, 'Заказ не найден');
  return json({ order: rows[0] });
});

export const PATCH = withErrors(async (req) => {
  const user = authenticate(req);
  const id = getId(req);
  const body = await readJson(req);
  const valid = ['new', 'accepted', 'preparing', 'ready', 'completed', 'cancelled'];
  if (typeof body.status !== 'string' || !valid.includes(body.status)) throw new HttpError(400, 'Неизвестный статус заказа');
  let result;
  if (user.isAdmin) {
    result = await sql`update orders set status = ${body.status}, updated_at = now() where id = ${id} returning id`;
  } else {
    if (body.status !== 'cancelled') throw new HttpError(403, 'Клиент может только отменить свой новый заказ');
    result = await sql`update orders set status = 'cancelled', updated_at = now() where id = ${id} and tg_user_id = ${user.id} and status = 'new' returning id`;
    if (!result.length) {
      const owned = await sql`select status from orders where id = ${id} and tg_user_id = ${user.id}`;
      if (!owned.length) throw new HttpError(404, 'Заказ не найден');
      throw new HttpError(409, 'Заказ уже нельзя отменить');
    }
  }
  if (!result.length) throw new HttpError(404, 'Заказ не найден');
  const [order] = await sql`${sql.unsafe(selectOrder)} where o.id = ${id}`;
  return json({ order });
});
