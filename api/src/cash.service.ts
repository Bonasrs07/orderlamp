import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { Db, isDuplicate } from './db';
import type { Session } from './session';

interface CashRow { id: string; opened_at: string; opening_float_cents: number; closed_at: string | null; expected_cents: number | null; counted_cents: number | null }

@Injectable()
export class CashService {
  constructor(@Inject(Db) private readonly db: Db) {}

  async current({ workspace }: Session) {
    const [open, last] = await Promise.all([
      this.db.get<CashRow>('select * from cash_sessions where workspace_id = ? and closed_at is null', workspace),
      this.db.get<CashRow>('select * from cash_sessions where workspace_id = ? and closed_at is not null order by closed_at desc limit 1', workspace),
    ]);
    const received = open
      ? await this.db.all('select method, count(*) as payments, sum(amount_cents) as amount_cents from payments where cash_session_id = ? group by method order by method', open.id)
      : [];
    const openTables = open
      ? (await this.db.get<{ n: number }>(`select count(*) as n from orders where cash_session_id = ? and status = 'open'`, open.id))!.n
      : 0;
    return {
      // The expected amount stays out on purpose: the cashier counts the drawer first.
      open: open ? { opened_at: open.opened_at, opening_float_cents: open.opening_float_cents, open_tables: openTables, received } : null,
      last: last ? { closed_at: last.closed_at, expected_cents: last.expected_cents, counted_cents: last.counted_cents, difference_cents: last.counted_cents! - last.expected_cents! } : null,
    };
  }

  async open(session: Session, floatCents: number) {
    try {
      await this.db.run('insert into cash_sessions (id, workspace_id, opened_at, opening_float_cents) values (?, ?, ?, ?)',
        randomUUID(), session.workspace, new Date().toISOString(), floatCents);
    } catch (error) {
      if (isDuplicate(error, 'cash_sessions')) throw new ConflictException('The cash drawer is already open.');
      throw error;
    }
    return this.current(session);
  }

  async close(session: Session, countedCents: number) {
    const closed = await this.db.run(
      `update cash_sessions set closed_at = ?, counted_cents = ?,
         expected_cents = opening_float_cents + (select coalesce(sum(p.amount_cents), 0) from payments p where p.cash_session_id = cash_sessions.id and p.method = 'cash')
       where workspace_id = ? and closed_at is null
         and not exists (select 1 from orders o where o.cash_session_id = cash_sessions.id and o.status = 'open')`,
      new Date().toISOString(), countedCents, session.workspace);
    if (!closed) {
      const { open } = await this.current(session);
      throw new ConflictException(open ? `The drawer cannot close: ${open.open_tables} table(s) still open.` : 'The cash drawer is not open.');
    }
    return this.current(session);
  }
}
