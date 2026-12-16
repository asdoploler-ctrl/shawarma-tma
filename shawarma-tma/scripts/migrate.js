import { neon } from '@neondatabase/serverless';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('Не задан DATABASE_URL. Сначала выполните npx vercel env pull .env.');
  process.exit(1);
}

const sql = neon(databaseUrl);
const migrationsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../db/migrations');

await sql`create table if not exists schema_migrations (
  filename text primary key,
  applied_at timestamptz not null default now()
)`;

const recordedRows = await sql`select filename from schema_migrations`;
const applied = new Set(recordedRows.map((row) => row.filename));
const files = (await readdir(migrationsDir))
  .filter((name) => /^\d+_[\w-]+\.sql$/.test(name))
  .sort();

for (const filename of files) {
  if (applied.has(filename)) continue;

  // Adopt a database created before the migration runner was added.
  if (filename === '001_init.sql') {
    const [tables] = await sql`select
      to_regclass('public.categories') is not null as categories,
      to_regclass('public.menu_items') is not null as menu_items,
      to_regclass('public.orders') is not null as orders,
      to_regclass('public.order_items') is not null as order_items`;
    if (tables.categories && tables.menu_items && tables.orders && tables.order_items) {
      await sql`insert into schema_migrations (filename) values (${filename}) on conflict do nothing`;
      applied.add(filename);
      console.log(`Принята существующая схема: ${filename}`);
      continue;
    }
  }

  const contents = await readFile(resolve(migrationsDir, filename), 'utf8');
  const statements = contents.split(';').map((statement) => statement.trim()).filter(Boolean);
  for (const statement of statements) await sql.query(statement);
  await sql`insert into schema_migrations (filename) values (${filename}) on conflict do nothing`;
  applied.add(filename);
  console.log(`Применена миграция: ${filename}`);
}

console.log('Миграции завершены.');
