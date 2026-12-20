import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { UsersService } from '../users/users.service';
import { CliModule } from './cli.module';

/**
 * Soporte: `npm run user:reset-password -- usuario@dominio`
 * Genera una contraseña temporal (se muestra una sola vez) e invalida las sesiones del usuario.
 */
async function main(): Promise<void> {
  const email = process.argv[2];
  if (!email) {
    console.error('Uso: npm run user:reset-password -- <email>');
    process.exit(1);
  }
  const app = await NestFactory.createApplicationContext(CliModule, { logger: ['error', 'warn'] });
  try {
    const temporary = await app.get(UsersService).resetPassword(email);
    if (!temporary) {
      console.error('No existe un usuario con ese correo.');
      process.exit(1);
    }
    console.log(`Contraseña temporal para ${email}: ${temporary}`);
    console.log('Entrégala por un canal seguro y pide al usuario que la cambie.');
  } finally {
    await app.close();
  }
}

main().catch((error: Error) => {
  console.error(`No se pudo restablecer la contraseña: ${error.message}`);
  process.exit(1);
});
