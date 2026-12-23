import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Contract } from '../../operations/services/operations.api';
import { ContractPrintView } from './ContractPrintView';

const contrato = (dias: unknown): Contract =>
  ({
    codigo: 'CTR-1',
    fechaInicio: '2026-10-05T12:00:00.000Z',
    fechaFin: '2026-10-08T12:00:00.000Z',
    cliente: { nombre: 'Constructora Norte' },
    items: [{ id: 'i1', cantidad: 1, precioRenta: 1000, dias, equipo: { modelo: 'Retroexcavadora', numeroSerie: 'SN1' } }],
  }) as unknown as Contract;

const html = (dias: unknown) => renderToStaticMarkup(<ContractPrintView contract={contrato(dias)} onBack={() => undefined} />);

describe('ContractPrintView: duracion de la linea', () => {
  it('con una duracion valida calcula el total y no muestra aviso', () => {
    const salida = html(2);
    expect(salida).not.toContain('role="alert"');
    expect(salida).toContain('C$ 2,000.00'); // 1 x 1000 x 2 dias
    expect(salida).toContain('C$ 2,300.00'); // + 15 % de IVA
  });

  it('marca la fila TOTAL GENERAL para que sea legible en impresión (fondo claro y texto negro)', () => {
    const salida = html(2);
    expect(salida).toContain('print-total-row');
    expect(salida).toContain('print:text-black');
    expect(salida).toContain('print-badge-dark');
  });

  it('incluye el logo oficial en la parte superior izquierda y como marca de agua centrada', () => {
    const salida = html(2);
    const logoOccurrences = (salida.match(/src="\/bm-logo\.png"/g) || []).length;
    expect(logoOccurrences).toBeGreaterThanOrEqual(2);
    expect(salida).toContain('contract-watermark');
    expect(salida).toContain('aria-hidden="true"');
    expect(salida).toContain('contract-print-content');
  });

  it.each([[0], [Number.NaN], ['abc'], [null], [undefined]])(
    'con dias = %j muestra un aviso visible y NO calcula el total con 1',
    (dias) => {
      const salida = html(dias);
      expect(salida).toContain('role="alert"');
      expect(salida).toContain('no se puede calcular el total');
      expect(salida).toContain('Sin duración válida');
      // la tarifa (C$ 1,000.00 / día) sí se muestra; lo que no debe aparecer es un importe calculado con 1 día
      expect(salida).not.toMatch(/>C\$ 1,000\.00</);
      expect(salida).not.toMatch(/>C\$ 1,150\.00</);
      expect(salida).toContain('>—<');
    }
  );

  it('renderiza contrato histórico sin items con su total real, vendedor y sin fila dummy de andamio', () => {
    const histContract = {
      codigo: 'ACTA-22145',
      fechaInicio: '2026-12-18T12:00:00.000Z',
      fechaFin: '2026-12-28T12:00:00.000Z',
      cliente: { nombre: 'SEMACSA' },
      condiciones: [
        '[HISTORIAL_EXCEL_2024]',
        'Acta: 22145',
        'Tipo: RENTA',
        'Estado original: FACTURADO',
        'Total: 24288.00',
        'Vendedor: NYLSKA JOHANNY GARCIA CASTILLO',
        'Condición de pago: CRÉDITO 30 DIAS',
        'Ubicación: Carretera Masaya km 8',
      ].join('\n'),
      items: [],
    } as unknown as Contract;

    const salida = renderToStaticMarkup(
      <ContractPrintView contract={histContract} onBack={() => undefined} />,
    );
    expect(salida).toContain('ACTA-22145');
    expect(salida).toContain('C$ 24,288.00');
    expect(salida).toContain('NYLSKA JOHANNY GARCIA CASTILLO');
    expect(salida).toContain('Carretera Masaya km 8');
    expect(salida).toContain('CRÉDITO 30 DIAS');
    expect(salida).not.toContain('ANDAMIO ESTÁNDAR Y RODOS');
    expect(salida).not.toContain('[HISTORIAL_EXCEL_2024]');
    expect(salida).not.toContain('role="alert"');
  });

  it('no cobra IVA cuando la cotización asociada tiene aplicaIva = false', () => {
    const sinIvaContract = {
      ...contrato(2),
      cotizacion: { aplicaIva: false },
    } as unknown as Contract;

    const salida = renderToStaticMarkup(
      <ContractPrintView contract={sinIvaContract} onBack={() => undefined} />,
    );
    expect(salida).toContain('IVA (Sin IVA):');
    expect(salida).not.toContain('C$ 2,300.00');
    expect(salida).toContain('C$ 2,000.00');
  });
});