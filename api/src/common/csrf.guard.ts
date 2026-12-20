import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SKIP_CSRF_KEY } from './decorators';
import { AppRequest } from './auth-user';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defensa CSRF para sesiones por cookie (además de SameSite=Strict y la lista blanca de CORS):
 * los métodos que modifican datos exigen el header X-Requested-With, que un formulario o una
 * imagen de otro sitio no pueden enviar. Los clientes con `Authorization: Bearer` no usan cookies, así que no lo necesitan.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AppRequest>();
    if (SAFE_METHODS.has(req.method)) return true;
    if (this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [context.getHandler(), context.getClass()])) return true;
    if (req.headers.authorization?.startsWith('Bearer ')) return true;
    if (req.headers['x-requested-with']) return true;
    throw new ForbiddenException('Falta el encabezado X-Requested-With (protección contra CSRF)');
  }
}
