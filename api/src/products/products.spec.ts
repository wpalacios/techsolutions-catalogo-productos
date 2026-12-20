import { BadRequestException, ConflictException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProductDto } from './dto/product.dto';
import { ProductsService, toIso } from './products.service';

const admin = { id: 1, email: 'admin@prueba.local', role: Role.admin };
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const meta = { type: 'body' as const, metatype: ProductDto };

describe('ProductDto (validación de entrada)', () => {
  const valid = { upcCode: '778100434956', upcDescription: 'Leche 1L', categoryCode: 'lac', subCategoryCode: 'lac-lec' };

  it('acepta un producto válido y normaliza los códigos a mayúsculas', async () => {
    const dto = (await pipe.transform(valid, meta)) as ProductDto;
    expect(dto.categoryCode).toBe('LAC');
    expect(dto.subCategoryCode).toBe('LAC-LEC');
  });

  it.each(['upcCode', 'categoryCode', 'subCategoryCode'])('400 si falta el campo obligatorio %s', async (field) => {
    const body: Record<string, unknown> = { ...valid };
    delete body[field];
    await expect(pipe.transform(body, meta)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('con un body vacío devuelve exactamente un mensaje por cada campo obligatorio', async () => {
    const error = (await pipe.transform({}, meta).catch((e) => e)) as BadRequestException;
    const { message } = error.getResponse() as { message: string[] };
    expect(message).toHaveLength(3);
    expect(new Set(message).size).toBe(3);
  });

  it.each(['12345', '77810043495A', '7781004349561', '4.24E+11'])('400 si el UPC es inválido (%s)', async (upcCode) => {
    await expect(pipe.transform({ ...valid, upcCode }, meta)).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each(['token', 'dateAdded', 'addedBy', 'updatedDate', 'modifiedBy'])('400 si el cliente envía el campo no permitido "%s"', async (field) => {
    await expect(pipe.transform({ ...valid, [field]: 'x' }, meta)).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('ProductsService (reglas de negocio)', () => {
  const sub = { id: 10, code: 'LAC-LEC', categoryId: 2 };
  const row = {
    id: 5,
    upcCode: '778100434956',
    upcDescription: 'Leche 1L',
    subCategoryId: 10,
    dateAdded: new Date('2026-01-15T14:30:00.123Z'),
    updatedDate: new Date('2026-01-15T14:30:00.123Z'),
    addedBy: 'admin@prueba.local',
    modifiedBy: 'admin@prueba.local',
    sourceId: null,
    subCategory: { ...sub, category: { id: 2, code: 'LAC', name: null } },
  };
  const dto = Object.assign(new ProductDto(), { upcCode: '778100434956', upcDescription: 'Leche 1L', categoryCode: 'LAC', subCategoryCode: 'LAC-LEC' });

  function setup(overrides: Record<string, any> = {}) {
    const prisma: any = {
      category: { findUnique: jest.fn().mockResolvedValue({ id: 2, code: 'LAC' }) },
      subCategory: { findUnique: jest.fn().mockResolvedValue(sub) },
      product: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(row),
        update: jest.fn().mockResolvedValue(row),
        delete: jest.fn().mockResolvedValue(row),
        findMany: jest.fn().mockResolvedValue([row]),
        count: jest.fn().mockResolvedValue(1),
      },
      ...overrides,
    };
    return { prisma, service: new ProductsService(prisma as PrismaService) };
  }

  it('crea el producto con auditoría fijada por el servidor (usuario del token y reloj UTC)', async () => {
    const { prisma, service } = setup();
    const view = await service.create(dto, admin);
    const data = prisma.product.create.mock.calls[0][0].data;
    expect(data.addedBy).toBe(admin.email);
    expect(data.modifiedBy).toBe(admin.email);
    expect(data.dateAdded).toBeInstanceOf(Date);
    expect(view.dateAdded).toBe('2026-01-15T14:30:00Z');
  });

  it('409 si el UPC ya existe', async () => {
    const { prisma, service } = setup();
    prisma.product.findUnique.mockResolvedValue({ id: 99 });
    await expect(service.create(dto, admin)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.product.create).not.toHaveBeenCalled();
  });

  it('400 si la subcategoría no pertenece a la categoría', async () => {
    const { prisma, service } = setup();
    prisma.subCategory.findUnique.mockResolvedValue(null);
    await expect(service.create(dto, admin)).rejects.toThrow('no pertenece a la categoría');
  });

  it('400 si la categoría no existe', async () => {
    const { prisma, service } = setup();
    prisma.category.findUnique.mockResolvedValue(null);
    await expect(service.create(dto, admin)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('404 al consultar, editar o eliminar un producto inexistente', async () => {
    const { service } = setup();
    await expect(service.get(999)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.update(999, dto, admin)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove(999)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('al editar solo cambia updatedDate y modifiedBy (dateAdded y addedBy se conservan)', async () => {
    const { prisma, service } = setup();
    prisma.product.findUnique.mockResolvedValue({ id: 5, upcCode: '778100434956' });
    await service.update(5, dto, { ...admin, email: 'otro@prueba.local' });
    const data = prisma.product.update.mock.calls[0][0].data;
    expect(data.modifiedBy).toBe('otro@prueba.local');
    expect(data).not.toHaveProperty('dateAdded');
    expect(data).not.toHaveProperty('addedBy');
  });

  it('exists ignora el propio producto al editar', async () => {
    const { prisma, service } = setup();
    prisma.product.findUnique.mockResolvedValue({ id: 5 });
    await expect(service.exists('778100434956', 5)).resolves.toEqual({ exists: false });
    await expect(service.exists('778100434956')).resolves.toEqual({ exists: true });
  });
});

describe('toIso', () => {
  it('formatea en UTC ISO 8601 sin milisegundos', () => {
    expect(toIso(new Date('2026-01-15T14:30:00.987Z'))).toBe('2026-01-15T14:30:00Z');
  });
});
