import pg from 'pg';
import type { Database, QueryResult, SqlClient } from './database';

const { Pool } = pg;

class PgClient implements SqlClient {
  constructor(private readonly client: pg.Pool | pg.PoolClient) {}

  async query<T>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const result = await this.client.query(sql, params);
    return { rows: result.rows as T[], rowCount: result.rowCount ?? 0 };
  }

  async exec(sql: string): Promise<void> {
    await this.client.query(sql);
  }
}

export class PgDatabase implements Database {
  readonly kind = 'postgres' as const;
  private readonly root: PgClient;

  private constructor(private readonly pool: pg.Pool) {
    this.root = new PgClient(pool);
  }

  static async create(connectionString: string): Promise<PgDatabase> {
    const pool = new Pool({ connectionString, max: 12 });
    await pool.query('SELECT 1');
    return new PgDatabase(pool);
  }

  query<T>(sql: string, params?: unknown[]): Promise<QueryResult<T>> {
    return this.root.query<T>(sql, params);
  }

  exec(sql: string): Promise<void> {
    return this.root.exec(sql);
  }

  async transaction<T>(fn: (tx: SqlClient) => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        const result = await fn(new PgClient(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        lastError = error;
        const code = (error as { code?: string }).code;
        if (code !== '40001' && code !== '40P01') throw error;
      } finally {
        client.release();
      }
    }
    throw lastError;
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
