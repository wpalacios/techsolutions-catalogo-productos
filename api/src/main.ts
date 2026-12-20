import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { correlationId } from './common/correlation-id.middleware';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  // El Front (Next) reenvía /api/* a esta API: sin "trust proxy" todos los usuarios compartirían la IP del servidor de Next
  // y el límite de peticiones. Por defecto se confía solo en un salto local; ajusta TRUST_PROXY según tu despliegue.
  app.getHttpAdapter().getInstance().set('trust proxy', process.env.TRUST_PROXY ?? 'loopback');

  app.use(helmet());
  app.use(correlationId);
  app.use(cookieParser());

  // CORS con lista blanca de orígenes (no "cualquier origen"). Sin orígenes configurados, no se permite ninguno.
  const origins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({
    origin: origins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Correlation-Id'],
    exposedHeaders: ['X-Correlation-Id', 'X-Total-Count'],
  });

  app.enableShutdownHooks();

  const port = Number(process.env.API_PORT ?? 3000);
  await app.listen(port);
  new Logger('Bootstrap').log(`API escuchando en http://localhost:${port}`);
}

bootstrap().catch((error: Error) => {
  console.error(`No se pudo iniciar la API: ${error.message}`);
  process.exit(1);
});
