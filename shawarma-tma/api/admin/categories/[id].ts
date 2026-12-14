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
  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) throw new HttpError(400, 'Название не может быть пустым');
    values.push(body.name.trim()); fields.push(`name = $${values.length}`);
  }
  if (body.sort !== undefined) {
    if (!Number.isInteger(body.sort)) throw new HttpError(400, 'Порядок должен быть целым числом');
    values.push(body.sort); fields.push(`sort = $${values.length}`);
  }
  if (body.isHidden !== undefined) {
    if (typeof body.isHidden !== 'boolean') throw new HttpError(400, 'isHidden должен быть логическим значением');
    values.push(body.isHidden); fields.push(`is_hidden = $${values.length}`);
  }
  if (!fields.length) throw new HttpError(400, 'Нет полей для изменения');
  values.push(id);
  const rows = await sql.query(`update categories set ${fields.join(', ')} where id = $${values.length} returning id, name, sort, is_hidden as "isHidden"`, values);
  if (!rows.length) throw new HttpError(404, 'Категория не найдена');
  return json({ category: rows[0] });
});
