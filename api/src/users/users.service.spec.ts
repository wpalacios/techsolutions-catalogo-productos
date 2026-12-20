import { ConfigService } from '@nestjs/config';
import { PasswordService } from './password.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  const passwords = new PasswordService();
  const config = (values: Record<string, string>) => ({ get: (k: string) => values[k] }) as unknown as ConfigService;
  const seedEnv = { SEED_ADMIN_PASSWORD: 'Admin-Test-1!', SEED_MANAGER_PASSWORD: 'Manager-Test-1!' };

  function setup(existing: string[], env: Record<string, string> = seedEnv) {
    const prisma: any = {
      user: {
        findUnique: jest.fn(({ where }) => Promise.resolve(existing.includes(where.email) ? { id: 1, email: where.email } : null)),
        create: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
      },
      refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    return { prisma, service: new UsersService(prisma, passwords, config(env)) };
  }

  it('HU-01 CA-6: crea admin y manager con roles correctos y contraseñas hasheadas con argon2id', async () => {
    const { prisma, service } = setup([]);
    const out = await service.ensureSeedUsers();
    expect(out.created).toEqual(['admin@prueba.local', 'manager@prueba.local']);
    const [admin, manager] = prisma.user.create.mock.calls.map((c: any) => c[0].data);
    expect(admin).toMatchObject({ email: 'admin@prueba.local', role: 'admin' });
    expect(manager).toMatchObject({ email: 'manager@prueba.local', role: 'manager' });
    expect(admin.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await passwords.verify(admin.passwordHash, 'Admin-Test-1!')).toBe(true);
    expect(JSON.stringify(admin)).not.toContain('Admin-Test-1!');
  });

  it('HU-01 CA-5: es idempotente, no crea ni pisa usuarios que ya existen', async () => {
    const { prisma, service } = setup(['admin@prueba.local', 'manager@prueba.local']);
    const out = await service.ensureSeedUsers();
    expect(out).toEqual({ created: [], existing: ['admin@prueba.local', 'manager@prueba.local'] });
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('crea solo el usuario que falta', async () => {
    const { prisma, service } = setup(['admin@prueba.local']);
    const out = await service.ensureSeedUsers();
    expect(out).toEqual({ created: ['manager@prueba.local'], existing: ['admin@prueba.local'] });
    expect(prisma.user.create).toHaveBeenCalledTimes(1);
  });

  it('falla con mensaje claro si falta SEED_ADMIN_PASSWORD (nunca hay contraseña por defecto)', async () => {
    const { prisma, service } = setup([], { SEED_MANAGER_PASSWORD: 'x' });
    await expect(service.ensureSeedUsers()).rejects.toThrow('SEED_ADMIN_PASSWORD es obligatoria');
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('falla si falta SEED_MANAGER_PASSWORD', async () => {
    const { service } = setup([], { SEED_ADMIN_PASSWORD: 'x' });
    await expect(service.ensureSeedUsers()).rejects.toThrow('SEED_MANAGER_PASSWORD es obligatoria');
  });

  it('findByEmail normaliza espacios y mayúsculas', async () => {
    const { prisma, service } = setup([]);
    await service.findByEmail('  Admin@Prueba.LOCAL ');
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'admin@prueba.local' } });
  });

  it('resetPassword devuelve una contraseña temporal, cambia el hash y revoca todas las sesiones activas en una transacción', async () => {
    const { prisma, service } = setup(['admin@prueba.local']);
    const temp = await service.resetPassword('admin@prueba.local');
    expect(temp).toHaveLength(16);
    const update = prisma.user.update.mock.calls[0][0];
    expect(await passwords.verify(update.data.passwordHash, temp as string)).toBe(true);
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({ where: { userId: 1, revokedAt: null }, data: { revokedAt: expect.any(Date) } });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('resetPassword devuelve null si el usuario no existe y no modifica nada', async () => {
    const { prisma, service } = setup([]);
    expect(await service.resetPassword('nadie@prueba.local')).toBeNull();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
