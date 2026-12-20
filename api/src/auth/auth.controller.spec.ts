import { AuthController } from './auth.controller';
import { LoginIpLimiter } from './login-ip-limiter';

describe('AuthController (cookies de sesión)', () => {
  const tokens = { accessToken: 'AT', refreshToken: 'RT', user: { email: 'a@b.c', role: 'admin' as const } };

  function setup(env: Record<string, string | undefined>) {
    const auth: any = { login: jest.fn().mockResolvedValue(tokens), refresh: jest.fn().mockResolvedValue(tokens), logout: jest.fn() };
    const config: any = { get: (k: string) => env[k] };
    const res: any = { cookie: jest.fn(), clearCookie: jest.fn() };
    return { controller: new AuthController(auth, config, new LoginIpLimiter()), res, auth };
  }
  const req: any = { ip: '9.9.9.9', cookies: { refresh_token: 'RT0' } };

  it('HU-03 CA-4: las cookies son httpOnly y SameSite=Strict', async () => {
    const { controller, res } = setup({ COOKIE_SECURE: 'false' });
    await controller.login({ email: 'a@b.c', password: 'x' }, req, res);
    expect(res.cookie).toHaveBeenCalledTimes(2);
    for (const [, , opts] of res.cookie.mock.calls) expect(opts).toMatchObject({ httpOnly: true, sameSite: 'strict', path: '/' });
  });

  it('en producción las cookies son Secure por defecto', async () => {
    const { controller, res } = setup({ NODE_ENV: 'production' });
    await controller.login({ email: 'a@b.c', password: 'x' }, req, res);
    for (const [, , opts] of res.cookie.mock.calls) expect(opts.secure).toBe(true);
  });

  it('fuera de producción no son Secure por defecto, y COOKIE_SECURE las fuerza en cualquier sentido', async () => {
    for (const [env, expected] of [
      [{ NODE_ENV: 'development' }, false],
      [{ NODE_ENV: 'production', COOKIE_SECURE: 'false' }, false],
      [{ NODE_ENV: 'development', COOKIE_SECURE: 'true' }, true],
    ] as const) {
      const { controller, res } = setup(env);
      await controller.login({ email: 'a@b.c', password: 'x' }, req, res);
      expect(res.cookie.mock.calls[0][2].secure).toBe(expected);
    }
  });

  it('el login devuelve accessToken en el body y el refresh NO', async () => {
    const { controller, res } = setup({});
    expect(await controller.login({ email: 'a@b.c', password: 'x' }, req, res)).toEqual({ accessToken: 'AT', user: tokens.user });
    expect(await controller.refresh(req, res)).toEqual({ user: tokens.user });
  });

  it('el refresh lee la cookie refresh_token y rota las cookies', async () => {
    const { controller, res, auth } = setup({});
    await controller.refresh(req, res);
    expect(auth.refresh).toHaveBeenCalledWith('RT0');
    expect(res.cookie).toHaveBeenCalledTimes(2);
  });

  it('HU-03 CA-6: logout revoca el refresh token y borra ambas cookies', async () => {
    const { controller, res, auth } = setup({});
    await controller.logout(req, res);
    expect(auth.logout).toHaveBeenCalledWith('RT0');
    expect(res.clearCookie.mock.calls.map((c: any[]) => c[0]).sort()).toEqual(['access_token', 'refresh_token']);
  });

  it('el límite por IP del login corta tras 30 intentos aunque el throttler no actúe', async () => {
    const { controller, res } = setup({});
    for (let i = 0; i < 30; i++) await controller.login({ email: `u${i}@x.y`, password: 'x' }, req, res);
    await expect(controller.login({ email: 'otro@x.y', password: 'x' }, req, res)).rejects.toMatchObject({ status: 429 });
  });
});
