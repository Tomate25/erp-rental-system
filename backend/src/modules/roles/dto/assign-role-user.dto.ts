import { IsIn, IsOptional, IsUUID } from 'class-validator';

export class AssignRoleUserDto {
  @IsUUID('4', { message: 'El identificador de usuario debe ser un UUID válido' })
  usuarioId: string;

  @IsOptional()
  @IsIn(['AGREGAR', 'REEMPLAZAR'], {
    message: 'El modo de asignación debe ser AGREGAR o REEMPLAZAR',
  })
  modo?: 'AGREGAR' | 'REEMPLAZAR';
}
