import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Response } from 'express';
import { AuthUser } from '../common/auth-user';
import { CurrentUser, Roles } from '../common/decorators';
import { ParseIdPipe } from '../common/parse-id.pipe';
import { ExistsQuery, ListProductsQuery, ProductDto } from './dto/product.dto';
import { ProductsService } from './products.service';

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  /** Sin parámetros devuelve todo el catálogo. `search`, `page` y `pageSize` son opcionales; el total viaja en X-Total-Count. */
  @Roles(Role.admin, Role.manager)
  @Get()
  async list(@Query() query: ListProductsQuery, @Res({ passthrough: true }) res: Response) {
    const { items, total } = await this.products.list(query.search, query.page, query.pageSize);
    res.setHeader('X-Total-Count', String(total));
    return items;
  }

  /** Aviso temprano de UPC duplicado para el formulario (la garantía real es la restricción única de la BD). */
  @Roles(Role.admin)
  @Get('exists')
  exists(@Query() query: ExistsQuery) {
    return this.products.exists(query.upcCode, query.excludeId);
  }

  @Roles(Role.admin, Role.manager)
  @Get(':id')
  get(@Param('id', ParseIdPipe) id: number) {
    return this.products.get(id);
  }

  @Roles(Role.admin)
  @Post()
  create(@Body() dto: ProductDto, @CurrentUser() user: AuthUser) {
    return this.products.create(dto, user);
  }

  @Roles(Role.admin)
  @Patch(':id')
  update(@Param('id', ParseIdPipe) id: number, @Body() dto: ProductDto, @CurrentUser() user: AuthUser) {
    return this.products.update(id, dto, user);
  }

  /** DELETE (no GET): una operación que modifica datos no debe poder dispararse con un enlace o una imagen. */
  @Roles(Role.admin)
  @HttpCode(204)
  @Delete(':id')
  async remove(@Param('id', ParseIdPipe) id: number): Promise<void> {
    await this.products.remove(id);
  }
}
