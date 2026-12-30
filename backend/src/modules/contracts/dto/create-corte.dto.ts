import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { LIMITS } from '../../../common/validation/dto-limits';
import { Type } from 'class-transformer';

export class HorasPorDiaItemDto {
  @IsUUID('4')
  detalleContratoId: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(24)
  horasPorDia: number;
}

export class CreateCorteDto {
  @IsUUID('4')
  @IsNotEmpty()
  contratoId: string;

  @IsInt()
  @Min(1)
  @Max(1000)
  numeroCorte: number;

  @IsDateString({ strict: true })
  @IsNotEmpty()
  fechaInicio: string;

  @IsDateString({ strict: true })
  @IsNotEmpty()
  fechaFin: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(LIMITS.MONEY_MAX)
  monto: number;
}

export class GenerateCortesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HorasPorDiaItemDto)
  @IsOptional()
  @ArrayMaxSize(LIMITS.ITEMS_MAX)
  horasPorDiaPorItem?: HorasPorDiaItemDto[];
  @IsInt()
  @Min(1)
  @IsOptional()
  @Max(LIMITS.PERIOD_DAYS_MAX)
  periodoDias?: number; // días entre cortes (ej. 10, 15, 20, 30)

  @IsInt()
  @Min(1)
  @IsOptional()
  @Max(120)
  cantidadCortes?: number; // número de cortes deseado (ej. 4)

  @IsDateString({ strict: true })
  @IsOptional()
  fechaInicio?: string; // Fecha de inicio de vigencia del contrato (ej. '2026-03-25')

  @IsDateString({ strict: true })
  @IsOptional()
  fechaFin?: string; // Fecha de finalización del contrato (ej. '2026-05-25')

  @IsString()
  @IsOptional()
  condiciones?: string; // Cláusulas particulares o condición de pago (ej. 'Condición de pago: CONTADO')

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @IsOptional()
  depositoGarantia?: number;
}


export class CreateManualCorteDto {
  @IsDateString({ strict: true }, { message: 'La fecha de corte debe ser una fecha válida' })
  @IsNotEmpty({ message: 'La fecha de corte es requerida' })
  fechaCorte: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El monto debe ser un número' })
  @IsOptional()
  @Min(0)
  @Max(LIMITS.MONEY_MAX)
  monto?: number;
}

export class UpdateCorteDto {
  @IsDateString({ strict: true }, { message: 'La fecha de inicio debe ser válida' })
  @IsOptional()
  fechaInicio?: string;

  @IsDateString({ strict: true }, { message: 'La fecha de fin debe ser válida' })
  @IsOptional()
  fechaFin?: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El monto debe ser un número' })
  @Min(0, { message: 'El monto no puede ser negativo' })
  @IsOptional()
  @Max(LIMITS.MONEY_MAX)
  monto?: number;
}

export class ExtendContractDto {
  @IsDateString({ strict: true }, { message: 'La nueva fecha de finalización debe ser una fecha válida' })
  @IsNotEmpty({ message: 'La nueva fecha de finalización es requerida' })
  nuevaFechaFin: string;

  @IsInt({ message: 'La frecuencia de días entre cortes debe ser un número entero' })
  @Min(1, { message: 'La frecuencia de días entre cortes debe ser al menos 1 día' })
  @Max(LIMITS.PERIOD_DAYS_MAX)
  @IsOptional()
  periodoDias?: number;

  @IsInt()
  @Min(1)
  @Max(120)
  @IsOptional()
  cantidadCortes?: number;

  @IsString()
  @MaxLength(500, { message: 'El motivo no puede superar 500 caracteres' })
  @IsOptional()
  motivo?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HorasPorDiaItemDto)
  @IsOptional()
  @ArrayMaxSize(LIMITS.ITEMS_MAX)
  horasPorDiaPorItem?: HorasPorDiaItemDto[];

  @IsBoolean()
  @IsOptional()
  extenderCortePendiente?: boolean;
}

export class ConsolidateCortesDto {
  @IsArray()
  @IsUUID('4', { each: true })
  @IsOptional()
  @ArrayMaxSize(120)
  corteIds?: string[];
}

export class RescheduleContractDatesDto {
  @IsDateString({ strict: true }, { message: 'La nueva fecha de inicio debe ser una fecha válida' })
  @IsNotEmpty({ message: 'La nueva fecha de inicio es requerida' })
  fechaInicio: string;

  @IsDateString({ strict: true }, { message: 'La nueva fecha de finalización debe ser una fecha válida' })
  @IsNotEmpty({ message: 'La nueva fecha de finalización es requerida' })
  fechaFin: string;

  @IsString()
  @MaxLength(500, { message: 'El motivo no puede superar 500 caracteres' })
  @IsOptional()
  motivo?: string;
}
