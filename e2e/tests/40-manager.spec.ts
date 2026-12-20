import { test, expect } from '../support/fixtures';
import { listProducts, testUpc } from '../support/api';

const EVIDENCE = '../docs/evidencia-uat';

// Todas las pruebas de este archivo usan la sesión del manager (storageState del global setup).
test.use({ storageState: '.auth/manager.json' });

test.describe('HU-04: consulta de productos con el rol manager', () => {
  test('HU-04 CA-1: el manager ve el listado con las columnas pedidas', async ({ page, managerApi }) => {
    const all = await listProducts(managerApi);
    await page.goto('/products');
    await expect(page.locator('.badge')).toHaveText('manager');
    await expect(page.getByText('manager@prueba.local')).toBeVisible();
    expect(await page.locator('thead th').allTextContents()).toEqual(['Descripción', 'UPC', 'Categoría', 'SubCategoría', 'Fecha de alta', 'Última modificación', 'Acciones']);
    await expect(page.locator('tbody tr')).toHaveCount(all.length);
    await page.screenshot({ path: `${EVIDENCE}/03-listado-manager.png` });
  });

  test('HU-04 CA-2: el manager consulta el detalle completo de un producto', async ({ page, managerApi }) => {
    const [first] = await listProducts(managerApi);
    await page.goto(`/products/${first.id}`);
    const details = page.locator('dl.details');
    await expect(details).toContainText(first.upcCode);
    await expect(details).toContainText('Dado de alta por');
    await expect(details).toContainText('Modificado por');
  });

  test('HU-04 CA-3: el manager NO ve las opciones Crear, Editar ni Eliminar', async ({ page, managerApi }) => {
    const [first] = await listProducts(managerApi);
    await page.goto('/products');
    await expect(page.locator('tbody tr').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Nuevo producto' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Eliminar' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Ver' }).first()).toBeVisible();
    await page.goto(`/products/${first.id}`);
    await expect(page.getByRole('heading', { name: 'Detalle del producto' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
  });

  test('HU-04 CA-3: el manager no accede a /products/new ni a la edición (aviso de permisos, sin formulario)', async ({ page, managerApi }) => {
    const [first] = await listProducts(managerApi);
    await page.goto('/products/new');
    await expect(page.getByText('No tienes permisos para crear productos.')).toBeVisible();
    await expect(page.locator('form')).toHaveCount(0);
    await page.goto(`/products/${first.id}/edit`);
    await expect(page.getByText('No tienes permisos para editar productos.')).toBeVisible();
    await expect(page.locator('form')).toHaveCount(0);
  });

  test('HU-04 CA-4 / HU-03 CA-5 (API): el manager recibe 403 en POST, PATCH y DELETE y los datos no cambian', async ({ managerApi, adminApi, makeProduct }) => {
    // Se usa un producto de prueba (prefijo 99999): si el control fallara, no se tocarían los datos cargados.
    const target = await makeProduct({ upcDescription: 'Intocable' });
    const before = (await listProducts(adminApi)).length;

    const post = await managerApi.post('/products', { data: { upcCode: testUpc(), categoryCode: 'BEB', subCategoryCode: 'BEB-AGU' } });
    expect(post.status()).toBe(403);
    const patch = await managerApi.patch(`/products/${target.id}`, { data: { upcCode: target.upcCode, upcDescription: 'hackeado', categoryCode: 'BEB', subCategoryCode: 'BEB-AGU' } });
    expect(patch.status()).toBe(403);
    const del = await managerApi.delete(`/products/${target.id}`);
    expect(del.status()).toBe(403);

    const after = await (await adminApi.get(`/products/${target.id}`)).json();
    expect(after.upcDescription).toBe('Intocable');
    expect((await listProducts(adminApi)).length).toBe(before);
  });

  test('HU-04 / HU-03 CA-5 (UI+API): el manager puede consultar (GET) productos y categorías', async ({ managerApi }) => {
    expect((await managerApi.get('/products')).status()).toBe(200);
    expect((await managerApi.get('/categories')).status()).toBe(200);
    expect((await managerApi.get('/categories/BEB/subcategories')).status()).toBe(200);
  });
});
