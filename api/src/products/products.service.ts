import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { ProductDto } from './dto/product.dto';

const include = { subCategory: { include: { category: true } } } satisfies Prisma.ProductInclude;
type ProductRow = Prisma.ProductGetPayload<{ include: typeof include }>;

/** Fechas ISO 8601 en UTC, sin milisegundos: 2026-01-15T14:30:00Z */
export const toIso = (d: Date): string => d.toISOString().replace(/\.\d{3}Z$/, 'Z');

export interface ProductView {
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

export const toView = (p: ProductRow): ProductView => ({
  id: p.id,
  upcCode: p.upcCode,
  upcDescription: p.upcDescription,
  categoryCode: p.subCategory.category.code,
  subCategoryCode: p.subCategory.code,
  dateAdded: toIso(p.dateAdded),
  updatedDate: toIso(p.updatedDate),
  addedBy: p.addedBy,
  modifiedBy: p.modifiedBy,
});

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(search?: string, page?: number, pageSize?: number): Promise<{ items: ProductView[]; total: number }> {
    const where: Prisma.ProductWhereInput = search
      ? { OR: [{ upcCode: { contains: search } }, { upcDescription: { contains: search, mode: 'insensitive' } }] }
      : {};
    // Si se pide una página sin tamaño, se usa un tamaño por defecto (antes se ignoraba y devolvía todo el catálogo).
    const size = pageSize ?? (page ? 50 : undefined);
    const take = size;
    const skip = size ? ((page ?? 1) - 1) * size : undefined;
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({ where, include, orderBy: { id: 'asc' }, take, skip }),
      this.prisma.product.count({ where }),
    ]);
    return { items: rows.map(toView), total };
  }

  async get(id: number): Promise<ProductView> {
    const row = await this.prisma.product.findUnique({ where: { id }, include });
    if (!row) throw new NotFoundException(`El producto con id ${id} no existe`);
    return toView(row);
  }

  async exists(upcCode: string, excludeId?: number): Promise<{ exists: boolean }> {
    const found = await this.prisma.product.findUnique({ where: { upcCode }, select: { id: true } });
    return { exists: !!found && found.id !== excludeId };
  }

  async create(dto: ProductDto, user: AuthUser): Promise<ProductView> {
    const subCategoryId = await this.resolveSubCategory(dto.categoryCode, dto.subCategoryCode);
    await this.assertUpcAvailable(dto.upcCode);
    const now = new Date();
    // La auditoría la fija el servidor (reloj UTC y usuario del token); el cliente no puede falsearla.
    const row = await this.prisma.product.create({
      data: {
        upcCode: dto.upcCode,
        upcDescription: dto.upcDescription || null,
        subCategoryId,
        dateAdded: now,
        updatedDate: now,
        addedBy: user.email,
        modifiedBy: user.email,
      },
      include,
    });
    return toView(row);
  }

  async update(id: number, dto: ProductDto, user: AuthUser): Promise<ProductView> {
    const current = await this.prisma.product.findUnique({ where: { id }, select: { id: true, upcCode: true } });
    if (!current) throw new NotFoundException(`El producto con id ${id} no existe`);

    const subCategoryId = await this.resolveSubCategory(dto.categoryCode, dto.subCategoryCode);
    if (dto.upcCode !== current.upcCode) await this.assertUpcAvailable(dto.upcCode);

    const row = await this.prisma.product.update({
      where: { id },
      data: {
        upcCode: dto.upcCode,
        upcDescription: dto.upcDescription || null,
        subCategoryId,
        updatedDate: new Date(),
        modifiedBy: user.email,
      },
      include,
    });
    return toView(row);
  }

  async remove(id: number): Promise<void> {
    const found = await this.prisma.product.findUnique({ where: { id }, select: { id: true } });
    if (!found) throw new NotFoundException(`El producto con id ${id} no existe`);
    await this.prisma.product.delete({ where: { id } });
  }

  private async assertUpcAvailable(upcCode: string): Promise<void> {
    const taken = await this.prisma.product.findUnique({ where: { upcCode }, select: { id: true } });
    if (taken) throw new ConflictException('El UPC ya existe en el catálogo');
  }

  /** La subcategoría debe pertenecer a la categoría indicada (regla de negocio). */
  private async resolveSubCategory(categoryCode: string, subCategoryCode: string): Promise<number> {
    const category = await this.prisma.category.findUnique({ where: { code: categoryCode } });
    if (!category) throw new BadRequestException(`La categoría "${categoryCode}" no existe`);
    const sub = await this.prisma.subCategory.findUnique({ where: { categoryId_code: { categoryId: category.id, code: subCategoryCode } } });
    if (!sub) throw new BadRequestException(`La subcategoría "${subCategoryCode}" no pertenece a la categoría "${categoryCode}"`);
    return sub.id;
  }
}
