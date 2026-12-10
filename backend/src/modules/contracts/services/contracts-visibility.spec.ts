import { ForbiddenException } from '@nestjs/common';
import { ContractsService } from './contracts.service';

describe('ContractsService - Visibilidad por roles y permisos de módulo', () => {
  let prisma: any;
  let service: ContractsService;

  const sampleContract = {
    id: 'ctr-1',
    codigo: 'CTR-2026-0001',
    estado: 'ACTIVO',
    cotizacion: { asesorId: 'asesor-otro' },
    cliente: { vendedorId: 'asesor-otro' },
  };

  beforeEach(() => {
    prisma = {
      contrato: {
        findMany: jest.fn().mockResolvedValue([sampleContract]),
        findFirst: jest.fn().mockResolvedValue(sampleContract),
      },
    };
    service = new ContractsService(prisma);
  });

  it('permite ver TODOS los contratos de la empresa a un usuario multi-rol (COMERCIAL + OPERACIONES + MANTENIMIENTO como Jairo)', async () => {
    const jairo = {
      id: 'jairo-id',
      roles: ['COMERCIAL', 'MANTENIMIENTO', 'OPERACIONES'],
      permisosModulosPersonalizados: false,
    };

    const list = await service.findAll('empresa-1', jairo);
    expect(list).toHaveLength(1);
    expect(prisma.contrato.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sucursal: { empresaId: 'empresa-1' } },
      }),
    );

    const detail = await service.findOne('ctr-1', 'empresa-1', jairo);
    expect(detail.id).toBe('ctr-1');
  });

  it('mantiene restricción a cartera propia para un usuario estrictamente COMERCIAL', async () => {
    const comercialOnly = {
      id: 'asesor-1',
      roles: ['COMERCIAL'],
      permisosModulosPersonalizados: false,
    };

    await service.findAll('empresa-1', comercialOnly);
    expect(prisma.contrato.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          sucursal: { empresaId: 'empresa-1' },
          AND: [
            {
              OR: [
                { cotizacion: { asesorId: 'asesor-1' } },
                { cliente: { vendedorId: 'asesor-1' } },
              ],
            },
          ],
        },
      }),
    );

    await expect(
      service.findOne('ctr-1', 'empresa-1', comercialOnly),
    ).rejects.toThrow(ForbiddenException);
  });

  it('permite ver todos los contratos a un COMERCIAL que tiene permiso personalizado del módulo operations', async () => {
    const customOpsUser = {
      id: 'asesor-ops',
      roles: ['COMERCIAL'],
      permisosModulosPersonalizados: true,
      permisosModulos: { operations: 'ESCRITURA' },
    };

    await service.findAll('empresa-1', customOpsUser);
    expect(prisma.contrato.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sucursal: { empresaId: 'empresa-1' } },
      }),
    );

    await expect(
      service.findOne('ctr-1', 'empresa-1', customOpsUser),
    ).resolves.toEqual(sampleContract);
  });
});
