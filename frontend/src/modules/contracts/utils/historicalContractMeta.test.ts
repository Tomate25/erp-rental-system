import { describe, expect, it } from 'vitest';
import {
  HISTORICAL_CONTRACT_MARKER,
  parseHistoricalContractMeta,
  isHistoricalContract,
  isHistoricalContado,
  formatHistoricalSummaryText,
} from './historicalContractMeta';

describe('historicalContractMeta', () => {
  it('retorna null para contratos operativos normales', () => {
    expect(parseHistoricalContractMeta(null)).toBeNull();
    expect(parseHistoricalContractMeta('')).toBeNull();
    expect(
      parseHistoricalContractMeta('Contrato directo estándar de alquiler.'),
    ).toBeNull();
    expect(
      isHistoricalContract({ condiciones: 'Pago contado 30 días.' }),
    ).toBe(false);
  });

  it('parsea todos los campos incluyendo proyecto, ubicación y prórroga', () => {
    const text = [
      HISTORICAL_CONTRACT_MARKER,
      'Acta: 22145',
      'Tipo: RENTA',
      'Estado original: FACTURADO',
      'Total: 24288.00',
      'Vendedor: NYLSKA JOHANNY GARCIA CASTILLO',
      'Condición de pago: CRÉDITO 30 DIAS',
      'Proyecto: Torre Norte',
      'Ubicación: Managua Centro',
      'Factura que prolongó: F-1024',
    ].join('\n');

    const meta = parseHistoricalContractMeta(text);
    expect(meta).toEqual({
      acta: '22145',
      tipo: 'RENTA',
      estadoOriginal: 'FACTURADO',
      total: 24288,
      vendedor: 'NYLSKA JOHANNY GARCIA CASTILLO',
      condicionPago: 'CRÉDITO 30 DIAS',
      proyecto: 'Torre Norte',
      ubicacion: 'Managua Centro',
      facturaProlongo: 'F-1024',
    });
    expect(isHistoricalContract({ condiciones: text })).toBe(true);
    expect(isHistoricalContado(meta!)).toBe(false);

    const summary = formatHistoricalSummaryText(meta!);
    expect(summary).toContain('Acta #22145');
    expect(summary).toContain('Torre Norte');
    expect(summary).toContain('Managua Centro');
    expect(summary).toContain('F-1024');
    expect(summary).not.toContain(HISTORICAL_CONTRACT_MARKER);
  });

  it('parsea campos mínimos e identifica correctamente CONTADO', () => {
    const text = [
      HISTORICAL_CONTRACT_MARKER,
      'Acta: 19',
      'Tipo: RENTA',
      'Estado original: ANULADO',
      'Total: 0.00',
      'Vendedor: ARLES DAVID CENTENO',
      'Condición de pago: CONTADO',
    ].join('\n');

    const meta = parseHistoricalContractMeta(text);
    expect(meta).toEqual({
      acta: '19',
      tipo: 'RENTA',
      estadoOriginal: 'ANULADO',
      total: 0,
      vendedor: 'ARLES DAVID CENTENO',
      condicionPago: 'CONTADO',
      proyecto: '',
      ubicacion: '',
      facturaProlongo: '',
    });
    expect(isHistoricalContado(meta!)).toBe(true);
  });
});
