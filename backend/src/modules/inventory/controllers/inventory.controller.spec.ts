import { ForbiddenException } from '@nestjs/common';
import { EstadoEquipo } from '@prisma/client';
import { ROLES_KEY, STRICT_ROLES_KEY } from '../../auth/decorators/roles.decorator';
import { InventoryController } from './inventory.controller';
import { InventoryService } from '../services/inventory.service';

describe('InventoryController', () => {
  let controller: InventoryController;
  let inventoryService: { update: jest.Mock };

  beforeEach(() => {
    inventoryService = {
      update: jest.fn().mockResolvedValue({ id: 'equipo-a' }),
    };
    controller = new InventoryController(
      inventoryService as unknown as InventoryService,
    );
  });

  it.each(['MANTENIMIENTO', 'OPERACIONES', undefined])(
    'responde 403 si el rol %s intenta asignar BAJA',
    async (role) => {
      await expect(
        controller.update(
          'equipo-a',
          { estado: EstadoEquipo.BAJA },
          'empresa-a',
          'usuario-a',
          role ? [role] : undefined,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(inventoryService.update).not.toHaveBeenCalled();
    },
  );

  it.each(['ADMIN', 'GERENTE'])('permite que %s asigne BAJA', async (role) => {
    await expect(
      controller.update(
        'equipo-a',
        { estado: EstadoEquipo.BAJA },
        'empresa-a',
        'usuario-a',
        [role],
      ),
    ).resolves.toMatchObject({ success: true });

    expect(inventoryService.update).toHaveBeenCalledWith(
      'equipo-a',
      { estado: EstadoEquipo.BAJA },
      'empresa-a',
      'usuario-a',
    );
  });

  it('mantiene las actualizaciones distintas de BAJA para MANTENIMIENTO', async () => {
    await expect(
      controller.update(
        'equipo-a',
        { estado: EstadoEquipo.DISPONIBLE },
        'empresa-a',
        'usuario-a',
        ['MANTENIMIENTO'],
      ),
    ).resolves.toMatchObject({ success: true });

    expect(inventoryService.update).toHaveBeenCalledTimes(1);
  });

  it('restringe las escrituras de inventario a ADMIN en el decorador de roles heredados', () => {
    const writeHandlers: Array<keyof InventoryController> = [
      'createProduct',
      'updateProduct',
      'updatePricing',
      'removeProduct',
      'createCategory',
      'removeCategory',
      'createSubcategory',
      'removeSubcategory',
      'removeBrand',
      'create',
      'update',
      'remove',
    ];

    for (const handler of writeHandlers) {
      const method = Object.getOwnPropertyDescriptor(
        InventoryController.prototype,
        handler,
      )?.value as object;
      expect(Reflect.getMetadata(ROLES_KEY, method)).toEqual(['ADMIN']);
    }
  });

  it('permite registrar marcas a roles de flota/operaciones pero mantiene eliminación exclusiva de ADMIN', () => {
    const createRoles = Reflect.getMetadata(
      ROLES_KEY,
      InventoryController.prototype.createBrand,
    );
    const deleteRoles = Reflect.getMetadata(
      ROLES_KEY,
      InventoryController.prototype.removeBrand,
    );

    expect(createRoles).toEqual(
      expect.arrayContaining([
        'ADMIN',
        'GERENTE',
        'OPERACIONES',
        'MANTENIMIENTO',
        'BODEGA',
        'INVENTARIO',
      ]),
    );
    expect(deleteRoles).toEqual(['ADMIN']);
  });

  it('permite escritura por permiso personalizado en precios, unidades y creación de categorías/subcategorías, pero mantiene StrictRoles en DELETE', () => {
    const nonStrictHandlers: Array<keyof InventoryController> = [
      'updatePricing',
      'update',
      'createCategory',
      'createSubcategory',
    ];
    for (const handler of nonStrictHandlers) {
      const method = Object.getOwnPropertyDescriptor(
        InventoryController.prototype,
        handler,
      )?.value as object;
      expect(Reflect.getMetadata(STRICT_ROLES_KEY, method)).toBeUndefined();
    }

    const strictHandlers: Array<keyof InventoryController> = [
      'removeCategory',
      'removeSubcategory',
      'removeBrand',
    ];
    for (const handler of strictHandlers) {
      const method = Object.getOwnPropertyDescriptor(
        InventoryController.prototype,
        handler,
      )?.value as object;
      expect(Reflect.getMetadata(STRICT_ROLES_KEY, method)).toBe(true);
    }
  });
});
