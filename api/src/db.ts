export type Value = string | number | null;
export type Statement = [sql: string, ...values: Value[]];

/**
 * The few calls this app needs from a database. Two versions exist: Cloudflare D1 online, SQLite in Docker and in tests.
 * `batch` runs every statement in one transaction and returns how many rows each one changed.
 */
export abstract class Db {
  abstract all<T>(sql: string, ...values: Value[]): Promise<T[]>;
  abstract batch(statements: Statement[]): Promise<number[]>;

  async get<T>(sql: string, ...values: Value[]): Promise<T | undefined> {
    return (await this.all<T>(sql, ...values))[0];
  }

  async run(sql: string, ...values: Value[]): Promise<number> {
    return (await this.batch([[sql, ...values]]))[0]!;
  }
}

/** True when the error comes from a unique index on the given table. */
export const isDuplicate = (error: unknown, table: string) =>
  error instanceof Error && error.message.includes(`UNIQUE constraint failed: ${table}.`);
