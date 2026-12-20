import { test, expect } from '@playwright/test';
import { USERS } from '../support/env';

// Estas pruebas parten sin sesión y son las ÚNICAS que inician sesión por la interfaz (límite de intentos de login).
test.use({ storageState: { cookies: [], origins: [] } });

const EVIDENCE = '../docs/evidencia-uat';

test.describe('Pantalla de login', () => {
  test('HU-03 CA-4: login válido por la UI entra al catálogo y la sesión queda en cookies httpOnly (no en localStorage)', async ({ page, context }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Catálogo de Productos UPC' })).toBeVisible();
    await page.screenshot({ path: `${EVIDENCE}/01-login.png` });

    await page.getByLabel('Correo').fill(USERS.admin.email);
    await page.getByLabel('Contraseña').fill(USERS.admin.password);
    await page.getByRole('button', { name: 'Ingresar' }).click();

    await expect(page).toHaveURL(/\/products$/);
    await expect(page.getByText(USERS.admin.email)).toBeVisible();
    await expect(page.locator('.badge')).toHaveText('admin');

    const cookies = await context.cookies();
    const access = cookies.find((c) => c.name === 'access_token');
    const refresh = cookies.find((c) => c.name === 'refresh_token');
    expect(access?.httpOnly).toBe(true);
    expect(refresh?.httpOnly).toBe(true);
    expect(access?.sameSite).toBe('Strict');

    // Desviación aprobada: el JWT NO está en localStorage/sessionStorage ni es legible desde JavaScript.
    const leaks = await page.evaluate(() => {
      const dump = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie;
      return /eyJ[A-Za-z0-9_-]{10,}/.test(dump) || localStorage.length + sessionStorage.length > 0;
    });
    expect(leaks).toBe(false);
  });

  test('HU-03 CA-2: credenciales inválidas muestran un mensaje en español y no inician sesión', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Correo').fill(USERS.manager.email);
    await page.getByLabel('Contraseña').fill('ClaveIncorrecta1!');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    const alert = page.locator('.error[role="alert"]');
    await expect(alert).toBeVisible();
    // Desviación aprobada: mensaje genérico (no revela si el usuario existe).
    await expect(alert).toHaveText('Credenciales inválidas');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
  });

  test('Usabilidad: campos vacíos muestran aviso en español sin llamar a la API', async ({ page }) => {
    let loginCalls = 0;
    page.on('request', (r) => r.url().includes('/auth/login') && loginCalls++);
    await page.goto('/login');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page.locator('.error[role="alert"]')).toHaveText('Ingresa tu correo y tu contraseña');
    expect(loginCalls).toBe(0);
  });

  test('Usabilidad: el correo tiene el foco al abrir el login y se puede enviar con Enter', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByLabel('Correo')).toBeFocused();
    await page.getByLabel('Correo').fill('');
    await page.getByLabel('Contraseña').press('Enter');
    await expect(page.locator('.error[role="alert"]')).toBeVisible();
  });

  test('Usabilidad: estado de carga del botón mientras se valida el login', async ({ page }) => {
    await page.route('**/api/auth/login', async (route) => {
      await new Promise((r) => setTimeout(r, 800));
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ statusCode: 401, message: 'Credenciales inválidas' }) });
    });
    await page.goto('/login');
    await page.getByLabel('Correo').fill('x@prueba.local');
    await page.getByLabel('Contraseña').fill('algo');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page.getByRole('button', { name: 'Ingresando…' })).toBeDisabled();
    await expect(page.locator('.error[role="alert"]')).toBeVisible();
  });

  test('HU-03 CA-3 (UI): sin sesión, abrir /products redirige a /login', async ({ page }) => {
    await page.goto('/products');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('HU-03 CA-3 (UI): cookies de sesión falsas no dan acceso (la API manda) y vuelve a /login', async ({ page, context }) => {
    await context.addCookies([
      { name: 'access_token', value: 'basura', url: 'http://localhost:3001' },
      { name: 'refresh_token', value: 'basura', url: 'http://localhost:3001' },
    ]);
    await page.goto('/products');
    await expect(page).toHaveURL(/\/login$/);
  });
});
