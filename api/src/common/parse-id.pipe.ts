import { BadRequestException, Injectable, NotFoundException, PipeTransform } from '@nestjs/common';

/** Id numérico dentro del rango de un INTEGER de PostgreSQL: evita que un valor enorme llegue a la BD y termine en un 500. */
@Injectable()
export class ParseIdPipe implements PipeTransform<string, number> {
  transform(value: string): number {
    if (!/^\d{1,19}$/.test(value)) throw new BadRequestException('El id debe ser un número entero positivo');
    const id = Number(value);
    if (id < 1 || id > 2_147_483_647) throw new NotFoundException(`El producto con id ${value} no existe`);
    return id;
  }
}
