import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Factura } from '../types/billing.types';
import { InvoicePrintView } from './InvoicePrintView';

describe('InvoicePrintView', () => {
  const buildFactura = (overrides: Partial<Factura> = {}): Factura =>
    ({
      id: 'fac-print-1',
      clienteId: 'cli-1',
      folio: '10064',
      tipoFactura: 'ESTANDAR',
      condicionPago: 'CONTADO',
      estado: 'PAGADA',
      subtotal: 420,
      descuentoGlobal: 0,
      retencionIva: 0,
      iva: 63,
      total: 483,
      saldoPendiente: 0,
      totalPagado: 483,
      fechaEmision: '2026-12-21T12:00:00.000Z',
      fechaVence: '2026-12-21T12:00:00.000Z',
      cliente: {
        id: 'cli-1',
        empresaId: 'emp-1',
        nombre: 'Constructora Demo S.A.',
        rfc: 'J0310000123456',
      },
      contrato: {
        id: 'ctr-1',
        codigo: 'CTR-2026-0010',
        items: [],
      },
      corte: {
        id: 'corte-1',
        numeroCorte: 1,
        fechaInicio: '2026-12-01T12:00:00.000Z',
        fechaFin: '2026-12-10T12:00:00.000Z',
      },
      detalleCorte: [
        {
          equipoId: 'eq-1',
          codigo: '06-03',
          descripcion: 'ANDAMIO STANDAR',
          cantidad: 2,
          unidad: 'DIA',
          unidades: 10,
          tarifa: 10,
          importe: 200,
        },
      ],
      ...overrides,
    }) as unknown as Factura;

  it('muestra SUBTOTAL, I.V.A. y TOTAL con regla @page encapsulada en la vista', () => {
    const html = renderToStaticMarkup(
      <InvoicePrintView factura={buildFactura()} onBack={() => undefined} />,
    );

    expect(html).toContain('billing-total-grand');
    expect(html).toContain('SUBTOTAL');
    expect(html).toContain('C$ 420.00');
    expect(html).toContain('I.V.A.');
    expect(html).toContain('C$ 63.00');
    expect(html).toContain('TOTAL');
    expect(html).toContain('C$ 483.00');
    expect(html).toContain('@page { size: 8.5in 5.5in; margin: 0; }');
  });

  it('mantiene visible la fila TOTAL incluso en facturas con múltiples ítems (12 líneas)', () => {
    const manyItems = Array.from({ length: 12 }, (_, idx) => ({
      equipoId: `eq-${idx + 1}`,
      codigo: `06-${String(idx + 1).padStart(2, '0')}`,
      descripcion: `Equipo ${idx + 1}`,
      cantidad: 1,
      unidad: 'DIA' as const,
      unidades: 1,
      tarifa: 100,
      importe: 100,
    }));
    const html = renderToStaticMarkup(
      <InvoicePrintView
        factura={buildFactura({
          subtotal: 1200,
          iva: 180,
          total: 1380,
          detalleCorte: manyItems,
        })}
        onBack={() => undefined}
      />,
    );

    expect(html).toContain('billing-total-grand');
    expect(html).toContain('C$ 1,380.00');
  });

  it('calcula el total de respaldo si factura.total llega indefinido', () => {
    const facturaSinTotal = buildFactura({
      subtotal: 1000,
      descuentoGlobal: 100,
      iva: 135,
      retencionIva: 15,
      total: undefined as unknown as number,
    });
    const html = renderToStaticMarkup(
      <InvoicePrintView factura={facturaSinTotal} onBack={() => undefined} />,
    );

    // 1000 - 100 + 135 - 15 = 1020
    expect(html).toContain('C$ 1,020.00');
  });
});
