import { EstadoLiquidacionRetorno } from '@prisma/client';
import { OperationsService } from './operations.service';

describe('OperationsService early return settlement', () => {
  const empresaId = 'empresa-1';

  function contract(overrides: Record<string, unknown> = {}) {
    return {
      id: 'ctr-1',
      estado: 'ACTIVO',
      cotizacionId: null,
      fechaInicio: new Date('2026-10-01T12:00:00Z'),
      fechaFin: new Date('2026-10-11T12:00:00Z'),
      fechaFinPactada: new Date('2026-10-11T12:00:00Z'),
      cotizacion: null,
      items: [
        {
          equipoId: 'eq-1',
          cantidad: 1,
          precioRenta: 100,
          dias: 10,
          tipoTarifa: 'DIA',
          equipo: { modelo: 'Equipo' },
        },
      ],
      despachos: [
        {
          fechaDespacho: new Date('2026-10-01T12:00:00Z'),
          items: [{ equipoId: 'eq-1', cantidad: 1 }],
        },
      ],
      devoluciones: [
        {
          id: 'dev-1',
          fechaDevolucion: new Date('2026-10-05T12:00:00Z'),
          items: [
            { equipoId: 'eq-1', cantidadRetornada: 1, cantidadPerdida: 0 },
          ],
        },
      ],
      cortesFacturacion: [{ id: 'cut-1', estado: 'PENDIENTE', monto: 1000 }],
      liquidacionRetorno: null,
      ...overrides,
    };
  }

  it('cobra 4 de 10 días, excluye el día de recepción y deja aprobación pendiente', async () => {
    const tx: any = {
      contrato: { findUnique: jest.fn().mockResolvedValue(contract()) },
      devolucion: { update: jest.fn().mockResolvedValue({}) },
      factura: { findMany: jest.fn().mockResolvedValue([{ total: 1000 }]) },
      liquidacionRetorno: {
        create: jest.fn(async ({ data }) => ({ id: 'liq-1', ...data })),
      },
    };
    const service = new OperationsService({} as any);

    const result = await (service as any).createEarlyReturnSettlementIfComplete(
      tx,
      'ctr-1',
      'dev-1',
    );

    expect(result).toEqual(
      expect.objectContaining({
        diasPactados: 10,
        diasCobrados: 4,
        diasAnticipados: 6,
        montoPactado: 1000,
        montoDevengado: 400,
        montoFacturado: 1000,
        creditoCliente: 600,
        requiereNotaCredito: true,
      }),
    );
    expect(tx.devolucion.update).toHaveBeenCalledWith({
      where: { id: 'dev-1' },
      data: { esRetornoAnticipado: true, diasAnticipados: 6 },
    });
    expect(tx.factura.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tipoFactura: { in: ['ESTANDAR', 'ANTICIPO'] },
        }),
      }),
    );
  });

  it('no liquida un retorno parcial', async () => {
    const partial = contract({
      despachos: [
        {
          fechaDespacho: new Date('2026-10-01T12:00:00Z'),
          items: [{ equipoId: 'eq-1', cantidad: 2 }],
        },
      ],
    });
    const tx: any = {
      contrato: { findUnique: jest.fn().mockResolvedValue(partial) },
      devolucion: { update: jest.fn() },
      factura: { findMany: jest.fn() },
      liquidacionRetorno: { create: jest.fn() },
    };
    const service = new OperationsService({} as any);

    await expect(
      (service as any).createEarlyReturnSettlementIfComplete(
        tx,
        'ctr-1',
        'dev-1',
      ),
    ).resolves.toBeNull();
    expect(tx.liquidacionRetorno.create).not.toHaveBeenCalled();
  });

  it('cesa el alquiler de una unidad declarada perdida en la recepción', async () => {
    const lost = contract({
      devoluciones: [
        {
          id: 'dev-1',
          fechaDevolucion: new Date('2026-10-05T12:00:00Z'),
          items: [
            { equipoId: 'eq-1', cantidadRetornada: 0, cantidadPerdida: 1 },
          ],
        },
      ],
    });
    const tx: any = {
      contrato: { findUnique: jest.fn().mockResolvedValue(lost) },
      devolucion: { update: jest.fn().mockResolvedValue({}) },
      factura: { findMany: jest.fn().mockResolvedValue([]) },
      liquidacionRetorno: { create: jest.fn(async ({ data }) => data) },
    };
    const service = new OperationsService({} as any);

    const result = await (service as any).createEarlyReturnSettlementIfComplete(
      tx,
      'ctr-1',
      'dev-1',
    );
    expect(result).toEqual(
      expect.objectContaining({ diasCobrados: 4, montoDevengado: 400 }),
    );
  });

  it('es idempotente si otra aprobación concluyó mientras esperaba el lock', async () => {
    const pending = {
      id: 'liq-1',
      contratoId: 'ctr-1',
      devolucionCierreId: 'dev-1',
      estado: EstadoLiquidacionRetorno.PENDIENTE_APROBACION,
    };
    const approved = { ...pending, estado: EstadoLiquidacionRetorno.APROBADA };
    const tx: any = {
      liquidacionRetorno: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(pending)
          .mockResolvedValueOnce(approved),
        update: jest.fn(),
      },
      contrato: { findUnique: jest.fn(), update: jest.fn() },
      corteFacturacion: { update: jest.fn() },
      reserva: { updateMany: jest.fn() },
      auditoria: { create: jest.fn() },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const prisma: any = {
      $transaction: (callback: (client: any) => unknown) => callback(tx),
    };
    const service = new OperationsService(prisma);

    await expect(
      service.approveReturnSettlement('dev-1', empresaId, 'user-1'),
    ).resolves.toEqual(approved);
    expect(tx.contrato.findUnique).not.toHaveBeenCalled();
    expect(tx.liquidacionRetorno.update).not.toHaveBeenCalled();
    expect(tx.auditoria.create).not.toHaveBeenCalled();
  });

  it('preserva inmutables los cortes con estado FACTURADO durante la aprobación', async () => {
    const pending = {
      id: 'liq-1',
      contratoId: 'ctr-1',
      devolucionCierreId: 'dev-1',
      estado: EstadoLiquidacionRetorno.PENDIENTE_APROBACION,
      fechaRecepcion: new Date('2026-10-05T12:00:00Z'),
      montoDevengado: 400,
      diasCobrados: 4,
    };
    const contractWithBilledCut = contract({
      cortesFacturacion: [
        {
          id: 'cut-billed-1',
          estado: 'FACTURADO',
          monto: 500,
          fechaInicio: new Date('2026-10-01'),
          fechaFin: new Date('2026-10-05'),
        },
        {
          id: 'cut-pending-2',
          estado: 'PENDIENTE',
          monto: 500,
          fechaInicio: new Date('2026-10-06'),
          fechaFin: new Date('2026-10-11'),
        },
      ],
    });
    const tx: any = {
      liquidacionRetorno: {
        findFirst: jest.fn().mockResolvedValue(pending),
        update: jest.fn().mockResolvedValue({
          ...pending,
          estado: EstadoLiquidacionRetorno.APROBADA,
        }),
      },
      contrato: {
        findUnique: jest.fn().mockResolvedValue(contractWithBilledCut),
        update: jest.fn().mockResolvedValue({}),
      },
      factura: {
        findMany: jest.fn().mockResolvedValue([{ total: 500 }]),
      },
      corteFacturacion: {
        update: jest.fn(),
      },
      reserva: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      auditoria: { create: jest.fn().mockResolvedValue({}) },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const prisma: any = {
      $transaction: (callback: (client: any) => unknown) => callback(tx),
    };
    const service = new OperationsService(prisma);

    await service.approveReturnSettlement('dev-1', empresaId, 'user-1');

    // El corte FACTURADO nunca se actualiza ni se anula
    expect(tx.corteFacturacion.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'cut-billed-1' } }),
    );
    // El corte PENDIENTE posterior a la fecha de retorno se anula
    expect(tx.corteFacturacion.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'cut-pending-2' },
        data: expect.objectContaining({ estado: 'ANULADO' }),
      }),
    );
  });

  it('selectReturnCreditDestination permite seleccionar REEMBOLSO o SALDO_FAVOR tras aprobación', async () => {
    const approved = {
      id: 'liq-1',
      devolucionCierreId: 'dev-1',
      estado: EstadoLiquidacionRetorno.APROBADA,
      creditoCliente: 600,
    };
    const tx: any = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      liquidacionRetorno: {
        findFirst: jest.fn().mockResolvedValue(approved),
        update: jest
          .fn()
          .mockResolvedValue({ ...approved, destinoCredito: 'SALDO_FAVOR' }),
      },
      auditoria: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma: any = {
      $transaction: (callback: (client: any) => unknown) => callback(tx),
    };
    const service = new OperationsService(prisma);

    const result = await service.selectReturnCreditDestination(
      'dev-1',
      'SALDO_FAVOR',
      empresaId,
      'user-1',
    );
    expect(result.destinoCredito).toBe('SALDO_FAVOR');
    expect(tx.liquidacionRetorno.update).toHaveBeenCalledWith({
      where: { id: 'liq-1' },
      data: { destinoCredito: 'SALDO_FAVOR' },
    });
  });

  it('selectReturnCreditDestination rechaza si la liquidación aún no está aprobada', async () => {
    const pending = {
      id: 'liq-1',
      devolucionCierreId: 'dev-1',
      estado: EstadoLiquidacionRetorno.PENDIENTE_APROBACION,
      creditoCliente: 600,
    };
    const tx: any = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      liquidacionRetorno: {
        findFirst: jest.fn().mockResolvedValue(pending),
      },
    };
    const prisma: any = {
      $transaction: (callback: (client: any) => unknown) => callback(tx),
    };
    const service = new OperationsService(prisma);

    await expect(
      service.selectReturnCreditDestination('dev-1', 'REEMBOLSO', empresaId),
    ).rejects.toThrow('Primero debe aprobarse manualmente la liquidación');
  });

  it('selectReturnCreditDestination con SALDO_FAVOR emite Nota de Crédito en CxC y asiento contable', async () => {
    const approved = {
      id: 'liq-1',
      contratoId: 'ctr-1',
      devolucionCierreId: 'dev-1',
      estado: EstadoLiquidacionRetorno.APROBADA,
      creditoCliente: 1150,
      diasAnticipados: 5,
      destinoCredito: null,
      detalle: {},
      contrato: {
        id: 'ctr-1',
        codigo: 'CTR-2026-0001',
        sucursalId: 'suc-1',
        clienteId: 'cli-1',
        cliente: { nombre: 'Constructora Norte' },
      },
    };
    const tx: any = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      liquidacionRetorno: {
        findFirst: jest.fn().mockResolvedValue(approved),
        update: jest.fn(async ({ data }) => ({ ...approved, ...data })),
      },
      notaDebito: {
        create: jest.fn(async ({ data }) => ({ id: 'nc-1', ...data })),
      },
      asientoContable: {
        create: jest.fn(async ({ data }) => ({ id: 'as-1', ...data })),
      },
      auditoria: { create: jest.fn().mockResolvedValue({}) },
    };
    const numberingMock: any = {
      next: jest
        .fn()
        .mockResolvedValueOnce('NC-0001')
        .mockResolvedValueOnce('AS-0001'),
    };
    const prisma: any = {
      $transaction: (callback: (client: any) => unknown) => callback(tx),
    };
    const service = new OperationsService(prisma, numberingMock);

    const result: any = await service.selectReturnCreditDestination(
      'dev-1',
      { destinoCredito: 'SALDO_FAVOR', observaciones: 'Para próximo proyecto' },
      empresaId,
      'user-1',
    );

    expect(result.destinoCredito).toBe('SALDO_FAVOR');
    expect(tx.notaDebito.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tipoNota: 'CREDITO',
          origen: 'DEVOLUCION_EQUIPO',
          numeroNota: 'NC-0001',
          total: 1150,
          saldoPendiente: 1150,
          devolucionId: 'dev-1',
        }),
      }),
    );
    expect(tx.asientoContable.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          numeroAsiento: 'AS-0001',
          totalDebe: 1150,
          totalHaber: 1150,
        }),
      }),
    );
    expect(result.detalle.resolucionCredito.numeroNotaCredito).toBe('NC-0001');
  });

  it('selectReturnCreditDestination con REEMBOLSO registra asiento de egreso y bloquea doble procesamiento', async () => {
    const approved = {
      id: 'liq-2',
      contratoId: 'ctr-2',
      devolucionCierreId: 'dev-2',
      estado: EstadoLiquidacionRetorno.APROBADA,
      creditoCliente: 575,
      diasAnticipados: 3,
      destinoCredito: null,
      detalle: {},
      contrato: {
        id: 'ctr-2',
        codigo: 'CTR-2026-0002',
        sucursalId: 'suc-1',
        clienteId: 'cli-2',
        cliente: { nombre: 'Obras del Sur' },
      },
    };
    const tx: any = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      liquidacionRetorno: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(approved)
          .mockResolvedValueOnce({ ...approved, destinoCredito: 'REEMBOLSO' }),
        update: jest.fn(async ({ data }) => ({ ...approved, ...data })),
      },
      asientoContable: {
        create: jest.fn(async ({ data }) => ({ id: 'as-2', ...data })),
      },
      auditoria: { create: jest.fn().mockResolvedValue({}) },
    };
    const numberingMock: any = {
      next: jest.fn().mockResolvedValue('AS-0002'),
    };
    const prisma: any = {
      $transaction: (callback: (client: any) => unknown) => callback(tx),
    };
    const service = new OperationsService(prisma, numberingMock);

    const res: any = await service.selectReturnCreditDestination(
      'dev-2',
      {
        destinoCredito: 'REEMBOLSO',
        metodoReembolso: 'TRANSFERENCIA',
        bancoCuentaCodigo: '110201',
        referenciaReembolso: 'TRF-900',
      },
      empresaId,
      'user-1',
    );
    expect(res.destinoCredito).toBe('REEMBOLSO');
    expect(tx.asientoContable.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tipoAsiento: 'EGRESOS',
          totalDebe: 575,
          totalHaber: 575,
        }),
      }),
    );
    expect(res.detalle.resolucionCredito.referenciaReembolso).toBe('TRF-900');

    // Segundo intento debe ser rechazado
    await expect(
      service.selectReturnCreditDestination('dev-2', 'SALDO_FAVOR', empresaId),
    ).rejects.toThrow(/ya fue procesado/i);
  });

  it('selectReturnCreditDestination con SALDO_FAVOR aplica automáticamente la Nota de Crédito contra facturas pendientes del contrato', async () => {
    const approved = {
      id: 'liq-4',
      contratoId: 'ctr-4',
      devolucionCierreId: 'dev-4',
      estado: EstadoLiquidacionRetorno.APROBADA,
      creditoCliente: 727.95,
      diasAnticipados: 1,
      destinoCredito: null,
      detalle: {},
      contrato: {
        id: 'ctr-4',
        codigo: 'CTR-2026-0004',
        cotizacionId: 'cot-7',
        sucursalId: 'suc-1',
        clienteId: 'cli-4',
        cliente: { nombre: 'Mirna Murillo Montes' },
      },
    };
    const tx: any = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      liquidacionRetorno: {
        findFirst: jest.fn().mockResolvedValue(approved),
        update: jest.fn(async ({ data }) => ({ ...approved, ...data })),
      },
      factura: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'fac-10053',
            folio: '10053',
            condicionPago: 'CREDITO',
            estado: 'PENDIENTE',
            estadoCxc: 'PENDIENTE',
            total: 727.95,
            saldoPendiente: 727.95,
            pagos: [],
            reciboAplicaciones: [],
          },
        ]),
        update: jest.fn().mockResolvedValue({}),
      },
      notaDebito: {
        create: jest.fn(async ({ data }) => ({ id: 'nc-4', ...data })),
      },
      asientoContable: {
        create: jest.fn(async ({ data }) => ({ id: 'as-4', ...data })),
      },
      auditoria: { create: jest.fn().mockResolvedValue({}) },
    };
    const numberingMock: any = {
      next: jest
        .fn()
        .mockResolvedValueOnce('NC-000001')
        .mockResolvedValueOnce('AS-2026-00001'),
    };
    const prisma: any = {
      $transaction: (callback: (client: any) => unknown) => callback(tx),
    };
    const service = new OperationsService(prisma, numberingMock);

    const result: any = await service.selectReturnCreditDestination(
      'dev-4',
      { destinoCredito: 'SALDO_FAVOR', observaciones: 'Día de más' },
      empresaId,
      'user-1',
    );

    // La factura pendiente del contrato debe quedar saldada (PAGADA / saldo 0)
    expect(tx.factura.update).toHaveBeenCalledWith({
      where: { id: 'fac-10053' },
      data: {
        saldoPendiente: 0,
        estadoCxc: 'PAGADA',
        estado: 'PAGADA',
      },
    });
    // La Nota de Crédito queda vinculada a la factura y ya consumida (saldoPendiente: 0, estado: PAGADA)
    expect(tx.notaDebito.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          numeroNota: 'NC-000001',
          total: 727.95,
          saldoPendiente: 0,
          estado: 'PAGADA',
          facturaReferenciaId: 'fac-10053',
        }),
      }),
    );
    expect(result.detalle.resolucionCredito.facturasAplicadas).toEqual([
      {
        facturaId: 'fac-10053',
        folio: '10053',
        montoAplicado: 727.95,
        nuevoSaldo: 0,
      },
    ]);
    expect(result.detalle.resolucionCredito.saldoFavorDisponible).toBe(0);
  });
});
