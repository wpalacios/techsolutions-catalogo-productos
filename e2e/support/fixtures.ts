import { test as base, expect, APIRequestContext, BrowserContext } from '@playwright/test';
import { sessionFromState, ProductDto, createProduct, deleteProduct } from './api';
import { statePath } from './env';

type Fixtures = {
  /** API con la sesión del admin (storageState del global setup). */
  adminApi: APIRequestContext;
  managerApi: APIRequestContext;
  /** Crea productos de prueba (prefijo 99999) y los elimina al terminar la prueba. */
  makeProduct: (overrides?: Partial<ProductDto>) => Promise<ProductDto>;
  /** Contexto de navegador autenticado como manager. */
  managerContext: BrowserContext;
};

export const test = base.extend<Fixtures>({
  storageState: statePath('admin'),
  adminApi: async ({}, use) => {
    const ctx = await sessionFromState('admin');
    await use(ctx);
    await ctx.dispose();
  },
  managerApi: async ({}, use) => {
    const ctx = await sessionFromState('manager');
    await use(ctx);
    await ctx.dispose();
  },
  makeProduct: async ({ adminApi }, use) => {
    const created: number[] = [];
    await use(async (overrides) => {
      const p = await createProduct(adminApi, overrides);
      created.push(p.id);
      return p;
    });
    for (const id of created) await deleteProduct(adminApi, id);
  },
  managerContext: async ({ browser }, use) => {
    const ctx = await browser.newContext({ storageState: statePath('manager') });
    await use(ctx);
    await ctx.close();
  },
});

export { expect };
