import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const ok = { DATABASE_URL: 'postgresql://x', JWT_SECRET: 'x'.repeat(32) };

  it('acepta una configuración completa y devuelve el mismo objeto', () => {
    expect(validateEnv(ok)).toBe(ok);
  });

  it('rechaza si falta DATABASE_URL', () => {
    expect(() => validateEnv({ JWT_SECRET: ok.JWT_SECRET })).toThrow('DATABASE_URL es obligatoria');
  });

  it('rechaza si falta JWT_SECRET', () => {
    expect(() => validateEnv({ DATABASE_URL: 'x' })).toThrow('JWT_SECRET es obligatorio');
  });

  it('rechaza un JWT_SECRET de 31 caracteres y acepta uno de 32 (límite)', () => {
    expect(() => validateEnv({ ...ok, JWT_SECRET: 'x'.repeat(31) })).toThrow('al menos 32 caracteres');
    expect(() => validateEnv({ ...ok, JWT_SECRET: 'x'.repeat(32) })).not.toThrow();
  });

  it('informa todos los errores a la vez y no filtra el valor del secreto', () => {
    try {
      validateEnv({ JWT_SECRET: 'corto-secreto' });
      throw new Error('debía fallar');
    } catch (e) {
      const msg = (e as Error).message;
      expect(msg).toContain('DATABASE_URL');
      expect(msg).toContain('JWT_SECRET');
      expect(msg).not.toContain('corto-secreto');
    }
  });
});
