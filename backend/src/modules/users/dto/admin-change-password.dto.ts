import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  Validate,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { LIMITS } from '../../../common/validation/dto-limits';

@ValidatorConstraint({ name: 'MatchAdminPassword', async: false })
class MatchAdminPasswordConstraint implements ValidatorConstraintInterface {
  validate(confirmPassword: string, args: ValidationArguments): boolean {
    const dto = args.object as AdminChangePasswordDto;
    return confirmPassword === dto.newPassword;
  }

  defaultMessage(): string {
    return 'Las contraseñas no coinciden';
  }
}

export class AdminChangePasswordDto {
  @IsString({ message: 'La nueva contraseña debe ser un texto' })
  @IsNotEmpty({ message: 'La nueva contraseña es requerida' })
  @Matches(/\S/, {
    message: 'La nueva contraseña no puede estar vacía',
  })
  @MinLength(8, {
    message: 'La nueva contraseña debe tener al menos 8 caracteres',
  })
  @Matches(/[a-z]/, {
    message: 'La nueva contraseña debe incluir una letra minúscula',
  })
  @Matches(/[A-Z]/, {
    message: 'La nueva contraseña debe incluir una letra mayúscula',
  })
  @Matches(/\d/, { message: 'La nueva contraseña debe incluir un número' })
  @Matches(/[^A-Za-z0-9]/, {
    message: 'La nueva contraseña debe incluir un carácter especial',
  })
  @MaxLength(LIMITS.TEXT.PASSWORD, {
    message: 'La nueva contraseña no puede superar 128 caracteres',
  })
  newPassword: string;

  @IsString({ message: 'La confirmación de la contraseña debe ser un texto' })
  @IsNotEmpty({ message: 'La confirmación de la contraseña es requerida' })
  @Matches(/\S/, {
    message: 'La confirmación de la contraseña no puede estar vacía',
  })
  @MaxLength(LIMITS.TEXT.PASSWORD, {
    message: 'La confirmación de la contraseña no puede superar 128 caracteres',
  })
  @Validate(MatchAdminPasswordConstraint)
  confirmPassword: string;
}
