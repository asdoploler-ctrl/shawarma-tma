import { HttpError, requireAdmin } from '../../../server/auth.js';
import { sql } from '../../../server/db.js';
import { json, positiveId, readJson, withErrors } from '../../../server/http.js';

export const PATCH = withErrors(async (req) => {
  requireAdmin(req);
  const url = new URL(req.url);
  const id = positiveId(url.searchParams.get('id') ?? url.pathname.split('/').pop() ?? null);
  const body = await readJson(req);
  const fields: string[] = [];
  const values: unknown[] = [];
  const add = (column: string, value: unknown) => { values.push(value); fields.push(`${column} = $${values.length}`); };
  if (body.categoryId !== undefined) {
    if (!Number.isSafeInteger(body.categoryId) || (body.categoryId as number) <= 0) throw new HttpError(400, 'Выберите категорию');
    // An existing dish inside a hidden category must remain editable. Hiding
    // the category already controls whether clients can see its dishes.
    const category = await sql`select id from categories where id = ${body.categoryId}`;
    if (!category.length) throw new HttpError(400, 'Категория не найдена');
    add('category_id', body.categoryId);
  }
  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) throw new HttpError(400, 'Название не может быть пустым');
    add('name', body.name.trim());
  }
  if (body.price !== undefined) {
    if (!Number.isSafeInteger(body.price) || (body.price as number) < 0) throw new HttpError(400, 'Цена должна быть целым числом не меньше нуля');
    add('price', body.price);
  }
  for (const [key, column] of [['description', 'description'], ['photoUrl', 'photo_url']] as const) {
    if (body[key] !== undefined) {
      if (body[key] !== null && typeof body[key] !== 'string') throw new HttpError(400, `${key} должен быть текстом`);
      if (key === 'photoUrl' && typeof body[key] === 'string' && body[key].trim()) {
        let photo: URL;
        try { photo = new URL(body[key].trim()); } catch { throw new HttpError(400, 'Фото должно быть корректной HTTPS-ссылкой'); }
        if (photo.protocol !== 'https:') throw new HttpError(400, 'Фото должно быть HTTPS-ссылкой');
      }
      add(column, key === 'photoUrl' && typeof body[key] === 'string' ? body[key].trim() || null : body[key]);
    }
  }
  for (const [key, column] of [['isAvailable', 'is_available'], ['isHidden', 'is_hidden']] as const) {
    if (body[key] !== undefined) {
      if (typeof body[key] !== 'boolean') throw new HttpError(400, `${key} должен быть логическим значением`);
      add(column, body[key]);
    }
  }
  if (body.sort !== undefined) {
    if (!Number.isInteger(body.sort)) throw new HttpError(400, 'Порядок должен быть целым числом');
    add('sort', body.sort);
  }
  if (!fields.length) throw new HttpError(400, 'Нет полей для изменения');
  values.push(id);
  const rows = await sql.query(`update menu_items set ${fields.join(', ')} where id = $${values.length} returning id, category_id as "categoryId", name, description, photo_url as "photoUrl", price, is_available as "isAvailable", is_hidden as "isHidden", sort`, values);
  if (!rows.length) throw new HttpError(404, 'Блюдо не найдено');
  return json({ item: rows[0] });
});
