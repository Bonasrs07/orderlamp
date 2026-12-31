import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication, Module } from '@nestjs/common';
import { APP_GUARD, NestFactory, Reflector } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { AssistantClient, AssistantTransport } from './assistant.client';
import { CashService } from './cash.service';
import { CashController, DemoController, OfficeController, OrdersController } from './controllers';
import { Db } from './db';
import { DemoService } from './demo.service';
import { FactsService } from './facts.service';
import { MenuService } from './menu.service';
import { OrdersService } from './orders.service';
import { ReportsService } from './reports.service';
import { Config, SessionGuard } from './session';
import { StockService } from './stock.service';

export interface Platform { db: Db; config: Config; assistant: AssistantTransport }

/** One JSON line per request: enough to find slow routes and errors, with nothing the visitor typed. */
function logRequest(request: Request, response: Response, next: NextFunction) {
  const start = Date.now();
  const id = randomUUID();
  response.setHeader('X-Request-Id', id);
  response.on('finish', () => {
    const route = (request.route as { path?: string } | undefined)?.path ?? 'unknown';
    console.log(JSON.stringify({ service: 'pos-api', id, method: request.method, route, status: response.statusCode, ms: Date.now() - start }));
  });
  next();
}

/** Same application on Cloudflare and in Docker. Only the platform pieces change. */
export async function createApp({ db, config, assistant }: Platform): Promise<INestApplication> {
  @Module({
    controllers: [DemoController, OrdersController, CashController, OfficeController],
    providers: [
      Reflector, OrdersService, CashService, MenuService, StockService, ReportsService, FactsService, DemoService, AssistantClient,
      { provide: Db, useValue: db }, { provide: Config, useValue: config }, { provide: AssistantTransport, useValue: assistant },
      { provide: APP_GUARD, useClass: SessionGuard },
    ],
  })
  class AppModule {}

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.use(logRequest);
  return app;
}
