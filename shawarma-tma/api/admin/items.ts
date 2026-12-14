import { HttpError, requireAdmin } from '../../server/auth.js';
import { sql } from '../../server/db.js';
import { json, readJson, withErrors } from '../../server/http.js';

export const POST = withErrors(async (req) => {
  requireAdmin(req);
  const body = await readJson(req);
  if (!Number.isSafeInteger(body.categoryId) || (body.categoryId as number) <= 0) throw new HttpError(400, 'Выберите категорию');
  if (typeof body.name !== 'string' || !body.name.trim()) throw new HttpError(400, 'Укажите название блюда');
  if (!Number.isSafeInteger(body.price) || (body.price as number) < 0) throw new HttpError(400, 'Цена должна быть целым числом не меньше нуля');
  for (const key of ['description', 'photoUrl']) if (body[key] !== undefined && body[key] !== null && typeof body[key] !== 'string') throw new HttpError(400, `${key} должен быть текстом`);
  for (const key of ['isAvailable', 'isHidden']) if (body[key] !== undefined && typeof body[key] !== 'boolean') throw new HttpError(400, `${key} должен быть логическим значением`);
  if (body.sort !== undefined && !Number.isInteger(body.sort)) throw new HttpError(400, 'Порядок должен быть целым числом');
  const category = await sql`select id from categories where id = ${body.categoryId} and is_hidden = false`;
  if (!category.length) throw new HttpError(400, 'Категория не найдена или скрыта');
  const [item] = await sql`insert into menu_items (category_id, name, description, photo_url, price, is_available, is_hidden, sort)
    values (${body.categoryId}, ${body.name.trim()}, ${body.description ?? null}, ${body.photoUrl ?? null}, ${body.price}, ${body.isAvailable ?? true}, ${body.isHidden ?? false}, ${body.sort ?? 0})
    returning id, category_id as "categoryId", name, description, photo_url as "photoUrl", price, is_available as "isAvailable", is_hidden as "isHidden", sort`;
  return json({ item }, 201);
});
