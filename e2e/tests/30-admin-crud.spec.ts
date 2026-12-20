import { test, expect } from '../support/fixtures';
import { listProducts, sweepTestProducts, testUpc, ProductDto } from '../support/api';

const EVIDENCE = '../docs/evidencia-uat';
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

test.afterEach(async ({ adminApi }) => {
  await sweepTestProducts(adminApi); // red de seguridad: borra solo UPC con prefijo 99999
});

async function rowFor(page: import('@playwright/test').Page, upc: string) {
  await page.getByLabel('Buscar productos').fill(upc);
  return page.locator('tbody tr', { hasText: upc });
}

test.describe('HU-02: validación, duplicados y selects dependientes (admin)', () => {
  test('HU-02 CA-4: guardar sin campos obligatorios indica cuáles faltan y no envía nada', async ({ page }) => {
    let writes = 0;
    page.on('request', (r) => r.url().includes('/api/products') && r.method() === 'POST' && writes++);
    await page.goto('/products/new');
    await page.getByRole('button', { name: 'Crear producto' }).click();
    await expect(page.getByText('El UpcCode es obligatorio')).toBeVisible();
    await expect(page.getByText('Selecciona una categoría')).toBeVisible();
    await expect(page.getByText('Selecciona una subcategoría')).toBeVisible();
    expect(writes).toBe(0);
    await expect(page.locator('#upcCode')).toHaveAttribute('aria-invalid', 'true');
    await page.screenshot({ path: `${EVIDENCE}/04-formulario-errores.png` });
  });

  test('HU-02 CA-4: un UPC que no tiene 12 dígitos se rechaza en el Front', async ({ page }) => {
    await page.goto('/products/new');
    await page.locator('#upcCode').fill('12345');
    await page.getByRole('button', { name: 'Crear producto' }).click();
    await expect(page.getByText('El UpcCode debe tener exactamente 12 dígitos numéricos')).toBeVisible();
  });

  test('HU-02 CA-4 (API): faltar UpcCode, CategoryCode o SubCategoryCode responde 400 indicando el campo', async ({ adminApi }) => {
    const full = { upcCode: testUpc(), categoryCode: 'BEB', subCategoryCode: 'BEB-AGU' };
    const expected: Record<string, RegExp> = { upcCode: /UpcCode/i, categoryCode: /categoryCode/, subCategoryCode: /subCategoryCode/ };
    for (const field of Object.keys(expected)) {
      const data: Record<string, string> = { ...full };
      delete data[field];
      const res = await adminApi.post('/products', { data });
      expect(res.status(), field).toBe(400);
      expect(JSON.stringify((await res.json()).message), field).toMatch(expected[field]);
    }
  });

  test('HU-02 CA-5: un UPC existente se avisa antes de enviar el formulario', async ({ page, adminApi }) => {
    const [existing] = await listProducts(adminApi);
    let writes = 0;
    page.on('request', (r) => r.url().includes('/api/products') && r.method() === 'POST' && writes++);
    await page.goto('/products/new');
    await page.locator('#upcCode').fill(existing.upcCode);
    await expect(page.getByText('Este UPC ya existe en el catálogo')).toBeVisible();
    expect(writes).toBe(0);
    await page.screenshot({ path: `${EVIDENCE}/05-upc-duplicado.png` });
  });

  test('HU-02 CA-5: si igualmente se envía, la API rechaza el duplicado (409) y la UI lo informa', async ({ page, adminApi }) => {
    const [existing] = await listProducts(adminApi);
    await page.goto('/products/new');
    await page.locator('#upcCode').fill(existing.upcCode);
    await page.locator('#categoryCode').selectOption('BEB');
    await page.locator('#subCategoryCode').selectOption('BEB-AGU');
    await page.getByRole('button', { name: 'Crear producto' }).click();
    await expect(page.getByText('El UPC ya existe en el catálogo').first()).toBeVisible();
    await expect(page).toHaveURL(/\/products\/new$/);
    expect((await listProducts(adminApi)).filter((p) => p.upcCode === existing.upcCode)).toHaveLength(1);
  });

  test('HU-02 CA-5 (API): un UPC duplicado responde 409 y no se crea otro registro', async ({ adminApi, makeProduct }) => {
    const p = await makeProduct();
    const res = await adminApi.post('/products', { data: { upcCode: p.upcCode, categoryCode: 'LAC', subCategoryCode: 'LAC-LEC' } });
    expect(res.status()).toBe(409);
    expect((await res.json()).message).toContain('ya existe');
    expect((await listProducts(adminApi)).filter((x) => x.upcCode === p.upcCode)).toHaveLength(1);
  });

  test('HU-02 CA-6 / HU-E3: SubCategoría depende de la Categoría y se limpia al cambiar de categoría', async ({ page }) => {
    await page.goto('/products/new');
    const sub = page.locator('#subCategoryCode');
    await expect(sub).toBeDisabled();
    await page.locator('#categoryCode').selectOption('BEB');
    await expect(sub).toBeEnabled();
    await expect(sub.locator('option').nth(1)).toHaveText(/^BEB-/);
    const bebOptions = (await sub.locator('option').allTextContents()).slice(1);
    expect(bebOptions.length).toBeGreaterThan(0);
    expect(bebOptions.every((t) => t.startsWith('BEB-'))).toBe(true);
    await sub.selectOption('BEB-AGU');
    await expect(sub).toHaveValue('BEB-AGU');
    await page.screenshot({ path: `${EVIDENCE}/06-selects-dependientes.png` });

    await page.locator('#categoryCode').selectOption('LAC');
    await expect(sub).toHaveValue(''); // limpieza al cambiar categoría
    await expect(sub.locator('option').nth(1)).toHaveText(/^LAC-/);
    const lacOptions = (await sub.locator('option').allTextContents()).slice(1);
    expect(lacOptions.every((t) => t.startsWith('LAC-'))).toBe(true);
  });

  test('HU-02 CA-6 (API): una subcategoría de otra categoría se rechaza con 400', async ({ adminApi }) => {
    const res = await adminApi.post('/products', { data: { upcCode: testUpc(), categoryCode: 'LAC', subCategoryCode: 'BEB-AGU' } });
    expect(res.status()).toBe(400);
    expect((await res.json()).message).toContain('no pertenece');
  });
});

test.describe('HU-02: crear, editar y eliminar (admin)', () => {
  test('HU-02 CA-7: crear con confirmación y listado actualizado, con auditoría fijada por el servidor', async ({ page, adminApi }) => {
    const upc = testUpc();
    await page.goto('/products/new');
    await page.locator('#upcCode').fill(upc);
    await page.locator('#upcDescription').fill('Producto creado desde E2E');
    await page.locator('#categoryCode').selectOption('PAN');
    await page.locator('#subCategoryCode').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Crear producto' }).click();

    await expect(page).toHaveURL(/\/products\?saved=created$/);
    await expect(page.getByRole('status')).toHaveText('Producto creado correctamente.');
    await expect(await rowFor(page, upc)).toHaveCount(1);

    const created = (await listProducts(adminApi)).find((p) => p.upcCode === upc) as ProductDto;
    expect(created.dateAdded).toMatch(ISO);
    expect(created.updatedDate).toMatch(ISO);
    expect(created.addedBy).toBe('admin@prueba.local'); // desviación aprobada: lo fija el servidor, no el Front
    expect(created.modifiedBy).toBe('admin@prueba.local');
  });

  test('HU-02 CA-7: editar conserva la fecha de alta, actualiza la modificación y quién modificó', async ({ page, makeProduct, adminApi }) => {
    const p = await makeProduct({ upcDescription: 'Antes de editar' });
    await new Promise((r) => setTimeout(r, 1200)); // las fechas tienen precisión de segundos
    await page.goto(`/products/${p.id}/edit`);
    await expect(page.locator('#upcCode')).toHaveValue(p.upcCode);
    await page.locator('#upcDescription').fill('Después de editar');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page).toHaveURL(/\/products\?saved=updated$/);
    await expect(page.getByRole('status')).toHaveText('Producto actualizado correctamente.');

    const after = (await (await adminApi.get(`/products/${p.id}`)).json()) as ProductDto;
    expect(after.upcDescription).toBe('Después de editar');
    expect(after.dateAdded).toBe(p.dateAdded);
    expect(after.addedBy).toBe(p.addedBy);
    expect(Date.parse(after.updatedDate)).toBeGreaterThan(Date.parse(p.updatedDate));
    expect(after.modifiedBy).toBe('admin@prueba.local');

    await page.goto(`/products/${p.id}`);
    await expect(page.locator('dl.details')).toContainText('Después de editar');
  });

  test('HU-02 CA-7: editar un producto sin cambiar su UPC no marca duplicado', async ({ page, makeProduct }) => {
    const p = await makeProduct();
    await page.goto(`/products/${p.id}/edit`);
    await page.waitForTimeout(700); // espera de 400 ms del aviso de duplicado
    await expect(page.getByText('Este UPC ya existe en el catálogo')).toHaveCount(0);
  });

  test('HU-02 CA-8: eliminar pide confirmación; cancelar no borra', async ({ page, makeProduct, adminApi }) => {
    const p = await makeProduct({ upcDescription: 'Producto a eliminar' });
    await page.goto('/products');
    const row = await rowFor(page, p.upcCode);
    await row.getByRole('button', { name: 'Eliminar' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(p.upcCode);
    await expect(dialog).toContainText('Esta acción no se puede deshacer');
    await page.screenshot({ path: `${EVIDENCE}/07-modal-borrado.png` });
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toHaveCount(1);
    expect((await adminApi.get(`/products/${p.id}`)).status()).toBe(200);
  });

  test('HU-02 CA-8: confirmar la eliminación hace desaparecer el producto del listado y de la API', async ({ page, makeProduct, adminApi }) => {
    const p = await makeProduct({ upcDescription: 'Producto a eliminar' });
    await page.goto('/products');
    const row = await rowFor(page, p.upcCode);
    await row.getByRole('button', { name: 'Eliminar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click();
    await expect(page.getByRole('status')).toHaveText(`Producto ${p.upcCode} eliminado.`);
    await expect(row).toHaveCount(0);
    expect((await adminApi.get(`/products/${p.id}`)).status()).toBe(404);
  });

  test('Usabilidad: el modal de borrado se maneja con teclado (Tab llega a los botones, Enter cancela)', async ({ page, makeProduct }) => {
    const p = await makeProduct();
    await page.goto('/products');
    const row = await rowFor(page, p.upcCode);
    await row.getByRole('button', { name: 'Eliminar' }).focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog).toHaveAttribute('aria-labelledby', 'del-title');
    // Los botones del diálogo se alcanzan con Tab y Enter sobre "Cancelar" cierra sin borrar.
    const cancel = dialog.getByRole('button', { name: 'Cancelar' });
    for (let i = 0; i < 12 && !(await cancel.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(row).toHaveCount(1);
  });

  // DEFECTO DE ACCESIBILIDAD (ver informe): el diálogo no mueve el foco al abrirse ni se cierra con Escape.
  test.fail('Usabilidad: al abrir el modal de borrado el foco entra al diálogo', async ({ page, makeProduct }) => {
    const p = await makeProduct();
    await page.goto('/products');
    const row = await rowFor(page, p.upcCode);
    await row.getByRole('button', { name: 'Eliminar' }).click();
    const inside = await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
    expect(inside).toBe(true);
  });

  test.fail('Usabilidad: Escape cierra el modal de borrado', async ({ page, makeProduct }) => {
    const p = await makeProduct();
    await page.goto('/products');
    const row = await rowFor(page, p.upcCode);
    await row.getByRole('button', { name: 'Eliminar' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1500 });
  });

  test('HU-02 CA-9 (desviación aprobada): el Front no envía el token en el body; la sesión viaja en cookies httpOnly', async ({ page }) => {
    const bodies: string[] = [];
    page.on('request', (r) => r.url().includes('/api/products') && r.method() === 'POST' && bodies.push(r.postData() ?? ''));
    await page.goto('/products/new');
    await page.locator('#upcCode').fill(testUpc());
    await page.locator('#categoryCode').selectOption('SNK');
    await page.locator('#subCategoryCode').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Crear producto' }).click();
    await expect(page).toHaveURL(/saved=created/);
    expect(bodies).toHaveLength(1);
    expect(Object.keys(JSON.parse(bodies[0])).sort()).toEqual(['categoryCode', 'subCategoryCode', 'upcCode', 'upcDescription']);
    expect(bodies[0]).not.toMatch(/token|eyJ/i);
  });

  test('Seguridad: un campo "token" en el body de una escritura es rechazado (400)', async ({ adminApi }) => {
    const res = await adminApi.post('/products', { data: { upcCode: testUpc(), categoryCode: 'BEB', subCategoryCode: 'BEB-AGU', token: 'abc' } });
    expect(res.status()).toBe(400);
    expect(JSON.stringify((await res.json()).message)).toContain('token');
  });

  test('Roles (API): el admin puede consultar, crear, editar y eliminar', async ({ adminApi }) => {
    const upc = testUpc();
    const created = await adminApi.post('/products', { data: { upcCode: upc, upcDescription: 'API admin', categoryCode: 'BEB', subCategoryCode: 'BEB-AGU' } });
    expect(created.status()).toBe(201);
    const { id } = (await created.json()) as ProductDto;
    expect((await adminApi.get(`/products/${id}`)).status()).toBe(200);
    const patched = await adminApi.patch(`/products/${id}`, { data: { upcCode: upc, upcDescription: 'editado', categoryCode: 'BEB', subCategoryCode: 'BEB-AGU' } });
    expect(patched.status()).toBe(200);
    expect((await adminApi.delete(`/products/${id}`)).status()).toBe(204);
    expect((await adminApi.get(`/products/${id}`)).status()).toBe(404);
  });
});
