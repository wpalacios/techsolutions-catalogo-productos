import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { AppRequest } from '../common/auth-user';
import { IS_PUBLIC_KEY } from '../common/decorators';
import { ACCESS_COOKIE } from './auth.constants';

interface AccessPayload {
  sub: string;
  email: string;
  role: Role;
}

/** Guard global: toda ruta exige un access token válido, salvo las marcadas con @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()])) {
      return true;
    }

    const req = context.switchToHttp().getRequest<AppRequest>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : (req.cookies?.[ACCESS_COOKIE] as string | undefined);
    if (!token) throw new UnauthorizedException('Se requiere iniciar sesión');

    try {
      // El algoritmo se fija explícitamente: un token con alg "none" u otro algoritmo se rechaza.
      const payload = await this.jwt.verifyAsync<AccessPayload>(token, { algorithms: ['HS256'] });
      const id = Number(payload.sub);
      if (!Number.isInteger(id) || !payload.email || !Object.values(Role).includes(payload.role)) {
        throw new Error('claims inválidos');
      }
      req.user = { id, email: payload.email, role: payload.role };
      return true;
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }
  }
}
