import { describe, expect, it } from 'vitest';
import {
  analyzeContractReschedule,
  shiftIsoDate,
} from './contractReschedule';

const baseContract = {
  fechaInicio: '2026-12-30T12:00:00.000Z',
  fechaFin: '2027-01-04T12:00:00.000Z',
  fechaFinPactada: '2027-01-04T12:00:00.000Z',
  cortesFacturacion: [
    {
      id: 'c1',
      contratoId: 'ctr-1',
      numeroCorte: 1,
      fechaInicio: '2026-12-30T12:00:00.000Z',
      fechaFin: '2027-01-04T12:00:00.000Z',
      monto: 5000,
      estado: 'PENDIENTE' as const,
      createdAt: '',
      updatedAt: '',
      facturas: [],
    },
  ],
};

describe('contractReschedule helpers', () => {
  it('shifts ISO dates forward and backward accurately across month/year boundary', () => {
    expect(shiftIsoDate('2026-12-30', -1)).toBe('2026-12-29');
    expect(shiftIsoDate('2026-12-30', 3)).toBe('2027-01-02');
    expect(shiftIsoDate('2027-01-02', -3)).toBe('2026-12-30');
  });

  it('allows shifting backward with unbilled cuts (30→29)', () => {
    const res = analyzeContractReschedule(baseContract, '2026-12-29', '2027-01-03');
    expect(res.status).toBe('SHIFT_UNBILLED');
    expect(res.canSubmit).toBe(true);
    expect(res.deltaStartDays).toBe(-1);
    expect(res.isSameDuration).toBe(true);
  });

  it('allows resizing duration when there are no billed cuts', () => {
    const res = analyzeContractReschedule(baseContract, '2026-12-29', '2027-01-05');
    expect(res.status).toBe('RESIZE_UNBILLED');
    expect(res.canSubmit).toBe(true);
    expect(res.oldDays).toBe(5);
    expect(res.newDays).toBe(7);
    expect(res.deltaDays).toBe(2);
  });

  it('allows shifting dates with billed cuts when keeping exact same duration', () => {
    const billed = {
      ...baseContract,
      cortesFacturacion: [
        { ...baseContract.cortesFacturacion[0], estado: 'FACTURADO' as const },
      ],
    };
    const res = analyzeContractReschedule(billed, '2027-01-02', '2027-01-07');
    expect(res.status).toBe('SHIFT_BILLED');
    expect(res.canSubmit).toBe(true);
    expect(res.deltaStartDays).toBe(3);
  });

  it('blocks extending or shortening duration on billed contracts', () => {
    const billed = {
      ...baseContract,
      cortesFacturacion: [
        {
          ...baseContract.cortesFacturacion[0],
          facturas: [{ id: 'f1', estado: 'PENDIENTE' }],
        },
      ],
    };

    const ext = analyzeContractReschedule(billed, '2026-12-30', '2027-01-08');
    expect(ext.status).toBe('BLOCKED_BILLED_EXTEND');
    expect(ext.canSubmit).toBe(false);

    const sh = analyzeContractReschedule(billed, '2026-12-30', '2027-01-02');
    expect(sh.status).toBe('BLOCKED_BILLED_SHORTEN');
    expect(sh.canSubmit).toBe(false);
  });

  it('flags unchanged and invalid ranges', () => {
    expect(analyzeContractReschedule(baseContract, '2026-12-30', '2027-01-04').status).toBe('UNCHANGED');
    expect(analyzeContractReschedule(baseContract, '2026-12-30', '2026-12-30').status).toBe('INVALID_RANGE');
  });
});
