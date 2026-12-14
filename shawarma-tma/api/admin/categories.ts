import { HttpError, requireAdmin } from '../../server/auth.js';
import { sql } from '../../server/db.js';
import { json, readJson, withErrors } from '../../server/http.js';

export const POST = withErrors(async (req) => {
  requireAdmin(req);
  const body = await readJson(req);
  if (typeof body.name !== 'string' || !body.name.trim()) throw new HttpError(400, 'Укажите название категории');
  if (body.sort !== undefined && !Number.isInteger(body.sort)) throw new HttpError(400, 'Порядок должен быть целым числом');
  const [category] = await sql`insert into categories (name, sort) values (${body.name.trim()}, ${body.sort ?? 0}) returning id, name, sort, is_hidden as "isHidden"`;
  return json({ category }, 201);
});
