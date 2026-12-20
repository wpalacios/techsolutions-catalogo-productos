import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from '../config/env.validation';
import { ImportModule } from '../import/import.module';
import { PrismaModule } from '../prisma/prisma.module';
import { UsersModule } from '../users/users.module';

/** Módulo mínimo para los comandos de consola (carga inicial, reset de contraseña): sin HTTP. */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../.env'], validate: validateEnv }),
    PrismaModule,
    UsersModule,
    ImportModule,
  ],
})
export class CliModule {}
