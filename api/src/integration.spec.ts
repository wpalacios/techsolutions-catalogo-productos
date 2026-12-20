/**
 * CAPA DE INTEGRACIÓN: AppModule real (guards, pipe y filtro globales) + Prisma simulado, probado por HTTP real
 * (fetch contra app.listen(0)). Cada bloque levanta su propia instancia para no compartir contadores de límite de peticiones.
 */
import { createHash } from 'node:crypto';
import { PasswordService } from './users/password.service';
import { createTestApp, PRODUCT_ROW, TestApp } from '../test/create-app';

const VALID = { upcCode: '778100434956', upcDescription: 'Leche 1L', categoryCode: 'LAC', subCategoryCode: 'LAC-LEC' };

interface Call {
  method?: string;
  token?: string;
  cookie?: string;
  xrw?: boolean;
  body?: unknown;
  rawBody?: string;
  headers?: Record<string, string>;
}

async function call(t: TestApp, path: string, o: Call = {}) {
  const headers: Record<string, string> = { ...o.headers };
  if (o.token) headers.Authorization = `Bearer ${o.token}`;
  if (o.cookie) headers.Cookie = o.cookie;
  if (o.xrw) headers['X-Requested-With'] = 'XMLHttpRequest';
  let body: string | undefined = o.rawBody;
  if (o.body !== undefined) {
    body = JSON.stringify(o.body);
    headers['Content-Type'] = 'application/json';
  }
  if (o.rawBody !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(t.baseUrl + path, { method: o.method ?? 'GET', headers, body });
  const text = await res.text();
  let json: any;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: res.status, headers: res.headers, json, text, cookies: res.headers.getSetCookie() };
}

const sha = (x: string) => createHash('sha256').update(x).digest('hex');

describe('Integración HTTP: autenticación', () => {
  let t: TestApp;
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await new PasswordService().hash('Admin123!');
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => {
    t.prisma.user.findUnique.mockImplementation(async ({ where }: any) =>
      where.email === 'admin@prueba.local' ? { id: 1, email: where.email, role: 'admin', passwordHash } : null,
    );
  });

  const login = (email: string, password: string) => call(t, '/auth/login', { method: 'POST', body: { email, password } });

  it('HU-03 CA-1/CA-4: login correcto devuelve accessToken en el body y cookies httpOnly + SameSite=Strict', async () => {
    const r = await login('admin@prueba.local', 'Admin123!');
    expect(r.status).toBe(200);
    expect(r.json.accessToken.split('.')).toHaveLength(3);
    expect(r.json.user).toEqual({ email: 'admin@prueba.local', role: 'admin' });
    expect(r.json.refreshToken).toBeUndefined();
    const access = r.cookies.find((c) => c.startsWith('access_token='))!;
    const refresh = r.cookies.find((c) => c.startsWith('refresh_token='))!;
    for (const c of [access, refresh]) {
      expect(c).toMatch(/HttpOnly/i);
      expect(c).toMatch(/SameSite=Strict/i);
      expect(c).toMatch(/Path=\//);
    }
    // El refresh token jamás se guarda en claro: solo su hash SHA-256.
    const raw = refresh.split(';')[0].split('=')[1];
    expect(t.prisma.refreshToken.create.mock.calls.at(-1)![0].data.tokenHash).toBe(sha(raw));
  });

  it('HU-03 CA-2: contraseña incorrecta y usuario inexistente dan el mismo 401 genérico', async () => {
    const mala = await login('admin@prueba.local', 'incorrecta');
    const nadie = await login('nadie@prueba.local', 'lo-que-sea');
    expect(mala.status).toBe(401);
    expect(nadie.status).toBe(401);
    expect(mala.json.message).toBe('Credenciales inválidas');
    expect(nadie.json.message).toBe(mala.json.message);
    expect(mala.cookies).toHaveLength(0);
  });

  it('HU-03 CA-1: el login por GET con credenciales en la URL no existe (desviación aprobada: POST)', async () => {
    const r = await call(t, '/auth/login?username=admin@prueba.local&password=Admin123!');
    expect(r.status).toBe(404);
  });

  it('login con body inválido responde 400 con un mensaje por campo', async () => {
    const r = await login('', '');
    expect(r.status).toBe(400);
    expect(r.json.message).toEqual(expect.arrayContaining(['El correo es obligatorio', 'La contraseña es obligatoria']));
  });

  it('HU-03 CA-3: sin token, con token basura o con token alg:none responde 401', async () => {
    expect((await call(t, '/products')).status).toBe(401);
    expect((await call(t, '/products', { token: 'basura' })).status).toBe(401);
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from('{"sub":"1","email":"a@b.c","role":"admin"}').toString('base64url')}.`;
    expect((await call(t, '/products', { token: none })).status).toBe(401);
    expect((await call(t, '/categories')).status).toBe(401);
  });

  it('GET /auth/me con cookie de sesión devuelve el usuario', async () => {
    const token = await t.token('manager');
    const r = await call(t, '/auth/me', { cookie: `access_token=${token}` });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ email: 'manager@prueba.local', role: 'manager' });
  });

  it('/auth/refresh rota la sesión por cookies y NO devuelve accessToken en el body', async () => {
    t.prisma.refreshToken.findUnique.mockResolvedValue({
      id: 9,
      userId: 1,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 1, email: 'admin@prueba.local', role: 'admin', passwordHash },
    });
    const r = await call(t, '/auth/refresh', { method: 'POST', cookie: 'refresh_token=viejo', xrw: true });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ user: { email: 'admin@prueba.local', role: 'admin' } });
    expect(r.text).not.toMatch(/accessToken/);
    expect(r.cookies.some((c) => c.startsWith('access_token='))).toBe(true);
    expect(r.cookies.some((c) => c.startsWith('refresh_token=') && !c.startsWith('refresh_token=viejo'))).toBe(true);
  });

  it('/auth/refresh sin cookie responde 401', async () => {
    const r = await call(t, '/auth/refresh', { method: 'POST', xrw: true });
    expect(r.status).toBe(401);
  });

  it('/auth/refresh por cookie sin X-Requested-With responde 403 (CSRF)', async () => {
    const r = await call(t, '/auth/refresh', { method: 'POST', cookie: 'refresh_token=x' });
    expect(r.status).toBe(403);
  });

  it('HU-03 CA-6: logout responde 204, revoca el token y borra las cookies', async () => {
    const r = await call(t, '/auth/logout', { method: 'POST', cookie: 'refresh_token=abc', xrw: true });
    expect(r.status).toBe(204);
    expect(t.prisma.refreshToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { tokenHash: sha('abc'), revokedAt: null } }));
    expect(r.cookies.find((c) => c.startsWith('access_token='))).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(r.cookies.find((c) => c.startsWith('refresh_token='))).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});

describe('Integración HTTP: límite de intentos de login', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());

  it('HU-03 (seguridad): el intento 11 al mismo correo en un minuto responde 429 con la forma de error estándar', async () => {
    const attempt = () => call(t, '/auth/login', { method: 'POST', body: { email: 'victima@prueba.local', password: 'x' } });
    for (let i = 0; i < 10; i++) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.json).toMatchObject({ statusCode: 429, error: 'Too Many Requests', correlationId: expect.any(String) });
    // Otro correo desde la misma IP todavía no está bloqueado por el límite por correo.
    expect((await call(t, '/auth/login', { method: 'POST', body: { email: 'otra@prueba.local', password: 'x' } })).status).toBe(401);
  });
});

describe('Integración HTTP: matriz de roles (HU-03 CA-3/CA-5, HU-04 CA-4)', () => {
  let t: TestApp;
  let admin: string;
  let manager: string;
  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.token('admin');
    manager = await t.token('manager');
  });
  afterAll(() => t.close());
  beforeEach(() => jest.clearAllMocks());

  // [descripción, método, ruta, cuerpo, estado esperado de admin, estado esperado de manager]
  const matrix: [string, string, string, unknown, number, number][] = [
    ['listar productos', 'GET', '/products', undefined, 200, 200],
    ['detalle de producto', 'GET', '/products/5', undefined, 200, 200],
    ['listar categorías', 'GET', '/categories', undefined, 200, 200],
    ['listar subcategorías', 'GET', '/categories/LAC/subcategories', undefined, 200, 200],
    ['usuario actual', 'GET', '/auth/me', undefined, 200, 200],
    ['verificar UPC duplicado', 'GET', '/products/exists?upcCode=778100434956', undefined, 200, 403],
    ['crear producto', 'POST', '/products', VALID, 201, 403],
    ['editar producto', 'PATCH', '/products/5', VALID, 200, 403],
    ['eliminar producto', 'DELETE', '/products/5', undefined, 204, 403],
  ];

  describe.each(matrix)('%s (%s %s)', (_d, method, path, body, adminStatus, managerStatus) => {
    const withBody = body === undefined ? {} : { body };
    it('anónimo: 401', async () => {
      expect((await call(t, path, { method, ...withBody, xrw: true })).status).toBe(401);
    });
    it(`admin: ${adminStatus}`, async () => {
      expect((await call(t, path, { method, token: admin, ...withBody })).status).toBe(adminStatus);
    });
    it(`manager: ${managerStatus}`, async () => {
      const r = await call(t, path, { method, token: manager, ...withBody });
      expect(r.status).toBe(managerStatus);
      if (managerStatus === 403) expect(r.json).toMatchObject({ statusCode: 403, error: 'Forbidden', correlationId: expect.any(String) });
    });
  });

  it('HU-04 CA-4: manager recibe 403 al crear, editar y eliminar, y la BD no se modifica', async () => {
    for (const [method, path, body] of [['POST', '/products', VALID], ['PATCH', '/products/5', VALID], ['DELETE', '/products/5', undefined]] as const) {
      expect((await call(t, path, { method, token: manager, body })).status).toBe(403);
    }
    expect(t.prisma.product.create).not.toHaveBeenCalled();
    expect(t.prisma.product.update).not.toHaveBeenCalled();
    expect(t.prisma.product.delete).not.toHaveBeenCalled();
  });

  it('un rol falsificado en el token (firma inválida) no otorga permisos', async () => {
    const [h, p] = manager.split('.');
    const forged = `${h}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url').toString()), role: 'admin' })).toString('base64url')}.${manager.split('.')[2]}`;
    expect((await call(t, '/products', { method: 'POST', token: forged, body: VALID })).status).toBe(401);
  });
});

describe('Integración HTTP: CSRF, validación y forma de los errores', () => {
  let t: TestApp;
  let admin: string;
  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.token('admin');
  });
  afterAll(() => t.close());
  beforeEach(() => {
    jest.clearAllMocks();
    t.prisma.product.findUnique.mockImplementation(async ({ where }: any) => (where.id ? PRODUCT_ROW : null));
    t.prisma.subCategory.findUnique.mockResolvedValue(PRODUCT_ROW.subCategory);
  });

  it('con sesión por cookie, crear sin X-Requested-With responde 403 y no escribe', async () => {
    const r = await call(t, '/products', { method: 'POST', cookie: `access_token=${admin}`, body: VALID });
    expect(r.status).toBe(403);
    expect(r.json.message).toMatch(/X-Requested-With/);
    expect(t.prisma.product.create).not.toHaveBeenCalled();
  });

  it('con sesión por cookie y X-Requested-With el POST se acepta', async () => {
    const r = await call(t, '/products', { method: 'POST', cookie: `access_token=${admin}`, xrw: true, body: VALID });
    expect(r.status).toBe(201);
  });

  it('con Authorization: Bearer no se exige X-Requested-With', async () => {
    expect((await call(t, '/products', { method: 'POST', token: admin, body: VALID })).status).toBe(201);
  });

  it('el DELETE con cookie sin X-Requested-With responde 403 (y por GET no existe la operación)', async () => {
    expect((await call(t, '/products/5', { method: 'DELETE', cookie: `access_token=${admin}` })).status).toBe(403);
    expect((await call(t, '/products/5/delete', { token: admin })).status).toBe(404);
    expect(t.prisma.product.delete).not.toHaveBeenCalled();
  });

  it('HU-02 CA-4: body vacío devuelve exactamente un mensaje por campo obligatorio', async () => {
    const r = await call(t, '/products', { method: 'POST', token: admin, body: {} });
    expect(r.status).toBe(400);
    expect(r.json.message).toHaveLength(3);
    for (const campo of ['El UpcCode', '(categoryCode)', '(subCategoryCode)']) {
      expect((r.json.message as string[]).filter((m) => m.includes(campo))).toHaveLength(1);
    }
  });

  it.each([
    ['upcCode con letras', { upcCode: '12345678901A' }],
    ['upcCode de 11 dígitos', { upcCode: '12345678901' }],
    ['upcCode de 13 dígitos', { upcCode: '1234567890123' }],
    ['descripción de 256 caracteres', { upcDescription: 'x'.repeat(256) }],
    ['categoría con caracteres inválidos', { categoryCode: 'LA C!' }],
  ])('HU-02 CA-4: %s se rechaza con 400', async (_n, over) => {
    const r = await call(t, '/products', { method: 'POST', token: admin, body: { ...VALID, ...over } });
    expect(r.status).toBe(400);
  });

  it.each(['token', 'dateAdded', 'addedBy', 'updatedDate', 'modifiedBy', 'id', 'isAdmin'])(
    'HU-02 CA-7/CA-9 (desviación aprobada): el campo "%s" en el body se rechaza con 400 y no se guarda',
    async (campo) => {
      const r = await call(t, '/products', { method: 'POST', token: admin, body: { ...VALID, [campo]: 'x' } });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.json.message)).toContain(campo);
      expect(t.prisma.product.create).not.toHaveBeenCalled();
    },
  );

  it('HU-02 CA-5: UPC repetido responde 409 con mensaje claro', async () => {
    t.prisma.product.findUnique.mockImplementation(async ({ where }: any) => (where.upcCode ? { id: 99 } : PRODUCT_ROW));
    const r = await call(t, '/products', { method: 'POST', token: admin, body: VALID });
    expect(r.status).toBe(409);
    expect(r.json.message).toBe('El UPC ya existe en el catálogo');
  });

  it('HU-02 CA-6: subcategoría que no pertenece a la categoría responde 400', async () => {
    t.prisma.product.findUnique.mockResolvedValue(null);
    t.prisma.subCategory.findUnique.mockResolvedValueOnce(null);
    const r = await call(t, '/products', { method: 'POST', token: admin, body: VALID });
    expect(r.status).toBe(400);
    expect(r.json.message).toMatch(/no pertenece/);
  });

  it('HU-02 CA-7: la auditoría la fija el servidor con el usuario del token', async () => {
    t.prisma.product.findUnique.mockImplementation(async ({ where }: any) => (where.id ? PRODUCT_ROW : null));
    await call(t, '/products', { method: 'POST', token: await t.token('admin', 'otro.admin@prueba.local'), body: VALID });
    const data = t.prisma.product.create.mock.calls.at(-1)![0].data;
    expect(data.addedBy).toBe('otro.admin@prueba.local');
    expect(data.modifiedBy).toBe('otro.admin@prueba.local');
    expect(data.dateAdded).toBeInstanceOf(Date);
  });

  it('HU-02 CA-3: id inexistente responde 404 en consulta, edición y eliminación', async () => {
    t.prisma.product.findUnique.mockResolvedValue(null);
    for (const method of ['GET', 'PATCH', 'DELETE']) {
      const r = await call(t, '/products/777', { method, token: admin, body: method === 'PATCH' ? VALID : undefined });
      expect(r.status).toBe(404);
      expect(r.json.message).toContain('777');
    }
  });

  it('HU-02 CA-3: id fuera del rango de INTEGER responde 404 sin consultar la BD; id no numérico 400', async () => {
    t.prisma.product.findUnique.mockClear();
    expect((await call(t, '/products/99999999999', { token: admin })).status).toBe(404);
    expect((await call(t, '/products/0', { token: admin })).status).toBe(404);
    expect((await call(t, '/products/abc', { token: admin })).status).toBe(400);
    expect(t.prisma.product.findUnique).not.toHaveBeenCalled();
  });

  it('categoría inexistente al pedir subcategorías responde 404', async () => {
    t.prisma.category.findUnique.mockResolvedValueOnce(null);
    expect((await call(t, '/categories/NOEXISTE/subcategories', { token: admin })).status).toBe(404);
  });

  it('JSON malformado responde 400 (no 500) con la forma estándar', async () => {
    const r = await call(t, '/products', { method: 'POST', token: admin, rawBody: '{"upcCode": ' });
    expect(r.status).toBe(400);
    expect(r.json).toMatchObject({ statusCode: 400, error: 'Bad Request', correlationId: expect.any(String) });
    expect(r.text).not.toMatch(/SyntaxError|\\n\s+at |\.ts:|node_modules/);
  });

  it('cuerpo mayor al límite responde 413', async () => {
    const r = await call(t, '/products', { method: 'POST', token: admin, body: { ...VALID, upcDescription: 'x'.repeat(300_000) } });
    expect(r.status).toBe(413);
    expect(r.json.statusCode).toBe(413);
  });

  it('HU-02 CA-10 (desviación aprobada): un error inesperado da 500 genérico con correlationId, sin stack ni detalle', async () => {
    t.prisma.product.findMany.mockRejectedValueOnce(new Error('FALLO INTERNO password=secreta SELECT * FROM products'));
    const r = await call(t, '/products', { token: admin });
    expect(r.status).toBe(500);
    expect(Object.keys(r.json).sort()).toEqual(['correlationId', 'error', 'message', 'statusCode']);
    expect(r.text).not.toMatch(/FALLO|secreta|SELECT|stack|\.ts:/);
    expect(r.json.correlationId).toBe(r.headers.get('x-correlation-id'));
  });

  it('todos los errores 4xx comparten forma y el correlationId coincide con la cabecera de respuesta', async () => {
    const r = await call(t, '/products');
    expect(r.json).toEqual({ statusCode: 401, error: 'Unauthorized', message: 'Se requiere iniciar sesión', correlationId: r.headers.get('x-correlation-id') });
    expect(r.json.stack).toBeUndefined();
  });

  it('el correlationId entrante válido se respeta y uno inválido se reemplaza', async () => {
    const ok = await call(t, '/products', { headers: { 'X-Correlation-Id': 'traza-abcdef12' } });
    expect(ok.json.correlationId).toBe('traza-abcdef12');
    const bad = await call(t, '/products', { headers: { 'X-Correlation-Id': 'x' } });
    expect(bad.json.correlationId).not.toBe('x');
  });
});

describe('Integración HTTP: consulta, paginación y salud', () => {
  let t: TestApp;
  let manager: string;
  beforeAll(async () => {
    t = await createTestApp();
    manager = await t.token('manager');
  });
  afterAll(() => t.close());
  beforeEach(() => {
    t.prisma.product.findMany.mockClear();
    t.prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);
  });

  it('HU-02 CA-1 / HU-04 CA-1: el listado devuelve el producto con fechas UTC ISO 8601 y X-Total-Count', async () => {
    t.prisma.product.count.mockResolvedValueOnce(109);
    const r = await call(t, '/products', { token: manager });
    expect(r.status).toBe(200);
    expect(r.headers.get('x-total-count')).toBe('109');
    expect(r.json[0]).toEqual({
      id: 5,
      upcCode: '778100434956',
      upcDescription: 'Leche 1L',
      categoryCode: 'LAC',
      subCategoryCode: 'LAC-LEC',
      dateAdded: '2026-01-15T14:30:00Z',
      updatedDate: '2026-01-15T14:30:00Z',
      addedBy: 'admin@prueba.local',
      modifiedBy: 'admin@prueba.local',
    });
  });

  it('sin parámetros devuelve todo el catálogo (sin take ni skip)', async () => {
    await call(t, '/products', { token: manager });
    const args = t.prisma.product.findMany.mock.calls[0][0];
    expect(args.take).toBeUndefined();
    expect(args.skip).toBeUndefined();
  });

  it('page=3&pageSize=20 pagina con skip=40; solo page usa un tamaño por defecto de 50', async () => {
    await call(t, '/products?page=3&pageSize=20', { token: manager });
    expect(t.prisma.product.findMany.mock.calls[0][0]).toMatchObject({ take: 20, skip: 40 });
    await call(t, '/products?page=2', { token: manager });
    expect(t.prisma.product.findMany.mock.calls[1][0]).toMatchObject({ take: 50, skip: 50 });
  });

  it('pageSize=500 es el máximo permitido', async () => {
    expect((await call(t, '/products?pageSize=500', { token: manager })).status).toBe(200);
    expect(t.prisma.product.findMany.mock.calls[0][0].take).toBe(500);
  });

  it.each(['pageSize=501', 'pageSize=0', 'page=0', 'page=1000001', 'page=abc', 'pageSize=1.5', 'search=' + 'x'.repeat(101), 'otro=1'])(
    'parámetro inválido "%s" responde 400 y no consulta la BD',
    async (qs) => {
      const r = await call(t, `/products?${qs}`, { token: manager });
      expect(r.status).toBe(400);
      expect(t.prisma.product.findMany).not.toHaveBeenCalled();
    },
  );

  it('la búsqueda se aplica por UPC o descripción (sin distinguir mayúsculas)', async () => {
    await call(t, '/products?search=leche', { token: manager });
    expect(t.prisma.product.findMany.mock.calls[0][0].where).toEqual({
      OR: [{ upcCode: { contains: 'leche' } }, { upcDescription: { contains: 'leche', mode: 'insensitive' } }],
    });
  });

  it('HU-E2: /health sin sesión responde 200 con api y database "up"', async () => {
    const r = await call(t, '/health');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ status: 'ok', api: 'up', database: 'up' });
  });

  it('HU-E2: /health con la BD caída responde 503 y no filtra el motivo', async () => {
    t.prisma.$queryRaw.mockRejectedValue(new Error('ECONNREFUSED 10.1.2.3:5432'));
    const r = await call(t, '/health');
    expect(r.status).toBe(503);
    expect(r.json).toMatchObject({ statusCode: 503, error: 'Service Unavailable', correlationId: expect.any(String) });
    expect(r.text).not.toMatch(/ECONNREFUSED|10\.1\.2\.3/);
  });

  // DEFECTO CONOCIDO (ver docs/piramide-de-pruebas.md): AllExceptionsFilter descarta el objeto
  // { status, api, database } que lanza HealthController y el 503 no indica que la BD está caída.
  // "it.failing" pasa mientras el defecto exista y empezará a fallar cuando se corrija (entonces: cambiar a "it").
  it.failing('HU-E2 CA-1: el cuerpo del 503 debería indicar database "down"', async () => {
    t.prisma.$queryRaw.mockRejectedValue(new Error('ECONNREFUSED'));
    const r = await call(t, '/health');
    expect(JSON.stringify(r.json)).toContain('down');
  });

  it('una ruta inexistente responde 404 con la forma estándar', async () => {
    const auth = await call(t, '/no-existe', { token: manager });
    expect(auth.status).toBe(404);
    expect(auth.json.correlationId).toEqual(expect.any(String));
  });
});
