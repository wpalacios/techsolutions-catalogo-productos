import { APIRequestContext, APIResponse, playwrightRequest } from './pw';
import { API_URL, BASE_URL, RoleName, USERS, statePath } from './env';

const CSRF = { 'X-Requested-With': 'fetch' };
/**
 * IMPORTANTE: el runner de Playwright aplica el `storageState` de `use` también a request.newContext().
 * Todo contexto "sin sesión" debe fijar un estado vacío de forma explícita (si no, hereda las cookies del admin).
 */
export const EMPTY_STATE = { cookies: [], origins: [] };

/** Login por API contra la API directamente; espera si el límite de intentos responde 429 (evita falsos fallos). */
export async function loginRaw(email: string, password: string): Promise<{ ctx: APIRequestContext; res: APIResponse }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const ctx = await playwrightRequest.newContext({ baseURL: API_URL, extraHTTPHeaders: CSRF, storageState: EMPTY_STATE });
    const res = await ctx.post('/auth/login', { data: { email, password } });
    if (res.status() !== 429) return { ctx, res };
    await ctx.dispose();
    await new Promise((r) => setTimeout(r, 62_000));
  }
  throw new Error('El límite de intentos de login no se liberó tras 3 esperas');
}

/** Sesión nueva (cookies propias) de un rol. Cuenta como un login. */
export async function freshSession(role: RoleName): Promise<APIRequestContext> {
  const { ctx, res } = await loginRaw(USERS[role].email, USERS[role].password);
  if (!res.ok()) throw new Error(`Login de ${role} falló con ${res.status()}`);
  return ctx;
}

/** Contexto de API que reutiliza el storageState guardado en el global setup (sin nuevos logins). */
export async function sessionFromState(role: RoleName): Promise<APIRequestContext> {
  return playwrightRequest.newContext({ baseURL: API_URL, extraHTTPHeaders: CSRF, storageState: statePath(role) });
}

export async function anonymous(extraHeaders: Record<string, string> = CSRF): Promise<APIRequestContext> {
  return playwrightRequest.newContext({ baseURL: API_URL, extraHTTPHeaders: extraHeaders, storageState: EMPTY_STATE });
}

export interface ProductDto {
  id: number;
  upcCode: string;
  upcDescription: string | null;
  categoryCode: string;
  subCategoryCode: string;
  dateAdded: string;
  updatedDate: string;
  addedBy: string;
  modifiedBy: string;
}

let counter = 0;
/** UPC de prueba: prefijo 99999 + 7 dígitos únicos por ejecución. */
export function testUpc(): string {
  counter += 1;
  const stamp = String(Date.now() % 100000).padStart(5, '0');
  return `99999${stamp}${String(counter % 100).padStart(2, '0')}`;
}

export const TEST_PREFIX = '99999';

export async function createProduct(admin: APIRequestContext, overrides: Partial<ProductDto> = {}): Promise<ProductDto> {
  const res = await admin.post('/products', {
    data: { upcCode: testUpc(), upcDescription: 'Producto E2E', categoryCode: 'BEB', subCategoryCode: 'BEB-AGU', ...overrides },
  });
  if (res.status() !== 201) throw new Error(`No se pudo crear el producto de prueba: ${res.status()} ${await res.text()}`);
  return (await res.json()) as ProductDto;
}

export async function deleteProduct(admin: APIRequestContext, id: number): Promise<void> {
  await admin.delete(`/products/${id}`);
}

export async function listProducts(ctx: APIRequestContext): Promise<ProductDto[]> {
  const res = await ctx.get('/products');
  if (!res.ok()) throw new Error(`GET /products respondió ${res.status()}`);
  return (await res.json()) as ProductDto[];
}

/** Borra solo productos de prueba (prefijo 99999). Nunca toca los datos cargados. */
export async function sweepTestProducts(admin: APIRequestContext): Promise<number> {
  const leftovers = (await listProducts(admin)).filter((p) => p.upcCode.startsWith(TEST_PREFIX));
  for (const p of leftovers) await admin.delete(`/products/${p.id}`);
  return leftovers.length;
}

export const FRONT_ORIGIN = BASE_URL;
