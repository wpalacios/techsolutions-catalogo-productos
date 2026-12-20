import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AppThrottlerGuard } from './app-throttler.guard';
import { correlationId } from './correlation-id.middleware';
import { ParseIdPipe } from './parse-id.pipe';

describe('ParseIdPipe', () => {
  const pipe = new ParseIdPipe();

  it('acepta enteros dentro del rango de INTEGER de PostgreSQL', () => {
    expect(pipe.transform('1')).toBe(1);
    expect(pipe.transform('2147483647')).toBe(2_147_483_647);
  });

  it.each(['abc', '-1', '1.5', '', ' 1', '1e3', '0x10', '12345678901234567890'])('HU-02 CA-3: "%s" se rechaza con 400', (v) => {
    expect(() => pipe.transform(v)).toThrow(BadRequestException);
  });

  it.each(['0', '2147483648', '9999999999999999999'])('HU-02 CA-3: "%s" (fuera de rango) responde 404 y no llega a la BD', (v) => {
    expect(() => pipe.transform(v)).toThrow(NotFoundException);
  });
});

describe('correlationId (middleware)', () => {
  const run = (incoming?: unknown) => {
    const req: any = { headers: incoming === undefined ? {} : { 'x-correlation-id': incoming } };
    const res: any = { setHeader: jest.fn() };
    const next = jest.fn();
    correlationId(req, res, next);
    return { req, res, next };
  };

  it('genera un UUID si no llega id', () => {
    const { req, res, next } = run();
    expect(req.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.setHeader).toHaveBeenCalledWith('X-Correlation-Id', req.id);
    expect(next).toHaveBeenCalled();
  });

  it('acepta un id entrante válido', () => {
    expect(run('mi-id-12345678').req.id).toBe('mi-id-12345678');
  });

  it.each(['corto', 'x'.repeat(65), 'con espacios 12345', 'inyec\r\nSet-Cookie: a=b', '<script>alert(1)</script>', ['a-valid-id-1', 'b']])(
    'rechaza (y reemplaza por un UUID) el id entrante %p',
    (bad) => {
      const { req } = run(bad);
      expect(req.id).toMatch(/^[0-9a-f-]{36}$/);
    },
  );
});

describe('AppThrottlerGuard.getTracker', () => {
  const tracker = (req: Record<string, unknown>) =>
    (AppThrottlerGuard.prototype as any).getTracker.call(null, req) as Promise<string>;

  it('en /auth/login usa IP + correo normalizado', async () => {
    expect(await tracker({ ip: '1.2.3.4', path: '/auth/login', body: { email: '  Admin@Prueba.local ' } })).toBe('1.2.3.4|admin@prueba.local');
  });

  it('en /auth/login sin correo usa solo la IP', async () => {
    expect(await tracker({ ip: '1.2.3.4', path: '/auth/login', body: {} })).toBe('1.2.3.4');
    expect(await tracker({ ip: '1.2.3.4', path: '/auth/login', body: { email: 123 } })).toBe('1.2.3.4');
    expect(await tracker({ ip: '1.2.3.4', path: '/auth/login' })).toBe('1.2.3.4');
  });

  it('en otras rutas usa solo la IP aunque haya correo', async () => {
    expect(await tracker({ ip: '1.2.3.4', path: '/products', body: { email: 'a@b.c' } })).toBe('1.2.3.4');
  });

  it('acota el correo a 254 caracteres (la clave vive en memoria)', async () => {
    const key = await tracker({ ip: '1.2.3.4', path: '/auth/login', body: { email: 'a'.repeat(5000) } });
    expect(key).toBe(`1.2.3.4|${'a'.repeat(254)}`);
  });
});
