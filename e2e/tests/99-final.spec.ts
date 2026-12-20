import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { freshSession, listProducts, sweepTestProducts } from '../support/api';
import { EXPECTED_PRODUCTS } from '../support/env';

test.use({ storageState: { cookies: [], origins: [] } });

test('Datos: tras la suite no quedan productos de prueba y el catálogo tiene de nuevo exactamente los productos originales (109)', async () => {
  const admin = await freshSession('admin');
  const leftovers = await sweepTestProducts(admin);
  test.info().annotations.push({ type: 'limpieza', description: `Productos de prueba huérfanos eliminados: ${leftovers}` });
  const baseline = JSON.parse(readFileSync('.auth/baseline.json', 'utf8')).products as number;
  const all = await listProducts(admin);
  expect(baseline).toBe(EXPECTED_PRODUCTS);
  expect(all).toHaveLength(EXPECTED_PRODUCTS);
  expect(all.filter((p) => p.upcCode.startsWith('99999'))).toHaveLength(0);
  expect(Number((await admin.get('/products')).headers()['x-total-count'])).toBe(EXPECTED_PRODUCTS);
  await admin.dispose();
});
