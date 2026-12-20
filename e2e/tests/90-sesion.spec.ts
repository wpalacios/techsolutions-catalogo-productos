import { test, expect } from '@playwright/test';
import { anonymous, freshSession } from '../support/api';
import { BASE_URL, USERS } from '../support/env';

// Estas pruebas rotan o revocan sesiones: usan SESIONES PROPIAS (un login por prueba) para no afectar al resto.
// Por eso van al final (prefijo 90) y no reutilizan el storageState compartido.
test.use({ storageState: { cookies: [], origins: [] } });

async function browserSession(context: import('@playwright/test').BrowserContext) {
  const api = await freshSession('admin');
  const state = await api.storageState();
  await context.addCookies(state.cookies);
  return api;
}

test.describe('HU-03: sesión persistente, renovación y cierre', () => {
  test('HU-03 CA-4: la sesión persiste tras recargar la página', async ({ page, context }) => {
    const api = await browserSession(context);
    await page.goto('/products');
    await expect(page.getByText(USERS.admin.email)).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/products$/);
    await expect(page.getByText(USERS.admin.email)).toBeVisible();
    await expect(page.locator('tbody tr').first()).toBeVisible();
    await api.dispose();
  });

  test('HU-03 DoD: con el access token vencido (cookie borrada) la sesión se renueva sin volver al login', async ({ page, context }) => {
    const api = await browserSession(context);
    await page.goto('/products');
    await expect(page.locator('tbody tr').first()).toBeVisible();
    const oldAccess = (await context.cookies()).find((c) => c.name === 'access_token')!.value;

    await context.clearCookies({ name: 'access_token' });
    expect((await context.cookies()).some((c) => c.name === 'access_token')).toBe(false);
    await page.reload();

    await expect(page).toHaveURL(/\/products$/);
    await expect(page.locator('tbody tr').first()).toBeVisible();
    const renewed = (await context.cookies()).find((c) => c.name === 'access_token');
    expect(renewed, 'el access token se volvió a emitir').toBeDefined();
    expect(renewed!.value).not.toBe(oldAccess);
    await api.dispose();
  });

  test('HU-03 CA-6: cerrar sesión vuelve al login y la API responde 401 después', async ({ page, context }) => {
    const api = await browserSession(context);
    await page.goto('/products');
    await expect(page.locator('tbody tr').first()).toBeVisible();
    const before = await context.cookies();
    const oldRefresh = before.find((c) => c.name === 'refresh_token')!.value;
    const oldAccess = before.find((c) => c.name === 'access_token')!.value;

    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);

    const after = await context.cookies();
    expect(after.find((c) => c.name === 'access_token')).toBeUndefined();
    expect(after.find((c) => c.name === 'refresh_token')).toBeUndefined();
    // Desde el navegador (sin cookies) la API responde 401.
    expect((await page.request.get('/api/products')).status()).toBe(401);
    expect((await page.request.get('/api/auth/me')).status()).toBe(401);
    // Volver atrás/abrir /products ya no entra.
    await page.goto('/products');
    await expect(page).toHaveURL(/\/login$/);

    // El refresh token anterior quedó revocado en el servidor: no puede renovar la sesión.
    const raw = await anonymous();
    const refreshed = await raw.post('/auth/refresh', { headers: { Cookie: `refresh_token=${oldRefresh}` } });
    expect(refreshed.status()).toBe(401);
    // Informativo: el access token (JWT sin estado) puede seguir siendo válido hasta su expiración de 15 min.
    const stale = await raw.get('/auth/me', { headers: { Cookie: `access_token=${oldAccess}` } });
    test.info().annotations.push({ type: 'informativo', description: `Access token previo al logout: HTTP ${stale.status()} (vence a los 15 min)` });
    await raw.dispose();
    await api.dispose();
  });

  test('HU-03 CA-1/CA-3: login por API devuelve la sesión en cookies y /auth/me informa el rol', async () => {
    const api = await freshSession('admin');
    const me = await api.get('/auth/me');
    expect(me.status()).toBe(200);
    expect(await me.json()).toEqual({ email: USERS.admin.email, role: 'admin' });
    await api.dispose();
  });
});
