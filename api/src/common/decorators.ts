import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AppRequest, AuthUser } from './auth-user';

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';
export const SKIP_CSRF_KEY = 'skipCsrf';

/** Ruta accesible sin sesión. Todo lo demás exige un token válido por defecto. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Roles autorizados para la ruta. Se valida en la API (no solo ocultando botones en el Front). */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Excepción a la protección CSRF (solo para el login: aún no hay sesión que proteger). */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF_KEY, true);

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<AppRequest>().user as AuthUser;
});
