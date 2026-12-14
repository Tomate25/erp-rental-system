import { describe, it, expect } from 'vitest';
import { getContractOpsSummary } from './contractFinalize';

describe('getContractOpsSummary (bloqueos de cierre de contrato)', () => {
  it('detecta retorno anticipado pendiente de aprobación y corte pendiente (caso CTR-2026-0004)', () => {
    const ops = getContractOpsSummary({
      estado: 'ACTIVO',
      despachos: [{ items: [{ cantidad: 1 }] }],
      devoluciones: [{ items: [{ cantidadRetornada: 1, cantidadPerdida: 0 }] }],
      cortesFacturacion: [{ estado: 'PENDIENTE', monto: 727.95 }],
      liquidacionRetorno: {
        estado: 'PENDIENTE_APROBACION',
        creditoCliente: 0,
        destinoCredito: null,
      },
    });

    expect(ops.todosDevueltos).toBe(true);
    expect(ops.listoParaCerrar).toBe(false);
    expect(ops.liquidacionPendienteAprobacion).toBe(true);
    expect(ops.blockers.map((b) => b.code)).toEqual([
      'RETORNO_ANTICIPADO_PENDIENTE',
      'CORTES_PENDIENTES',
    ]);
    expect(ops.blockers[0].detail).toContain('retorno anticipado pendiente de aprobación');
    expect(ops.blockers[1].detail).toContain('se ajustan o anulan automáticamente');
  });

  it('detecta excedente de retorno anticipado aprobado sin destino definido', () => {
    const ops = getContractOpsSummary({
      estado: 'ACTIVO',
      despachos: [{ items: [{ cantidad: 1 }] }],
      devoluciones: [{ items: [{ cantidadRetornada: 1, cantidadPerdida: 0 }] }],
      cortesFacturacion: [{ estado: 'FACTURADO' }],
      liquidacionRetorno: {
        estado: 'APROBADA',
        creditoCliente: 1500,
        destinoCredito: null,
      },
    });

    expect(ops.listoParaCerrar).toBe(false);
    expect(ops.liquidacionPendienteDestino).toBe(true);
    expect(ops.blockers.map((b) => b.code)).toEqual(['EXCEDENTE_SIN_DESTINO']);
    expect(ops.blockers[0].detail).toContain('Saldo a Favor');
  });

  it('detecta equipos aún en obra', () => {
    const ops = getContractOpsSummary({
      estado: 'ACTIVO',
      despachos: [{ items: [{ cantidad: 3 }] }],
      devoluciones: [{ items: [{ cantidadRetornada: 1, cantidadPerdida: 0 }] }],
      cortesFacturacion: [],
      liquidacionRetorno: null,
    });

    expect(ops.enObra).toBe(2);
    expect(ops.listoParaCerrar).toBe(false);
    expect(ops.blockers.map((b) => b.code)).toEqual(['EQUIPOS_EN_OBRA']);
  });

  it('permite cerrar cuando todo regresó, la liquidación está aprobada sin excedente y no hay cortes pendientes', () => {
    const ops = getContractOpsSummary({
      estado: 'ACTIVO',
      despachos: [{ items: [{ cantidad: 1 }] }],
      devoluciones: [{ items: [{ cantidadRetornada: 1, cantidadPerdida: 0 }] }],
      cortesFacturacion: [{ estado: 'ANULADO' }],
      liquidacionRetorno: {
        estado: 'APROBADA',
        creditoCliente: 0,
        destinoCredito: null,
      },
    });

    expect(ops.listoParaCerrar).toBe(true);
    expect(ops.blockers).toEqual([]);
  });
});
