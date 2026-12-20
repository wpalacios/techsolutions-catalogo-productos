import { Injectable, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PasswordService } from '../users/password.service';
import { UsersService } from '../users/users.service';
import { REFRESH_TTL_SECONDS } from './auth.constants';

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  user: { email: string; role: User['role'] };
}

const REUSE_GRACE_MS = 10_000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService implements OnModuleInit {
  /** Hash de relleno: si el usuario no existe se verifica igual, para que el tiempo de respuesta no delate si el correo existe. */
  private dummyHash = '';

  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await this.passwords.hash(randomBytes(16).toString('hex'));
  }

  async login(email: string, password: string): Promise<IssuedTokens> {
    const user = await this.users.findByEmail(email);
    const valid = await this.passwords.verify(user?.passwordHash ?? this.dummyHash, password);
    // Mensaje único: no revela si el usuario existe o si la contraseña es la incorrecta.
    if (!user || !valid) throw new UnauthorizedException('Credenciales inválidas');
    return this.issueTokens(user);
  }

  /** Rotación: cada refresh token sirve una sola vez. Reusar uno ya usado indica robo y cierra todas las sesiones del usuario. */
  async refresh(rawToken: string | undefined): Promise<IssuedTokens> {
    if (!rawToken) throw new UnauthorizedException('Sesión no válida');
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(rawToken) }, include: { user: true } });
    if (!stored) throw new UnauthorizedException('Sesión no válida');

    if (stored.revokedAt) {
      // Margen de gracia: dos pestañas pueden renovar a la vez con la misma cookie; eso no es un robo.
      if (Date.now() - stored.revokedAt.getTime() > REUSE_GRACE_MS) {
        await this.prisma.refreshToken.updateMany({ where: { userId: stored.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      throw new UnauthorizedException('Sesión no válida');
    }
    if (stored.expiresAt <= new Date()) throw new UnauthorizedException('La sesión expiró');

    // Revocación atómica: solo una petición concurrente puede "consumir" el token.
    const { count } = await this.prisma.refreshToken.updateMany({ where: { id: stored.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (count !== 1) throw new UnauthorizedException('Sesión no válida');
    return this.issueTokens(stored.user);
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    await this.prisma.refreshToken.updateMany({ where: { tokenHash: hashToken(rawToken), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private async issueTokens(user: User): Promise<IssuedTokens> {
    const accessToken = await this.jwt.signAsync({ email: user.email, role: user.role }, { subject: String(user.id), jwtid: randomUUID() });
    const refreshToken = randomBytes(48).toString('base64url');
    // Limpieza oportunista: los tokens ya vencidos no sirven ni para detectar reutilización, así que se eliminan.
    void this.prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => undefined);
    await this.prisma.refreshToken.create({
      data: { userId: user.id, tokenHash: hashToken(refreshToken), expiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000) },
    });
    return { accessToken, refreshToken, user: { email: user.email, role: user.role } };
  }
}
