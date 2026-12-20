import { ConfigService } from '@nestjs/config';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ImportService } from './import.service';

const HEADER = 'Id,UpcDescription,UpcCode,CategoryCode,SubCategoryCode,DateAdded,UpdatedDate,AddedBy,ModifiedBy';
const D = '2026-01-15T14:30:00Z';
const line = (id: number, upc: string, cat = 'LAC', sub = 'LAC-LEC') => `${id},Producto ${id},${upc},${cat},${sub},${D},${D},a,b`;

/** BD simulada en memoria con transacción: lo mínimo para ejercitar la lógica de idempotencia del servicio. */
function fakeDb(seed: { categories?: string[]; products?: string[] } = {}) {
  const categories = new Map<string, number>((seed.categories ?? []).map((c, i) => [c, i + 1]));
  const subs = new Map<string, number>();
  const products = new Map<string, any>((seed.products ?? []).map((u) => [u, { upcCode: u, upcDescription: 'ORIGINAL EDITADO' }]));
  const rejects: any[] = [];
  let ids = 100;
  const tx: any = {
    importRun: { create: jest.fn(async () => ({ id: 1 })), update: jest.fn(async () => ({})) },
    category: {
      findUnique: jest.fn(async ({ where }) => (categories.has(where.code) ? { id: categories.get(where.code) } : null)),
      create: jest.fn(async ({ data }) => (categories.set(data.code, ++ids), { id: ids })),
    },
    subCategory: {
      findUnique: jest.fn(async ({ where }) => {
        const k = `${where.categoryId_code.categoryId}|${where.categoryId_code.code}`;
        return subs.has(k) ? { id: subs.get(k) } : null;
      }),
      create: jest.fn(async ({ data }) => (subs.set(`${data.categoryId}|${data.code}`, ++ids), { id: ids })),
    },
    product: {
      findMany: jest.fn(async ({ where }) => where.upcCode.in.filter((u: string) => products.has(u)).map((u: string) => ({ upcCode: u }))),
      createMany: jest.fn(async ({ data }) => {
        for (const d of data) products.set(d.upcCode, d);
        return { count: data.length };
      }),
    },
    importReject: { createMany: jest.fn(async ({ data }) => (rejects.push(...data), { count: data.length })) },
  };
  const prisma: any = { $transaction: jest.fn(async (fn: any, opts: any) => fn(tx)) };
  return { prisma, tx, products, rejects, categories };
}

describe('ImportService (transacción simulada)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'import-spec-'));
  const csv = (rows: string[]) => {
    const p = join(dir, `f${Math.random()}.csv`);
    writeFileSync(p, [HEADER, ...rows].join('\n'));
    return p;
  };
  const make = (db: ReturnType<typeof fakeDb>) => new ImportService(db.prisma, { get: () => undefined } as unknown as ConfigService);

  it('HU-01 CA-4: devuelve el resumen con categorías, subcategorías y productos cargados', async () => {
    const db = fakeDb();
    const s = await make(db).run(csv([line(1, '111111111111'), line(2, '222222222222', 'BEB', 'BEB-JUG')]));
    expect(s).toMatchObject({
      rowsRead: 2,
      categories: { total: 2, created: 2 },
      subCategories: { total: 2, created: 2 },
      products: { inserted: 2, alreadyExisted: 0 },
      rejected: 0,
    });
    expect(db.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 60_000 });
  });

  it('HU-01 CA-5: re-ejecutar la carga no duplica nada (idempotencia)', async () => {
    const db = fakeDb();
    const file = csv([line(1, '111111111111'), line(2, '222222222222')]);
    const service = make(db);
    await service.run(file);
    const second = await service.run(file);
    expect(second.categories.created).toBe(0);
    expect(second.subCategories.created).toBe(0);
    expect(second.products).toEqual({ inserted: 0, alreadyExisted: 2 });
    expect(db.products.size).toBe(2);
  });

  it('no sobrescribe un producto existente (se respetan las ediciones hechas desde el sistema)', async () => {
    const db = fakeDb({ products: ['111111111111'] });
    const s = await make(db).run(csv([line(1, '111111111111'), line(2, '222222222222')]));
    expect(s.products).toEqual({ inserted: 1, alreadyExisted: 1 });
    expect(db.products.get('111111111111').upcDescription).toBe('ORIGINAL EDITADO');
    expect(db.tx.product.createMany.mock.calls[0][0].data.map((d: any) => d.upcCode)).toEqual(['222222222222']);
  });

  it('HU-01 CA-3: las filas rechazadas se persisten con su motivo y número de línea (ninguna se pierde en silencio)', async () => {
    const db = fakeDb();
    const s = await make(db).run(csv([line(1, '111111111111'), line(2, '123'), line(3, '333333333333', 'LAC', 'BEB-X')]));
    expect(s.rejected).toBe(2);
    expect(db.rejects).toHaveLength(2);
    expect(db.rejects.map((r) => r.sourceLine)).toEqual([3, 4]);
    expect(db.rejects[0]).toMatchObject({ runId: 1, rawRow: expect.stringContaining('123') });
    expect(db.rejects[0].reasons[0]).toContain('UpcCode inválido');
    expect(s.products.inserted + s.rejected + s.exactDuplicates).toBe(s.rowsRead);
  });

  it('sin rechazos no escribe en import_rejects y registra el resumen final del run', async () => {
    const db = fakeDb();
    await make(db).run(csv([line(1, '111111111111')]));
    expect(db.tx.importReject.createMany).not.toHaveBeenCalled();
    expect(db.tx.importRun.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 1 }, data: expect.objectContaining({ finishedAt: expect.any(Date) }) }));
  });

  it('un CSV con encabezado inesperado falla antes de abrir la transacción', async () => {
    const db = fakeDb();
    const p = join(dir, 'malo.csv');
    writeFileSync(p, 'a,b\n1,2');
    await expect(make(db).run(p)).rejects.toThrow('Encabezado inesperado');
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });
});
