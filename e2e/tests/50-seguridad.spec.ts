import { test, expect } from '../support/fixtures';
import { anonymous } from '../support/api';
import { BASE_URL } from '../support/env';

test.describe('HU-03: protección de la API', () => {
  test('HU-03 CA-3: sin token, los endpoints de productos y categorías responden 401', async () => {
    const anon = await anonymous();
    for (const path of ['/products', '/products/99999999', '/categories', '/categories/BEB/subcategories']) {
      expect((await anon.get(path)).status(), path).toBe(401);
    }
    expect((await anon.post('/products', { data: {} })).status()).toBe(401);
    await anon.dispose();
  });

  test('HU-03 CA-3: un token alterado o inválido responde 401', async ({ adminApi }) => {
    const state = await adminApi.storageState();
    const token = state.cookies.find((c) => c.name === 'access_token')!.value;
    const [h, p, s] = token.split('.');
    const flipped = s.slice(0, -2) + (s.endsWith('AA') ? 'BB' : 'AA');
    // Alterar el payload (p. ej. cambiar el rol) sin volver a firmar.
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
    payload.role = 'admin';
    payload.sub = 'otro';
    const forgedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const variants = {
      'firma alterada': `${h}.${p}.${flipped}`,
      'payload alterado': `${h}.${forgedPayload}.${s}`,
      'alg none': `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${p}.`,
      basura: 'no-es-un-jwt',
    };
    const anon = await anonymous();
    for (const [name, value] of Object.entries(variants)) {
      const byCookie = await anon.get('/products', { headers: { Cookie: `access_token=${value}` } });
      expect(byCookie.status(), `cookie ${name}`).toBe(401);
      const byBearer = await anon.get('/products', { headers: { Authorization: `Bearer ${value}` } });
      expect(byBearer.status(), `bearer ${name}`).toBe(401);
    }
    await anon.dispose();
  });

  test('Seguridad: el endpoint de salud es público y no filtra detalles internos', async () => {
    const anon = await anonymous();
    const res = await anon.get('/health');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.database).toBe('up');
    expect(JSON.stringify(body)).not.toMatch(/postgres|password|secret|DATABASE_URL/i);
    await anon.dispose();
  });
});

test.describe('Seguridad observable en el navegador', () => {
  test('Cabeceras de seguridad presentes en el Front', async ({ page }) => {
    const res = await page.goto('/products');
    const h = res!.headers();
    expect(h['content-security-policy']).toContain("default-src 'self'");
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['referrer-policy']).toBeTruthy();
    expect(h['x-powered-by']).toBeUndefined();
  });

  test('Cabeceras de seguridad presentes en la API', async ({ adminApi }) => {
    const res = await adminApi.get('/products/99999999');
    const h = res.headers();
    expect(h['content-security-policy']).toBeTruthy();
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-powered-by']).toBeUndefined();
    expect(h['x-correlation-id']).toBeTruthy();
  });

  test('Cookies de sesión: httpOnly, SameSite=Strict y el JWT no es accesible desde JavaScript ni está en el almacenamiento web', async ({ page, context }) => {
    await page.goto('/products');
    await expect(page.locator('tbody tr').first()).toBeVisible();
    const cookies = await context.cookies();
    for (const name of ['access_token', 'refresh_token']) {
      const c = cookies.find((x) => x.name === name);
      expect(c, name).toBeDefined();
      expect(c!.httpOnly, `${name} httpOnly`).toBe(true);
      expect(c!.sameSite, `${name} sameSite`).toBe('Strict');
    }
    const visible = await page.evaluate(() => ({
      cookie: document.cookie,
      local: JSON.stringify({ ...localStorage }),
      session: JSON.stringify({ ...sessionStorage }),
    }));
    expect(visible.cookie).not.toMatch(/access_token|refresh_token/);
    expect(visible.local).toBe('{}');
    expect(visible.session).toBe('{}');
  });

  test('CSRF: una escritura sin la cabecera X-Requested-With se rechaza (403)', async ({ adminApi }) => {
    const state = await adminApi.storageState();
    const cookie = state.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const bare = await anonymous({});
    const res = await bare.post('/products', { headers: { Cookie: cookie }, data: { upcCode: '999990000009', categoryCode: 'BEB', subCategoryCode: 'BEB-AGU' } });
    expect(res.status()).toBe(403);
    await bare.dispose();
  });

  test('Seguridad: la API no acepta solicitudes de escritura con el origen del Front sin cookies (sin sesión = 401)', async () => {
    const anon = await anonymous();
    const res = await anon.delete('/products/99999999', { headers: { Origin: BASE_URL } });
    expect(res.status()).toBe(401);
    await anon.dispose();
  });

  test('Seguridad: un texto con HTML en la descripción se muestra como texto, no se ejecuta (XSS)', async ({ page, makeProduct }) => {
    const payload = '<img src=x onerror="window.__xss=1">';
    const p = await makeProduct({ upcDescription: payload });
    await page.goto(`/products/${p.id}`);
    await expect(page.locator('dl.details')).toContainText(payload);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  });
});
