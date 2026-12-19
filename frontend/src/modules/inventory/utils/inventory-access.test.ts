import { describe, expect, it } from 'vitest';
import {
  canCreateInventoryBrand,
  canWriteInventory,
  isInventoryAdmin,
} from './inventory-access';

describe('canWriteInventory', () => {
  it('otorga escritura total a ADMIN aunque tenga permisos personalizados vacíos', () => {
    expect(
      canWriteInventory({
        roles: ['ADMIN'],
        permisosModulosPersonalizados: true,
        permisosModulos: {},
      }),
    ).toBe(true);
    expect(isInventoryAdmin({ roles: [{ nombre: 'ADMIN' }] })).toBe(true);
  });

  it('otorga escritura a un no-ADMIN con permisos personalizados inventory: ESCRITURA', () => {
    for (const role of ['COMERCIAL', 'OPERACIONES', 'MANTENIMIENTO']) {
      expect(
        canWriteInventory({
          roles: [role],
          permisosModulosPersonalizados: true,
          permisosModulos: { inventory: 'ESCRITURA' },
        }),
      ).toBe(true);
    }
  });

  it('niega escritura a un no-ADMIN con inventory: LECTURA', () => {
    expect(
      canWriteInventory({
        roles: ['OPERACIONES'],
        permisosModulosPersonalizados: true,
        permisosModulos: { inventory: 'LECTURA' },
      }),
    ).toBe(false);
  });

  it('niega escritura a roles heredados sin permiso personalizado de escritura', () => {
    for (const role of ['COMERCIAL', 'OPERACIONES', 'MANTENIMIENTO', 'GERENTE']) {
      expect(
        canWriteInventory({
          roles: [role],
          permisosModulosPersonalizados: false,
          permisosModulos: {},
        }),
      ).toBe(false);
    }
  });

  it('niega escritura si el permiso personalizado no incluye inventario', () => {
    expect(
      canWriteInventory({
        roles: ['COMERCIAL'],
        permisosModulosPersonalizados: true,
        permisosModulos: { quotations: 'ESCRITURA' },
      }),
    ).toBe(false);
  });
});

describe('canCreateInventoryBrand', () => {
  it('permite crear marcas a OPERACIONES heredado y a escritura personalizada', () => {
    expect(
      canCreateInventoryBrand({
        roles: ['OPERACIONES'],
        permisosModulosPersonalizados: false,
      }),
    ).toBe(true);
    expect(
      canCreateInventoryBrand({
        roles: ['COMERCIAL'],
        permisosModulosPersonalizados: true,
        permisosModulos: { inventory: 'ESCRITURA' },
      }),
    ).toBe(true);
  });

  it('niega crear marcas a COMERCIAL heredado y a inventory: LECTURA', () => {
    expect(
      canCreateInventoryBrand({
        roles: ['COMERCIAL'],
        permisosModulosPersonalizados: false,
      }),
    ).toBe(false);
    expect(
      canCreateInventoryBrand({
        roles: ['OPERACIONES'],
        permisosModulosPersonalizados: true,
        permisosModulos: { inventory: 'LECTURA' },
      }),
    ).toBe(false);
  });
});
