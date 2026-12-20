import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import { PasswordService } from '../users/password.service';
import { AuthService } from './auth.service';

const sha = (t: string) => createHash('sha256').update(t).digest('hex');

describe('AuthService', () => {
  const passwords = new PasswordService();
  const jwt = new JwtService({ secret: process.env.JWT_SECRET, signOptions: { algorithm: 'HS256', expiresIn: 60 } });
  let userHash: string;
  const user = () => ({ id: 7, email: 'admin@prueba.local', role: 'admin', passwordHash: userHash });

  beforeAll(async () => {
    userHash = await passwords.hash('Admin123!');
  });

  async function setup(prismaOver: Record<string, any> = {}, findByEmail: any = jest.fn()) {
    const prisma: any = {
      refreshToken: {
        findUnique: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        ...prismaOver,
      },
    };
    const users: any = { findByEmail };
    const verify = jest.spyOn(passwords, 'verify');
    const service = new AuthService(users, passwords, jwt, prisma);
    await service.onModuleInit();
    return { service, prisma, users, verify };
  }

  afterEach(() => jest.restoreAllMocks());

  describe('login', () => {
    it('HU-03 CA-1: credenciales válidas emiten access token HS256 con rol y refresh token guardado solo como hash', async () => {
      const { service, prisma } = await setup({}, jest.fn().mockResolvedValue(user()));
      const out = await service.login('admin@prueba.local', 'Admin123!');
      const payload = await jwt.verifyAsync(out.accessToken, { algorithms: ['HS256'] });
      expect(payload).toMatchObject({ sub: '7', email: 'admin@prueba.local', role: 'admin' });
      expect(out.user).toEqual({ email: 'admin@prueba.local', role: 'admin' });
      const stored = prisma.refreshToken.create.mock.calls[0][0].data;
      expect(stored.tokenHash).toBe(sha(out.refreshToken));
      expect(stored.tokenHash).not.toContain(out.refreshToken);
      expect(stored.userId).toBe(7);
    });

    it('HU-03 CA-2: contraseña incorrecta devuelve 401 con mensaje genérico', async () => {
      const { service } = await setup({}, jest.fn().mockResolvedValue(user()));
      await expect(service.login('admin@prueba.local', 'mala')).rejects.toThrow(new UnauthorizedException('Credenciales inválidas'));
    });

    it('HU-03 CA-2: usuario inexistente da el mismo mensaje y verifica contra el hash de relleno (sin delatar si existe)', async () => {
      const { service, verify } = await setup({}, jest.fn().mockResolvedValue(null));
      await expect(service.login('nadie@prueba.local', 'x')).rejects.toThrow('Credenciales inválidas');
      expect(verify).toHaveBeenCalledTimes(1);
      expect(String(verify.mock.calls[0][0])).toMatch(/^\$argon2id\$/);
    });
  });

  describe('refresh', () => {
    const live = (over: Record<string, unknown> = {}) => ({
      id: 1,
      userId: 7,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: user(),
      ...over,
    });

    it('sin cookie de refresh responde 401', async () => {
      const { service } = await setup();
      await expect(service.refresh(undefined)).rejects.toThrow('Sesión no válida');
    });

    it('token desconocido responde 401', async () => {
      const { service } = await setup({ findUnique: jest.fn().mockResolvedValue(null) });
      await expect(service.refresh('desconocido')).rejects.toThrow('Sesión no válida');
    });

    it('rotación: revoca el token usado y emite un par nuevo distinto', async () => {
      const { service, prisma } = await setup({ findUnique: jest.fn().mockResolvedValue(live()) });
      const out = await service.refresh('viejo');
      expect(prisma.refreshToken.findUnique.mock.calls[0][0].where.tokenHash).toBe(sha('viejo'));
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 1, revokedAt: null } }));
      expect(out.refreshToken).not.toBe('viejo');
      expect(prisma.refreshToken.create).toHaveBeenCalledTimes(1);
    });

    it('reutilización fuera del margen de gracia revoca TODAS las sesiones del usuario', async () => {
      const revokedAt = new Date(Date.now() - 60_000);
      const { service, prisma } = await setup({ findUnique: jest.fn().mockResolvedValue(live({ revokedAt })) });
      await expect(service.refresh('usado')).rejects.toThrow('Sesión no válida');
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 7, revokedAt: null } }),
      );
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('reutilización dentro del margen de gracia (dos pestañas) solo rechaza, sin revocar las demás sesiones', async () => {
      const revokedAt = new Date(Date.now() - 1_000);
      const { service, prisma } = await setup({ findUnique: jest.fn().mockResolvedValue(live({ revokedAt })) });
      await expect(service.refresh('usado')).rejects.toThrow('Sesión no válida');
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('token expirado responde 401 "La sesión expiró" sin emitir uno nuevo', async () => {
      const { service, prisma } = await setup({ findUnique: jest.fn().mockResolvedValue(live({ expiresAt: new Date(Date.now() - 1) })) });
      await expect(service.refresh('viejo')).rejects.toThrow('La sesión expiró');
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('carrera: si la revocación atómica afecta 0 filas (otra petición ganó) se rechaza y no se emite token', async () => {
      const { service, prisma } = await setup({
        findUnique: jest.fn().mockResolvedValue(live()),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      });
      await expect(service.refresh('t')).rejects.toThrow('Sesión no válida');
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });
  });

  describe('logout (HU-03 CA-6)', () => {
    it('revoca el refresh token presentado', async () => {
      const { service, prisma } = await setup();
      await service.logout('abc');
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tokenHash: sha('abc'), revokedAt: null } }),
      );
    });

    it('sin cookie no toca la base de datos', async () => {
      const { service, prisma } = await setup();
      await service.logout(undefined);
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });
});
