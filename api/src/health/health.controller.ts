import { Controller, Get, Logger, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

/** HU-E2: estado de la API y de la conexión a la base de datos (útil como healthcheck). */
@Controller('health')
export class HealthController {
  private readonly logger = new Logger('Health');

  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @SkipThrottle()
  @Get()
  async check() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', api: 'up', database: 'up', timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') };
    } catch (error) {
      this.logger.error(`Fallo la conexión a la base de datos: ${(error as Error).message}`);
      throw new ServiceUnavailableException({ status: 'error', api: 'up', database: 'down' });
    }
  }
}
