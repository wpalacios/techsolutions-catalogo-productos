import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { AppRequest } from '../common/auth-user';
import { IS_PUBLIC_KEY, ROLES_KEY } from '../common/decorators';

/** Aplica @Roles(...) en la API: un manager que llame a crear/editar/eliminar recibe 403 aunque ignore el Front. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets);
    if (!required || required.length === 0) return true;

    const user = context.switchToHttp().getRequest<AppRequest>().user;
    if (!user) throw new UnauthorizedException('Se requiere iniciar sesión');
    if (!required.includes(user.role)) throw new ForbiddenException('No tienes permisos para realizar esta acción');
    return true;
  }
}
