import { authenticate, HttpError } from '../server/auth.js';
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
    : await sql`select mi.id, mi.category_id as "categoryId", mi.name, mi.description, mi.photo_url as "photoUrl", mi.price, mi.is_available as "isAvailable", mi.is_hidden as "isHidden", mi.sort
      from menu_items mi join categories c on c.id = mi.category_id
      where mi.is_hidden = false and c.is_hidden = false order by mi.sort, mi.id`;
  return json({ categories, items });
});
