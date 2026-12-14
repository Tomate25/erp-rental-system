import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ModalidadSubarriendoProveedor } from '@prisma/client';
import { LIMITS } from '../../../common/validation/dto-limits';

export class UpdateEquipoExternoDto {
  @IsString()
  @IsOptional()
  @MaxLength(LIMITS.TEXT.SHORT)
  modelo?: string;

  @IsString()
  @IsOptional()
  @MaxLength(LIMITS.TEXT.CODE)
  codigo?: string;

  @IsString()
  @IsOptional()
  @MaxLength(LIMITS.TEXT.CODE)
  numeroSerie?: string;

  @IsUUID('4')
  @IsOptional()
  categoriaId?: string;

  @IsUUID('4')
  @IsOptional()
  marcaId?: string;

  @IsUUID('4')
  @IsOptional()
  sucursalId?: string;

  @IsUUID('4')
  @IsOptional()
  proveedorId?: string;

  @IsString()
  @IsOptional()
  @MaxLength(LIMITS.TEXT.SHORT)
  proveedorNombre?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @IsOptional()
  precioProveedor?: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @IsOptional()
  precioRentaDia?: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @IsOptional()
  precioRentaHora?: number;

  @IsBoolean()
  @IsOptional()
  disponibleParaRenta?: boolean;

  // Campos opcionales para actualizar también el período activo de subarriendo
  @IsUUID('4')
  @IsOptional()
  subarriendoId?: string;

  @IsEnum(ModalidadSubarriendoProveedor, {
    message: 'La modalidad de subarriendo no es válida',
  })
  @IsOptional()
  modalidad?: ModalidadSubarriendoProveedor;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  cantidadUnidades?: number;

  @IsDateString({}, { message: 'La fecha de inicio no es válida' })
  @IsOptional()
  fechaInicio?: string;

  @IsDateString({}, { message: 'La fecha fin estimada no es válida' })
  @IsOptional()
  fechaFinEstimada?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  @IsOptional()
  duracionEstimadaValor?: number;

  @IsString()
  @IsOptional()
  @MaxLength(LIMITS.TEXT.CODE)
  referenciaDocumento?: string;

  @IsString()
  @IsOptional()
  @MaxLength(LIMITS.TEXT.NOTES)
  observaciones?: string;
}
