import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { LIMITS } from '../../../common/validation/dto-limits';

export class UpdateCompanyProfileDto {
  @IsString({ message: 'El nombre o razón social debe ser texto' })
  @IsNotEmpty({ message: 'El nombre o razón social es obligatorio' })
  @MaxLength(LIMITS.TEXT.NAME)
  nombre: string;

  @IsString({ message: 'El RUC / identificación fiscal debe ser texto' })
  @IsNotEmpty({ message: 'El RUC / identificación fiscal es obligatorio' })
  @MaxLength(LIMITS.TEXT.CODE)
  rfc: string;

  @IsEmail({}, { message: 'Ingrese un correo electrónico oficial válido' })
  @MaxLength(LIMITS.TEXT.EMAIL)
  email: string;

  @IsOptional()
  @IsString({ message: 'El teléfono debe ser texto' })
  @MaxLength(LIMITS.TEXT.SHORT)
  telefono?: string | null;

  @IsOptional()
  @IsString({ message: 'La dirección debe ser texto' })
  @MaxLength(LIMITS.TEXT.ADDRESS)
  direccion?: string | null;

  @IsOptional()
  @IsString({ message: 'El sitio web debe ser texto' })
  @MaxLength(LIMITS.TEXT.SHORT)
  sitioWeb?: string | null;

  @IsOptional()
  @IsString({ message: 'El eslogan debe ser texto' })
  @MaxLength(LIMITS.TEXT.ADDRESS)
  eslogan?: string | null;

  @IsOptional()
  @IsString({ message: 'El representante legal debe ser texto' })
  @MaxLength(LIMITS.TEXT.SHORT)
  representanteLegal?: string | null;

  @IsOptional()
  @IsString({ message: 'La licencia MTI debe ser texto' })
  @MaxLength(LIMITS.TEXT.SHORT)
  licenciaMti?: string | null;

  @IsOptional()
  @IsString({ message: 'La nota de pie de documento debe ser texto' })
  @MaxLength(LIMITS.TEXT.NOTES)
  notaPieDocumento?: string | null;

  @IsOptional()
  @IsBoolean()
  actualizarSucursalCentral?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(24)
  horasPromedioJornada?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  toleranciaAtrasoMinutos?: number;

  @IsOptional()
  @IsIn(['HOROMETRO_O_RELOJ', 'MAYOR_HOROMETRO_RELOJ', 'SOLO_RELOJ'])
  modoCalculoHorasExtra?: 'HOROMETRO_O_RELOJ' | 'MAYOR_HOROMETRO_RELOJ' | 'SOLO_RELOJ';
}
