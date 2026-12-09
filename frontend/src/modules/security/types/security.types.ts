import type { UserModulePermissionsMap } from '../../../shared/constants/modules';

export interface Permission {
  id: string;
  codigo: string;
  descripcion?: string | null;
}

export interface RoleAssignedUser {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
  activo: boolean;
}

export interface Role {
  id: string;
  nombre: string;
  descripcion?: string | null;
  empresaId?: string | null;
  esSistema?: boolean;
  permisos: Permission[];
  usuarioCount: number;
  usuariosAsignados?: RoleAssignedUser[];
}

export interface UserDetail {
  id: string;
  empresaId: string;
  sucursalId?: string | null;
  email: string;
  nombre: string;
  apellido: string;
  activo: boolean;
  bloqueado: boolean;
  intentosFallidos: number;
  createdAt: string;
  roles: {
    id: string;
    nombre: string;
    descripcion?: string | null;
  }[];
  permisosModulosPersonalizados?: boolean;
  permisosModulos?: UserModulePermissionsMap;
  sucursal?: {
    id: string;
    nombre: string;
    codigo: string;
  } | null;
}
