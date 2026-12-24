import {
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { ModalidadRenta } from '@prisma/client';
import { LIMITS } from '../../../common/validation/dto-limits';

export class UpdatePricingDto {
  @IsUUID()
  @IsOptional()
  productoId?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  equipoIds?: string[];

  @IsUUID('4', { message: 'El ID de la categoría debe ser un UUID válido' })
  @IsOptional()
  categoriaId?: string;

  @IsEnum(ModalidadRenta, { message: 'La modalidad de renta no es válida' })
  @IsOptional()
  modalidadRenta?: ModalidadRenta;

  @IsInt({ message: 'El mínimo de horas debe ser un entero' })
  @IsOptional()
  @Min(0)
  @Max(LIMITS.HOURS_MAX)
  minimoHoras?: number | null;

  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(LIMITS.UNIT_PRICE_MAX)
  precioRentaDia: number;

  @IsNumber({ maxDecimalPlaces: 4 })
  @IsOptional()
  @Min(0)
  @Max(LIMITS.UNIT_PRICE_MAX)
  precioDiaB?: number | null;

  @IsNumber({ maxDecimalPlaces: 4 })
  @IsOptional()
  @Min(0)
  @Max(LIMITS.UNIT_PRICE_MAX)
  precioDiaC?: number | null;

  @IsNumber({ maxDecimalPlaces: 4 })
  @IsOptional()
  @Min(0)
  @Max(LIMITS.UNIT_PRICE_MAX)
  precioRentaHora?: number | null;

  @IsNumber({ maxDecimalPlaces: 4 })
  @IsOptional()
  @Min(0)
  @Max(LIMITS.UNIT_PRICE_MAX)
  precioHoraB?: number | null;

  @IsNumber({ maxDecimalPlaces: 4 })
  @IsOptional()
  @Min(0)
  @Max(LIMITS.UNIT_PRICE_MAX)
  precioHoraC?: number | null;
}
