import { authenticate, requireAdmin, HttpError } from '../server/auth.js';
import { sql } from '../server/db.js';
import { json, withErrors } from '../server/http.js';

export const GET = withErrors(async (req) => {
  const user = authenticate(req);
  const all = new URL(req.url).searchParams.get('all') === '1';
  if (all && !user.isAdmin) throw new HttpError(403, 'Недостаточно прав');
  const categories = all
    ? await sql`select id, name, sort, is_hidden as "isHidden" from categories order by sort, id`
    : await sql`select id, name, sort, is_hidden as "isHidden" from categories where is_hidden = false order by sort, id`;
  const items = all
    ? await sql`select id, category_id as "categoryId", name, description, photo_url as "photoUrl", price, is_available as "isAvailable", is_hidden as "isHidden", sort from menu_items order by sort, id`
    : await sql`select id, category_id as "categoryId", name, description, photo_url as "photoUrl", price, is_available as "isAvailable", is_hidden as "isHidden", sort from menu_items where is_hidden = false order by sort, id`;
  return json({ categories, items });
});
