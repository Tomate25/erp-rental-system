import { describe, expect, it } from 'vitest';
import type { InsumoMovimiento } from '../types/insumo.types';
import { kardexMovimientoToPrint, kardexRangoToPrint } from './kardex-print';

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
});
