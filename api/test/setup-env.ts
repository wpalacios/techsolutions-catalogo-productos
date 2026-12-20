// Variables mínimas para que las pruebas no dependan de un .env real.
// Las asignaciones con "??" respetan lo que ya haya en el entorno; las demás se fijan para que el resultado sea determinista.
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-test-secret-test-secret-1234';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://prueba:prueba123@localhost:5432/productos_upc';
// Las pruebas de integración usan HTTP plano (no HTTPS): la cookie no puede ser Secure.
process.env.COOKIE_SECURE = 'false';
