import { InventoryService } from './inventory.service';

describe('InventoryService - Herencia automática de tarifas A/B/C al crear unidades', () => {
  let tx: any;
  let prisma: any;
  let service: InventoryService;

  beforeEach(() => {
    tx = {
      producto: { findFirst: jest.fn().mockResolvedValue(null) },
      equipo: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(async ({ data }: any) => ({
          id: 'eq-new',
          ...data,
        })),
      },
      auditoria: { create: jest.fn().mockResolvedValue({}) },
    };

    prisma = {
      sucursal: { findFirst: jest.fn().mockResolvedValue({ id: 'suc-1' }) },
      categoria: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'cat-concreto', isLineaAmarilla: false }),
      },
      marca: { findUnique: jest.fn().mockResolvedValue({ id: 'marca-husq' }) },
      equipo: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    };

    service = new InventoryService(prisma);
  });

  it('hereda tarifas A/B/C de unidades hermanas de la misma categoría y descripción (normalizando puntuación final)', async () => {
    tx.equipo.findMany.mockResolvedValue([
      {
        descripcion: 'CORTADORA HUSQVARNA.',
        modelo: 'FS-400-LV',
        precioRentaDia: 916,
        precioDiaB: 778.6,
        precioDiaC: 687,
        precioRentaHora: 114.5,
        precioHoraB: 97.33,
        precioHoraC: 85.88,
      },
    ]);

    const created = await service.create(
      {
        codigo: '02-161',
        modelo: 'L76005',
        descripcion: 'CORTADORA HUSQVARNA',
        numeroSerie: '967796501',
        sucursalId: 'suc-1',
        categoriaId: 'cat-concreto',
        marcaId: 'marca-husq',
        precioRentaDia: 0,
      } as any,
      'emp-1',
      'user-1',
    );

    expect(created.precioRentaDia).toBe(916);
    expect(created.precioDiaB).toBe(778.6);
    expect(created.precioDiaC).toBe(687);
    expect(created.precioRentaHora).toBe(114.5);
    expect(created.precioHoraB).toBe(97.33);
    expect(created.precioHoraC).toBe(85.88);
  });

  it('respeta la tarifa explícita cuando el usuario ingresa un precio mayor a 0', async () => {
    tx.equipo.findMany.mockResolvedValue([
      {
        descripcion: 'CORTADORA HUSQVARNA',
        modelo: 'FS400',
        precioRentaDia: 916,
        precioDiaB: 778.6,
        precioDiaC: 687,
        precioRentaHora: 114.5,
      },
    ]);

    const created = await service.create(
      {
        codigo: '02-170',
        modelo: 'K4000',
        descripcion: 'CORTADORA HUSQVARNA',
        sucursalId: 'suc-1',
        categoriaId: 'cat-concreto',
        marcaId: 'marca-husq',
        precioRentaDia: 750,
      } as any,
      'emp-1',
      'user-1',
    );

    expect(created.precioRentaDia).toBe(750);
    expect(tx.equipo.findMany).not.toHaveBeenCalled();
  });

  it('mantiene 0 si no existe ninguna unidad hermana con tarifa en la categoría', async () => {
    tx.equipo.findMany.mockResolvedValue([]);

    const created = await service.create(
      {
        codigo: '02-999',
        modelo: 'NUEVO',
        descripcion: 'EQUIPO NUEVO SIN HERMANOS',
        sucursalId: 'suc-1',
        categoriaId: 'cat-concreto',
        marcaId: 'marca-husq',
        precioRentaDia: 0,
      } as any,
      'emp-1',
      'user-1',
    );

    expect(created.precioRentaDia).toBe(0);
  });
});
