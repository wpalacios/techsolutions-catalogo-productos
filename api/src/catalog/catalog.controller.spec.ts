import { NotFoundException } from '@nestjs/common';
import { CatalogController } from './catalog.controller';

describe('CatalogController', () => {
  function setup(category: unknown) {
    const prisma: any = {
      category: {
        findMany: jest.fn().mockResolvedValue([{ code: 'BEB', name: null }, { code: 'LAC', name: 'Lácteos' }]),
        findUnique: jest.fn().mockResolvedValue(category),
      },
    };
    return { prisma, controller: new CatalogController(prisma) };
  }

  it('HU-02 CA-6: lista categorías ordenadas por código y usa el código si no hay nombre', async () => {
    const { prisma, controller } = setup(null);
    expect(await controller.categories()).toEqual([{ code: 'BEB', name: 'BEB' }, { code: 'LAC', name: 'Lácteos' }]);
    expect(prisma.category.findMany).toHaveBeenCalledWith({ orderBy: { code: 'asc' } });
  });

  it('HU-E3: subcategorías de la categoría, buscando en mayúsculas y sin espacios', async () => {
    const { prisma, controller } = setup({ code: 'LAC', subCategories: [{ code: 'LAC-LEC' }, { code: 'LAC-YOG' }] });
    expect(await controller.subCategories(' lac ')).toEqual([
      { code: 'LAC-LEC', categoryCode: 'LAC' },
      { code: 'LAC-YOG', categoryCode: 'LAC' },
    ]);
    expect(prisma.category.findUnique.mock.calls[0][0].where).toEqual({ code: 'LAC' });
  });

  it('categoría inexistente responde 404', async () => {
    const { controller } = setup(null);
    await expect(controller.subCategories('zzz')).rejects.toThrow(new NotFoundException('La categoría "ZZZ" no existe'));
  });
});
