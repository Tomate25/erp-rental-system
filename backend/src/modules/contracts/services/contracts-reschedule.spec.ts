import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  EstadoContrato,
  EstadoCorteFacturacion,
  EstadoFactura,
  EstadoReserva,
  TipoControlEquipo,
} from '@prisma/client';
import { ContractsService } from './contracts.service';

describe('ContractsService.rescheduleContractDates (Ajuste / Reprogramación de Fechas)', () => {
  const empresaId = 'emp-1';
  const usuarioId = 'user-1';
  const contratoId = 'ctr-20';

  function buildMocks(contractOverride: Record<string, any> = {}, extras: Record<string, any> = {}) {
    const createdCortes: any[] = [];
    const baseContract: any = {
      id: contratoId,
      codigo: 'CTR-2026-0020',
      sucursalId: 'suc-1',
      clienteId: 'cli-1',
      estado: EstadoContrato.ACTIVO,
      fechaInicio: new Date('2026-12-30T12:00:00.000Z'),
      fechaFin: new Date('2027-01-04T12:00:00.000Z'),
      fechaFinPactada: new Date('2027-01-04T12:00:00.000Z'),
      condiciones: 'Condición de pago: CREDITO (15 días)',
      cliente: { id: 'cli-1', nombre: 'Obra Norte', condicionPago: 'CREDITO' },
      cotizacion: null,
      items: [
        {
          id: 'det-1',
          equipoId: 'eq-1',
          tipoTarifa: 'DIA',
          precioRenta: 1000,
          cantidad: 1,
          dias: 5,
          horasPorDia: null,
          horasPactadas: null,
          equipo: {
            id: 'eq-1',
            codigo: 'EQ-01',
            modelo: 'Vibrocompactadora',
            descripcion: 'Vibrocompactadora',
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
          fechaInicio: new Date('2026-12-30T12:00:00.000Z'),
          fechaFin: new Date('2027-01-04T12:00:00.000Z'),
          monto: 5000,
          estado: EstadoCorteFacturacion.PENDIENTE,
          facturas: [],
        },
      ],
      despachos: [],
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
          ...(tx.contrato.update.mock.calls[0]?.[0]?.data || {}),
          cortesFacturacion: createdCortes.length ? createdCortes : baseContract.cortesFacturacion,
        })),
      },
      detalleContrato: {
        update: jest.fn().mockResolvedValue({}),
      },
      corteFacturacion: {
        update: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockImplementation(async ({ data }: any) => {
          const row = { id: `corte-new-${createdCortes.length + 1}`, ...data };
          createdCortes.push(row);
          return row;
        }),
        findMany: jest.fn().mockImplementation(async () => createdCortes),
      },
      reserva: {
        findMany: jest.fn().mockResolvedValue(extras.overlappingReservas ?? []),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      solicitudDespacho: {
        findMany: jest.fn().mockResolvedValue(extras.solicitudesDespacho ?? []),
        update: jest.fn().mockResolvedValue({}),
      },
      solicitudRetorno: {
        findMany: jest.fn().mockResolvedValue(extras.solicitudesRetorno ?? []),
        update: jest.fn().mockResolvedValue({}),
      },
      auditoria: {
        create: jest.fn().mockResolvedValue({ id: 'aud-1' }),
      },
    };

    const prisma: any = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
      auditoria: {
        findMany: jest.fn().mockResolvedValue(extras.auditLogs ?? []),
      },
    };

    const service = new ContractsService(prisma);
    return { service, prisma, tx, baseContract, createdCortes };
  }

  it('moves dates backward (30→29) on ACTIVO without billed cuts, shifting pending cuts and logging CONTRATO_FECHAS_REPROGRAMADAS', async () => {
    const { service, tx } = buildMocks({}, {
      solicitudesDespacho: [{ id: 'sd-1', comentarios: '' }],
      solicitudesRetorno: [{ id: 'sr-1', comentarios: '' }],
    });

    await service.rescheduleContractDates(
      contratoId,
      {
        fechaInicio: '2026-12-29',
        fechaFin: '2027-01-03',
        motivo: 'Equipo salió ayer 29 dic',
      },
      empresaId,
      usuarioId,
    );

    expect(tx.contrato.update).toHaveBeenCalledWith({
      where: { id: contratoId },
      data: {
        fechaInicio: new Date('2026-12-29T12:00:00.000Z'),
        fechaFin: new Date('2027-01-03T12:00:00.000Z'),
        fechaFinPactada: new Date('2027-01-03T12:00:00.000Z'),
      },
    });
    // Desplaza el corte sin tocar monto ni regenerarlo
    expect(tx.corteFacturacion.deleteMany).not.toHaveBeenCalled();
    expect(tx.corteFacturacion.update).toHaveBeenCalledWith({
      where: { id: 'corte-1' },
      data: {
        fechaInicio: new Date('2026-12-29T12:00:00.000Z'),
        fechaFin: new Date('2027-01-03T12:00:00.000Z'),
      },
    });
    expect(tx.reserva.updateMany).toHaveBeenCalledWith({
      where: {
        contratoId,
        estado: { in: [EstadoReserva.CONFIRMADA, EstadoReserva.PENDIENTE] },
      },
      data: {
        fechaInicio: new Date('2026-12-29T12:00:00.000Z'),
        fechaFin: new Date('2027-01-03T12:00:00.000Z'),
      },
    });
    expect(tx.solicitudDespacho.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sd-1' },
        data: expect.objectContaining({
          fechaProgramada: new Date('2026-12-29T12:00:00.000Z'),
        }),
      }),
    );
    expect(tx.solicitudRetorno.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sr-1' },
        data: expect.objectContaining({
          fechaProgramada: new Date('2027-01-03T12:00:00.000Z'),
        }),
      }),
    );
    expect(tx.auditoria.create).toHaveBeenCalledTimes(1);
    const audData = tx.auditoria.create.mock.calls[0][0].data;
    expect(audData.accion).toBe('CONTRATO_FECHAS_REPROGRAMADAS');
    expect(JSON.parse(audData.detalles)).toMatchObject({
      diasAnteriores: 5,
      diasNuevos: 5,
      desplazamientoDias: -1,
      conCortesFacturados: false,
      motivo: 'Equipo salió ayer 29 dic',
    });
  });

  it('allows shifting dates (+3 days) on CONTADO billed contract keeping exact same duration without altering amounts', async () => {
    const { service, tx } = buildMocks({
      condiciones: 'Condición de pago: CONTADO',
      cliente: { id: 'cli-1', nombre: 'Obra Norte', condicionPago: 'CONTADO' },
      cortesFacturacion: [
        {
          id: 'corte-1',
          contratoId,
          numeroCorte: 1,
          fechaInicio: new Date('2026-12-30T12:00:00.000Z'),
          fechaFin: new Date('2027-01-04T12:00:00.000Z'),
          monto: 5750,
          estado: EstadoCorteFacturacion.FACTURADO,
          facturas: [{ id: 'fac-1', estado: EstadoFactura.PENDIENTE }],
        },
      ],
    });

    await service.rescheduleContractDates(
      contratoId,
      { fechaInicio: '2027-01-02', fechaFin: '2027-01-07', motivo: 'Cliente llegó 3 días tarde' },
      empresaId,
      usuarioId,
    );

    expect(tx.corteFacturacion.deleteMany).not.toHaveBeenCalled();
    expect(tx.detalleContrato.update).not.toHaveBeenCalled();
    expect(tx.corteFacturacion.update).toHaveBeenCalledWith({
      where: { id: 'corte-1' },
      data: {
        fechaInicio: new Date('2027-01-02T12:00:00.000Z'),
        fechaFin: new Date('2027-01-07T12:00:00.000Z'),
      },
    });
    expect(tx.auditoria.create).toHaveBeenCalledTimes(1);
    const audData = tx.auditoria.create.mock.calls[0][0].data;
    expect(audData.accion).toBe('CONTRATO_FECHAS_REPROGRAMADAS');
    expect(JSON.parse(audData.detalles)).toMatchObject({
      desplazamientoDias: 3,
      conCortesFacturados: true,
    });
  });

  it('blocks extending or shortening duration when contract already has billed cuts', async () => {
    const billed = {
      cortesFacturacion: [
        {
          id: 'corte-1',
          contratoId,
          numeroCorte: 1,
          fechaInicio: new Date('2026-12-30T12:00:00.000Z'),
          fechaFin: new Date('2027-01-04T12:00:00.000Z'),
          monto: 5750,
          estado: EstadoCorteFacturacion.FACTURADO,
          facturas: [{ id: 'fac-1', estado: EstadoFactura.PAGADA }],
        },
      ],
    };

    const { service: s1 } = buildMocks(billed);
    await expect(
      s1.rescheduleContractDates(
        contratoId,
        { fechaInicio: '2026-12-30', fechaFin: '2027-01-08' },
        empresaId,
        usuarioId,
      ),
    ).rejects.toThrow(/Ampliar plazo/);

    const { service: s2 } = buildMocks(billed);
    await expect(
      s2.rescheduleContractDates(
        contratoId,
        { fechaInicio: '2026-12-30', fechaFin: '2027-01-02' },
        empresaId,
        usuarioId,
      ),
    ).rejects.toThrow(/retorno anticipado/);
  });

  it('regenerates pending cuts and updates detail days when duration changes without billed cuts', async () => {
    const { service, tx, createdCortes } = buildMocks();

    await service.rescheduleContractDates(
      contratoId,
      { fechaInicio: '2026-12-29', fechaFin: '2027-01-05' },
      empresaId,
      usuarioId,
    );

    expect(tx.detalleContrato.update).toHaveBeenCalledWith({
      where: { id: 'det-1' },
      data: { dias: 7 },
    });
    expect(tx.corteFacturacion.deleteMany).toHaveBeenCalledWith({
      where: { contratoId, estado: EstadoCorteFacturacion.PENDIENTE },
    });
    expect(createdCortes).toHaveLength(2); // 5d + 2d based on previous cut length
    const total = createdCortes.reduce((s, c) => s + Number(c.monto), 0);
    expect(total).toBe(7000);
  });

  it('rejects reservation conflicts for serialized equipment', async () => {
    const { service } = buildMocks({}, {
      overlappingReservas: [
        {
          equipoId: 'eq-1',
          contrato: { id: 'other-ctr', codigo: 'CTR-2026-0099', items: [{ equipoId: 'eq-1', cantidad: 1 }] },
        },
      ],
    });

    await expect(
      service.rescheduleContractDates(
        contratoId,
        { fechaInicio: '2026-12-29', fechaFin: '2027-01-03' },
        empresaId,
        usuarioId,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects invalid states, liquidation, identical dates, and end <= start', async () => {
    const { service: sFin } = buildMocks({ estado: EstadoContrato.FINALIZADO });
    await expect(
      sFin.rescheduleContractDates(
        contratoId,
        { fechaInicio: '2026-12-29', fechaFin: '2027-01-03' },
        empresaId,
        usuarioId,
      ),
    ).rejects.toThrow(BadRequestException);

    const { service: sLiq } = buildMocks({ liquidacionRetorno: { id: 'liq-1' } });
    await expect(
      sLiq.rescheduleContractDates(
        contratoId,
        { fechaInicio: '2026-12-29', fechaFin: '2027-01-03' },
        empresaId,
        usuarioId,
      ),
    ).rejects.toThrow(/liquidación/);

    const { service: sSame } = buildMocks();
    await expect(
      sSame.rescheduleContractDates(
        contratoId,
        { fechaInicio: '2026-12-30', fechaFin: '2027-01-04' },
        empresaId,
        usuarioId,
      ),
    ).rejects.toThrow(/iguales/);

    const { service: sBad } = buildMocks();
    await expect(
      sBad.rescheduleContractDates(
        contratoId,
        { fechaInicio: '2026-12-30', fechaFin: '2026-12-30' },
        empresaId,
        usuarioId,
      ),
    ).rejects.toThrow(/al menos 1 día/);
  });

  it('allows rescheduling SIN_ABRIR contracts without creating cuts', async () => {
    const { service, tx } = buildMocks({
      estado: EstadoContrato.SIN_ABRIR,
      cortesFacturacion: [],
    });

    await service.rescheduleContractDates(
      contratoId,
      { fechaInicio: '2026-12-28', fechaFin: '2027-01-02' },
      empresaId,
      usuarioId,
    );

    expect(tx.corteFacturacion.create).not.toHaveBeenCalled();
    expect(tx.reserva.updateMany).toHaveBeenCalled();
    expect(tx.contrato.update).toHaveBeenCalledWith({
      where: { id: contratoId },
      data: {
        fechaInicio: new Date('2026-12-28T12:00:00.000Z'),
        fechaFin: new Date('2027-01-02T12:00:00.000Z'),
        fechaFinPactada: new Date('2027-01-02T12:00:00.000Z'),
      },
    });
  });

  it('parses serialized JSON detalles string when attaching reprogramaciones history', async () => {
    const { service } = buildMocks({}, {
      auditLogs: [
        {
          id: 'aud-rep-1',
          entidadId: contratoId,
          accion: 'CONTRATO_FECHAS_REPROGRAMADAS',
          createdAt: new Date('2026-12-30T15:00:00.000Z'),
          detalles: JSON.stringify({
            fechaInicioAnterior: '2026-12-30T12:00:00.000Z',
            fechaFinAnterior: '2027-01-04T12:00:00.000Z',
            fechaInicioNueva: '2026-12-29T12:00:00.000Z',
            fechaFinNueva: '2027-01-03T12:00:00.000Z',
            diasAnteriores: 5,
            diasNuevos: 5,
            desplazamientoDias: -1,
            conCortesFacturados: false,
            motivo: 'Equipo salió ayer',
          }),
        },
      ],
    });

    const res: any = await service.rescheduleContractDates(
      contratoId,
      { fechaInicio: '2026-12-29', fechaFin: '2027-01-03' },
      empresaId,
      usuarioId,
    );

    expect(res.reprogramaciones).toHaveLength(1);
    expect(res.reprogramaciones[0]).toMatchObject({
      id: 'aud-rep-1',
      diasAnteriores: 5,
      diasNuevos: 5,
      desplazamientoDias: -1,
      motivo: 'Equipo salió ayer',
    });
  });
});
