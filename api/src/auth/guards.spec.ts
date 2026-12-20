import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { CsrfGuard } from '../common/csrf.guard';
import { IS_PUBLIC_KEY, ROLES_KEY, SKIP_CSRF_KEY } from '../common/decorators';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

const SECRET = process.env.JWT_SECRET as string;
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

function context(req: Record<string, unknown>): ExecutionContext {
  const handler = () => undefined;
  class Cls {}
  return {
    getHandler: () => handler,
    getClass: () => Cls,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

/** Reflector falso que lee los metadatos del "handler" simulado. */
function reflector(meta: Record<string, unknown>): Reflector {
  return { getAllAndOverride: (key: string) => meta[key] } as unknown as Reflector;
}

describe('JwtAuthGuard', () => {
  const jwt = new JwtService({ secret: SECRET, signOptions: { algorithm: 'HS256', expiresIn: 60 } });
  const guard = new JwtAuthGuard(jwt, reflector({}));
  const req = (token?: string, cookie = false) =>
    cookie ? { headers: {}, cookies: { access_token: token } } : { headers: { authorization: token ? `Bearer ${token}` : undefined }, cookies: {} };

  it('acepta un token válido por Bearer y por cookie, y deja el usuario en la petición', async () => {
    const token = await jwt.signAsync({ email: 'a@x.com', role: Role.admin }, { subject: '7' });
    const viaHeader = req(token) as any;
    await expect(guard.canActivate(context(viaHeader))).resolves.toBe(true);
    expect(viaHeader.user).toEqual({ id: 7, email: 'a@x.com', role: 'admin' });
    await expect(guard.canActivate(context(req(token, true)))).resolves.toBe(true);
  });

  it('401 sin token', async () => {
    await expect(guard.canActivate(context(req()))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('401 con un token firmado con otro secreto', async () => {
    const other = new JwtService({ secret: 'otro-secreto-otro-secreto-otro-secreto-123' });
    const token = await other.signAsync({ email: 'a@x.com', role: Role.admin }, { subject: '1' });
    await expect(guard.canActivate(context(req(token)))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('401 con un token expirado', async () => {
    const token = await jwt.signAsync({ email: 'a@x.com', role: Role.admin }, { subject: '1', expiresIn: -10 });
    await expect(guard.canActivate(context(req(token)))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('401 con un token alg:none (sin firma)', async () => {
    const token = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: '1', email: 'a@x.com', role: 'admin' })}.`;
    await expect(guard.canActivate(context(req(token)))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('401 con un token firmado con otro algoritmo (HS512)', async () => {
    const token = await jwt.signAsync({ email: 'a@x.com', role: Role.admin }, { subject: '1', algorithm: 'HS512' });
    await expect(guard.canActivate(context(req(token)))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('no exige token en rutas públicas', async () => {
    const publicGuard = new JwtAuthGuard(jwt, reflector({ [IS_PUBLIC_KEY]: true }));
    await expect(publicGuard.canActivate(context(req()))).resolves.toBe(true);
  });
});

describe('RolesGuard', () => {
  const run = (meta: Record<string, unknown>, user?: { role: Role }) =>
    new RolesGuard(reflector(meta)).canActivate(context({ user }));

  it('permite al rol autorizado', () => {
    expect(run({ [ROLES_KEY]: [Role.admin] }, { role: Role.admin })).toBe(true);
  });

  it('403 para un manager en una ruta de admin', () => {
    expect(() => run({ [ROLES_KEY]: [Role.admin] }, { role: Role.manager })).toThrow(ForbiddenException);
  });

  it('permite a admin y manager en rutas de consulta', () => {
    const meta = { [ROLES_KEY]: [Role.admin, Role.manager] };
    expect(run(meta, { role: Role.manager })).toBe(true);
  });

  it('401 si la ruta exige rol y no hay usuario', () => {
    expect(() => run({ [ROLES_KEY]: [Role.admin] })).toThrow(UnauthorizedException);
  });
});

describe('CsrfGuard', () => {
  const run = (req: Record<string, unknown>, meta: Record<string, unknown> = {}) =>
    new CsrfGuard(reflector(meta)).canActivate(context(req));

  it('no exige header en métodos seguros', () => {
    expect(run({ method: 'GET', headers: {} })).toBe(true);
  });

  it('exige X-Requested-With en métodos que modifican datos con sesión por cookie', () => {
    expect(() => run({ method: 'POST', headers: {} })).toThrow(ForbiddenException);
    expect(run({ method: 'POST', headers: { 'x-requested-with': 'fetch' } })).toBe(true);
  });

  it('no lo exige con Authorization: Bearer ni en rutas marcadas (login)', () => {
    expect(run({ method: 'DELETE', headers: { authorization: 'Bearer abc' } })).toBe(true);
    expect(run({ method: 'POST', headers: {} }, { [SKIP_CSRF_KEY]: true })).toBe(true);
  });
});
