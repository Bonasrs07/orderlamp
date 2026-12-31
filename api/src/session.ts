import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  type CanActivate, createParamDecorator, type ExecutionContext, ForbiddenException, Inject, Injectable, SetMetadata, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

export const ROLES = ['waiter', 'kitchen', 'cashier', 'manager'] as const;
export type Role = (typeof ROLES)[number];
export interface Session { workspace: string; role: Role }

export abstract class Config {
  abstract readonly sessionSecret: string;
  abstract readonly secureCookies: boolean;
}

const COOKIE = 'orderlamp';
const signature = (value: string, secret: string) => createHmac('sha256', secret).update(value).digest('base64url');

export function writeSession(session: Session, config: Config): string {
  const value = `${session.workspace}.${session.role}`;
  const secure = config.secureCookies ? '; Secure' : '';
  return `${COOKIE}=${value}.${signature(value, config.sessionSecret)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secure}`;
}

export function readSession(cookies: string | undefined, config: Config): Session | undefined {
  const raw = cookies?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const [workspace, role, sent] = raw?.split('.') ?? [];
  if (!workspace || !sent || !ROLES.includes(role as Role)) return undefined;
  const expected = Buffer.from(signature(`${workspace}.${role}`, config.sessionSecret));
  const received = Buffer.from(sent);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return undefined;
  return { workspace, role: role as Role };
}

export const newWorkspaceId = () => randomUUID();

const ALLOWED = 'allowed-roles';
const PUBLIC = 'public-route';
/** Roles that may call the route. The manager always may. Without it, any signed-in role passes. */
export const Allow = (...roles: Role[]) => SetMetadata(ALLOWED, roles);
export const Public = () => SetMetadata(PUBLIC, true);

type WithSession = Request & { session?: Session };

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector, @Inject(Config) private readonly config: Config) {}

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<WithSession>();
    request.session = readSession(request.headers.cookie, this.config);
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;
    if (!request.session) throw new UnauthorizedException('Choose a role to start the demo.');
    const allowed = this.reflector.getAllAndOverride<Role[]>(ALLOWED, targets);
    if (!allowed || request.session.role === 'manager' || allowed.includes(request.session.role)) return true;
    throw new ForbiddenException(`Only the ${[...allowed, 'manager'].join(' or the ')} can do this.`);
  }
}

export const CurrentSession = createParamDecorator((_: unknown, context: ExecutionContext) =>
  context.switchToHttp().getRequest<WithSession>().session);
