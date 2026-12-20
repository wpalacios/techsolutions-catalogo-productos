import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFile } from 'node:fs/promises';
import { PrismaService } from '../prisma/prisma.service';
import { ImportPlan, planImport } from './csv-import';

export interface ImportSummary {
  runId: number;
  rowsRead: number;
  categories: { total: number; created: number };
  subCategories: { total: number; created: number };
  products: { inserted: number; alreadyExisted: number };
  exactDuplicates: number;
  rejected: number;
  warnings: number;
  rejects: { sourceLine: number; reasons: string[] }[];
  warningDetails: { sourceLine: number; message: string }[];
}

@Injectable()
export class ImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Carga el CSV de forma idempotente y atómica:
   *  - categorías, subcategorías y productos se buscan antes de crearlos (re-ejecutar no duplica);
   *  - un producto cuyo UPC ya existe NO se sobrescribe (se respetan las ediciones hechas desde el sistema);
   *  - las filas rechazadas quedan registradas con su motivo (import_rejects), ninguna se pierde en silencio.
   */
  async run(csvPath?: string): Promise<ImportSummary> {
    const path = csvPath ?? this.config.get<string>('CSV_PATH') ?? '../data/productos.csv';
    const plan = planImport(await readFile(path, 'utf8'));
    return this.persist(plan);
  }

  private async persist(plan: ImportPlan): Promise<ImportSummary> {
    return this.prisma.$transaction(
      async (tx) => {
        const run = await tx.importRun.create({ data: {} });

        const categoryIds = new Map<string, number>();
        let categoriesCreated = 0;
        for (const code of plan.categories) {
          const found = await tx.category.findUnique({ where: { code } });
          if (found) {
            categoryIds.set(code, found.id);
          } else {
            categoryIds.set(code, (await tx.category.create({ data: { code } })).id);
            categoriesCreated++;
          }
        }

        const subCategoryIds = new Map<string, number>();
        let subCategoriesCreated = 0;
        for (const sub of plan.subCategories) {
          const categoryId = categoryIds.get(sub.categoryCode)!;
          const found = await tx.subCategory.findUnique({ where: { categoryId_code: { categoryId, code: sub.code } } });
          if (found) {
            subCategoryIds.set(sub.code, found.id);
          } else {
            subCategoryIds.set(sub.code, (await tx.subCategory.create({ data: { categoryId, code: sub.code } })).id);
            subCategoriesCreated++;
          }
        }

        const existing = await tx.product.findMany({
          where: { upcCode: { in: plan.products.map((p) => p.upcCode) } },
          select: { upcCode: true },
        });
        const existingUpcs = new Set(existing.map((e) => e.upcCode));
        const toInsert = plan.products.filter((p) => !existingUpcs.has(p.upcCode));
        await tx.product.createMany({
          data: toInsert.map((p) => ({
            upcCode: p.upcCode,
            upcDescription: p.upcDescription,
            subCategoryId: subCategoryIds.get(p.subCategoryCode)!,
            dateAdded: p.dateAdded,
            updatedDate: p.updatedDate,
            addedBy: p.addedBy,
            modifiedBy: p.modifiedBy,
            sourceId: p.sourceId,
          })),
        });

        if (plan.rejects.length > 0) {
          await tx.importReject.createMany({
            data: plan.rejects.map((r) => ({ runId: run.id, sourceLine: r.sourceLine, rawRow: r.rawRow, reasons: r.reasons })),
          });
        }

        const summary: ImportSummary = {
          runId: run.id,
          rowsRead: plan.rowsRead,
          categories: { total: plan.categories.length, created: categoriesCreated },
          subCategories: { total: plan.subCategories.length, created: subCategoriesCreated },
          products: { inserted: toInsert.length, alreadyExisted: plan.products.length - toInsert.length },
          exactDuplicates: plan.exactDuplicates.length,
          rejected: plan.rejects.length,
          warnings: plan.warnings.length,
          rejects: plan.rejects.map((r) => ({ sourceLine: r.sourceLine, reasons: r.reasons })),
          warningDetails: plan.warnings,
        };
        await tx.importRun.update({
          where: { id: run.id },
          data: { finishedAt: new Date(), totals: JSON.parse(JSON.stringify(summary)) },
        });
        return summary;
      },
      { timeout: 60_000 },
    );
  }
}
