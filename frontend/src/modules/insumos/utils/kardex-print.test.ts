import { describe, expect, it } from 'vitest';
import type { InsumoMovimiento } from '../types/insumo.types';
import {
  kardexMovimientoToPrint,
  kardexRangoToPrint,
  salidaMasivaToPrint,
  groupSalidasByVale,
} from './kardex-print';

const salida: InsumoMovimiento = {
  id: '11111111-2222-3333-4444-555555555555',
  empresaId: 'emp',
  insumoId: 'ins-1',
  tipo: 'SALIDA',
  cantidad: 3,
  stockAnterior: 10,
  stockNuevo: 7,
  costoUnitario: 25,
  costoTotal: 75,
  motivo: 'Despacho a obra',
  destino: 'Obra Norte',
  referencia: 'VALE-18',
  createdAt: '2026-12-15T18:30:00.000Z',
  insumo: {
    id: 'ins-1',
    codigo: 'ACE-1',
    nombre: 'Aceite hidráulico',
    unidadMedida: 'GALON',
    categoria: 'LUBRICANTES',
  },
};

describe('impresión de kardex', () => {
  it('un movimiento usa el formato de transacción con su tipo, cantidad y costo', () => {
    const doc = kardexMovimientoToPrint(salida);
    expect(doc.codigo).toBe('VALE-18');
    expect(doc.numeroDocumento).toBe('VALE-18');
    expect(doc.condicion).toBe('SALIDA');
    expect(doc.contraparte).toBe('Obra Norte');
    expect(doc.notas).toBe('Despacho a obra');
    expect(doc.fechaIso).toBe(salida.createdAt);
    expect(doc.groups).toEqual([
      {
        tipo: 'SALIDA',
        items: [
          expect.objectContaining({
            codigo: 'ACE-1',
            descripcion: 'Aceite hidráulico',
            cantidad: 3,
            unidad: 'GALON',
            costoUnitario: 25,
            costoTotal: 75,
          }),
        ],
      },
    ]);
    expect(doc.total).toBe(75);
    expect(doc.ivaTotal).toBe(0);
  });

  it('conserva un costo unitario de 5 decimales y el importe del movimiento en centavos', () => {
    const doc = kardexMovimientoToPrint({
      ...salida,
      cantidad: 3,
      costoUnitario: 12.34567,
      costoTotal: 37.04,
    });
    expect(doc.groups[0].items[0].costoUnitario).toBe(12.34567);
    expect(doc.groups[0].items[0].costoTotal).toBe(37.04);
    expect(doc.total).toBe(37.04);
  });

  it('un rango agrupa por tipo y rotula las fechas locales sin recorrer el día', () => {
    const entrada: InsumoMovimiento = {
      ...salida,
      id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      tipo: 'ENTRADA',
      cantidad: 2,
      costoUnitario: 10,
      costoTotal: 20,
      motivo: 'Compra',
      referencia: null,
      destino: null,
    };
    const doc = kardexRangoToPrint([salida, entrada], '2026-12-15', '2026-12-16');
    expect(doc.fechaTexto).toBe('15/12/2026 – 16/12/2026');
    expect(doc.codigo).toBe('KARDEX-20261215-20261216');
    expect(doc.groups.map((group) => group.tipo)).toEqual(['ENTRADA', 'SALIDA']);
    expect(doc.groups[1].items[0].descripcion).toContain('Despacho a obra');
    expect(doc.total).toBe(95);
  });

  it('salidaMasivaToPrint agrupa varios insumos bajo el mismo vale con etiquetas de salida y equipo', () => {
    const salida2: InsumoMovimiento = {
      ...salida,
      id: '22222222-3333-4444-5555-666666666666',
      insumoId: 'ins-2',
      cantidad: 2,
      costoUnitario: 100,
      costoTotal: 200,
      insumo: {
        id: 'ins-2',
        codigo: 'FIL-2',
        nombre: 'Filtro de aire',
        unidadMedida: 'UNIDAD',
        categoria: 'FILTROS',
      },
    };
    const doc = salidaMasivaToPrint([salida, salida2], {
      referencia: 'SAL-20261223-AB12',
      equipo: 'ALLANADORA 02-116',
    });
    expect(doc.codigo).toBe('SAL-20261223-AB12');
    expect(doc.numeroDocumento).toBe('SAL-20261223-AB12');
    expect(doc.numeroDocumentoLabel).toBe('Referencia #');
    expect(doc.contraparteLabel).toBe('DESTINO / ÁREA');
    expect(doc.equipoInicial).toBe('ALLANADORA 02-116');
    expect(doc.groups).toHaveLength(1);
    expect(doc.groups[0].tipo).toBe('SALIDA');
    expect(doc.groups[0].items).toHaveLength(2);
    expect(doc.total).toBe(275);
    expect(doc.ivaTotal).toBe(0);
  });

  it('groupSalidasByVale agrupa salidas por referencia, ignora entradas/ajustes y separa salidas sin referencia', () => {
    const salida2: InsumoMovimiento = {
      ...salida,
      id: '22222222-3333-4444-5555-666666666666',
      insumoId: 'ins-2',
      cantidad: 2,
      costoUnitario: 100,
      costoTotal: 200,
      createdAt: '2026-12-15T18:31:00.000Z',
    };
    const salidaSinRef: InsumoMovimiento = {
      ...salida,
      id: '33333333-4444-5555-6666-777777777777',
      referencia: null,
      cantidad: 1,
      costoUnitario: 40,
      costoTotal: 40,
      createdAt: '2026-12-16T09:00:00.000Z',
    };
    const entrada: InsumoMovimiento = {
      ...salida,
      id: '44444444-5555-6666-7777-888888888888',
      tipo: 'ENTRADA',
      referencia: 'VALE-18',
    };
    const ajuste: InsumoMovimiento = {
      ...salida,
      id: '55555555-6666-7777-8888-999999999999',
      tipo: 'AJUSTE',
      referencia: 'VALE-18',
    };

    const vales = groupSalidasByVale([salida, salida2, salidaSinRef, entrada, ajuste]);
    expect(vales).toHaveLength(2);
    // Ordenado más reciente primero: salidaSinRef (dic 16) antes que VALE-18 (dic 15)
    expect(vales[0].referencia).toBe('');
    expect(vales[0].totalItems).toBe(1);
    expect(vales[0].totalCosto).toBe(40);

    expect(vales[1].codigo).toBe('VALE-18');
    expect(vales[1].totalItems).toBe(2);
    expect(vales[1].totalUnidades).toBe(5);
    expect(vales[1].totalCosto).toBe(275);
  });
});
