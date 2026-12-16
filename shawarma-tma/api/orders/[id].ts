import { authenticate, HttpError, requireAdmin } from '../../server/auth.js';
import { sql } from '../../server/db.js';
import { json, positiveId, readJson, withErrors } from '../../server/http.js';
import { env } from 'node:process';

function getId(req: Request) {
  const url = new URL(req.url);
  return positiveId(url.searchParams.get('id') ?? url.pathname.split('/').pop() ?? null);
}

const selectOrder = `select o.id, o.tg_user_id as "tgUserId", o.customer_name as "customerName", o.phone,
  o.delivery_type as "deliveryType", o.address, o.comment, o.status, o.total,
  o.created_at as "createdAt", o.updated_at as "updatedAt", o.notify_error as "notifyError",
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
  const valid = ['new', 'accepted', 'cooking', 'delivering', 'done', 'cancelled'];
  if (typeof body.status !== 'string' || !valid.includes(body.status)) throw new HttpError(400, 'Неизвестный статус заказа');
  // This endpoint also supports the stage 9 client cancellation flow. Every
  // operator status transition must pass the explicit admin guard.
  if (body.status !== 'cancelled' || user.isAdmin) requireAdmin(req);
  let result;
  if (user.isAdmin) {
    result = await sql`update orders set status = ${body.status}, updated_at = now() where id = ${id} and status not in ('done', 'cancelled') returning id, tg_user_id as "tgUserId"`;
    if (!result.length) {
      const exists = await sql`select id from orders where id = ${id}`;
      if (!exists.length) throw new HttpError(404, 'Заказ не найден');
      throw new HttpError(409, 'Закрытый заказ изменить нельзя');
    }
  } else {
    if (body.status !== 'cancelled') throw new HttpError(403, 'Клиент может только отменить свой новый заказ');
    result = await sql`update orders set status = 'cancelled', updated_at = now() where id = ${id} and tg_user_id = ${user.id} and status = 'new' returning id, tg_user_id as "tgUserId"`;
    if (!result.length) {
      const owned = await sql`select status from orders where id = ${id} and tg_user_id = ${user.id}`;
      if (!owned.length) throw new HttpError(404, 'Заказ не найден');
      throw new HttpError(409, 'Заказ уже нельзя отменить');
    }
  }
  if (!result.length) throw new HttpError(404, 'Заказ не найден');
  const labels: Record<string, string> = { new: 'новый', accepted: 'принят', cooking: 'готовится', delivering: 'в пути', done: 'доставлен', cancelled: 'отменён' };
  let notifyError: string | null = null;
  const token = env.BOT_TOKEN;
  if (!token) notifyError = 'На сервере не настроен BOT_TOKEN';
  else {
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: result[0].tgUserId, text: `Заказ №${id}: ${labels[body.status]}` }),
        signal: AbortSignal.timeout(5000),
      });
      const data = await response.json() as { ok?: boolean; description?: string };
      if (!response.ok || !data.ok) notifyError = data.description || `Telegram вернул HTTP ${response.status}`;
    } catch (error) {
      notifyError = error instanceof Error ? error.message : 'Не удалось отправить уведомление';
    }
  }
  await sql`update orders set notify_error = ${notifyError} where id = ${id}`;
  const [order] = await sql`${sql.unsafe(selectOrder)} where o.id = ${id}`;
  return json({ order });
});
