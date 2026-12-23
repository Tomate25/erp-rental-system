import { Test, TestingModule } from '@nestjs/testing';
import { InsumosService } from './insumos.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { UnidadMedidaInsumo } from '@prisma/client';

describe('InsumosService', () => {
  let service: InsumosService;
  let prisma: any;

  const mockPrisma = {
    insumo: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    proveedor: {
      findFirst: jest.fn(),
    },
    consumoInsumo: {
      count: jest.fn(),
    },
    insumoMovimiento: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    categoriaInsumo: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
    auditoria: {
      create: jest.fn().mockResolvedValue({ id: 'aud-1' }),
    },
    $transaction: jest.fn(async (callback) => callback(mockPrisma)),
  };

  const empresaId = 'emp-1';
  const usuarioId = 'usr-1';

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InsumosService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<InsumosService>(InsumosService);
    prisma = module.get(PrismaService);
  });

  describe('create', () => {
    it('crea un insumo correctamente cuando no existe conflicto', async () => {
      prisma.insumo.findFirst.mockResolvedValue(null);
      const created = {
        id: 'ins-1',
        empresaId,
        nombre: 'Aceite 15W40',
        categoria: 'LUBRICANTES',
        unidadMedida: UnidadMedidaInsumo.GALON,
        stockActual: 10,
        stockMinimo: 2,
        costoUnitario: 450,
        costoIncluyeIva: true,
        aplicaIva: true,
        activo: true,
      };
      prisma.insumo.create.mockResolvedValue(created);

      const result = await service.create(
        {
          nombre: '  Aceite 15W40  ',
          categoria: 'LUBRICANTES',
          unidadMedida: UnidadMedidaInsumo.GALON,
          stockActual: 10,
          stockMinimo: 2,
          costoUnitario: 450,
        },
        empresaId,
        usuarioId,
      );

      expect(result).toEqual(created);
      expect(prisma.insumo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            nombre: 'Aceite 15W40',
            categoria: 'LUBRICANTES',
            costoIncluyeIva: true,
            aplicaIva: true,
          }),
        }),
      );
    });

    it('lanza ConflictException si ya existe un insumo con el mismo nombre', async () => {
      prisma.insumo.findFirst.mockResolvedValue({ id: 'ins-existente' });

      await expect(
        service.create({ nombre: 'Aceite 15W40' }, empresaId, usuarioId),
      ).rejects.toThrow(ConflictException);
    });

    it('lanza NotFoundException si el proveedor especificado no existe', async () => {
      prisma.insumo.findFirst.mockResolvedValue(null);
      prisma.proveedor.findFirst.mockResolvedValue(null);

      await expect(
        service.create(
          { nombre: 'Filtro Aire', proveedorId: 'prov-invalido' },
          empresaId,
          usuarioId,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findAll', () => {
    it('lista insumos filtrados por categoria y activos', async () => {
      prisma.insumo.findMany.mockResolvedValue([
        { id: '1', nombre: 'Aceite Hidráulico', categoria: 'LUBRICANTES', stockActual: 5, stockMinimo: 2 },
      ]);

      const result = await service.findAll(empresaId, {
        categoria: 'LUBRICANTES',
        activo: true,
      });

      expect(result).toHaveLength(1);
      expect(prisma.insumo.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            empresaId,
            categoria: { equals: 'LUBRICANTES', mode: 'insensitive' },
            activo: true,
          },
        }),
      );
    });

    it('filtra por bajoStock correctamente cuando se solicita', async () => {
      prisma.insumo.findMany.mockResolvedValue([
        { id: '1', nombre: 'Filtro Aceite', stockActual: 1, stockMinimo: 2 },
        { id: '2', nombre: 'Grasa Chasis', stockActual: 10, stockMinimo: 2 },
      ]);

      const result = await service.findAll(empresaId, { bajoStock: true });

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('1');
    });
  });

  describe('ajustarStock', () => {
    it('incrementa el stock en ENTRADA', async () => {
      prisma.insumo.findFirst.mockResolvedValue({
        id: 'ins-1',
        empresaId,
        nombre: 'Grasa',
        stockActual: 5,
        stockMinimo: 2,
        costoUnitario: 100,
      });
      prisma.insumo.update.mockResolvedValue({
        id: 'ins-1',
        stockActual: 15,
      });

      const result = await service.ajustarStock(
        'ins-1',
        { cantidad: 10, tipoAjuste: 'ENTRADA', motivo: 'Compra factura #123', costoUnitario: 110 },
        empresaId,
        usuarioId,
      );

      expect(result.stockActual).toBe(15);
      expect(prisma.insumo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ins-1' },
          data: { stockActual: 15, costoUnitario: 110 },
        }),
      );
    });

    it('lanza BadRequestException en SALIDA si no hay stock suficiente', async () => {
      prisma.insumo.findFirst.mockResolvedValue({
        id: 'ins-1',
        empresaId,
        nombre: 'Grasa',
        stockActual: 3,
        stockMinimo: 2,
      });

      await expect(
        service.ajustarStock(
          'ins-1',
          { cantidad: 5, tipoAjuste: 'SALIDA', motivo: 'Uso en taller' },
          empresaId,
          usuarioId,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('ajusta directamente el stock con AJUSTE_DIRECTO', async () => {
      prisma.insumo.findFirst.mockResolvedValue({
        id: 'ins-1',
        empresaId,
        nombre: 'Grasa',
        stockActual: 3,
      });
      prisma.insumo.update.mockResolvedValue({
        id: 'ins-1',
        stockActual: 8,
      });

      const result = await service.ajustarStock(
        'ins-1',
        { cantidad: 8, tipoAjuste: 'AJUSTE_DIRECTO', motivo: 'Inventario físico fin de mes' },
        empresaId,
        usuarioId,
      );

      expect(result.stockActual).toBe(8);
      expect(prisma.insumo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { stockActual: 8 },
        }),
      );
    });
  });

  describe('remove', () => {
    it('elimina fisicamente si no tiene consumos registrados', async () => {
      prisma.insumo.findFirst.mockResolvedValue({ id: 'ins-1', empresaId, nombre: 'Insumo Prueba' });
      prisma.consumoInsumo.count.mockResolvedValue(0);
      prisma.insumo.delete.mockResolvedValue({ id: 'ins-1' });

      const res = await service.remove('ins-1', empresaId, usuarioId);

      expect(res.eliminado).toBe(true);
      expect(prisma.insumo.delete).toHaveBeenCalledWith({ where: { id: 'ins-1' } });
    });

    it('desactiva en vez de eliminar si tiene consumos en historial', async () => {
      prisma.insumo.findFirst.mockResolvedValue({ id: 'ins-1', empresaId, nombre: 'Insumo Usado' });
      prisma.consumoInsumo.count.mockResolvedValue(3);
      prisma.insumo.update.mockResolvedValue({ id: 'ins-1', activo: false });

      const res = await service.remove('ins-1', empresaId, usuarioId);

      expect(res.eliminado).toBe(false);
      expect(res.activo).toBe(false);
      expect(prisma.insumo.update).toHaveBeenCalledWith({
        where: { id: 'ins-1' },
        data: { activo: false },
      });
    });
  });

  describe('registrarMovimiento', () => {
    it('registra una salida manual correctamente y descuenta stock', async () => {
      prisma.insumo.findFirst.mockResolvedValue({
        id: 'ins-1',
        empresaId,
        nombre: 'Aceite Motor',
        unidadMedida: 'GALON',
        stockActual: 20,
        costoUnitario: 300,
      });
      prisma.insumo.update.mockResolvedValue({
        id: 'ins-1',
        stockActual: 15,
      });
      prisma.insumoMovimiento.create.mockResolvedValue({
        id: 'mov-1',
        insumoId: 'ins-1',
        tipo: 'SALIDA',
        cantidad: 5,
        stockAnterior: 20,
        stockNuevo: 15,
        motivo: 'Despacho a cuadrilla de terracería',
        destino: 'Obra bypass',
      });

      const res = await service.registrarMovimiento(
        {
          insumoId: 'ins-1',
          tipo: 'SALIDA',
          cantidad: 5,
          motivo: 'Despacho a cuadrilla de terracería',
          destino: 'Obra bypass',
        },
        empresaId,
        usuarioId,
      );

      expect(res.movimiento.id).toBe('mov-1');
      expect(prisma.insumo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ins-1' },
          data: expect.objectContaining({ stockActual: 15 }),
        }),
      );
      expect(prisma.insumoMovimiento.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tipo: 'SALIDA',
            cantidad: 5,
            stockAnterior: 20,
            stockNuevo: 15,
            motivo: 'Despacho a cuadrilla de terracería',
            destino: 'Obra bypass',
          }),
        }),
      );
    });

    it('lanza BadRequestException en salida manual si la cantidad supera el stock', async () => {
      prisma.insumo.findFirst.mockResolvedValue({
        id: 'ins-1',
        empresaId,
        nombre: 'Filtro',
        unidadMedida: 'UNIDAD',
        stockActual: 2,
        costoUnitario: 50,
      });

      await expect(
        service.registrarMovimiento(
          {
            insumoId: 'ins-1',
            tipo: 'SALIDA',
            cantidad: 10,
            motivo: 'Salida masiva',
          },
          empresaId,
          usuarioId,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('registra una entrada de compra con actualización de costo unitario', async () => {
      prisma.insumo.findFirst.mockResolvedValue({
        id: 'ins-1',
        empresaId,
        nombre: 'Refrigerante',
        unidadMedida: 'GALON',
        stockActual: 5,
        costoUnitario: 200,
      });
      prisma.insumo.update.mockResolvedValue({
        id: 'ins-1',
        stockActual: 15,
        costoUnitario: 220,
      });
      prisma.insumoMovimiento.create.mockResolvedValue({
        id: 'mov-2',
        tipo: 'ENTRADA',
        cantidad: 10,
        stockAnterior: 5,
        stockNuevo: 15,
        costoUnitario: 220,
      });

      const res = await service.registrarMovimiento(
        {
          insumoId: 'ins-1',
          tipo: 'ENTRADA',
          cantidad: 10,
          costoUnitario: 220,
          motivo: 'Recepción factura #9988',
          referencia: 'FAC-9988',
        },
        empresaId,
        usuarioId,
      );

      expect(res.movimiento.id).toBe('mov-2');
      expect(prisma.insumo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            stockActual: 15,
            costoUnitario: 220,
          }),
        }),
      );
    });
  });

  describe('findMovimientos', () => {
    it('retorna lista y conteo de movimientos con filtros', async () => {
      prisma.insumoMovimiento.count.mockResolvedValue(1);
      prisma.insumoMovimiento.findMany.mockResolvedValue([
        { id: 'mov-1', tipo: 'SALIDA', cantidad: 2 },
      ]);

      const res = await service.findMovimientos(empresaId, {
        tipo: 'SALIDA',
        search: 'Obra',
      });

      expect(res.total).toBe(1);
      expect(res.items).toHaveLength(1);
    });

    it('acota fechaDesde y fechaHasta a la jornada completa de Managua', async () => {
      prisma.insumoMovimiento.count.mockResolvedValue(0);
      prisma.insumoMovimiento.findMany.mockResolvedValue([]);

      await service.findMovimientos(empresaId, {
        fechaDesde: '2026-12-15',
        fechaHasta: '2026-12-16',
      });

      expect(prisma.insumoMovimiento.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            empresaId,
            createdAt: {
              gte: new Date('2026-12-15T06:00:00.000Z'),
              lt: new Date('2026-12-17T06:00:00.000Z'),
            },
          }),
        }),
      );
    });
  });

  describe('createCategoria y getCategorias', () => {
    it('crea una nueva categoría de insumo correctamente', async () => {
      prisma.categoriaInsumo.findFirst.mockResolvedValue(null);
      prisma.categoriaInsumo.create.mockResolvedValue({
        id: 'cat-1',
        empresaId,
        nombre: 'ELECTRICO',
        descripcion: 'Fusibles y cables',
      });

      const res = await service.createCategoria(
        { nombre: 'electrico', descripcion: 'Fusibles y cables' },
        empresaId,
        usuarioId,
      );

      expect(res.id).toBe('cat-1');
      expect(prisma.categoriaInsumo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            nombre: 'ELECTRICO',
          }),
        }),
      );
    });

    it('obtiene la lista unificada de categorías', async () => {
      prisma.categoriaInsumo.findMany.mockResolvedValue([
        { id: 'c1', nombre: 'LLANTAS' },
      ]);
      prisma.insumo.findMany.mockResolvedValue([
        { categoria: 'MANGUERAS' },
      ]);

      const res = await service.getCategorias(empresaId);

      expect(res.nombres).toContain('LLANTAS');
      expect(res.nombres).toContain('MANGUERAS');
      expect(res.nombres).toContain('LUBRICANTES');
    });
  });

  describe('integridad de kardex y existencias', () => {
    it('ajustarStock delega en el kardex y no cambia el costo en una SALIDA', async () => {
      prisma.insumo.findFirst.mockResolvedValue({
        id: 'ins-1', empresaId, nombre: 'Grasa', codigo: 'G-1', categoria: 'LUBRICANTES',
        stockActual: 10, costoUnitario: 100, unidadMedida: 'UNIDAD',
      });
      prisma.insumo.update.mockResolvedValue({ id: 'ins-1', stockActual: 7 });
      prisma.insumoMovimiento.create.mockResolvedValue({ id: 'mov-1' });

      await service.ajustarStock(
        'ins-1',
        { cantidad: 3, tipoAjuste: 'SALIDA', motivo: 'Uso en taller', costoUnitario: 999 },
        empresaId,
        usuarioId,
      );

      expect(prisma.insumo.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { stockActual: 7 } }),
      );
      expect(prisma.insumoMovimiento.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ tipo: 'SALIDA', stockAnterior: 10, stockNuevo: 7 }),
        }),
      );
    });

    it('un AJUSTE se valoriza por la diferencia de stock y no por el conteo total', async () => {
      prisma.insumo.findFirst.mockResolvedValue({
        id: 'ins-1', empresaId, nombre: 'Grasa', codigo: 'G-1', categoria: 'LUBRICANTES',
        stockActual: 10, costoUnitario: 50, unidadMedida: 'UNIDAD',
      });
      prisma.insumo.update.mockResolvedValue({ id: 'ins-1', stockActual: 8 });
      prisma.insumoMovimiento.create.mockResolvedValue({ id: 'mov-2' });

      await service.ajustarStock(
        'ins-1',
        { cantidad: 8, tipoAjuste: 'AJUSTE_DIRECTO', motivo: 'Conteo físico' },
        empresaId,
        usuarioId,
      );

      expect(prisma.insumoMovimiento.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ tipo: 'AJUSTE', costoTotal: 100 }),
        }),
      );
    });

    it('update con stockActual distinto registra un AJUSTE en el kardex', async () => {
      prisma.insumo.findFirst.mockResolvedValue({
        id: 'ins-1', empresaId, nombre: 'Grasa', codigo: 'G-1', categoria: 'LUBRICANTES',
        stockActual: 4, costoUnitario: 10, unidadMedida: 'UNIDAD',
      });
      prisma.insumo.update.mockResolvedValue({ id: 'ins-1', stockActual: 9 });
      prisma.insumoMovimiento.create.mockResolvedValue({ id: 'mov-3' });

      await service.update('ins-1', { stockActual: 9, stockMinimo: 2 } as any, empresaId, usuarioId);

      expect(prisma.insumoMovimiento.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ tipo: 'AJUSTE', stockNuevo: 9 }) }),
      );
      const updateCalls = prisma.insumo.update.mock.calls.map((c: any[]) => c[0].data);
      expect(updateCalls[updateCalls.length - 1]).not.toHaveProperty('stockActual');
    });

    it('remove desactiva en vez de borrar un insumo con movimientos de kardex', async () => {
      prisma.insumo.findFirst.mockResolvedValue({ id: 'ins-1', empresaId, nombre: 'Grasa' });
      prisma.consumoInsumo.count.mockResolvedValue(0);
      prisma.insumoMovimiento.count.mockResolvedValue(4);
      prisma.insumo.update.mockResolvedValue({ id: 'ins-1', activo: false });

      const res = await service.remove('ins-1', empresaId, usuarioId);

      expect(res.eliminado).toBe(false);
      expect(prisma.insumo.delete).not.toHaveBeenCalled();
    });
  });

  describe('registrarSalidaMasiva', () => {
    it('descuenta múltiples insumos atómicamente con folio compartido y asiento balanceado', async () => {
      const ins1 = {
        id: 'ins-1',
        empresaId,
        codigo: 'ACE-01',
        nombre: 'Aceite 15W-40',
        categoria: 'LUBRICANTES',
        unidadMedida: UnidadMedidaInsumo.GALON,
        stockActual: 10,
        costoUnitario: 100,
      };
      const ins2 = {
        id: 'ins-2',
        empresaId,
        codigo: 'FIL-02',
        nombre: 'Filtro de aire',
        categoria: 'FILTROS',
        unidadMedida: UnidadMedidaInsumo.UNIDAD,
        stockActual: 5,
        costoUnitario: 50,
      };

      prisma.insumo.findFirst.mockImplementation(({ where }: any) => {
        if (where.id === 'ins-1') return Promise.resolve(ins1);
        if (where.id === 'ins-2') return Promise.resolve(ins2);
        return Promise.resolve(null);
      });
      prisma.insumo.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve({ id: where.id, stockActual: data.stockActual }),
      );
      prisma.insumoMovimiento.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: `mov-${data.insumoId}`, ...data }),
      );
      (prisma as any).asientoContable = {
        create: jest.fn().mockResolvedValue({ id: 'asi-1' }),
      };

      const res = await service.registrarSalidaMasiva(
        {
          items: [
            { insumoId: 'ins-1', cantidad: 3 },
            { insumoId: 'ins-2', cantidad: 2 },
          ],
          motivo: 'Mantenimiento preventivo',
          destino: 'Taller Central',
          referencia: 'VALE-99',
          equipo: 'ALLANADORA 02-116',
        },
        empresaId,
        usuarioId,
      );

      expect(res.referencia).toBe('VALE-99');
      expect(res.equipo).toBe('ALLANADORA 02-116');
      expect(res.totalCosto).toBe(400);
      expect(res.movimientos).toHaveLength(2);
      expect(prisma.insumo.update).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ where: { id: 'ins-1' }, data: { stockActual: 7 } }),
      );
      expect(prisma.insumo.update).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ where: { id: 'ins-2' }, data: { stockActual: 3 } }),
      );
      expect(prisma.insumoMovimiento.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ tipo: 'SALIDA', referencia: 'VALE-99' }),
        }),
      );
      expect(prisma.auditoria.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ accion: 'INSUMO_SALIDA_MASIVA_REGISTRADA' }),
        }),
      );
      delete (prisma as any).asientoContable;
    });

    it('rechaza toda la salida si un insumo no tiene stock suficiente y no actualiza ninguno', async () => {
      prisma.insumo.findFirst.mockImplementation(({ where }: any) => {
        if (where.id === 'ins-1') {
          return Promise.resolve({
            id: 'ins-1',
            empresaId,
            nombre: 'Aceite',
            categoria: 'LUBRICANTES',
            unidadMedida: UnidadMedidaInsumo.GALON,
            stockActual: 10,
            costoUnitario: 100,
          });
        }
        return Promise.resolve({
          id: 'ins-2',
          empresaId,
          nombre: 'Filtro escaso',
          categoria: 'FILTROS',
          unidadMedida: UnidadMedidaInsumo.UNIDAD,
          stockActual: 1,
          costoUnitario: 50,
        });
      });

      await expect(
        service.registrarSalidaMasiva(
          {
            items: [
              { insumoId: 'ins-1', cantidad: 2 },
              { insumoId: 'ins-2', cantidad: 3 },
            ],
            motivo: 'Intento fallido',
          },
          empresaId,
          usuarioId,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.insumo.update).not.toHaveBeenCalled();
      expect(prisma.insumoMovimiento.create).not.toHaveBeenCalled();
    });

    it('consolida líneas duplicadas del mismo insumo antes de validar stock', async () => {
      prisma.insumo.findFirst.mockResolvedValue({
        id: 'ins-1',
        empresaId,
        nombre: 'Aceite',
        categoria: 'LUBRICANTES',
        unidadMedida: UnidadMedidaInsumo.GALON,
        stockActual: 4,
        costoUnitario: 100,
      });

      await expect(
        service.registrarSalidaMasiva(
          {
            items: [
              { insumoId: 'ins-1', cantidad: 3 },
              { insumoId: 'ins-1', cantidad: 2 },
            ],
            motivo: 'Duplicado',
          },
          empresaId,
          usuarioId,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.insumo.update).not.toHaveBeenCalled();
    });
  });
});
