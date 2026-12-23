import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Cotizacion } from '../types/quotation.types';
import { QuotationPrintView } from './QuotationPrintView';

describe('QuotationPrintView', () => {
  const quotation = {
    id: 'cot-print-1',
    numeroCotizacion: 'COT-2026-0100',
    version: 1,
    fechaEmision: '2026-12-22T12:00:00.000Z',
    validezDias: 15,
    estado: 'BORRADOR',
    subtotal: 1000,
    descuento: 0,
    iva: 150,
    total: 1150,
    cliente: {
      id: 'cli-1',
      nombre: 'Constructora Demo S.A.',
      rfc: 'J0310000123456',
    },
    items: [
      {
        id: 'it-1',
        cantidad: 2,
        dias: 5,
        precioUnitario: 100,
        descuento: 0,
        subtotal: 1000,
        descripcion: 'ANDAMIO ESTÁNDAR',
      },
    ],
  } as unknown as Cotizacion;

  it('incluye el logo oficial en la parte superior izquierda y como marca de agua centrada', () => {
    const html = renderToStaticMarkup(
      <QuotationPrintView quotation={quotation} onBack={() => undefined} />,
    );

    const logoOccurrences = (html.match(/src="\/bm-logo\.png"/g) || []).length;
    expect(logoOccurrences).toBeGreaterThanOrEqual(2);
    expect(html).toContain('quotation-watermark');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('quotation-print-content');
  });

  it('muestra TOTAL GENERAL legible en impresión con el monto formateado', () => {
    const html = renderToStaticMarkup(
      <QuotationPrintView quotation={quotation} onBack={() => undefined} />,
    );

    expect(html).toContain('TOTAL GENERAL:');
    expect(html).toContain('print-total-row');
    expect(html).toContain('print:text-black');
    expect(html).toContain('C$ 1,150.00');
  });

  it('muestra IVA (Sin IVA) y C$ 0.00 cuando aplicaIva es false', () => {
    const sinIva = {
      ...quotation,
      aplicaIva: false,
      iva: 0,
      total: 1000,
    } as unknown as Cotizacion;

    const html = renderToStaticMarkup(
      <QuotationPrintView quotation={sinIva} onBack={() => undefined} />,
    );

    expect(html).toContain('IVA (Sin IVA):');
    expect(html).toContain('C$ 0.00');
    expect(html).not.toContain('IVA (15%):');
  });
});
