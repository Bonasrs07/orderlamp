import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { z } from 'zod';
import { ROLES } from './session';

/** Checks what the screen sent before any rule or query sees it. */
export class Checked<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    const issue = result.error.issues[0];
    throw new BadRequestException(`${issue?.path.join('.') || 'body'}: ${issue?.message}`);
  }
}

const cents = z.number().int().max(10_000_000);
export const chooseRole = z.object({ role: z.enum(ROLES) });
export const openOrder = z.object({ table: z.number().int().positive() });
export const addItems = z.object({
  items: z.array(z.object({
    productId: z.string().min(1).max(80),
    quantity: z.number().int().min(1).max(99),
    note: z.string().trim().max(200).default(''),
  })).min(1).max(30),
});
export const cancelItem = z.object({ reason: z.string().trim().min(3).max(200) });
export const setService = z.object({ percent: z.union([z.literal(0), z.literal(10)]) });
export const pay = z.object({ method: z.enum(['cash', 'card', 'pix']), amountCents: cents.positive(), requestId: z.uuid() });
export const openCash = z.object({ floatCents: cents.nonnegative() });
export const closeCash = z.object({ countedCents: cents.nonnegative() });
const name = z.string().trim().min(2).max(60);
const description = z.string().trim().max(120);
export const addProduct = z.object({ name, description: description.default(''), category: z.string().max(40), priceCents: cents.positive() });
export const changeProduct = z.object({ name, description, priceCents: cents.positive(), available: z.boolean() }).partial();
const quantity = z.number().int().max(10_000_000);
export const purchase = z.object({ quantity: quantity.positive(), paidCents: cents.positive().optional() });
export const count = z.object({ counted: quantity.nonnegative(), reason: z.string().trim().min(3).max(200) });
export const period = z.coerce.number().pipe(z.union([z.literal(1), z.literal(7), z.literal(30)]));
export const ask = z.object({ question: z.string().trim().min(3).max(300) });
