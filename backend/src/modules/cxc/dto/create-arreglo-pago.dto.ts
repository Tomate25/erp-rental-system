import { IsArray, IsDateString, IsEnum, IsInt, IsNumber, IsOptional, Max, IsString, Min } from 'class-validator';
import { FrecuenciaArreglo, MetodoAmortizacion } from '@prisma/client';

export class CreateArregloPagoDto {
  @IsString()
  clienteId: string;

  @IsString()
  sucursalId: string;

  @IsArray()
  @IsString({ each: true })
  facturasIds: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  notasDebitoIds?: string[];

  @IsNumber()
  @Max(25)
  @Min(0)
  porcentajeGastosAdmin: number;

  @IsNumber()
  @Max(100)
  @Min(0)
  tasaInteresAnual: number;

  @IsInt()
  @Max(60)
  @Min(1)
  numeroCuotas: number;

  @IsEnum(FrecuenciaArreglo)
  frecuencia: FrecuenciaArreglo;

  @IsDateString()
  fechaPrimeraCuota: string;

  @IsOptional()
  @IsEnum(MetodoAmortizacion)
  metodoAmortizacion?: MetodoAmortizacion;

  @IsOptional()
  @IsNumber()
  @Max(100000)
  @Min(0)
  penalidadIncumplimientoUsd?: number;

  @IsOptional()
  @IsString()
  observaciones?: string;
}
