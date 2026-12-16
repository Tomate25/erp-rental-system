import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import {
  EstadoContrato,
  EstadoCorteFacturacion,
  EstadoReserva,
  TipoControlEquipo,
} from '@prisma/client';
import { ContractsService } from './contracts.service';

describe('ContractsService.extendContract (Ampliación de Contrato)', () => {
  const empresaId = 'emp-1';
  const usuarioId = 'user-1';
  const contratoId = 'ctr-10';

  function buildTxMocks(contractOverride: Record<string, any> = {}, extras: Record<string, any> = {}) {
    const createdCortes: any[] = [];
    const baseContract: any = {
      id: contratoId,
      codigo: 'CTR-2026-0010',
      sucursalId: 'suc-1',
      clienteId: 'cli-1',
      estado: EstadoContrato.ACTIVO,
      fechaInicio: new Date('2026-12-04T12:00:00.000Z'),
      fechaFin: new Date('2026-12-14T12:00:00.000Z'),
      fechaFinPactada: new Date('2026-12-14T12:00:00.000Z'),
      condiciones: 'Condición de pago: CREDITO (15 días)',
      cliente: { id: 'cli-1', nombre: 'Constructora Norte', condicionPago: 'CREDITO' },
      cotizacion: {
        id: 'cot-1',
        total: 11500, // 10 días * 1000/día * 1.15 IVA = 1150/día
        items: [{ precioUnitario: 1000, cantidad: 1, dias: 10, tipoCobro: 'POR_DIA' }],
      },
      items: [
        {
          id: 'det-1',
          equipoId: 'eq-1',
          tipoTarifa: 'DIA',
          precioRenta: 1000,
          cantidad: 1,
          dias: 10,
          horasPorDia: null,
          horasPactadas: null,
          equipo: {
            id: 'eq-1',
            codigo: 'EQ-01',
            modelo: 'Compactadora',
            descripcion: 'Compactadora',
            tipoControl: TipoControlEquipo.SERIALIZADO,
            cantidadTotal: 1,
          },
        },
      ],
      cortesFacturacion: [
        {
          id: 'corte-1',
          contratoId,
          numeroCorte: 1,
          fechaInicio: new Date('2026-12-04T12:00:00.000Z'),
          fechaFin: new Date('2026-12-14T12:00:00.000Z'),
          monto: 11500,
          estado: EstadoCorteFacturacion.FACTURADO,
        },
      ],
      despachos: [
        {
          id: 'desp-1',
          fechaDespacho: new Date('2026-12-04T12:00:00.000Z'),
          items: [{ equipoId: 'eq-1', cantidad: 1 }],
        },
      ],
      devoluciones: [],
      liquidacionRetorno: null,
      ...contractOverride,
    };

    const tx: any = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      contrato: {
        findFirst: jest.fn().mockResolvedValue(baseContract),
        update: jest.fn().mockImplementation(async ({ data }: any) => ({ ...baseContract, ...data })),
        findUniqueOrThrow: jest.fn().mockImplementation(async () => ({
          ...baseContract,
          fechaFin: tx.contrato.update.mock.calls[0]?.[0]?.data?.fechaFin ?? baseContract.fechaFin,
          fechaFinPactada:
            tx.contrato.update.mock.calls[0]?.[0]?.data?.fechaFinPactada ?? baseContract.fechaFinPactada,
          cortesFacturacion: [...baseContract.cortesFacturacion, ...createdCortes],
        })),
      },
      detalleContrato: {
        update: jest.fn().mockResolvedValue({}),
      },
      corteFacturacion: {
        create: jest.fn().mockImplementation(async ({ data }: any) => {
          const row = { id: `corte-new-${createdCortes.length + 1}`, ...data };
          createdCortes.push(row);
          return row;
        }),
        findMany: jest.fn().mockImplementation(async () => [
          ...baseContract.cortesFacturacion,
          ...createdCortes,
        ]),
      },
      reserva: {
        findMany: jest.fn().mockResolvedValue(extras.overlappingReservas ?? []),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      solicitudRetorno: {
        findMany: jest.fn().mockResolvedValue(extras.solicitudesRetornoAbiertas ?? []),
        update: jest.fn().mockResolvedValue({}),
      },
      auditoria: {
        create: jest.fn().mockResolvedValue({ id: 'aud-1' }),
      },
    };

    const prisma: any = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
      auditoria: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const service = new ContractsService(prisma);
    return { service, tx, prisma, createdCortes, baseContract };
  }

  it('amplía contrato activo, preserva corte facturado, crea nuevos cortes y sincroniza Operaciones y Reservas', async () => {
    const { service, tx, createdCortes } = buildTxMocks(
      {},
      {
        solicitudesRetornoAbiertas: [
          {
            id: 'sret-1',
            contratoId,
            estado: 'PENDIENTE',
            fechaProgramada: new Date('2026-12-14T12:00:00.000Z'),
            comentarios: 'Retorno inicial',
          },
        ],
      },
    );

    const result: any = await service.extendContract(
      contratoId,
      {
        nuevaFechaFin: '2026-12-24',
        periodoDias: 5,
        motivo: 'Obra extendida 10 días más',
      },
      empresaId,
      usuarioId,
    );

    // 1. Actualizó fechaFin y fechaFinPactada en contrato + adenda en condiciones
    expect(tx.contrato.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: contratoId },
        data: expect.objectContaining({
          fechaFin: new Date('2026-12-24T12:00:00.000Z'),
          fechaFinPactada: new Date('2026-12-24T12:00:00.000Z'),
          condiciones: expect.stringContaining('[AMPLIACIÓN'),
        }),
      }),
    );

    // 2. Actualizó días totales del detalle del contrato (10 + 10 = 20 días)
    expect(tx.detalleContrato.update).toHaveBeenCalledWith({
      where: { id: 'det-1' },
      data: { dias: 20 },
    });

    // 3. Creó 2 cortes nuevos (#2 y #3) de 5 días c/u a C$ 5,750.00 (1150/día * 5)
    expect(createdCortes).toHaveLength(2);
    expect(createdCortes[0]).toMatchObject({
      numeroCorte: 2,
      monto: 5750,
      estado: EstadoCorteFacturacion.PENDIENTE,
    });
    expect(createdCortes[1]).toMatchObject({
      numeroCorte: 3,
      monto: 5750,
      estado: EstadoCorteFacturacion.PENDIENTE,
    });

    // 4. Extendió reservas activas para Disponibilidad
    expect(tx.reserva.updateMany).toHaveBeenCalledWith({
      where: {
        contratoId,
        estado: { in: [EstadoReserva.CONFIRMADA, EstadoReserva.PENDIENTE] },
      },
      data: { fechaFin: new Date('2026-12-24T12:00:00.000Z') },
    });

    // 5. Reprogramó SolicitudRetorno abierta en Operaciones
    expect(tx.solicitudRetorno.update).toHaveBeenCalledWith({
      where: { id: 'sret-1' },
      data: expect.objectContaining({
        fechaProgramada: new Date('2026-12-24T12:00:00.000Z'),
        comentarios: expect.stringContaining('Retorno reprogramado'),
      }),
    });

    // 6. Registró auditoría CONTRATO_AMPLIADO
    expect(tx.auditoria.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accion: 'CONTRATO_AMPLIADO',
          entidadTipo: 'CONTRATO',
          entidadId: contratoId,
        }),
      }),
    );

    expect(result.ampliacionResumen).toMatchObject({
      diasAdicionales: 10,
      montoAdicional: 11500,
      reservasActualizadas: 1,
      solicitudesRetornoActualizadas: 1,
    });
  });

  it('amplía contrato con equipo tarifado por HORA manteniendo horasPorDia y sumando horasPactadas', async () => {
    const { service, tx, createdCortes } = buildTxMocks({
      cotizacion: {
        id: 'cot-h',
        total: 9200, // 10 días * 8h/d * 100/h * 1.15 = 9200 (920/día)
        items: [{ precioUnitario: 100, cantidad: 1, horas: 80, tipoCobro: 'POR_HORA' }],
      },
      items: [
        {
          id: 'det-h',
          equipoId: 'eq-h',
          tipoTarifa: 'HORA',
          precioRenta: 100,
          cantidad: 1,
          dias: 80,
          horasPorDia: 8,
          horasPactadas: 80,
          equipo: {
            id: 'eq-h',
            codigo: 'EQ-H',
            modelo: 'Excavadora',
            descripcion: 'Excavadora',
            tipoControl: TipoControlEquipo.SERIALIZADO,
            cantidadTotal: 1,
          },
        },
      ],
    });

    const result: any = await service.extendContract(
      contratoId,
      { nuevaFechaFin: '2026-12-19', periodoDias: 5 },
      empresaId,
      usuarioId,
    );

    // 80h previas + (5 días * 8h/d) = 120h pactadas totales
    expect(tx.detalleContrato.update).toHaveBeenCalledWith({
      where: { id: 'det-h' },
      data: {
        horasPorDia: 8,
        horasPactadas: 120,
        dias: 120,
      },
    });
    expect(createdCortes).toHaveLength(1);
    expect(createdCortes[0].monto).toBe(4600); // 5 días * 920/día
    expect(result.ampliacionResumen.montoAdicional).toBe(4600);
  });

  it('permite ampliar contrato de CONTADO creando 1 corte pendiente único para Caja', async () => {
    const { service, createdCortes } = buildTxMocks({
      condiciones: 'Condición de pago: CONTADO',
      cliente: { id: 'cli-1', nombre: 'Cliente Contado', condicionPago: 'CONTADO' },
    });

    await service.extendContract(
      contratoId,
      { nuevaFechaFin: '2026-12-20' },
      empresaId,
      usuarioId,
    );

    expect(createdCortes).toHaveLength(1);
    expect(createdCortes[0].numeroCorte).toBe(2);
    expect(createdCortes[0].monto).toBe(6900); // 6 días * 1150
  });

  it('rechaza si la nueva fecha no es posterior a la fecha pactada actual', async () => {
    const { service } = buildTxMocks();
    await expect(
      service.extendContract(contratoId, { nuevaFechaFin: '2026-12-14' }, empresaId, usuarioId),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza si el contrato no está ACTIVO', async () => {
    const { service } = buildTxMocks({ estado: EstadoContrato.FINALIZADO });
    await expect(
      service.extendContract(contratoId, { nuevaFechaFin: '2026-12-20' }, empresaId, usuarioId),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza si todos los equipos despachados ya fueron devueltos', async () => {
    const { service } = buildTxMocks({
      devoluciones: [
        {
          id: 'dev-1',
          items: [{ equipoId: 'eq-1', cantidadRetornada: 1, cantidadPerdida: 0 }],
        },
      ],
    });
    await expect(
      service.extendContract(contratoId, { nuevaFechaFin: '2026-12-20' }, empresaId, usuarioId),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza con ConflictException si otro contrato activo tiene reservado el equipo serializado en el período extendido', async () => {
    const { service } = buildTxMocks(
      {},
      {
        overlappingReservas: [
          {
            id: 'res-otro',
            equipoId: 'eq-1',
            contratoId: 'ctr-otro',
            contrato: { id: 'ctr-otro', codigo: 'CTR-2026-0099', items: [{ equipoId: 'eq-1', cantidad: 1 }] },
          },
        ],
      },
    );

    await expect(
      service.extendContract(contratoId, { nuevaFechaFin: '2026-12-20' }, empresaId, usuarioId),
    ).rejects.toThrow(ConflictException);
  });

  it('lanza NotFoundException si el contrato no existe en la empresa', async () => {
    const { service, tx } = buildTxMocks();
    tx.contrato.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.extendContract(contratoId, { nuevaFechaFin: '2026-12-20' }, empresaId, usuarioId),
    ).rejects.toThrow(NotFoundException);
  });

  it('extiende el último corte PENDIENTE sin crear uno separado cuando extenderCortePendiente es true', async () => {
    const { service, tx, createdCortes } = buildTxMocks({
      cortesFacturacion: [
        {
          id: 'corte-pend-1',
          contratoId,
          numeroCorte: 1,
          fechaInicio: new Date('2026-12-04T12:00:00.000Z'),
          fechaFin: new Date('2026-12-14T12:00:00.000Z'),
          monto: 11500,
          estado: EstadoCorteFacturacion.PENDIENTE,
          facturas: [],
        },
      ],
    });
    tx.corteFacturacion.update = jest.fn().mockImplementation(async ({ where, data }) => ({
      id: where.id,
      ...data,
    }));

    const result: any = await service.extendContract(
      contratoId,
      { nuevaFechaFin: '2026-12-16', extenderCortePendiente: true },
      empresaId,
      usuarioId,
    );

    expect(createdCortes).toHaveLength(0);
    expect(tx.corteFacturacion.update).toHaveBeenCalledWith({
      where: { id: 'corte-pend-1' },
      data: {
        fechaFin: new Date('2026-12-16T12:00:00.000Z'),
        monto: 13800, // 12 días * 1150
      },
    });
    expect(result.ampliacionResumen.corteExtendido).toMatchObject({
      id: 'corte-pend-1',
      numeroCorte: 1,
      montoAnterior: 11500,
      montoNuevo: 13800,
    });
  });

  it('consolida 2 cortes PENDIENTE contiguos (incluso si el #1 tuvo factura CANCELADA) en 1 solo corte', async () => {
    const updatedCortes: any[] = [];
    const corte1 = {
      id: 'corte-1',
      contratoId,
      numeroCorte: 1,
      fechaInicio: new Date('2026-12-12T12:00:00.000Z'),
      fechaFin: new Date('2026-12-14T12:00:00.000Z'),
      monto: 3201.6,
      estado: EstadoCorteFacturacion.PENDIENTE,
      facturas: [{ id: 'fac-10052', folio: '10052', estado: 'CANCELADA' }],
    };
    const corte2 = {
      id: 'corte-2',
      contratoId,
      numeroCorte: 2,
      fechaInicio: new Date('2026-12-14T12:00:00.000Z'),
      fechaFin: new Date('2026-12-16T12:00:00.000Z'),
      monto: 3201.6,
      estado: EstadoCorteFacturacion.PENDIENTE,
      facturas: [],
    };
    const tx: any = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      contrato: {
        findFirst: jest.fn().mockResolvedValue({
          id: contratoId,
          codigo: 'CTR-2026-0009',
          cortesFacturacion: [corte1, corte2],
        }),
      },
      corteFacturacion: {
        update: jest.fn().mockImplementation(async ({ where, data }) => {
          updatedCortes.push({ id: where.id, ...data });
          return { id: where.id, numeroCorte: 1, ...data };
        }),
        findMany: jest.fn().mockResolvedValue([
          { ...corte1, fechaFin: corte2.fechaFin, monto: 6403.2 },
        ]),
      },
      auditoria: { create: jest.fn().mockResolvedValue({ id: 'aud-c' }) },
    };
    const prisma: any = {
      $transaction: jest.fn().mockImplementation(async (cb) => cb(tx)),
    };
    const service = new ContractsService(prisma);

    const res = await service.consolidatePendingCortes(
      contratoId,
      undefined,
      empresaId,
      usuarioId,
    );

    expect(res.totalCortesUnificados).toBe(2);
    expect(updatedCortes).toContainEqual(
      expect.objectContaining({
        id: 'corte-1',
        fechaInicio: corte1.fechaInicio,
        fechaFin: corte2.fechaFin,
        monto: 6403.2,
        estado: EstadoCorteFacturacion.PENDIENTE,
      }),
    );
    expect(updatedCortes).toContainEqual(
      expect.objectContaining({
        id: 'corte-2',
        estado: EstadoCorteFacturacion.ANULADO,
      }),
    );
  });
});
