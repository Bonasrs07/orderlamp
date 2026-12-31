import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Db, isDuplicate, type Value } from './db';
import type { Session } from './session';

export interface MenuItem {
  id: string; name: string; description: string; category: string; price_cents: number; allergens: string[]; available: boolean;
}
/** What the back office sees besides the menu. The cost is null when the product has no recipe. */
export interface ManagedItem extends MenuItem { cost_cents: number | null }
export interface ProductChange { name?: string; description?: string; priceCents?: number; available?: boolean }
export interface NewProduct { name: string; description: string; category: string; priceCents: number }

@Injectable()
export class MenuService {
  constructor(@Inject(Db) private readonly db: Db) {}

  async list({ workspace }: Session): Promise<ManagedItem[]> {
    const rows = await this.db.all<Omit<ManagedItem, 'allergens' | 'available'> & { allergens: string; available: number }>(
      `select p.id, p.name, p.description, c.name as category, p.price_cents, p.allergens, p.available, k.cost_cents
       from products p join categories c on c.id = p.category_id
       join product_cost k on k.workspace_id = p.workspace_id and k.product_id = p.id
       where p.workspace_id = ? order by c.sort_order, p.sort_order`, workspace);
    return rows.map((row) => ({ ...row, allergens: JSON.parse(row.allergens) as string[], available: Boolean(row.available) }));
  }

  /** The order screen needs no costs: only the manager sees them. */
  async forOrders(session: Session): Promise<MenuItem[]> {
    return (await this.list(session)).map(({ cost_cents: _cost, ...item }) => item);
  }

  async add(session: Session, product: NewProduct) {
    const slug = product.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'product';
    const added = await this.unlessRepeated(this.db.run(
      `insert into products (workspace_id, id, category_id, name, description, price_cents, needs_kitchen, sort_order)
       select ?, ?, c.id, ?, ?, ?, c.id <> 'drinks', 1000 + (select count(*) from products where workspace_id = ?)
       from categories c where c.name = ?`,
      session.workspace, `${slug}-${crypto.randomUUID().slice(0, 8)}`, product.name, product.description, product.priceCents, session.workspace, product.category));
    if (!added) throw new BadRequestException('This category does not exist.');
    return this.list(session);
  }

  async change(session: Session, id: string, change: ProductChange) {
    const columns: [string, Value | undefined][] = [
      ['name', change.name], ['description', change.description], ['price_cents', change.priceCents],
      ['available', change.available === undefined ? undefined : Number(change.available)],
    ];
    const given = columns.filter((c): c is [string, Value] => c[1] !== undefined);
    if (!given.length) throw new BadRequestException('Nothing to change.');
    const changed = await this.unlessRepeated(this.db.run(
      `update products set ${given.map(([name]) => `${name} = ?`).join(', ')} where workspace_id = ? and id = ?`,
      ...given.map(([, value]) => value), session.workspace, id));
    if (!changed) throw new NotFoundException('Product not found.');
    return this.list(session);
  }

  private async unlessRepeated(write: Promise<number>) {
    try {
      return await write;
    } catch (error) {
      if (isDuplicate(error, 'products')) throw new ConflictException('Another product already has this name.');
      throw error;
    }
  }
}
