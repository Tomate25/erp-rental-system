import { NotFoundException, BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  EstadoEquipo,
  ModalidadRenta,
  TipoControlEquipo,
  TipoMedicionCombustible,
} from '@prisma/client';
import { validateSync } from 'class-validator';
import { CreateProductDto } from '../dto/create-product.dto';
import { CreateEquipmentDto } from '../dto/create-equipment.dto';
import { UpdateEquipmentDto } from '../dto/update-equipment.dto';
import { UpdateProductDto } from '../dto/update-product.dto';
import { InventoryService } from './inventory.service';

describe('InventoryService multi-tenant', () => {
  let prisma: any;
  let service: InventoryService;

  beforeEach(() => {
    prisma = {
      categoria: { findUnique: jest.fn() },
      marca: { findUnique: jest.fn() },
      producto: {
        create: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      equipo: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      sucursal: { findFirst: jest.fn() },
      auditoria: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    };
    prisma.$transaction = jest.fn(async (callback: (tx: any) => unknown) =>
      callback(prisma),
    );
    service = new InventoryService(prisma);
  });

  it('mantiene bloqueado el estado y stock de una máquina mientras está en reparación', async () => {
    prisma.equipo.findFirst.mockResolvedValue({
      id: 'equipo-taller', empresaId: 'empresa-a', estado: 'EN_MANTENIMIENTO', cantidadDisponible: 0,
    });

    await expect(service.update('equipo-taller', { estado: 'DISPONIBLE' }, 'empresa-a'))
      .rejects.toThrow('Termine la orden de mantenimiento');
    await expect(service.update('equipo-taller', { cantidadDisponible: 1 }, 'empresa-a'))
      .rejects.toThrow('Termine la orden de mantenimiento');
    expect(prisma.equipo.update).not.toHaveBeenCalled();
  });

  it('crea un producto comercial dentro de la empresa autenticada', async () => {
    const dto = {
      nombre: '  Miniexcavadora  ',
      codigo: '  CAT-01  ',
      categoriaId: 'categoria-a',
      marcaId: 'marca-a',
      tipoControl: TipoControlEquipo.SERIALIZADO,
      modalidadRenta: ModalidadRenta.SOLO_DIA,
      precioRentaDia: 250,
    };
    const created = { id: 'producto-a', empresaId: 'empresa-a' };
    prisma.categoria.findUnique.mockResolvedValue({ id: 'categoria-a' });
    prisma.marca.findUnique.mockResolvedValue({ id: 'marca-a' });
    prisma.producto.create.mockResolvedValue(created);

    await expect(service.createProduct(dto, 'empresa-a')).resolves.toBe(
      created,
    );
    expect(prisma.producto.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          empresaId: 'empresa-a',
          nombre: 'Miniexcavadora',
          codigo: 'CAT-01',
          modalidadRenta: ModalidadRenta.SOLO_DIA,
        }),
      }),
    );
  });

  it('lista productos comerciales con empresa y filtros solicitados', async () => {
    prisma.producto.findMany.mockResolvedValue([]);

    await service.findAllProducts(
      'empresa-a',
      'categoria-a',
      'subcategoria-a',
      'marca-a',
    );

    expect(prisma.producto.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          empresaId: 'empresa-a',
          categoriaId: 'categoria-a',
          subcategoriaId: 'subcategoria-a',
          marcaId: 'marca-a',
        },
      }),
    );
  });

  it('busca el detalle del producto por id y empresa', async () => {
    prisma.producto.findFirst.mockResolvedValue({ id: 'producto-a' });

    await service.findOneProduct('producto-a', 'empresa-a');

    expect(prisma.producto.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'producto-a', empresaId: 'empresa-a' },
      }),
    );
  });

  it('rechaza el detalle de un producto comercial de otra empresa', async () => {
    prisma.producto.findFirst.mockResolvedValue(null);

    await expect(
      service.findOneProduct('producto-ajeno', 'empresa-a'),
    ).rejects.toThrow(NotFoundException);
  });

  it('lista equipos físicos únicamente dentro de la empresa autenticada', async () => {
    prisma.equipo.findMany.mockResolvedValue([]);

    await service.findAll(
      'empresa-a',
      'sucursal-a',
      'categoria-a',
      'subcategoria-a',
      'DISPONIBLE',
    );

    expect(prisma.equipo.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          empresaId: 'empresa-a',
          sucursalId: 'sucursal-a',
          categoriaId: 'categoria-a',
          subcategoriaId: 'subcategoria-a',
          estado: 'DISPONIBLE',
        },
      }),
    );
  });

  it('busca el detalle del equipo físico por id y empresa', async () => {
    const equipo = { id: 'equipo-a', empresaId: 'empresa-a' };
    prisma.equipo.findFirst.mockResolvedValue(equipo);

    await expect(service.findOne('equipo-a', 'empresa-a')).resolves.toBe(
      equipo,
    );
    expect(prisma.equipo.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'equipo-a', empresaId: 'empresa-a' },
      }),
    );
  });

  it('rechaza el detalle de un equipo físico de otra empresa', async () => {
    prisma.equipo.findFirst.mockResolvedValue(null);

    await expect(service.findOne('equipo-ajeno', 'empresa-a')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('guarda la unidad de combustible y modalidad de renta al crear y editar un equipo', async () => {
    prisma.sucursal.findFirst.mockResolvedValue({ id: 'sucursal-a' });
    prisma.categoria.findUnique.mockResolvedValue({ id: 'categoria-a' });
    prisma.marca.findUnique.mockResolvedValue({ id: 'marca-a' });
    prisma.equipo.create.mockResolvedValue({
      id: 'equipo-a',
      estado: 'DISPONIBLE',
    });
    prisma.equipo.findFirst.mockResolvedValue({
      id: 'equipo-a',
      empresaId: 'empresa-a',
      estado: 'DISPONIBLE',
      sucursalId: 'sucursal-a',
    });
    prisma.equipo.update.mockResolvedValue({
      id: 'equipo-a',
      estado: 'DISPONIBLE',
    });

    await service.create(
      {
        modelo: 'Backhoe',
        categoriaId: 'categoria-a',
        marcaId: 'marca-a',
        sucursalId: 'sucursal-a',
        precioRentaDia: 100,
        modalidadRenta: ModalidadRenta.SOLO_HORA,
        tipoMedicionCombustible: TipoMedicionCombustible.BARRAS,
      },
      'empresa-a',
    );
    expect(prisma.equipo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tipoMedicionCombustible: TipoMedicionCombustible.BARRAS,
          modalidadRenta: ModalidadRenta.SOLO_HORA,
        }),
      }),
    );

    await service.update(
      'equipo-a',
      {
        tipoMedicionCombustible: TipoMedicionCombustible.PULGADAS,
        modalidadRenta: ModalidadRenta.DIA_Y_HORA,
      },
      'empresa-a',
    );
    expect(prisma.equipo.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tipoMedicionCombustible: TipoMedicionCombustible.PULGADAS,
          modalidadRenta: ModalidadRenta.DIA_Y_HORA,
        }),
      }),
    );

    await service.update(
      'equipo-a',
      { tipoMedicionCombustible: null },
      'empresa-a',
    );
    expect(prisma.equipo.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ tipoMedicionCombustible: null }),
      }),
    );
  });

  it.each([UpdateEquipmentDto, UpdateProductDto])(
    'responde 400 cuando %p recibe una modalidad de renta inválida',
    async (metatype) => {
      const pipe = new ValidationPipe({ transform: true, whitelist: true });

      await expect(
        pipe.transform(
          { modalidadRenta: 'POR_SEMANA' },
          { type: 'body', metatype },
        ),
      ).rejects.toMatchObject({
        status: 400,
        response: expect.objectContaining({
          message: expect.arrayContaining([
            'La modalidad de renta no es válida',
          ]),
        }),
      });
    },
  );

  it('rechaza unidades de combustible ajenas al catálogo', () => {
    const dto = new CreateEquipmentDto();
    dto.tipoMedicionCombustible = 'GALONES' as TipoMedicionCombustible;
    expect(
      validateSync(dto).some(
        (error) => error.property === 'tipoMedicionCombustible',
      ),
    ).toBe(true);
  });

  it('guarda una modalidad de renta válida al crear y actualizar un producto', async () => {
    prisma.categoria.findUnique.mockResolvedValue({ id: 'categoria-a' });
    prisma.marca.findUnique.mockResolvedValue({ id: 'marca-a' });
    prisma.producto.create.mockResolvedValue({
      id: 'producto-a',
      modalidadRenta: ModalidadRenta.SOLO_HORA,
    });

    await service.createProduct(
      {
        nombre: 'Compresor',
        categoriaId: 'categoria-a',
        marcaId: 'marca-a',
        precioRentaDia: 100,
        modalidadRenta: ModalidadRenta.SOLO_HORA,
      } as CreateProductDto,
      'empresa-a',
    );
    expect(prisma.producto.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          modalidadRenta: ModalidadRenta.SOLO_HORA,
        }),
      }),
    );

    prisma.producto.findFirst.mockResolvedValue({
      id: 'producto-a',
      empresaId: 'empresa-a',
      nombre: 'Compresor',
    });
    prisma.producto.update.mockResolvedValue({
      id: 'producto-a',
      modalidadRenta: ModalidadRenta.DIA_Y_HORA,
    });

    await service.updateProduct(
      'producto-a',
      { modalidadRenta: ModalidadRenta.DIA_Y_HORA },
      'empresa-a',
    );
    expect(prisma.producto.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          modalidadRenta: ModalidadRenta.DIA_Y_HORA,
        }),
      }),
    );
  });

  describe('Bloqueo de baja y eliminación para equipos comprometidos', () => {
    it.each([
      EstadoEquipo.RENTADO,
      EstadoEquipo.DESPACHADO,
      EstadoEquipo.EN_ALQUILER,
      EstadoEquipo.RESERVADO,
      EstadoEquipo.EN_MANTENIMIENTO,
      EstadoEquipo.MANTENIMIENTO,
    ])('remove rechaza eliminar equipo en estado %s', async (estado) => {
      prisma.equipo.findFirst.mockResolvedValue({
        id: 'eq-bloqueado',
        empresaId: 'empresa-a',
        estado,
      });

      await expect(
        service.remove('eq-bloqueado', 'empresa-a'),
      ).rejects.toThrow(BadRequestException);
    });

    it.each([
      EstadoEquipo.RENTADO,
      EstadoEquipo.DESPACHADO,
      EstadoEquipo.EN_ALQUILER,
      EstadoEquipo.RESERVADO,
      EstadoEquipo.EN_MANTENIMIENTO,
      EstadoEquipo.MANTENIMIENTO,
    ])('update rechaza cambiar a BAJA equipo en estado %s', async (estado) => {
      prisma.equipo.findFirst.mockResolvedValue({
        id: 'eq-bloqueado',
        empresaId: 'empresa-a',
        estado,
      });

      await expect(
        service.update(
          'eq-bloqueado',
          { estado: EstadoEquipo.BAJA },
          'empresa-a',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});

describe('InventoryService - historial y cantidades', () => {
  let prisma: any;
  let service: InventoryService;

  beforeEach(() => {
    prisma = {
      equipo: {
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      detalleContrato: { count: jest.fn().mockResolvedValue(0) },
      detalleCotizacion: { count: jest.fn().mockResolvedValue(0) },
      detalleDespacho: { count: jest.fn().mockResolvedValue(0) },
      detalleDevolucion: { count: jest.fn().mockResolvedValue(0) },
      mantenimiento: { count: jest.fn().mockResolvedValue(0) },
      reserva: { count: jest.fn().mockResolvedValue(0) },
      lecturaHorometro: { count: jest.fn().mockResolvedValue(0) },
      promocionItem: { count: jest.fn().mockResolvedValue(0) },
      subarriendoProveedor: { count: jest.fn().mockResolvedValue(0) },
      auditoria: { create: jest.fn().mockResolvedValue({ id: 'a-1' }) },
    };
    prisma.$transaction = jest.fn(async (cb: (tx: any) => unknown) => cb(prisma));
    service = new InventoryService(prisma);
  });

  it('da de baja (no borra) un equipo que solo aparece en cotizaciones', async () => {
    prisma.equipo.findFirst.mockResolvedValue({
      id: 'eq-1', empresaId: 'emp-1', estado: 'DISPONIBLE', codigo: '01-01', modelo: 'X',
    });
    prisma.detalleCotizacion.count.mockResolvedValue(2);

    const res: any = await service.remove('eq-1', 'emp-1');

    expect(res.bajaAutomatica).toBe(true);
    expect(prisma.equipo.delete).not.toHaveBeenCalled();
    expect(prisma.equipo.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { estado: 'BAJA', cantidadDisponible: 0 } }),
    );
  });

  it('rechaza cambiar manualmente a un estado operativo (DESPACHADO) desde inventario', async () => {
    prisma.equipo.findFirst.mockResolvedValue({
      id: 'eq-3', empresaId: 'emp-1', estado: 'DISPONIBLE', cantidadTotal: 1, cantidadDisponible: 1,
    });
    await expect(
      service.update('eq-3', { estado: 'DESPACHADO' } as any, 'emp-1'),
    ).rejects.toThrow('solo puede cambiarse desde Operaciones');
  });

  it('elimina físicamente un equipo sin ningún historial', async () => {
    prisma.equipo.findFirst.mockResolvedValue({
      id: 'eq-2', empresaId: 'emp-1', estado: 'DISPONIBLE', codigo: '01-02', modelo: 'Y',
    });

    const res: any = await service.remove('eq-2', 'emp-1');

    expect(res.bajaAutomatica).toBe(false);
    expect(prisma.equipo.delete).toHaveBeenCalledWith({ where: { id: 'eq-2' } });
  });

  it('rechaza actualizar con cantidad disponible mayor que la total', async () => {
    prisma.equipo.findFirst.mockResolvedValue({
      id: 'eq-3', empresaId: 'emp-1', estado: 'DISPONIBLE', cantidadTotal: 5, cantidadDisponible: 5,
    });

    await expect(
      service.update('eq-3', { cantidadTotal: 3 } as any, 'emp-1'),
    ).rejects.toThrow(/cantidad disponible/i);
    expect(prisma.equipo.update).not.toHaveBeenCalled();
  });
});

describe('InventoryService - precios día/hora, modalidad y familia', () => {
  let prisma: any;
  let service: InventoryService;

  beforeEach(() => {
    prisma = {
      categoria: { findUnique: jest.fn() },
      producto: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      equipo: {
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      auditoria: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    };
    prisma.$transaction = jest.fn(async (cb: (tx: any) => unknown) => cb(prisma));
    service = new InventoryService(prisma);
  });

  it('updatePricingGroup actualiza precios día/hora A/B/C, familia, modalidad y mínimo de horas en producto y equipos', async () => {
    prisma.categoria.findUnique.mockResolvedValue({ id: 'cat-nueva' });
    prisma.producto.findFirst.mockResolvedValue({ id: 'prod-1', empresaId: 'emp-1' });

    const res = await service.updatePricingGroup(
      {
        productoId: 'prod-1',
        equipoIds: ['eq-1', 'eq-2'],
        categoriaId: 'cat-nueva',
        modalidadRenta: ModalidadRenta.DIA_Y_HORA,
        minimoHoras: 6,
        precioRentaDia: 1200,
        precioDiaB: 1020,
        precioDiaC: 900,
        precioRentaHora: 150,
        precioHoraB: 127.5,
        precioHoraC: 112.5,
      },
      'emp-1',
      'user-jairo',
    );

    expect(res.equiposAfectados).toBe(2);
    expect(prisma.categoria.findUnique).toHaveBeenCalledWith({ where: { id: 'cat-nueva' } });
    expect(prisma.producto.update).toHaveBeenCalledWith({
      where: { id: 'prod-1' },
      data: {
        precioRentaDia: 1200,
        precioDiaB: 1020,
        precioDiaC: 900,
        precioRentaHora: 150,
        precioHoraB: 127.5,
        precioHoraC: 112.5,
        categoriaId: 'cat-nueva',
        subcategoriaId: null,
        modalidadRenta: ModalidadRenta.DIA_Y_HORA,
        minimoHoras: 6,
      },
    });
    expect(prisma.equipo.updateMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { productoId: 'prod-1', empresaId: 'emp-1' },
          { id: { in: ['eq-1', 'eq-2'] }, empresaId: 'emp-1' },
        ],
      },
      data: expect.objectContaining({
        categoriaId: 'cat-nueva',
        subcategoriaId: null,
        modalidadRenta: ModalidadRenta.DIA_Y_HORA,
        minimoHoras: 6,
        precioRentaDia: 1200,
        precioRentaHora: 150,
      }),
    });
    expect(prisma.auditoria.create).toHaveBeenCalledTimes(1);
  });

  it('updatePricingGroup rechaza una categoría inexistente', async () => {
    prisma.categoria.findUnique.mockResolvedValue(null);

    await expect(
      service.updatePricingGroup(
        {
          equipoIds: ['eq-1'],
          categoriaId: 'cat-inexistente',
          precioRentaDia: 500,
        },
        'emp-1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.equipo.updateMany).not.toHaveBeenCalled();
  });

  it('update desconecta la subcategoría previa al cambiar de familia y redondea minimoHoras', async () => {
    prisma.equipo.findFirst.mockResolvedValue({
      id: 'eq-1',
      empresaId: 'emp-1',
      estado: EstadoEquipo.DISPONIBLE,
      categoriaId: 'cat-vieja',
      subcategoriaId: 'sub-vieja',
      sucursalId: 'suc-1',
      cantidadTotal: 1,
      cantidadDisponible: 1,
    });
    prisma.categoria.findUnique.mockResolvedValue({ id: 'cat-nueva' });
    prisma.equipo.update.mockResolvedValue({
      id: 'eq-1',
      estado: EstadoEquipo.DISPONIBLE,
      sucursalId: 'suc-1',
    });

    await service.update(
      'eq-1',
      {
        categoriaId: 'cat-nueva',
        modalidadRenta: ModalidadRenta.DIA_Y_HORA,
        precioRentaDia: 800,
        precioDiaB: 680,
        precioDiaC: 600,
        precioRentaHora: 100,
        precioHoraB: 85,
        precioHoraC: 75,
        minimoHoras: 4.6,
      },
      'emp-1',
    );

    expect(prisma.equipo.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          categoria: { connect: { id: 'cat-nueva' } },
          subcategoria: { disconnect: true },
          modalidadRenta: ModalidadRenta.DIA_Y_HORA,
          precioRentaDia: 800,
          precioDiaB: 680,
          precioDiaC: 600,
          precioRentaHora: 100,
          precioHoraB: 85,
          precioHoraC: 75,
          minimoHoras: 5,
        }),
      }),
    );
  });
});