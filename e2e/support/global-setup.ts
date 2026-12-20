import { mkdirSync, writeFileSync } from 'node:fs';
import { request } from '@playwright/test';
import { loginRaw } from './api';
import { API_URL, AUTH_DIR, BASE_URL, USERS, statePath } from './env';

async function reachable(url: string): Promise<boolean> {
  try {
    const ctx = await request.newContext();
    const res = await ctx.get(url, { timeout: 5000 });
    await ctx.dispose();
    return res.status() < 500;
  } catch {
    return false;
  }
}

/** Verifica que los servicios estén en marcha y hace UN login por rol (se reutiliza como storageState). */
export default async function globalSetup(): Promise<void> {
  if (!(await reachable(`${API_URL}/health`))) {
    throw new Error(`La API no responde en ${API_URL}. Levántala antes de correr las pruebas E2E (ver e2e/README.md).`);
  }
  if (!(await reachable(`${BASE_URL}/login`))) {
    throw new Error(`El Front no responde en ${BASE_URL}. Levántalo antes de correr las pruebas E2E (ver e2e/README.md).`);
  }
  mkdirSync(AUTH_DIR, { recursive: true });
  for (const role of ['admin', 'manager'] as const) {
    const { ctx, res } = await loginRaw(USERS[role].email, USERS[role].password);
    if (!res.ok()) throw new Error(`Login de ${role} falló (${res.status()}). Revisa E2E_ADMIN_PASSWORD / E2E_MANAGER_PASSWORD.`);
    await ctx.storageState({ path: statePath(role) });
    if (role === 'admin') {
      const count = Number((await ctx.get('/products')).headers()['x-total-count']);
      writeFileSync(`${AUTH_DIR}/baseline.json`, JSON.stringify({ products: count }));
    }
    await ctx.dispose();
  }
}
