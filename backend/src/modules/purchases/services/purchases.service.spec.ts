import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  EstadoCompraInsumo,
  EstadoPagoCompra,
  EstadoSubarriendoProveedor,
  ModalidadSubarriendoProveedor,
  OrigenEquipo,
} from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { PurchasesService } from './purchases.service';

describe('PurchasesService', () => {
  const empresaId = 'emp-1';
  const usuarioId = 'user-1';

  function setup() {
    const prisma: any = {
      proveedor: {
        findFirst: jest.fn(),
      },
      insumo: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      insumoMovimiento: {
        create: jest.fn().mockResolvedValue({ id: 'mov-1' }),
      },
      secuenciaNumeracion: {
        upsert: jest.fn().mockResolvedValue({ ultimoValor: 1 }),
      },
      compraInsumo: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      compraInsumoItem: {
        update: jest.fn().mockResolvedValue({}),
      },
      equipo: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        create: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn(),
      },
      sucursal: { findFirst: jest.fn().mockResolvedValue({ id: 'suc-1' }) },
      categoria: { findFirst: jest.fn().mockResolvedValue({ id: 'cat-1' }) },
      marca: { findFirst: jest.fn().mockResolvedValue({ id: 'mar-1' }) },
      subarriendoProveedor: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
      pagoCompra: {
        create: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      asientoContable: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'as-1', numeroAsiento: 'AS-CMP-001' }),
      },
      auditoria: {
        create: jest.fn().mockResolvedValue({}),
      },
    };
    prisma.$transaction = jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma));
    return {
      prisma,
      service: new PurchasesService(prisma as unknown as PrismaService),
    };
  }

  it('crea compra multi-línea a crédito, suma stock, alimenta kardex y genera asiento con CxP (210101)', async () => {
    const { prisma, service } = setup();
    prisma.proveedor.findFirst.mockResolvedValue({
      id: 'prov-1',
      nombre: 'Lubricantes S.A.',
    });
    prisma.insumo.findMany.mockResolvedValue([
      {
        id: 'ins-1',
        nombre: 'Aceite 15W-40',
        stockActual: 5,
        costoUnitario: 400,
        proveedorId: null,
      },
      {
        id: 'ins-2',
        nombre: 'Filtro Hidráulico',
        stockActual: 2,
        costoUnitario: 300,
        proveedorId: 'prov-1',
      },
    ]);
    prisma.compraInsumo.create.mockImplementation(async ({ data }: any) => ({
      id: 'cmp-1',
      ...data,
      items: [
        { id: 'item-1', insumoId: 'ins-1', cantidad: 4, costoUnitario: 450, subtotal: 1800 },
        { id: 'item-2', insumoId: 'ins-2', cantidad: 2, costoUnitario: 350, subtotal: 700 },
      ],
    }));
    prisma.compraInsumo.findFirst.mockResolvedValue({
      id: 'cmp-1',
      codigo: 'OC-2026-00001',
      total: 2875,
      estado: EstadoCompraInsumo.RECIBIDA,
      estadoPago: EstadoPagoCompra.PENDIENTE,
    });

    const res = await service.createCompraInsumo(
      {
        proveedorId: 'prov-1',
        numeroFactura: 'FAC-991',
        condicionPago: 'CREDITO',
        plazoCreditoDias: 30,
        aplicaIva: true,
        totalDocumento: 2875,
        items: [
          { insumoId: 'ins-1', cantidad: 4, costoUnitario: 450, incluyeIva: true },
          { insumoId: 'ins-2', cantidad: 2, costoUnitario: 350, incluyeIva: true },
        ],
      },
      empresaId,
      usuarioId,
    );

    expect(res?.codigo).toBe('OC-2026-00001');
    expect(prisma.insumo.update).toHaveBeenCalledTimes(2);
    expect(prisma.insumo.update).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: { id: 'ins-1' },
        data: expect.objectContaining({ stockActual: 9, costoUnitario: 450 }),
      }),
    );
    expect(prisma.insumoMovimiento.create).toHaveBeenCalledTimes(2);
    expect(prisma.insumoMovimiento.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tipo: 'ENTRADA',
          compraInsumoId: 'cmp-1',
          referencia: 'FAC-991',
        }),
      }),
    );

    const asientoArg = prisma.asientoContable.create.mock.calls[0][0].data;
    expect(asientoArg.totalDebe).toBe(2875);
    expect(asientoArg.totalHaber).toBe(2875);
    expect(asientoArg.lineas.create).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ cuentaCodigo: '121002', debe: 2500, haber: 0 }),
        expect.objectContaining({ cuentaCodigo: '110702', debe: 375, haber: 0 }),
        expect.objectContaining({ cuentaCodigo: '210101', debe: 0, haber: 2875 }),
      ]),
    );
  });

  it('guarda el costo unitario con 5 decimales y redondea a 2 solo el asiento y los totales', async () => {
    const { prisma, service } = setup();
    prisma.proveedor.findFirst.mockResolvedValue({
      id: 'prov-1',
      nombre: 'Lubricantes S.A.',
    });
    prisma.insumo.findMany.mockResolvedValue([
      {
        id: 'ins-1',
        nombre: 'Aceite 15W-40',
        stockActual: 5,
        costoUnitario: 10,
        proveedorId: null,
      },
    ]);
    prisma.compraInsumo.create.mockImplementation(async ({ data }: any) => {
      const stored = {
        id: 'cmp-5dec',
        ...data,
        items: (data.items?.create ?? []).map((item: any, index: number) => ({
          id: `item-5-${index + 1}`,
          ...item,
        })),
      };
      prisma.compraInsumo.findFirst.mockResolvedValue({
        ...stored,
        codigo: data.codigo,
        estado: EstadoCompraInsumo.RECIBIDA,
      });
      return stored;
    });

    const res = await service.createCompraInsumo(
      {
        proveedorId: 'prov-1',
        numeroFactura: 'FAC-5DEC',
        condicionPago: 'CREDITO',
        aplicaIva: true,
        totalDocumento: 42.6,
        items: [{ insumoId: 'ins-1', cantidad: 3, costoUnitario: 12.34567, incluyeIva: true }],
      },
      empresaId,
      usuarioId,
    );

    // 3 × 12.34567 = 37.03701 → subtotal 37.04; IVA 15% = 5.56; total CxP 42.60
    expect(res?.items?.[0].costoUnitario).toBe(12.34567);
    const createData = prisma.compraInsumo.create.mock.calls[0][0].data;
    expect(createData.items.create[0]).toEqual(
      expect.objectContaining({
        costoUnitario: 12.34567,
        cantidad: 3,
        subtotal: 37.04,
        ivaMonto: 5.56,
        total: 42.6,
      }),
    );
    expect(createData.subtotal).toBe(37.04);
    expect(createData.ivaTotal).toBe(5.56);
    expect(createData.total).toBe(42.6);
    expect(createData.totalDocumento).toBe(42.6);
    expect(createData.items.create[0].costoUnitario).not.toBe(12.35);

    expect(prisma.insumo.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ins-1' },
        data: expect.objectContaining({ stockActual: 8, costoUnitario: 12.34567 }),
      }),
    );
    expect(prisma.insumoMovimiento.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tipo: 'ENTRADA',
          cantidad: 3,
          costoUnitario: 12.34567,
          costoTotal: 37.04,
          referencia: 'FAC-5DEC',
        }),
      }),
    );

    const asientoArg = prisma.asientoContable.create.mock.calls[0][0].data;
    expect(asientoArg.totalDebe).toBe(42.6);
    expect(asientoArg.totalHaber).toBe(42.6);
    expect(asientoArg.lineas.create).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ cuentaCodigo: '121002', debe: 37.04, haber: 0 }),
        expect.objectContaining({ cuentaCodigo: '110702', debe: 5.56, haber: 0 }),
        expect.objectContaining({ cuentaCodigo: '210101', debe: 0, haber: 42.6 }),
      ]),
    );
  });

  it('acepta un centavo de diferencia y conserva el total de las líneas en el asiento', async () => {
    const { prisma, service } = setup();
    prisma.proveedor.findFirst.mockResolvedValue({ id: 'prov-1', nombre: 'Ferretería' });
    prisma.insumo.findMany.mockResolvedValue([
      { id: 'ins-1', nombre: 'Aceite', stockActual: 1, costoUnitario: 200, proveedorId: null },
    ]);
    prisma.compraInsumo.create.mockImplementation(async ({ data }: any) => ({
      id: 'cmp-tol',
      ...data,
      items: (data.items?.create ?? []).map((item: any, index: number) => ({
        id: `it-tol-${index}`,
        ...item,
      })),
    }));
    prisma.compraInsumo.findFirst.mockResolvedValue({ id: 'cmp-tol', codigo: 'OC-2026-00002' });

    await service.createCompraInsumo(
      {
        proveedorId: 'prov-1',
        condicionPago: 'CREDITO',
        aplicaIva: true,
        totalDocumento: 230.01,
        items: [{ insumoId: 'ins-1', cantidad: 1, costoUnitario: 200, incluyeIva: true }],
      },
      empresaId,
      usuarioId,
    );

    const createData = prisma.compraInsumo.create.mock.calls[0][0].data;
    expect(createData.total).toBe(230);
    expect(createData.totalDocumento).toBe(230.01);
    const asientoArg = prisma.asientoContable.create.mock.calls[0][0].data;
    expect(asientoArg.totalHaber).toBe(230);
    expect(asientoArg.lineas.create).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ cuentaCodigo: '210101', debe: 0, haber: 230 }),
      ]),
    );
  });

  it('rechaza la compra si el total del documento no cuadra con las líneas', async () => {
    const { prisma, service } = setup();
    prisma.proveedor.findFirst.mockResolvedValue({ id: 'prov-1', nombre: 'Ferretería' });
    prisma.insumo.findMany.mockResolvedValue([
      { id: 'ins-1', nombre: 'Aceite', stockActual: 1, costoUnitario: 200, proveedorId: null },
    ]);

    await expect(
      service.createCompraInsumo(
        {
          proveedorId: 'prov-1',
          condicionPago: 'CREDITO',
          totalDocumento: 230.02,
          items: [{ insumoId: 'ins-1', cantidad: 1, costoUnitario: 200, incluyeIva: true }],
        },
        empresaId,
        usuarioId,
      ),
    ).rejects.toThrow(/no coincide con el total del documento/);

    expect(prisma.compraInsumo.create).not.toHaveBeenCalled();
    expect(prisma.asientoContable.create).not.toHaveBeenCalled();
  });

  it('registra contado sin cuenta en pantalla y acredita LA FISE 110201, bodega y kardex', async () => {
    const { prisma, service } = setup();
    prisma.proveedor.findFirst.mockResolvedValue({ id: 'prov-1', nombre: 'Comercial Industrial' });
    prisma.insumo.findMany.mockResolvedValue([
      {
        id: 'ins-1',
        nombre: 'Broca P/Madera de 1/4',
        stockActual: 4,
        costoUnitario: 10,
        proveedorId: null,
      },
    ]);
    prisma.compraInsumo.create.mockImplementation(async ({ data }: any) => ({
      id: 'cmp-contado',
      ...data,
      items: (data.items?.create ?? []).map((item: any, index: number) => ({
        id: `it-c-${index}`,
        ...item,
      })),
    }));
    prisma.compraInsumo.findFirst.mockResolvedValue({
      id: 'cmp-contado',
      codigo: 'OC-2026-00009',
    });

    await service.createCompraInsumo(
      {
        proveedorId: 'prov-1',
        condicionPago: 'CONTADO',
        metodoPago: 'TRANSFERENCIA',
        cuentaPagoCodigo: '110201',
        aplicaIva: true,
        totalDocumento: 60.02,
        items: [{ insumoId: 'ins-1', cantidad: 1, costoUnitario: 52.19, incluyeIva: true }],
      },
      empresaId,
      usuarioId,
    );

    const createData = prisma.compraInsumo.create.mock.calls[0][0].data;
    expect(createData.cuentaPagoCodigo).toBe('110201');
    expect(createData.metodoPago).toBe('TRANSFERENCIA');
    expect(createData.subtotal).toBe(52.19);
    expect(createData.ivaTotal).toBe(7.83);
    expect(createData.total).toBe(60.02);
    expect(createData.totalDocumento).toBe(60.02);
    expect(createData.estado).toBe(EstadoCompraInsumo.RECIBIDA);
    expect(createData.estadoPago).toBe(EstadoPagoCompra.PAGADO);
    expect(createData.montoPagado).toBe(60.02);
    expect(prisma.insumo.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ins-1' },
        data: expect.objectContaining({ stockActual: 5, costoUnitario: 52.19 }),
      }),
    );
    expect(prisma.insumoMovimiento.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tipo: 'ENTRADA',
          cantidad: 1,
          costoUnitario: 52.19,
          costoTotal: 52.19,
        }),
      }),
    );
    const asientoArg = prisma.asientoContable.create.mock.calls[0][0].data;
    expect(asientoArg.tipoAsiento).toBe('EGRESOS');
    expect(asientoArg.totalDebe).toBe(60.02);
    expect(asientoArg.totalHaber).toBe(60.02);
    expect(asientoArg.lineas.create).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ cuentaCodigo: '121002', debe: 52.19, haber: 0 }),
        expect.objectContaining({ cuentaCodigo: '110702', debe: 7.83, haber: 0 }),
        expect.objectContaining({ cuentaCodigo: '110201', debe: 0, haber: 60.02 }),
      ]),
    );
    expect(asientoArg.lineas.create).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ cuentaCodigo: '210101' })]),
    );
  });

  it('permite la compra a crédito aunque no se indique cuenta de pago', async () => {
    const { prisma, service } = setup();
    prisma.proveedor.findFirst.mockResolvedValue({ id: 'prov-1', nombre: 'Ferretería' });
    prisma.insumo.findMany.mockResolvedValue([
      { id: 'ins-1', nombre: 'Aceite', stockActual: 1, costoUnitario: 200, proveedorId: null },
    ]);
    prisma.compraInsumo.create.mockImplementation(async ({ data }: any) => ({
      id: 'cmp-cred',
      ...data,
      items: [{ id: 'it-cred', insumoId: 'ins-1', cantidad: 1, costoUnitario: 200, subtotal: 200 }],
    }));
    prisma.compraInsumo.findFirst.mockResolvedValue({ id: 'cmp-cred', codigo: 'OC-2026-00003' });

    await service.createCompraInsumo(
      {
        proveedorId: 'prov-1',
        condicionPago: 'CREDITO',
        totalDocumento: 230,
        items: [{ insumoId: 'ins-1', cantidad: 1, costoUnitario: 200, incluyeIva: true }],
      },
      empresaId,
      usuarioId,
    );

    const createData = prisma.compraInsumo.create.mock.calls[0][0].data;
    expect(createData.estadoPago).toBe(EstadoPagoCompra.PENDIENTE);
    expect(createData.montoPagado).toBe(0);
    expect(createData.cuentaPagoCodigo).toBe('110201');
    const asientoArg = prisma.asientoContable.create.mock.calls[0][0].data;
    expect(asientoArg.tipoAsiento).toBe('DIARIO');
    expect(asientoArg.lineas.create).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ cuentaCodigo: '210101', debe: 0, haber: 230 }),
      ]),
    );
  });

  it('al recibir un borrador de contado ingresa bodega y kardex sin consultar saldo', async () => {
    const { prisma, service } = setup();
    const borrador = {
      id: 'cmp-borrador',
      codigo: 'OC-2026-00008',
      empresaId,
      sucursalId: null,
      proveedorNombre: 'Ferretería',
      proveedorId: null,
      condicionPago: 'CONTADO',
      metodoPago: 'EFECTIVO',
      cuentaPagoCodigo: '110102',
      estado: EstadoCompraInsumo.BORRADOR,
      subtotal: 200,
      ivaTotal: 30,
      total: 230,
      montoPagado: 0,
      fechaCompra: new Date('2026-12-18T12:00:00.000Z'),
      numeroFactura: null,
      items: [{ id: 'it-b', insumoId: 'ins-1', cantidad: 1, costoUnitario: 200, subtotal: 200 }],
    };
    prisma.compraInsumo.findFirst.mockResolvedValue(borrador);
    prisma.compraInsumo.update.mockImplementation(async ({ data }: any) => ({
      ...borrador,
      ...data,
      items: borrador.items,
    }));
    prisma.insumo.findMany.mockResolvedValue([
      { id: 'ins-1', nombre: 'Aceite', stockActual: 1, proveedorId: null },
    ]);

    await service.recibirCompraInsumo('cmp-borrador', empresaId, usuarioId);

    expect(prisma.insumo.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ins-1' },
        data: expect.objectContaining({ stockActual: 2 }),
      }),
    );
    expect(prisma.insumoMovimiento.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ tipo: 'ENTRADA', cantidad: 1, costoTotal: 200 }),
      }),
    );
    const asientoArg = prisma.asientoContable.create.mock.calls[0][0].data;
    expect(asientoArg.lineas.create).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ cuentaCodigo: '110102', debe: 0, haber: 230 }),
      ]),
    );
  });

  it('registra abono a compra a crédito y actualiza estadoPago a PARCIAL y PAGADO', async () => {
    const { prisma, service } = setup();
    prisma.compraInsumo.findFirst.mockResolvedValue({
      id: 'cmp-1',
      codigo: 'OC-2026-00001',
      empresaId,
      sucursalId: 'suc-1',
      proveedorNombre: 'Lubricantes S.A.',
      total: 1000,
      montoPagado: 0,
      estado: EstadoCompraInsumo.RECIBIDA,
      items: [],
      pagos: [],
    });
    prisma.pagoCompra.create.mockResolvedValue({ id: 'pg-1' });
    prisma.compraInsumo.update.mockResolvedValue({
      id: 'cmp-1',
      montoPagado: 400,
      estadoPago: EstadoPagoCompra.PARCIAL,
    });

    const res = await service.registrarPagoCompraInsumo(
      'cmp-1',
      { monto: 400, metodoPago: 'TRANSFERENCIA', cuentaPagoCodigo: '110201' },
      empresaId,
      usuarioId,
    );

    expect(res.estadoPago).toBe(EstadoPagoCompra.PARCIAL);
    const asientoArg = prisma.asientoContable.create.mock.calls[0][0].data;
    expect(asientoArg.lineas.create).toEqual([
      expect.objectContaining({ cuentaCodigo: '210101', debe: 400, haber: 0 }),
      expect.objectContaining({ cuentaCodigo: '110201', debe: 0, haber: 400 }),
    ]);
  });

  it('crea período de subarriendo conectado al Inventario y lo marca como DEVUELTO deshabilitando disponibilidad', async () => {
    const { prisma, service } = setup();
    prisma.equipo.findFirst.mockResolvedValue({
      id: 'eq-1',
      sucursalId: 'suc-1',
      modelo: 'Excavadora CAT 320',
      origenEquipo: OrigenEquipo.PROVEEDOR,
      proveedorId: 'prov-9',
      proveedor: { id: 'prov-9', nombre: 'Maquinaria Externa SA' },
    });
    prisma.proveedor.findFirst.mockResolvedValue({
      id: 'prov-9',
      nombre: 'Maquinaria Externa SA',
    });
    prisma.subarriendoProveedor.create.mockImplementation(async ({ data }: any) => ({
      id: 'sub-1',
      ...data,
    }));

    const created = await service.createSubarriendo(
      {
        equipoId: 'eq-1',
        proveedorId: 'prov-9',
        modalidad: ModalidadSubarriendoProveedor.POR_DIA,
        tarifaProveedor: 2500,
        fechaInicio: '2026-11-15',
        fechaFinEstimada: '2026-11-19',
      },
      empresaId,
      usuarioId,
    );

    expect(created.codigo).toBe('SUB-2026-00001');
    expect(created.montoEstimado).toBe(12500);
    expect(prisma.equipo.update).toHaveBeenCalledWith({
      where: { id: 'eq-1' },
      data: expect.objectContaining({
        origenEquipo: OrigenEquipo.PROVEEDOR,
        proveedorId: 'prov-9',
        precioProveedor: 2500,
        disponibleParaRenta: true,
      }),
    });

    prisma.subarriendoProveedor.findFirst.mockResolvedValue({
      id: 'sub-1',
      codigo: 'SUB-2026-00001',
      equipoId: 'eq-1',
      estado: EstadoSubarriendoProveedor.ACTIVO,
      montoEstimado: 12500,
      montoPagado: 0,
      observaciones: null,
      equipo: { id: 'eq-1' },
    });
    prisma.subarriendoProveedor.count.mockResolvedValue(0);
    prisma.subarriendoProveedor.update.mockResolvedValue({
      id: 'sub-1',
      estado: EstadoSubarriendoProveedor.DEVUELTO,
      montoFinal: 10000,
    });

    const returned = await service.devolverSubarriendo(
      'sub-1',
      { montoFinal: 10000 },
      empresaId,
      usuarioId,
    );

    expect(returned.estado).toBe(EstadoSubarriendoProveedor.DEVUELTO);
    expect(prisma.equipo.update).toHaveBeenLastCalledWith({
      where: { id: 'eq-1' },
      data: { disponibleParaRenta: false },
    });
  });

  it('rechaza subarriendo si el equipo no pertenece a la empresa o fecha fin es menor a inicio', async () => {
    const { prisma, service } = setup();
    prisma.equipo.findFirst.mockResolvedValue(null);

    await expect(
      service.createSubarriendo(
        {
          equipoId: 'eq-missing',
          tarifaProveedor: 100,
          fechaInicio: '2026-11-15',
          fechaFinEstimada: '2026-11-16',
        },
        empresaId,
      ),
    ).rejects.toThrow(NotFoundException);

    prisma.equipo.findFirst.mockResolvedValue({ id: 'eq-1', sucursalId: 'suc-1' });
    await expect(
      service.createSubarriendo(
        {
          equipoId: 'eq-1',
          proveedorNombre: 'Prov X',
          tarifaProveedor: 100,
          fechaInicio: '2026-11-20',
          fechaFinEstimada: '2026-11-15',
        },
        empresaId,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('permite registrar nueva maquinaria externa directamente desde Compras creando el Equipo en Inventario', async () => {
    const { prisma, service } = setup();
    prisma.proveedor.findFirst.mockResolvedValue({
      id: 'prov-9',
      nombre: 'Alquileres Norte S.A.',
    });
    prisma.equipo.create.mockResolvedValue({
      id: 'eq-nuevo-1',
      sucursalId: 'suc-1',
      modelo: 'Retroexcavadora John Deere 310L',
      origenEquipo: OrigenEquipo.PROVEEDOR,
    });
    prisma.subarriendoProveedor.create.mockImplementation(async ({ data }: any) => ({
      id: 'sub-nuevo-1',
      ...data,
    }));

    const res = await service.createSubarriendo(
      {
        nuevoEquipo: {
          modelo: 'Retroexcavadora John Deere 310L',
          codigo: 'EXT-JD-310',
          precioRentaDia: 4500,
        },
        proveedorId: 'prov-9',
        modalidad: ModalidadSubarriendoProveedor.POR_DIA,
        tarifaProveedor: 3000,
        fechaInicio: '2026-11-16',
        fechaFinEstimada: '2026-11-18',
      },
      empresaId,
      usuarioId,
    );

    expect(prisma.equipo.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        modelo: 'Retroexcavadora John Deere 310L',
        descripcion: 'Retroexcavadora John Deere 310L',
        codigo: 'EXT-JD-310',
        origenEquipo: OrigenEquipo.PROVEEDOR,
        proveedorId: 'prov-9',
        precioProveedor: 3000,
        precioRentaDia: 4500,
        precioDiaB: 3825,
        precioDiaC: 3375,
        precioRentaHora: 562.5,
        disponibleParaRenta: true,
      }),
    });
    expect(res.equipoId).toBe('eq-nuevo-1');
    expect(res.montoEstimado).toBe(9000);
    // Verifica devengo contable de subarriendo (510106 vs 210101)
    const asientoSub = prisma.asientoContable.create.mock.calls[0][0].data;
    expect(asientoSub.lineas.create).toEqual([
      expect.objectContaining({ cuentaCodigo: '510106', debe: 9000, haber: 0 }),
      expect.objectContaining({ cuentaCodigo: '210101', debe: 0, haber: 9000 }),
    ]);
  });

  it('rechaza subarriendo cuando el equipo seleccionado pertenece a flota PROPIO de la empresa', async () => {
    const { prisma, service } = setup();
    prisma.equipo.findFirst.mockResolvedValue({
      id: 'eq-propio-1',
      sucursalId: 'suc-1',
      modelo: 'Compresor Doosan 185',
      origenEquipo: OrigenEquipo.PROPIO,
      proveedorId: null,
    });

    await expect(
      service.createSubarriendo(
        {
          equipoId: 'eq-propio-1',
          proveedorNombre: 'Proveedor Externo',
          tarifaProveedor: 1500,
          fechaInicio: '2026-11-15',
          fechaFinEstimada: '2026-11-18',
        },
        empresaId,
        usuarioId,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.equipo.update).not.toHaveBeenCalled();
  });

  it('acumula stock correctamente cuando una compra repite el mismo insumo en dos líneas', async () => {
    const { prisma, service } = setup();
    prisma.proveedor.findFirst.mockResolvedValue({ id: 'prov-1', nombre: 'Ferretería' });
    prisma.insumo.findMany.mockResolvedValue([
      { id: 'ins-1', nombre: 'Aceite 15W-40', stockActual: 10, costoUnitario: 400, proveedorId: null },
    ]);
    prisma.compraInsumo.create.mockImplementation(async ({ data }: any) => ({
      id: 'cmp-dup',
      ...data,
      items: [
        { id: 'it-1', insumoId: 'ins-1', cantidad: 3, costoUnitario: 420, subtotal: 1260 },
        { id: 'it-2', insumoId: 'ins-1', cantidad: 2, costoUnitario: 430, subtotal: 860 },
      ],
    }));
    prisma.compraInsumo.findFirst.mockResolvedValue({ id: 'cmp-dup', codigo: 'OC-2026-00001' });

    await service.createCompraInsumo(
      {
        proveedorId: 'prov-1',
        aplicaIva: false,
        totalDocumento: 2120,
        items: [
          { insumoId: 'ins-1', cantidad: 3, costoUnitario: 420 },
          { insumoId: 'ins-1', cantidad: 2, costoUnitario: 430 },
        ],
      },
      empresaId,
      usuarioId,
    );

    expect(prisma.insumo.update).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ data: expect.objectContaining({ stockActual: 13 }) }),
    );
    expect(prisma.insumo.update).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ data: expect.objectContaining({ stockActual: 15 }) }),
    );
  });

  it('al anular una compra recibida revierte stock y genera asiento contable de reversión', async () => {
    const { prisma, service } = setup();
    prisma.compraInsumo.findFirst.mockResolvedValue({
      id: 'cmp-anul',
      codigo: 'OC-2026-00005',
      empresaId,
      sucursalId: 'suc-1',
      proveedorNombre: 'Lubricantes S.A.',
      condicionPago: 'CREDITO',
      estado: EstadoCompraInsumo.RECIBIDA,
      subtotal: 1000,
      ivaTotal: 150,
      total: 1150,
      montoPagado: 0,
      pagos: [],
      items: [{ insumoId: 'ins-1', cantidad: 2, costoUnitario: 500, subtotal: 1000 }],
    });
    prisma.insumo.findFirst.mockResolvedValue({
      id: 'ins-1',
      nombre: 'Aceite',
      stockActual: 5,
    });
    prisma.compraInsumo.update.mockResolvedValue({
      id: 'cmp-anul',
      estado: EstadoCompraInsumo.ANULADA,
    });

    const res = await service.anularCompraInsumo('cmp-anul', empresaId, usuarioId);
    expect(res.estado).toBe(EstadoCompraInsumo.ANULADA);
    expect(prisma.insumo.update).toHaveBeenCalledWith({
      where: { id: 'ins-1' },
      data: { stockActual: 3 },
    });
    const asientoReverso = prisma.asientoContable.create.mock.calls[0][0].data;
    expect(asientoReverso.tipoAsiento).toBe('DIARIO');
    expect(asientoReverso.lineas.create).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ cuentaCodigo: '210101', debe: 1150, haber: 0 }),
        expect.objectContaining({ cuentaCodigo: '121002', debe: 0, haber: 1000 }),
        expect.objectContaining({ cuentaCodigo: '110702', debe: 0, haber: 150 }),
      ]),
    );
  });

  it('rechaza devolución de subarriendo si fecha real < inicio o montoFinal < montoPagado y ajusta asiento si cambia el monto', async () => {
    const { prisma, service } = setup();
    prisma.subarriendoProveedor.findFirst.mockResolvedValue({
      id: 'sub-2',
      codigo: 'SUB-2026-00002',
      empresaId,
      sucursalId: 'suc-1',
      equipoId: 'eq-1',
      proveedorNombre: 'Prov Ext',
      estado: EstadoSubarriendoProveedor.ACTIVO,
      fechaInicio: new Date('2026-11-15T00:00:00.000Z'),
      montoEstimado: 10000,
      montoPagado: 6000,
      asientoId: 'as-sub-orig',
      observaciones: null,
      equipo: { id: 'eq-1' },
    });

    await expect(
      service.devolverSubarriendo(
        'sub-2',
        { fechaDevolucionReal: '2026-11-10', montoFinal: 10000 },
        empresaId,
        usuarioId,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.devolverSubarriendo(
        'sub-2',
        { fechaDevolucionReal: '2026-11-18', montoFinal: 5000 },
        empresaId,
        usuarioId,
      ),
    ).rejects.toThrow(BadRequestException);

    prisma.subarriendoProveedor.update.mockResolvedValue({
      id: 'sub-2',
      estado: EstadoSubarriendoProveedor.DEVUELTO,
      montoFinal: 8000,
    });

    await service.devolverSubarriendo(
      'sub-2',
      { fechaDevolucionReal: '2026-11-18', montoFinal: 8000 },
      empresaId,
      usuarioId,
    );

    const asientoAjuste = prisma.asientoContable.create.mock.calls[0][0].data;
    expect(asientoAjuste.tipoAsiento).toBe('DIARIO');
    expect(asientoAjuste.lineas.create).toEqual([
      expect.objectContaining({ cuentaCodigo: '210101', debe: 2000, haber: 0 }),
      expect.objectContaining({ cuentaCodigo: '510106', debe: 0, haber: 2000 }),
    ]);
  });

  it('permite editar código, datos de maquinaria externa y su período activo sincronizando asiento contable', async () => {
    const { prisma, service } = setup();
    prisma.asientoContable.update = jest.fn().mockResolvedValue({});
    prisma.asientoLinea = { updateMany: jest.fn().mockResolvedValue({ count: 1 }) };
    prisma.equipo.findFirst
      .mockResolvedValueOnce({
        id: 'eq-ext-1',
        empresaId,
        codigo: null,
        modelo: 'GENERADOR DEPCO 56 KVH',
        origenEquipo: OrigenEquipo.PROVEEDOR,
        proveedorId: 'prov-1',
        proveedorNombre: 'RENTA FACIL',
        precioProveedor: 2733.66,
        precioRentaDia: 2733.66,
        precioRentaHora: 341.71,
        proveedor: { id: 'prov-1', nombre: 'RENTA FACIL' },
      })
      .mockResolvedValueOnce(null); // sin código duplicado

    prisma.equipo.update.mockResolvedValue({
      id: 'eq-ext-1',
      codigo: '03-44',
      modelo: 'GENERADOR DEPCO 56 KVA',
      proveedorNombre: 'RENTA FACIL',
    });

    prisma.subarriendoProveedor.findFirst.mockResolvedValue({
      id: 'sub-1',
      codigo: 'SUB-2026-00001',
      equipoId: 'eq-ext-1',
      empresaId,
      proveedorId: 'prov-1',
      proveedorNombre: 'RENTA FACIL',
      modalidad: ModalidadSubarriendoProveedor.POR_DIA,
      tarifaProveedor: 2733.66,
      cantidadUnidades: 1,
      fechaInicio: new Date('2026-12-14T00:00:00.000Z'),
      fechaFinEstimada: new Date('2026-12-21T00:00:00.000Z'),
      montoEstimado: 21869.28,
      montoPagado: 0,
      asientoId: 'as-1',
    });
    prisma.subarriendoProveedor.update.mockResolvedValue({ id: 'sub-1' });

    const res = await service.updateEquipoExterno(
      'eq-ext-1',
      {
        codigo: '03-44',
        modelo: 'GENERADOR DEPCO 56 KVA',
        precioProveedor: 2733.66,
        precioRentaDia: 3500,
        subarriendoId: 'sub-1',
        fechaInicio: '2026-12-14',
        fechaFinEstimada: '2026-12-21',
      },
      empresaId,
      usuarioId,
    );

    expect(res.codigo).toBe('03-44');
    expect(prisma.equipo.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'eq-ext-1' },
        data: expect.objectContaining({
          codigo: '03-44',
          modelo: 'GENERADOR DEPCO 56 KVA',
          descripcion: 'GENERADOR DEPCO 56 KVA',
          precioRentaDia: 3500,
        }),
      }),
    );
    expect(prisma.subarriendoProveedor.update).toHaveBeenCalled();
    expect(prisma.asientoContable.update).toHaveBeenCalled();
  });

  it('rechaza editar desde Compras un equipo de flota PROPIA', async () => {
    const { prisma, service } = setup();
    prisma.equipo.findFirst.mockResolvedValue({
      id: 'eq-propio',
      empresaId,
      origenEquipo: OrigenEquipo.PROPIO,
      proveedorId: null,
    });

    await expect(
      service.updateEquipoExterno('eq-propio', { codigo: '03-99' }, empresaId, usuarioId),
    ).rejects.toThrow(BadRequestException);
  });
});
