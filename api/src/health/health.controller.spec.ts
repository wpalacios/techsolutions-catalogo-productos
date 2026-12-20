import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';

describe('HealthController (HU-E2)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('con la BD disponible reporta api y database "up" con fecha UTC sin milisegundos', async () => {
    const controller = new HealthController({ $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) } as any);
    const out = await controller.check();
    expect(out).toMatchObject({ status: 'ok', api: 'up', database: 'up' });
    expect(out.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });

  it('con la BD caída responde 503 con database "down" y sin filtrar el error técnico', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const controller = new HealthController({ $queryRaw: jest.fn().mockRejectedValue(new Error('conexión rechazada a 10.0.0.5')) } as any);
    const err = await controller.check().catch((e) => e);
    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(err.getStatus()).toBe(503);
    expect(err.getResponse()).toEqual({ status: 'error', api: 'up', database: 'down' });
    expect(Logger.prototype.error).toHaveBeenCalled();
  });
});
