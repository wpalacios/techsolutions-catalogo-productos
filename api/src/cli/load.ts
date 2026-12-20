import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ImportService } from '../import/import.service';
import { UsersService } from '../users/users.service';
import { CliModule } from './cli.module';

/** Carga inicial: `npm run load`. Idempotente: se puede ejecutar varias veces sin duplicar información. */
async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(CliModule, { logger: ['error', 'warn'] });
  try {
    const summary = await app.get(ImportService).run(process.argv[2]);
    const users = await app.get(UsersService).ensureSeedUsers();

    const line = (label: string, value: string | number) => console.log(`  ${label.padEnd(34)} ${value}`);
    console.log('\nResumen de la carga inicial');
    console.log('---------------------------');
    line('Filas leídas del CSV', summary.rowsRead);
    line('Categorías (total / nuevas)', `${summary.categories.total} / ${summary.categories.created}`);
    line('SubCategorías (total / nuevas)', `${summary.subCategories.total} / ${summary.subCategories.created}`);
    line('Productos insertados', summary.products.inserted);
    line('Productos que ya existían', summary.products.alreadyExisted);
    line('Duplicados exactos (no se repiten)', summary.exactDuplicates);
    line('Filas rechazadas', summary.rejected);
    line('Advertencias', summary.warnings);
    line('Usuarios creados', users.created.join(', ') || '(ninguno nuevo)');

    if (summary.rejects.length > 0) {
      console.log('\nFilas rechazadas (guardadas en import_rejects, corrida #' + summary.runId + '):');
      for (const r of summary.rejects) console.log(`  línea ${String(r.sourceLine).padStart(3)}: ${r.reasons.join('; ')}`);
    }
    if (summary.warningDetails.length > 0) {
      console.log('\nAdvertencias (la fila sí se cargó):');
      for (const w of summary.warningDetails) console.log(`  línea ${String(w.sourceLine).padStart(3)}: ${w.message}`);
    }
  } finally {
    await app.close();
  }
}

main().catch((error: Error) => {
  console.error(`La carga falló: ${error.message}`);
  process.exit(1);
});
