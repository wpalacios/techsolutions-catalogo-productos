import { ArgumentsHost, BadRequestException, ForbiddenException, HttpException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AllExceptionsFilter } from './all-exceptions.filter';

function run(exception: unknown, id: string | null = 'corr-12345678') {
  const res: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const req = { id: id ?? undefined, method: 'POST', originalUrl: '/products' };
  const host = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as unknown as ArgumentsHost;
  new AllExceptionsFilter().catch(exception, host);
  return { status: res.status.mock.calls[0][0] as number, body: res.json.mock.calls[0][0] };
}

const prismaError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError('boom con SQL: SELECT secreto', { code, clientVersion: 'test', meta });

describe('AllExceptionsFilter', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('HttpException: conserva estado y mensaje y añade error y correlationId', () => {
    const { status, body } = run(new ForbiddenException('No tienes permisos'));
    expect(status).toBe(403);
    expect(body).toEqual({ statusCode: 403, error: 'Forbidden', message: 'No tienes permisos', correlationId: 'corr-12345678' });
  });

  it('HttpException con lista de mensajes (validación) conserva el arreglo', () => {
    const { body } = run(new BadRequestException(['a', 'b']));
    expect(body.message).toEqual(['a', 'b']);
  });

  it('HttpException construida con texto plano', () => {
    const { status, body } = run(new HttpException('Demasiados intentos', 429));
    expect(status).toBe(429);
    expect(body.message).toBe('Demasiados intentos');
  });

  it('Prisma P2002 sobre upcCode: 409 "El UPC ya existe"', () => {
    const { status, body } = run(prismaError('P2002', { target: ['upc_code'] }));
    expect(status).toBe(409);
    expect(body.message).toBe('El UPC ya existe en el catálogo');
  });

  it('Prisma P2002 sobre otro campo: 409 genérico', () => {
    const { status, body } = run(prismaError('P2002', { target: ['email'] }));
    expect(status).toBe(409);
    expect(body.message).toBe('Ya existe un registro con ese valor único');
  });

  it('Prisma P2025: 404', () => {
    const { status, body } = run(prismaError('P2025'));
    expect(status).toBe(404);
    expect(body.message).toBe('El registro solicitado no existe');
  });

  it('Prisma P2003: 400', () => {
    expect(run(prismaError('P2003')).status).toBe(400);
  });

  it('error del parser de body (JSON malformado, status 400): 400 con mensaje del cliente', () => {
    const { status, body } = run(Object.assign(new SyntaxError('Unexpected token'), { status: 400, type: 'entity.parse.failed' }));
    expect(status).toBe(400);
    expect(body.message).toContain('no es válida');
    expect(JSON.stringify(body)).not.toContain('Unexpected token');
  });

  it('error del parser de body demasiado grande: 413 con mensaje específico', () => {
    const { status, body } = run(Object.assign(new Error('too large'), { statusCode: 413, type: 'entity.too.large' }));
    expect(status).toBe(413);
    expect(body.message).toBe('El cuerpo de la petición es demasiado grande');
  });

  it('error inesperado: 500 genérico, sin stack ni detalle, con correlationId; el detalle solo va al log', () => {
    const err = new Error('password=secreta en la consulta SQL');
    const { status, body } = run(err);
    expect(status).toBe(500);
    expect(Object.keys(body).sort()).toEqual(['correlationId', 'error', 'message', 'statusCode']);
    expect(body.error).toBe('Internal Server Error');
    expect(JSON.stringify(body)).not.toMatch(/secreta|SQL|at \w+/);
    expect(body.correlationId).toBe('corr-12345678');
    expect(Logger.prototype.error).toHaveBeenCalledWith(expect.stringContaining('corr-12345678'));
    expect(Logger.prototype.error).toHaveBeenCalledWith(expect.stringContaining('password=secreta'));
  });

  it('un valor lanzado que no es Error también produce 500 genérico', () => {
    expect(run('cadena').status).toBe(500);
    expect(run(null).status).toBe(500);
  });

  it('sin id de petición usa "sin-id"', () => {
    expect(run(new Error('x'), null).body.correlationId).toBe('sin-id');
  });
});
