import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role, User } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PasswordService } from './password.service';

export const SEED_ADMIN_EMAIL = 'admin@prueba.local';
export const SEED_MANAGER_EMAIL = 'manager@prueba.local';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly config: ConfigService,
  ) {}

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  }

  /**
   * Crea los usuarios iniciales si no existen (idempotente: no pisa contraseñas ya cambiadas).
   * Las contraseñas vienen siempre del entorno (SEED_ADMIN_PASSWORD, SEED_MANAGER_PASSWORD).
   */
  async ensureSeedUsers(): Promise<{ created: string[]; existing: string[] }> {
    const seeds = [
      { email: SEED_ADMIN_EMAIL, role: Role.admin, password: this.seedPassword('SEED_ADMIN_PASSWORD') },
      { email: SEED_MANAGER_EMAIL, role: Role.manager, password: this.seedPassword('SEED_MANAGER_PASSWORD') },
    ];
    const created: string[] = [];
    const existing: string[] = [];
    for (const seed of seeds) {
      if (await this.findByEmail(seed.email)) {
        existing.push(seed.email);
        continue;
      }
      await this.prisma.user.create({
        data: { email: seed.email, role: seed.role, passwordHash: await this.passwords.hash(seed.password) },
      });
      created.push(seed.email);
    }
    return { created, existing };
  }

  /**
   * Soporte: genera una contraseña temporal para un usuario que la olvidó, e invalida sus sesiones.
   * Reemplaza la "consulta de contraseñas en la BD": las contraseñas no son recuperables, solo restablecibles.
   */
  async resetPassword(email: string): Promise<string | null> {
    const user = await this.findByEmail(email);
    if (!user) return null;
    const temporary = randomBytes(12).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await this.passwords.hash(temporary) } }),
      this.prisma.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    return temporary;
  }

  /** Siempre se exige por entorno: nunca se crea una cuenta con una contraseña "por defecto" conocida públicamente. */
  private seedPassword(variable: string): string {
    const value = this.config.get<string>(variable);
    if (!value) throw new Error(`${variable} es obligatoria (ejecuta \`npm run setup\` para generar el .env)`);
    return value;
  }
}
