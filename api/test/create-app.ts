import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from '../src/app.module';
import { correlationId } from '../src/common/correlation-id.middleware';
import { PrismaService } from '../src/prisma/prisma.service';

export const PRODUCT_ROW = {
  id: 5,
  upcCode: '778100434956',
  upcDescription: 'Leche 1L',
  subCategoryId: 10,
  dateAdded: new Date('2026-01-15T14:30:00Z'),
  updatedDate: new Date('2026-01-15T14:30:00Z'),
  addedBy: 'admin@prueba.local',
  modifiedBy: 'admin@prueba.local',
  sourceId: null,
  subCategory: { id: 10, code: 'LAC-LEC', categoryId: 2, category: { id: 2, code: 'LAC', name: null } },
};

/** Prisma simulado: ninguna prueba toca una base de datos real. Los casos sobrescriben lo que necesiten. */
export function makePrismaMock() {
  return {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    user: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
    refreshToken: {
      findUnique: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    category: {
      findMany: jest.fn().mockResolvedValue([{ code: 'LAC', name: 'Lácteos' }]),
      findUnique: jest.fn().mockResolvedValue({ id: 2, code: 'LAC', subCategories: [{ code: 'LAC-LEC' }] }),
    },
    subCategory: { findUnique: jest.fn().mockResolvedValue(PRODUCT_ROW.subCategory) },
    product: {
      findUnique: jest.fn<Promise<any>, [any]>(({ where }) => Promise.resolve(where.id ? PRODUCT_ROW : null)),
      findMany: jest.fn().mockResolvedValue([PRODUCT_ROW]),
      count: jest.fn().mockResolvedValue(1),
      create: jest.fn().mockResolvedValue(PRODUCT_ROW),
      update: jest.fn().mockResolvedValue(PRODUCT_ROW),
      delete: jest.fn().mockResolvedValue(PRODUCT_ROW),
    },
  };
}
export type PrismaMock = ReturnType<typeof makePrismaMock>;

export interface TestApp {
  app: INestApplication;
  prisma: PrismaMock;
  baseUrl: string;
  /** Firma un access token válido para un usuario (evita pasar por /auth/login y su límite de intentos). */
  token(role: 'admin' | 'manager', email?: string): Promise<string>;
  close(): Promise<void>;
}

/** Levanta el AppModule REAL (guards, pipe y filtro globales incluidos) con Prisma simulado, en un puerto efímero. */
export async function createTestApp(): Promise<TestApp> {
  const prisma = makePrismaMock();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(prisma)
    .compile();
  const app = moduleRef.createNestApplication({ logger: false });
  // Mismo orden de middlewares que src/main.ts.
  app.use(helmet());
  app.use(correlationId);
  app.use(cookieParser());
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address() as { port: number };
  const jwt = app.get(JwtService);
  return {
    app,
    prisma,
    baseUrl: `http://127.0.0.1:${port}`,
    token: (role, email = `${role}@prueba.local`) => jwt.signAsync({ email, role }, { subject: role === 'admin' ? '1' : '2' }),
    close: () => app.close(),
  };
}
