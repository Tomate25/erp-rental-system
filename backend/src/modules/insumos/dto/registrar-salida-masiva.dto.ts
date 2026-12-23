import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { LIMITS } from '../../../common/validation/dto-limits';

export class SalidaMasivaItemDto {
  @IsString({ message: 'El insumo es obligatorio' })
  @IsNotEmpty({ message: 'El insumo no puede estar vacío' })
  @MaxLength(LIMITS.TEXT.ID)
  insumoId: string;

  @IsNumber({}, { message: 'La cantidad debe ser un número' })
  @Min(0.01, { message: 'La cantidad debe ser mayor que cero' })
  @Max(LIMITS.QTY_MAX, { message: `La cantidad no puede exceder ${LIMITS.QTY_MAX}` })
  cantidad: number;
}

export class RegistrarSalidaMasivaDto {
  @IsArray({ message: 'Debe incluir al menos un insumo en la salida' })
  @ArrayMinSize(1, { message: 'Debe incluir al menos un insumo en la salida' })
  @ArrayMaxSize(LIMITS.ITEMS_MAX, {
    message: `No se pueden despachar más de ${LIMITS.ITEMS_MAX} insumos en una sola salida`,
  })
  @ValidateNested({ each: true })
  @Type(() => SalidaMasivaItemDto)
  items: SalidaMasivaItemDto[];

  @IsString({ message: 'El motivo de la salida es obligatorio' })
  @IsNotEmpty({ message: 'El motivo de la salida no puede estar vacío' })
  @MaxLength(LIMITS.TEXT.SHORT)
  motivo: string;

  @IsString()
  @IsOptional()
  @MaxLength(LIMITS.TEXT.SHORT)
  destino?: string;

  @IsString()
  @IsOptional()
  @MaxLength(LIMITS.TEXT.SHORT)
  referencia?: string;

  @IsString()
  @IsOptional()
  @MaxLength(LIMITS.TEXT.SHORT)
  equipo?: string;
}
