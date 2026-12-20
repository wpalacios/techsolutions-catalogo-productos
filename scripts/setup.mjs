// Genera el archivo .env local con un JWT_SECRET aleatorio.
// Uso: npm run setup   (no sobrescribe un .env existente; usa --force para regenerarlo)
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, '.env');

if (existsSync(target) && !process.argv.includes('--force')) {
  console.log('.env ya existe; no se modifica (usa --force para regenerarlo).');
  process.exit(0);
}

// Si el puerto 5432 está ocupado: POSTGRES_PORT=5433 npm run setup
const dbPort = process.env.POSTGRES_PORT ?? '5432';

const env = `# Generado por scripts/setup.mjs. No se versiona.
POSTGRES_DB=productos_upc
POSTGRES_USER=prueba
POSTGRES_PASSWORD=prueba123
POSTGRES_PORT=${dbPort}

# API (NestJS). El secreto del JWT vive SOLO aquí; el Front nunca lo conoce.
DATABASE_URL=postgresql://prueba:prueba123@localhost:${dbPort}/productos_upc
JWT_SECRET=${randomBytes(48).toString('base64url')}
API_PORT=3000
CORS_ORIGINS=http://localhost:3001
COOKIE_SECURE=false
CSV_PATH=../data/productos.csv

# Usuarios semilla (solo desarrollo). Cámbialas fuera de un entorno local.
SEED_ADMIN_PASSWORD=Admin123!
SEED_MANAGER_PASSWORD=Manager123!

# Front (Next.js): URL interna de la API para el proxy /api/*
API_URL=http://localhost:3000
`;

writeFileSync(target, env, { mode: 0o600 });
console.log('.env creado con un JWT_SECRET aleatorio.');
