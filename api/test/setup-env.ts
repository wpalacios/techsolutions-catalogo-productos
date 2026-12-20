// Variables mínimas para que las pruebas unitarias no dependan de un .env real.
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-test-secret-test-secret-1234';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://prueba:prueba123@localhost:5432/productos_upc';
