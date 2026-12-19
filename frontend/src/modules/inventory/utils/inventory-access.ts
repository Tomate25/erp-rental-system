import {
  normalizeUserRoles,
  resolveUserModuleAccess,
  type UserAccessSubject,
} from '../../../shared/constants/modules';

export interface InventoryAccessUser extends UserAccessSubject {
  rol?: unknown;
  role?: unknown;
}

const BRAND_CREATE_ROLES = [
  'GERENTE',
  'OPERACIONES',
  'MANTENIMIENTO',
  'BODEGA',
  'INVENTARIO',
] as const;

const toInventoryAccessUser = (
  user: InventoryAccessUser | null | undefined,
): InventoryAccessUser | null => {
  if (!user) return null;
  const rawRoles = user.roles ?? user.rol ?? user.role ?? [];
  const rolesArray = Array.isArray(rawRoles) ? rawRoles : [rawRoles];
  return {
    ...user,
    roles: normalizeUserRoles(rolesArray),
  };
};

export function getInventoryAccessRoles(
  user: InventoryAccessUser | null | undefined,
): string[] {
  return normalizeUserRoles(toInventoryAccessUser(user)?.roles);
}

export function isInventoryAdmin(
  user: InventoryAccessUser | null | undefined,
): boolean {
  return getInventoryAccessRoles(user).includes('ADMIN');
}

/**
 * Escritura de inventario en UI.
 * ADMIN siempre puede. Un usuario no administrador solo escribe si tiene
 * permisos personalizados y `inventory: ESCRITURA`. Los roles heredados
 * (COMERCIAL, OPERACIONES, MANTENIMIENTO, etc.) siguen en consulta, igual
 * que las rutas de escritura del backend restringidas a ADMIN.
 */
export function canWriteInventory(
  user: InventoryAccessUser | null | undefined,
): boolean {
  const subject = toInventoryAccessUser(user);
  if (!subject) return false;
  if (isInventoryAdmin(subject)) return true;
  if (!subject.permisosModulosPersonalizados) return false;
  return resolveUserModuleAccess(subject, 'inventory') === 'ESCRITURA';
}

/**
 * Alta de marcas: ADMIN, permiso personalizado de escritura, o roles de
 * flota/operaciones cuando no hay permisos personalizados.
 */
export function canCreateInventoryBrand(
  user: InventoryAccessUser | null | undefined,
): boolean {
  const subject = toInventoryAccessUser(user);
  if (!subject) return false;
  if (canWriteInventory(subject)) return true;
  if (subject.permisosModulosPersonalizados) return false;
  return getInventoryAccessRoles(subject).some((role) =>
    (BRAND_CREATE_ROLES as readonly string[]).includes(role),
  );
}
