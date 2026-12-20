import { Transform, Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

/**
 * Cuerpo para crear y editar. UpcCode, CategoryCode y SubCategoryCode son obligatorios en ambos casos.
 * Las fechas y los usuarios de auditoría NO se aceptan del cliente: los fija la API
 * (con `forbidNonWhitelisted`, enviar dateAdded, addedBy, token, etc. produce un 400).
 */
export class ProductDto {
  @Transform(trim)
  @IsString({ message: 'El UpcCode es obligatorio' })
  @Matches(/^\d{12}$/, { message: 'El UpcCode es obligatorio y debe tener exactamente 12 dígitos numéricos' })
  upcCode: string;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'La descripción (upcDescription) debe ser texto' })
  @MaxLength(255, { message: 'La descripción no puede superar 255 caracteres' })
  upcDescription?: string;

  @Transform(upper)
  @IsString({ message: 'La categoría (categoryCode) es obligatoria' })
  @IsNotEmpty({ message: 'La categoría (categoryCode) es obligatoria' })
  @MaxLength(20, { message: 'categoryCode no puede superar 20 caracteres' })
  categoryCode: string;

  @Transform(upper)
  @IsString({ message: 'La subcategoría (subCategoryCode) es obligatoria' })
  @IsNotEmpty({ message: 'La subcategoría (subCategoryCode) es obligatoria' })
  @MaxLength(40, { message: 'subCategoryCode no puede superar 40 caracteres' })
  subCategoryCode: string;
}

export class ListProductsQuery {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pageSize?: number;
}

export class ExistsQuery {
  @Transform(trim)
  @Matches(/^\d{12}$/, { message: 'El UpcCode debe tener exactamente 12 dígitos numéricos' })
  upcCode: string;

  /** Al editar, se excluye el propio producto para no avisar de un duplicado con sí mismo. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  excludeId?: number;
}
