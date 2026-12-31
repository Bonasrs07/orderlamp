import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Db, type Statement, type Value } from './db';

export class SqliteDb extends Db {
  private readonly sqlite: DatabaseSync;

  constructor(file: string, migrationsFolder: string) {
    super();
    this.sqlite = new DatabaseSync(file);
    this.sqlite.exec('create table if not exists applied_migrations (name text primary key)');
    const applied = new Set(this.sqlite.prepare('select name from applied_migrations').all().map((row) => row.name));
    for (const name of readdirSync(migrationsFolder).filter((n) => n.endsWith('.sql')).sort()) {
      if (applied.has(name)) continue;
      this.sqlite.exec('begin');
      this.sqlite.exec(readFileSync(join(migrationsFolder, name), 'utf8'));
      this.sqlite.prepare('insert into applied_migrations values (?)').run(name);
      this.sqlite.exec('commit');
    }
  }

  async all<T>(sql: string, ...values: Value[]) {
    return this.sqlite.prepare(sql).all(...values) as T[];
  }

  async batch(statements: Statement[]) {
    this.sqlite.exec('begin immediate');
    try {
      const changes = statements.map(([sql, ...values]) => Number(this.sqlite.prepare(sql).run(...values).changes));
      this.sqlite.exec('commit');
      return changes;
    } catch (error) {
      this.sqlite.exec('rollback');
      throw error;
    }
  }
}
