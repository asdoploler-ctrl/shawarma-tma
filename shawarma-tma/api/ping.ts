import { sql } from '../server/db.js'; // .js, хотя файл db.ts — так требует ESM в Node
import { authenticate } from '../server/auth.js';
import { withErrors, json } from '../server/http.js';

export const GET = withErrors(async (req) => {
  authenticate(req);
  const [row] = await sql`select now() as now, count(*)::int as items from menu_items`;
  return json(row);
});
