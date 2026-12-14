import { describe, expect, it } from 'vitest';
import {
  addDaysToIsoDate,
  getContractEffectiveEndDate,
  projectContractExtension,
  totalExtendedDays,
} from './contractExtension';

const sampleContract: any = {
  fechaInicio: '2026-12-04T12:00:00.000Z',
  fechaFin: '2026-12-14T12:00:00.000Z',
  fechaFinPactada: '2026-12-14T12:00:00.000Z',
  cotizacion: {
    total: 11500,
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
    },
  ],
};

const sampleCortes: any[] = [
  {
    numeroCorte: 1,
    fechaFin: '2026-12-14T12:00:00.000Z',
    estado: 'FACTURADO',
  },
];

describe('contractExtension utils', () => {
  it('proyecta cortes periódicos adicionales numerados sobre el último corte existente', () => {
    const preview = projectContractExtension(sampleContract, sampleCortes, '2026-12-24', 5);
    expect(preview).not.toBeNull();
    expect(preview?.diasAdicionales).toBe(10);
    expect(preview?.montoAdicional).toBe(11500);
    expect(preview?.cortes).toHaveLength(2);
    expect(preview?.cortes[0]).toMatchObject({ numero: 2, dias: 5, monto: 5750 });
    expect(preview?.cortes[1]).toMatchObject({ numero: 3, dias: 5, monto: 5750 });
  });

  it('proyecta un corte único cuando no se especifica frecuencia periódica', () => {
    const preview = projectContractExtension(sampleContract, sampleCortes, '2026-12-20');
    expect(preview).not.toBeNull();
    expect(preview?.diasAdicionales).toBe(6);
    expect(preview?.cortes).toHaveLength(1);
    expect(preview?.cortes[0]).toMatchObject({ numero: 2, dias: 6, monto: 6900 });
  });

  it('devuelve null si la nueva fecha no supera el vencimiento actual', () => {
    expect(projectContractExtension(sampleContract, sampleCortes, '2026-12-14')).toBeNull();
    expect(projectContractExtension(sampleContract, sampleCortes, '2026-12-10')).toBeNull();
  });

  it('calcula addDaysToIsoDate, fecha fin efectiva y suma de días ampliados', () => {
    expect(addDaysToIsoDate('2026-12-14', 7)).toBe('2026-12-21');
    expect(
      getContractEffectiveEndDate({
        fechaFin: '2026-12-14T12:00:00.000Z',
        fechaFinPactada: '2026-12-20T12:00:00.000Z',
      }).toISOString(),
    ).toBe('2026-12-20T12:00:00.000Z');
    expect(
      totalExtendedDays({
        ampliaciones: [
          { id: '1', fechaRegistro: '', fechaFinAnterior: null, fechaFinNueva: null, diasAdicionales: 7, montoAdicional: 1000 },
          { id: '2', fechaRegistro: '', fechaFinAnterior: null, fechaFinNueva: null, diasAdicionales: 5, montoAdicional: 500 },
        ],
      }),
    ).toBe(12);
  });
});
