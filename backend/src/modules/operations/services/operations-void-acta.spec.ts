import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  EstadoContrato,
  EstadoEquipo,
  EstadoFactura,
  EstadoLiquidacionRetorno,
  EstadoMantenimiento,
  EstadoReserva,
  EstadoSolicitudOperativa,
  EstadoUsoDocumento,
  TipoControlEquipo,
} from '@prisma/client';
import { OperationsService } from './operations.service';

describe('OperationsService voidRetorno & voidDespacho', () => {
  const empresaId = 'emp-1';
  const usuarioId = 'usr-admin';

  function buildMocks(overrides: {
    retorno?: any;
    despacho?: any;
    equipos?: Record<string, any>;
    facturas?: any[];
    despItems?: any[];
    retItems?: any[];
    lecturas?: any[];
  } = {}) {
    const equiposMap: Record<string, any> = {
      'eq-70': {
        id: 'eq-70',
        codigo: '02-70',
        modelo: 'BARUL NARANJA',
        descripcion: 'BARUL CONVENCIONAL NARANJA',
        tipoControl: TipoControlEquipo.POR_CANTIDAD,
        estado: EstadoEquipo.DISPONIBLE,
        cantidadTotal: 359,
        cantidadDisponible: 304,
        horometro: 0,
      },
      'eq-81': {
        id: 'eq-81',
        codigo: '02-81',
        modelo: 'BARUL GALVANIZADO',
        descripcion: 'BARUL GALVANIZADO CONVENCIONAL',
        tipoControl: TipoControlEquipo.POR_CANTIDAD,
        estado: EstadoEquipo.DISPONIBLE,
        cantidadTotal: 197,
        cantidadDisponible: 178,
        horometro: 0,
      },
      ...(overrides.equipos || {}),
    };

    const tx: any = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      devolucion: {
        findFirst: jest.fn().mockResolvedValue(overrides.retorno ?? null),
        delete: jest.fn().mockResolvedValue({}),
      },
      despacho: {
        findFirst: jest.fn().mockResolvedValue(overrides.despacho ?? null),
        delete: jest.fn().mockResolvedValue({}),
      },
      factura: {
        findMany: jest.fn().mockResolvedValue(overrides.facturas ?? []),
      },
      equipo: {
        findFirst: jest.fn().mockImplementation(async ({ where }: any) => equiposMap[where.id] ?? null),
        update: jest.fn().mockResolvedValue({}),
      },
      lecturaHorometro: {
        findMany: jest.fn().mockResolvedValue(overrides.lecturas ?? []),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      mantenimiento: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      liquidacionRetorno: {
        delete: jest.fn().mockResolvedValue({}),
      },
      solicitudRetorno: {
        update: jest.fn().mockResolvedValue({}),
      },
      solicitudDespacho: {
        update: jest.fn().mockResolvedValue({}),
      },
      serieDocumentoUso: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      detalleDespacho: {
        findMany: jest.fn().mockResolvedValue(overrides.despItems ?? []),
      },
      detalleDevolucion: {
        findMany: jest.fn().mockResolvedValue(overrides.retItems ?? []),
      },
      contrato: {
        update: jest.fn().mockResolvedValue({}),
      },
      auditoria: {
        create: jest.fn().mockResolvedValue({ id: 'aud-1' }),
      },
    };

    const prisma: any = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    };

    const service = new OperationsService(prisma);
    return { service, tx };
  }

  describe('voidRetorno', () => {
    it('reverts POR_CANTIDAD return (ACTA-REC-0031 mirror: 02-70 x13 and 02-81 x46), voids folio, and logs audit', async () => {
      const retorno = {
        id: 'ret-31',
        codigo: 'ACTA-REC-0031',
        contratoId: 'ctr-34',
        recibidoPor: 'Luis Rodríguez',
        fechaDevolucion: new Date('2026-12-29T21:07:01Z'),
        solicitudRetornoId: 'sr-1',
        solicitudRetorno: { id: 'sr-1', estado: EstadoSolicitudOperativa.COMPLETADA },
        actaRetornoData: null,
        liquidacionCierre: null,
        contrato: { id: 'ctr-34', codigo: 'CTR-2026-0034', estado: EstadoContrato.ACTIVO, fechaCierreReal: new Date() },
        items: [
          { id: 'dd-1', equipoId: 'eq-70', cantidadRetornada: 13, cantidadDañada: 0, cantidadPerdida: 0, reparaciones: [] },
          { id: 'dd-2', equipoId: 'eq-81', cantidadRetornada: 46, cantidadDañada: 0, cantidadPerdida: 0, reparaciones: [] },
        ],
      };

      const { service, tx } = buildMocks({
        retorno,
        despItems: [{ cantidad: 68 }, { cantidad: 46 }],
        retItems: [],
      });

      const res = await service.voidRetorno(
        'ret-31',
        { motivo: 'Error en cantidades retornadas de barules' },
        empresaId,
        usuarioId,
      );

      expect(res.codigo).toBe('ACTA-REC-0031');
      expect(tx.equipo.update).toHaveBeenCalledWith({
        where: { id: 'eq-70' },
        data: { estado: EstadoEquipo.DISPONIBLE, cantidadDisponible: 291 },
      });
      expect(tx.equipo.update).toHaveBeenCalledWith({
        where: { id: 'eq-81' },
        data: { estado: EstadoEquipo.DISPONIBLE, cantidadDisponible: 132 },
      });
      expect(tx.solicitudRetorno.update).toHaveBeenCalledWith({
        where: { id: 'sr-1' },
        data: { estado: EstadoSolicitudOperativa.PENDIENTE },
      });
      expect(tx.devolucion.delete).toHaveBeenCalledWith({ where: { id: 'ret-31' } });
      expect(tx.serieDocumentoUso.updateMany).toHaveBeenCalledWith({
        where: { serie: { empresaId }, codigoFormateado: 'ACTA-REC-0031' },
        data: { estado: EstadoUsoDocumento.ANULADO },
      });
      expect(tx.contrato.update).toHaveBeenCalledWith({
        where: { id: 'ctr-34' },
        data: { fechaCierreReal: null, tipoCierre: null },
      });
      expect(tx.auditoria.create).toHaveBeenCalledTimes(1);
      const aud = tx.auditoria.create.mock.calls[0][0].data;
      expect(aud.accion).toBe('RETORNO_ANULADO');
      expect(JSON.parse(aud.detalles)).toMatchObject({
        codigo: 'ACTA-REC-0031',
        motivo: 'Error en cantidades retornadas de barules',
      });
    });

    it('reverts SERIALIZADO return back to DESPACHADO and restores horometer reading', async () => {
      const retorno = {
        id: 'ret-ser',
        codigo: 'ACTA-REC-0040',
        contratoId: 'ctr-1',
        actaRetornoData: null,
        liquidacionCierre: null,
        contrato: { id: 'ctr-1', codigo: 'CTR-2026-0040', estado: EstadoContrato.ACTIVO, fechaCierreReal: null },
        items: [{ id: 'dd-1', equipoId: 'eq-ser', cantidadRetornada: 1, cantidadDañada: 0, cantidadPerdida: 0, reparaciones: [] }],
      };

      const { service, tx } = buildMocks({
        retorno,
        equipos: {
          'eq-ser': {
            id: 'eq-ser',
            codigo: '03-12',
            modelo: 'Torre CIPSA',
            descripcion: 'Torre CIPSA',
            tipoControl: TipoControlEquipo.SERIALIZADO,
            estado: EstadoEquipo.DISPONIBLE,
            cantidadTotal: 1,
            cantidadDisponible: 1,
            horometro: 150,
          },
        },
        lecturas: [{ id: 'lect-1', horometroAnterior: 120, horometroNuevo: 150 }],
      });

      await service.voidRetorno('ret-ser', { motivo: 'Se equivocaron de equipo' }, empresaId, usuarioId);

      expect(tx.equipo.update).toHaveBeenCalledWith({
        where: { id: 'eq-ser' },
        data: { estado: EstadoEquipo.DESPACHADO, cantidadDisponible: 0, horometro: 120 },
      });
      expect(tx.lecturaHorometro.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['lect-1'] } } });
    });

    it('deletes pending settlement, rejects approved settlement, active invoice, completed OT, insufficient stock, swap, and finalized contract', async () => {
      // Pending settlement -> allowed & deleted
      const { service: sPend, tx: txPend } = buildMocks({
        retorno: {
          id: 'ret-p',
          codigo: 'ACTA-REC-P',
          contratoId: 'ctr-1',
          actaRetornoData: null,
          liquidacionCierre: { id: 'liq-p', estado: EstadoLiquidacionRetorno.PENDIENTE_APROBACION, destinoCredito: null },
          contrato: { id: 'ctr-1', codigo: 'CTR-1', estado: EstadoContrato.ACTIVO },
          items: [{ id: 'dd-1', equipoId: 'eq-70', cantidadRetornada: 5, cantidadDañada: 0, cantidadPerdida: 0, reparaciones: [] }],
        },
      });
      await sPend.voidRetorno('ret-p', { motivo: 'Retorno anticipado equivocado' }, empresaId, usuarioId);
      expect(txPend.liquidacionRetorno.delete).toHaveBeenCalledWith({ where: { id: 'liq-p' } });

      // Approved settlement -> blocked
      const { service: sApp } = buildMocks({
        retorno: {
          id: 'ret-a',
          contratoId: 'ctr-1',
          liquidacionCierre: { id: 'liq-a', estado: EstadoLiquidacionRetorno.APROBADA, destinoCredito: 'SALDO_FAVOR' },
          contrato: { id: 'ctr-1', estado: EstadoContrato.ACTIVO },
          items: [],
        },
      });
      await expect(sApp.voidRetorno('ret-a', { motivo: 'Intento anular' }, empresaId)).rejects.toThrow(/aprobada/);

      // Active invoice -> blocked
      const { service: sInv } = buildMocks({
        retorno: {
          id: 'ret-i',
          contratoId: 'ctr-1',
          contrato: { id: 'ctr-1', estado: EstadoContrato.ACTIVO },
          items: [],
        },
        facturas: [{ id: 'fac-1', folio: 'F-001', estado: EstadoFactura.PENDIENTE }],
      });
      await expect(sInv.voidRetorno('ret-i', { motivo: 'Intento anular' }, empresaId)).rejects.toThrow(/factura/);

      // Completed OT -> blocked
      const { service: sOt } = buildMocks({
        retorno: {
          id: 'ret-ot',
          contratoId: 'ctr-1',
          contrato: { id: 'ctr-1', estado: EstadoContrato.ACTIVO },
          items: [{
            id: 'dd-1',
            equipoId: 'eq-70',
            reparaciones: [{ id: 'ot-1', codigo: 'OT-001', estado: EstadoMantenimiento.COMPLETADO, costo: 0, consumosInsumo: [] }],
          }],
        },
      });
      await expect(sOt.voidRetorno('ret-ot', { motivo: 'Intento anular' }, empresaId)).rejects.toThrow(/taller/);

      // Insufficient available stock -> blocked
      const { service: sStock } = buildMocks({
        retorno: {
          id: 'ret-st',
          contratoId: 'ctr-1',
          contrato: { id: 'ctr-1', estado: EstadoContrato.ACTIVO },
          items: [{ id: 'dd-1', equipoId: 'eq-70', cantidadRetornada: 50, cantidadDañada: 0, reparaciones: [] }],
        },
        equipos: {
          'eq-70': {
            id: 'eq-70',
            codigo: '02-70',
            descripcion: 'BARUL',
            tipoControl: TipoControlEquipo.POR_CANTIDAD,
            estado: EstadoEquipo.DISPONIBLE,
            cantidadTotal: 100,
            cantidadDisponible: 10,
            horometro: 0,
          },
        },
      });
      await expect(sStock.voidRetorno('ret-st', { motivo: 'Intento anular' }, empresaId)).rejects.toThrow(/stock retornado/);

      // Swap return -> blocked
      const { service: sSwap } = buildMocks({
        retorno: {
          id: 'ret-sw',
          contratoId: 'ctr-1',
          actaRetornoData: { tipoRetorno: 'SUSTITUCION' },
          contrato: { id: 'ctr-1', estado: EstadoContrato.ACTIVO },
          items: [],
        },
      });
      await expect(sSwap.voidRetorno('ret-sw', { motivo: 'Intento anular' }, empresaId)).rejects.toThrow(/sustitución/);

      // Finalized contract -> blocked
      const { service: sFin } = buildMocks({
        retorno: {
          id: 'ret-fin',
          contratoId: 'ctr-1',
          contrato: { id: 'ctr-1', estado: EstadoContrato.FINALIZADO },
          items: [],
        },
      });
      await expect(sFin.voidRetorno('ret-fin', { motivo: 'Intento anular' }, empresaId)).rejects.toThrow(BadRequestException);

      // Missing retorno -> NotFoundException
      const { service: sMiss } = buildMocks();
      await expect(sMiss.voidRetorno('no-id', { motivo: 'Intento anular' }, empresaId)).rejects.toThrow(NotFoundException);
    });
  });

  describe('voidDespacho', () => {
    it('reverts SERIALIZADO dispatch to DISPONIBLE, restores solicitudDespacho, voids folio, and logs DESPACHO_ANULADO', async () => {
      const despacho = {
        id: 'dsp-1',
        codigo: 'ACTA-ENT-0099',
        contratoId: 'ctr-1',
        operadorNombre: 'Luis',
        fechaDespacho: new Date('2026-12-29T15:00:00Z'),
        solicitudDespachoId: 'sd-1',
        solicitudDespacho: { id: 'sd-1', estado: EstadoSolicitudOperativa.COMPLETADA },
        actaEntregaData: null,
        contrato: { id: 'ctr-1', codigo: 'CTR-2026-0099', estado: EstadoContrato.ACTIVO, reservas: [] },
        items: [{ id: 'di-1', equipoId: 'eq-ser', cantidad: 1 }],
      };

      const { service, tx } = buildMocks({
        despacho,
        despItems: [{ equipoId: 'eq-ser', cantidad: 1 }],
        retItems: [],
        equipos: {
          'eq-ser': {
            id: 'eq-ser',
            codigo: '03-99',
            descripcion: 'Generador',
            tipoControl: TipoControlEquipo.SERIALIZADO,
            estado: EstadoEquipo.DESPACHADO,
            cantidadTotal: 1,
            cantidadDisponible: 0,
            horometro: 20,
          },
        },
      });

      await service.voidDespacho('dsp-1', { motivo: 'Se eligió otro generador' }, empresaId, usuarioId);

      expect(tx.equipo.update).toHaveBeenCalledWith({
        where: { id: 'eq-ser' },
        data: { estado: EstadoEquipo.DISPONIBLE, cantidadDisponible: 1 },
      });
      expect(tx.solicitudDespacho.update).toHaveBeenCalledWith({
        where: { id: 'sd-1' },
        data: { estado: EstadoSolicitudOperativa.PENDIENTE },
      });
      expect(tx.despacho.delete).toHaveBeenCalledWith({ where: { id: 'dsp-1' } });
      expect(tx.serieDocumentoUso.updateMany).toHaveBeenCalledWith({
        where: { serie: { empresaId }, codigoFormateado: 'ACTA-ENT-0099' },
        data: { estado: EstadoUsoDocumento.ANULADO },
      });
      expect(JSON.parse(tx.auditoria.create.mock.calls[0][0].data.detalles)).toMatchObject({
        codigo: 'ACTA-ENT-0099',
        motivo: 'Se eligió otro generador',
      });
    });

    it('does NOT inflate cantidadDisponible for POR_CANTIDAD with active reservation, and restores stock without reservation', async () => {
      // Con reserva activa -> NO suma
      const { service: sRes, tx: txRes } = buildMocks({
        despacho: {
          id: 'dsp-r',
          codigo: 'ACTA-ENT-R',
          contratoId: 'ctr-1',
          actaEntregaData: null,
          contrato: {
            id: 'ctr-1',
            codigo: 'CTR-1',
            estado: EstadoContrato.ACTIVO,
            reservas: [{ equipoId: 'eq-70', estado: EstadoReserva.CONFIRMADA }],
          },
          items: [{ id: 'di-1', equipoId: 'eq-70', cantidad: 10 }],
        },
        despItems: [{ equipoId: 'eq-70', cantidad: 10 }],
        retItems: [],
      });
      await sRes.voidDespacho('dsp-r', { motivo: 'Corrección de despacho' }, empresaId, usuarioId);
      expect(txRes.equipo.update).toHaveBeenCalledWith({
        where: { id: 'eq-70' },
        data: { estado: EstadoEquipo.DISPONIBLE, cantidadDisponible: 304 },
      });

      // Sin reserva activa -> SÍ suma de vuelta (topado a cantidadTotal)
      const { service: sNoRes, tx: txNoRes } = buildMocks({
        despacho: {
          id: 'dsp-nr',
          codigo: 'ACTA-ENT-NR',
          contratoId: 'ctr-1',
          actaEntregaData: null,
          contrato: {
            id: 'ctr-1',
            codigo: 'CTR-1',
            estado: EstadoContrato.ACTIVO,
            reservas: [],
          },
          items: [{ id: 'di-1', equipoId: 'eq-70', cantidad: 10 }],
        },
        despItems: [{ equipoId: 'eq-70', cantidad: 10 }],
        retItems: [],
      });
      await sNoRes.voidDespacho('dsp-nr', { motivo: 'Corrección de despacho' }, empresaId, usuarioId);
      expect(txNoRes.equipo.update).toHaveBeenCalledWith({
        where: { id: 'eq-70' },
        data: { estado: EstadoEquipo.DISPONIBLE, cantidadDisponible: 314 },
      });
    });

    it('blocks voiding dispatch when returns exist, when it is a substitution, or when contract is finalized', async () => {
      const { service: sRet } = buildMocks({
        despacho: {
          id: 'dsp-ret',
          contratoId: 'ctr-1',
          actaEntregaData: null,
          contrato: { id: 'ctr-1', estado: EstadoContrato.ACTIVO, reservas: [] },
          items: [{ equipoId: 'eq-70', cantidad: 10 }],
        },
        despItems: [{ equipoId: 'eq-70', cantidad: 10 }],
        retItems: [{ equipoId: 'eq-70', cantidadRetornada: 5, cantidadPerdida: 0 }],
      });
      await expect(sRet.voidDespacho('dsp-ret', { motivo: 'Intento anular' }, empresaId)).rejects.toThrow(/retornos registrados/);

      const { service: sSwap } = buildMocks({
        despacho: {
          id: 'dsp-sw',
          contratoId: 'ctr-1',
          actaEntregaData: { tipoActa: 'SUSTITUCION' },
          contrato: { id: 'ctr-1', estado: EstadoContrato.ACTIVO, reservas: [] },
          items: [],
        },
      });
      await expect(sSwap.voidDespacho('dsp-sw', { motivo: 'Intento anular' }, empresaId)).rejects.toThrow(/sustitución/);

      const { service: sFin } = buildMocks({
        despacho: {
          id: 'dsp-f',
          contratoId: 'ctr-1',
          actaEntregaData: null,
          contrato: { id: 'ctr-1', estado: EstadoContrato.FINALIZADO, reservas: [] },
          items: [],
        },
      });
      await expect(sFin.voidDespacho('dsp-f', { motivo: 'Intento anular' }, empresaId)).rejects.toThrow(BadRequestException);
    });
  });
});
