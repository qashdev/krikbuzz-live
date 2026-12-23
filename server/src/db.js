import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { config } from './config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
pool.on('error', (err) => console.error('idle database connection failed:', err.message));

export const query = (sql, params) => pool.query(sql, params);

// Runs fn inside a transaction: everything it writes is saved, or nothing is.
export async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function migrate() {
  await query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
}
