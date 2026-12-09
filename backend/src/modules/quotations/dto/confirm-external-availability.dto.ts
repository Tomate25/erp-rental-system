import {
  IsArray,
  IsBoolean,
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

export class ConfirmExternalItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(LIMITS.TEXT.ID)
  itemId: string;

  @IsString()
  @IsOptional()
  @MaxLength(LIMITS.TEXT.ID)
  proveedorId?: string;

  @IsString()
  @IsOptional()
  @MaxLength(200)
  proveedorNombre?: string;

  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(LIMITS.UNIT_PRICE_MAX)
  @IsOptional()
  costoRentaExterna?: number;

  @IsString()
  @IsOptional()
  @MaxLength(LIMITS.TEXT.ID)
  equipoSustitutoId?: string;

  @IsBoolean()
  @IsOptional()
  crearEquipoProveedor?: boolean;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  notas?: string;
}

export class ConfirmExternalAvailabilityDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ConfirmExternalItemDto)
  @IsOptional()
  items?: ConfirmExternalItemDto[];

  @IsString()
  @IsOptional()
  @MaxLength(LIMITS.TEXT.ID)
  proveedorId?: string;

  @IsString()
  @IsOptional()
  @MaxLength(200)
  proveedorNombre?: string;

  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(LIMITS.UNIT_PRICE_MAX)
  @IsOptional()
  costoRentaExterna?: number;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  notas?: string;
}
