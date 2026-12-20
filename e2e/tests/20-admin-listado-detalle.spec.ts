import { test, expect } from '../support/fixtures';
import { listProducts } from '../support/api';

const EVIDENCE = '../docs/evidencia-uat';
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

test.describe('HU-01 y HU-02: listado y detalle (admin)', () => {
  test('HU-02 CA-1: la tabla muestra todos los productos del catálogo con las columnas pedidas', async ({ page, adminApi }) => {
    const all = await listProducts(adminApi);
    await page.goto('/products');
    await expect(page.getByRole('heading', { name: /Productos/ })).toContainText(`(${all.length})`);
    const headers = await page.locator('thead th').allTextContents();
    expect(headers).toEqual(['Descripción', 'UPC', 'Categoría', 'SubCategoría', 'Fecha de alta', 'Última modificación', 'Acciones']);
    await expect(page.locator('tbody tr')).toHaveCount(all.length);
    // La primera fila coincide con los datos de la API (UPC, categoría y subcategoría).
    const first = page.locator('tbody tr').first();
    await expect(first.locator('td').nth(1)).toHaveText(all[0].upcCode);
    await expect(first.locator('td').nth(2)).toHaveText(all[0].categoryCode);
    await expect(first.locator('td').nth(3)).toHaveText(all[0].subCategoryCode);
    await page.screenshot({ path: `${EVIDENCE}/02-listado-admin.png`, fullPage: false });
  });

  test('HU-01 CA-1/CA-2: cada producto muestra su clasificación y la subcategoría pertenece a su categoría', async ({ page, adminApi }) => {
    const all = await listProducts(adminApi);
    const cats = (await (await adminApi.get('/categories')).json()) as { code: string }[];
    const subsByCat = new Map<string, Set<string>>();
    for (const c of cats) {
      const subs = (await (await adminApi.get(`/categories/${c.code}/subcategories`)).json()) as { code: string }[];
      subsByCat.set(c.code, new Set(subs.map((s) => s.code)));
    }
    expect(cats.length).toBeGreaterThan(0);
    for (const p of all) expect(subsByCat.get(p.categoryCode)?.has(p.subCategoryCode), `producto ${p.upcCode}`).toBe(true);
    await page.goto('/products');
    const rows = page.locator('tbody tr');
    await expect(rows).toHaveCount(all.length);
    const texts = await rows.evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].slice(2, 4).map((td) => td.textContent?.trim() ?? '')));
    for (const [cat, sub] of texts) {
      expect(cat).not.toBe('');
      expect(sub).not.toBe('');
    }
  });

  test('HU-02 CA-1 / DoD: las fechas del listado están en UTC ISO 8601', async ({ page }) => {
    await page.goto('/products');
    await expect(page.locator('tbody tr').first().locator('td.mono')).toHaveCount(3);
    const dates = await page.locator('tbody tr').first().locator('td.mono').allTextContents();
    expect(dates).toHaveLength(3); // UPC, fecha de alta y última modificación
    expect(dates.filter((d) => ISO.test(d))).toHaveLength(2);
  });

  test('HU-02 CA-2: el detalle muestra toda la información del producto', async ({ page, adminApi }) => {
    const [first] = await listProducts(adminApi);
    await page.goto('/products');
    await page.locator('tbody tr').first().getByRole('link', { name: 'Ver' }).click();
    await expect(page).toHaveURL(new RegExp(`/products/${first.id}$`));
    await expect(page.getByRole('heading', { name: 'Detalle del producto' })).toBeVisible();
    const details = page.locator('dl.details');
    for (const label of ['Descripción', 'UPC', 'Categoría', 'SubCategoría', 'Fecha de alta', 'Dado de alta por', 'Última modificación', 'Modificado por']) {
      await expect(details.locator('dt', { hasText: new RegExp(`^${label}$`) })).toBeVisible();
    }
    await expect(details).toContainText(first.upcCode);
    await expect(details).toContainText(first.addedBy);
    await expect(details).toContainText(first.modifiedBy);
    await page.screenshot({ path: `${EVIDENCE}/08-detalle.png` });
  });

  test('HU-02 CA-3: un id inexistente muestra un mensaje claro (404) con código de soporte', async ({ page }) => {
    await page.goto('/products/99999999');
    const banner = page.locator('.error[role="alert"]');
    await expect(banner).toContainText('no existe');
    await expect(banner).toContainText('Código de soporte:');
    await page.goto('/products/99999999/edit');
    await expect(page.locator('.error[role="alert"]')).toContainText('no existe');
  });

  test('HU-02 CA-3 (API): consultar, editar y eliminar un id inexistente responde 404 con mensaje claro', async ({ adminApi }) => {
    const get = await adminApi.get('/products/99999999');
    expect(get.status()).toBe(404);
    expect((await get.json()).message).toContain('no existe');
    const patch = await adminApi.patch('/products/99999999', { data: { upcCode: '999990000000', categoryCode: 'BEB', subCategoryCode: 'BEB-AGU' } });
    expect(patch.status()).toBe(404);
    const del = await adminApi.delete('/products/99999999');
    expect(del.status()).toBe(404);
    expect((await del.json()).message).toContain('no existe');
  });

  test('Usabilidad: el listado muestra un estado de carga y la búsqueda filtra por UPC', async ({ page, adminApi }) => {
    await page.route('**/api/products', async (route) => {
      await new Promise((r) => setTimeout(r, 700));
      await route.continue();
    });
    await page.goto('/products');
    await expect(page.getByText('Cargando productos…')).toBeVisible();
    await expect(page.locator('tbody tr').first()).toBeVisible();
    const [first] = await listProducts(adminApi);
    await page.getByLabel('Buscar productos').fill(first.upcCode);
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await page.getByLabel('Buscar productos').fill('zzz-no-existe');
    await expect(page.getByText('No hay productos para mostrar.')).toBeVisible();
  });

  test('HU-02 CA-10: un error inesperado muestra el mensaje y el código de soporte (simulado con 500)', async ({ page }) => {
    // El error 500 se SIMULA interceptando la petición: no hay forma segura de provocar uno real en la API.
    await page.route('**/api/products', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Error interno del servidor', correlationId: 'corr-e2e-1234' }) }),
    );
    await page.goto('/products');
    const banner = page.locator('.error[role="alert"]');
    await expect(banner).toContainText('Error interno del servidor');
    await expect(banner).toContainText('Código de soporte: corr-e2e-1234');
  });

  test('HU-02 CA-10 (API): los errores incluyen correlationId (cuerpo y cabecera X-Correlation-Id)', async ({ adminApi }) => {
    const res = await adminApi.get('/products/99999999');
    const body = await res.json();
    expect(body.correlationId).toBeTruthy();
    expect(res.headers()['x-correlation-id']).toBe(body.correlationId);
    expect(JSON.stringify(body)).not.toMatch(/\sat\s.+\.(ts|js):\d+|node_modules|prisma/i); // sin stack ni rutas
  });
});
