import { neon } from '@neondatabase/serverless';
import { env } from 'node:process';

const databaseUrl = env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('Не задана переменная окружения DATABASE_URL');
}

export const sql = neon(databaseUrl);