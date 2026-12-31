import type { D1Database } from '@cloudflare/workers-types';
import { Db, type Statement, type Value } from './db';

export class D1Db extends Db {
  constructor(private readonly d1: D1Database) {
    super();
  }

  async all<T>(sql: string, ...values: Value[]) {
    return (await this.d1.prepare(sql).bind(...values).all<T>()).results;
  }

  async batch(statements: Statement[]) {
    const results = await this.d1.batch(statements.map(([sql, ...values]) => this.d1.prepare(sql).bind(...values)));
    return results.map((result) => result.meta.changes);
  }
}
