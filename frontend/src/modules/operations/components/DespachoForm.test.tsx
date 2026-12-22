import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DespachoForm } from './DespachoForm';

describe('DespachoForm', () => {
  const baseContract: any = {
    id: 'ctr-despacho-fuel',
    codigo: 'CTR-2026-0099',
    fechaInicio: '2026-12-22T08:00:00.000Z',
    fechaFin: '2026-12-30T18:00:00.000Z',
    fechaFinPactada: '2026-12-30T18:00:00.000Z',
    estado: 'ACTIVO',
    cliente: {
      id: 'cli-1',
      nombre: 'Obras Civiles BM S.A.',
      rfc: 'J0310000123456',
    },
    despachos: [],
    items: [
      {
        id: 'item-barras',
        equipoId: 'eq-barras',
        tipoControl: 'SERIALIZADO',
        cantidad: 1,
        equipo: {
          id: 'eq-barras',
          codigo: '08-02',
          modelo: 'MR406',
          descripcion: 'RETROEXCAVADORA BACKHOE',
          numeroSerie: 'MR406-01',
          tieneHorometro: true,
          horometro: 250,
          tipoControl: 'SERIALIZADO',
          tipoMedicionCombustible: 'BARRAS',
        },
      },
      {
        id: 'item-mezcladora',
        equipoId: 'eq-mezcladora',
        tipoControl: 'SERIALIZADO',
        cantidad: 1,
        equipo: {
          id: 'eq-mezcladora',
          codigo: '02-20',
          modelo: 'M20SMMP13A',
          descripcion: 'MEZCLADORA 2 SACOS CIPSA',
          numeroSerie: 'MEZ-01',
          tieneHorometro: false,
          tipoControl: 'SERIALIZADO',
          tipoMedicionCombustible: 'PULGADAS',
        },
      },
      {
        id: 'item-fallback',
        equipoId: 'eq-fallback',
        tipoControl: 'SERIALIZADO',
        cantidad: 1,
        equipo: {
          id: 'eq-fallback',
          codigo: '03-20',
          modelo: 'FP8200K',
          descripcion: 'GENERADOR 200K FORCE',
          numeroSerie: 'GEN-01',
          tieneHorometro: true,
          tipoControl: 'SERIALIZADO',
          tipoMedicionCombustible: null,
        },
      },
      {
        id: 'item-andamio',
        equipoId: 'eq-andamio',
        tipoControl: 'POR_CANTIDAD',
        cantidad: 10,
        equipo: {
          id: 'eq-andamio',
          codigo: '06-01',
          modelo: 'ESTANDAR',
          descripcion: 'MARCO DE ANDAMIO',
          numeroSerie: '',
          tieneHorometro: false,
          tipoControl: 'POR_CANTIDAD',
          tipoMedicionCombustible: null,
        },
      },
    ],
  };

  it('muestra selector de combustible en salida para BARRAS, PULGADAS (sin horómetro) y fallback PORCENTAJE', () => {
    const html = renderToStaticMarkup(
      <DespachoForm contract={baseContract} onBack={vi.fn()} onSuccess={vi.fn()} />,
    );

    expect(html).toContain('Panel: Barras');
    expect(html).toContain('10 BARRAS (LLENO)');
    expect(html).toContain('Regla: Pulgadas');
    expect(html).toContain('14 PULGADAS (LLENO)');
    expect(html).toContain('Porcentaje %');
    expect(html).toContain('100% (LLENO)');
    expect(html).toContain('Otra lectura (escribir manual)...');
  });

  it('muestra N/A para equipos sin motor en salida', () => {
    const html = renderToStaticMarkup(
      <DespachoForm
        contract={{ ...baseContract, items: [baseContract.items[3]] }}
        onBack={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );

    expect(html).toContain('Sin motor (N/A)');
    expect(html).toContain('N/A (No Aplica - Sin motor / Eléctrico / Manual)');
    expect(html).not.toContain('-- Seleccionar lectura de panel/tanque --');
  });
});
