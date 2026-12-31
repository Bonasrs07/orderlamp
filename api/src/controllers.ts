import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { z } from 'zod';
import { AssistantClient } from './assistant.client';
import { CashService } from './cash.service';
import { DemoService } from './demo.service';
import * as input from './input';
import { MenuService } from './menu.service';
import { OrdersService } from './orders.service';
import { ReportsService } from './reports.service';
import { Allow, Config, CurrentSession, newWorkspaceId, Public, type Session, writeSession } from './session';
import { StockService } from './stock.service';

const { Checked } = input;

@Controller('api')
export class DemoController {
  constructor(
    @Inject(Config) private readonly config: Config, @Inject(MenuService) private readonly menu: MenuService,
    @Inject(AssistantClient) private readonly assistant: AssistantClient, @Inject(DemoService) private readonly demo: DemoService,
  ) {}

  @Public() @Get('health')
  health() {
    return { ok: true };
  }

  @Public() @Get('session')
  async session(@CurrentSession() session?: Session) {
    return { role: session && (await this.demo.exists(session.workspace)) ? session.role : null };
  }

  @Public() @Post('session') @HttpCode(200)
  async chooseRole(@Body(new Checked(input.chooseRole)) { role }: z.infer<typeof input.chooseRole>, @CurrentSession() session: Session | undefined, @Res({ passthrough: true }) response: Response) {
    const workspace = session?.workspace ?? newWorkspaceId();
    await this.demo.prepare(workspace);
    response.setHeader('Set-Cookie', writeSession({ workspace, role }, this.config));
    return { role };
  }

  @Get('menu')
  list(@CurrentSession() session: Session) {
    return this.menu.forOrders(session);
  }

  @Post('assistant/questions') @HttpCode(200)
  ask(@CurrentSession() session: Session, @Body(new Checked(input.ask)) { question }: z.infer<typeof input.ask>) {
    return this.assistant.ask(session, question);
  }
}

@Controller('api')
export class OrdersController {
  constructor(@Inject(OrdersService) private readonly orders: OrdersService) {}

  @Get('floor')
  floor(@CurrentSession() session: Session) {
    return this.orders.floor(session);
  }

  @Allow('waiter') @Post('orders')
  open(@CurrentSession() session: Session, @Body(new Checked(input.openOrder)) { table }: z.infer<typeof input.openOrder>) {
    return this.orders.open(session, table);
  }

  @Get('orders/:id')
  find(@CurrentSession() session: Session, @Param('id') id: string) {
    return this.orders.find(session, id);
  }

  @Allow('waiter') @Delete('orders/:id')
  discard(@CurrentSession() session: Session, @Param('id') id: string) {
    return this.orders.discard(session, id);
  }

  @Allow('waiter') @Post('orders/:id/items')
  addItems(@CurrentSession() session: Session, @Param('id') id: string, @Body(new Checked(input.addItems)) { items }: z.infer<typeof input.addItems>) {
    return this.orders.addItems(session, id, items);
  }

  @Allow('waiter') @Post('orders/:id/items/:item/cancel') @HttpCode(200)
  cancelItem(@CurrentSession() session: Session, @Param('id') id: string, @Param('item') item: string, @Body(new Checked(input.cancelItem)) { reason }: z.infer<typeof input.cancelItem>) {
    return this.orders.cancelItem(session, id, item, reason);
  }

  @Allow('waiter') @Post('orders/:id/items/:item/serve') @HttpCode(200)
  serve(@CurrentSession() session: Session, @Param('id') id: string, @Param('item') item: string) {
    return this.orders.serveItem(session, id, item);
  }

  @Allow('cashier') @Patch('orders/:id/service')
  service(@CurrentSession() session: Session, @Param('id') id: string, @Body(new Checked(input.setService)) { percent }: z.infer<typeof input.setService>) {
    return this.orders.setService(session, id, percent);
  }

  @Allow('cashier') @Post('orders/:id/payments')
  pay(@CurrentSession() session: Session, @Param('id') id: string, @Body(new Checked(input.pay)) payment: z.infer<typeof input.pay>) {
    return this.orders.pay(session, id, payment);
  }

  @Allow('kitchen', 'waiter') @Get('kitchen')
  kitchen(@CurrentSession() session: Session) {
    return this.orders.kitchen(session);
  }

  @Allow('kitchen') @Post('kitchen/:item/start') @HttpCode(200)
  start(@CurrentSession() session: Session, @Param('item') item: string) {
    return this.orders.advance(session, item, 'queued');
  }

  @Allow('kitchen') @Post('kitchen/:item/ready') @HttpCode(200)
  ready(@CurrentSession() session: Session, @Param('item') item: string) {
    return this.orders.advance(session, item, 'preparing');
  }
}

@Controller('api/cash')
export class CashController {
  constructor(@Inject(CashService) private readonly cash: CashService) {}

  @Allow('cashier') @Get()
  current(@CurrentSession() session: Session) {
    return this.cash.current(session);
  }

  @Allow('cashier') @Post('open')
  open(@CurrentSession() session: Session, @Body(new Checked(input.openCash)) { floatCents }: z.infer<typeof input.openCash>) {
    return this.cash.open(session, floatCents);
  }

  @Allow('cashier') @Post('close') @HttpCode(200)
  close(@CurrentSession() session: Session, @Body(new Checked(input.closeCash)) { countedCents }: z.infer<typeof input.closeCash>) {
    return this.cash.close(session, countedCents);
  }
}

/** The back office. Every route here is for the manager alone. */
@Allow('manager')
@Controller('api/office')
export class OfficeController {
  constructor(
    @Inject(ReportsService) private readonly reports: ReportsService, @Inject(MenuService) private readonly menu: MenuService,
    @Inject(StockService) private readonly stock: StockService,
  ) {}

  @Get('overview')
  overview(@CurrentSession() session: Session) {
    return this.reports.overview(session);
  }

  @Get('reports')
  sales(@CurrentSession() session: Session, @Query('days', new Checked(input.period)) period: z.infer<typeof input.period>) {
    return this.reports.sales(session, period);
  }

  @Get('products')
  products(@CurrentSession() session: Session) {
    return this.menu.list(session);
  }

  @Post('products')
  addProduct(@CurrentSession() session: Session, @Body(new Checked(input.addProduct)) product: z.infer<typeof input.addProduct>) {
    return this.menu.add(session, product);
  }

  @Patch('products/:id')
  changeProduct(@CurrentSession() session: Session, @Param('id') id: string, @Body(new Checked(input.changeProduct)) change: z.infer<typeof input.changeProduct>) {
    return this.menu.change(session, id, change);
  }

  @Get('stock')
  stockList(@CurrentSession() session: Session) {
    return this.stock.list(session);
  }

  @Get('stock/:id')
  stockItem(@CurrentSession() session: Session, @Param('id') id: string) {
    return this.stock.find(session, id);
  }

  @Post('stock/:id/purchases')
  purchase(@CurrentSession() session: Session, @Param('id') id: string, @Body(new Checked(input.purchase)) { quantity, paidCents }: z.infer<typeof input.purchase>) {
    return this.stock.purchase(session, id, quantity, paidCents);
  }

  @Post('stock/:id/counts')
  count(@CurrentSession() session: Session, @Param('id') id: string, @Body(new Checked(input.count)) { counted, reason }: z.infer<typeof input.count>) {
    return this.stock.count(session, id, counted, reason);
  }
}
