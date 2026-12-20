import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

/** Categorías y subcategorías: solo lectura (su administración está fuera del alcance). */
@Controller('categories')
export class CatalogController {
  constructor(private readonly prisma: PrismaService) {}

  @Roles(Role.admin, Role.manager)
  @Get()
  async categories() {
    const rows = await this.prisma.category.findMany({ orderBy: { code: 'asc' } });
    return rows.map((c) => ({ code: c.code, name: c.name ?? c.code }));
  }

  @Roles(Role.admin, Role.manager)
  @Get(':categoryCode/subcategories')
  async subCategories(@Param('categoryCode') categoryCode: string) {
    const code = categoryCode.trim().toUpperCase();
    const category = await this.prisma.category.findUnique({ where: { code }, include: { subCategories: { orderBy: { code: 'asc' } } } });
    if (!category) throw new NotFoundException(`La categoría "${code}" no existe`);
    return category.subCategories.map((s) => ({ code: s.code, categoryCode: category.code }));
  }
}
