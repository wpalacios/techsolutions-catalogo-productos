import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { AppRequest, AuthUser } from '../common/auth-user';
import { CurrentUser, Public, SkipCsrf } from '../common/decorators';
import { ACCESS_COOKIE, ACCESS_TTL_SECONDS, REFRESH_COOKIE, REFRESH_TTL_SECONDS } from './auth.constants';
import { AuthService, IssuedTokens } from './auth.service';
import { LoginIpLimiter } from './login-ip-limiter';
import { LoginDto } from './dto/login.dto';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
    private readonly ipLimiter: LoginIpLimiter,
  ) {}

  /** Credenciales en el body (nunca en la URL). Limitado por IP + correo para frenar fuerza bruta. */
  @Public()
  @SkipCsrf()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  async login(@Body() dto: LoginDto, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    this.ipLimiter.hit(req.ip ?? 'desconocida');
    const tokens = await this.auth.login(dto.email, dto.password);
    this.setSessionCookies(res, tokens);
    // accessToken también va en el body para clientes de API (Authorization: Bearer); el Front usa las cookies.
    return { accessToken: tokens.accessToken, user: tokens.user };
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  async refresh(@Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.refresh(req.cookies?.[REFRESH_COOKIE] as string | undefined);
    this.setSessionCookies(res, tokens);
    // Sin accessToken en el body: la renovación solo viaja en cookies httpOnly (un XSS no podría leer un token nuevo).
    return { user: tokens.user };
  }

  @Public()
  @HttpCode(204)
  @Post('logout')
  async logout(@Req() req: AppRequest, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE] as string | undefined);
    res.clearCookie(ACCESS_COOKIE, this.cookieOptions());
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return { email: user.email, role: user.role };
  }

  private setSessionCookies(res: Response, tokens: IssuedTokens): void {
    res.cookie(ACCESS_COOKIE, tokens.accessToken, { ...this.cookieOptions(), maxAge: ACCESS_TTL_SECONDS * 1000 });
    res.cookie(REFRESH_COOKIE, tokens.refreshToken, { ...this.cookieOptions(), maxAge: REFRESH_TTL_SECONDS * 1000 });
  }

  /** httpOnly: el JavaScript del navegador no puede leer el token (mitiga robo por XSS). */
  private cookieOptions() {
    return {
      httpOnly: true,
      // Por defecto, Secure en producción (HTTPS); COOKIE_SECURE=true/false lo fuerza explícitamente.
      secure: (this.config.get<string>('COOKIE_SECURE') ?? String(this.config.get<string>('NODE_ENV') === 'production')) === 'true',
      sameSite: 'strict' as const,
      path: '/',
    };
  }
}
