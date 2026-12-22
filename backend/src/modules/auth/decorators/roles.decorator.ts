import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Marca una ruta cuyo @Roles debe cumplirse SIEMPRE, incluso cuando el usuario
 * tiene permisos personalizados por módulo con nivel ESCRITURA. Se usa en
 * aprobaciones, anulaciones, cierres y demás acciones con separación de funciones.
 */
export const STRICT_ROLES_KEY = 'strictRoles';
export const StrictRoles = () => SetMetadata(STRICT_ROLES_KEY, true);
