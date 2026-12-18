import { BadRequestException } from '@nestjs/common';
import { managuaDayRange } from './managua-day';

describe('managuaDayRange', () => {
  it('incluye la jornada completa de America/Managua (UTC-6, sin horario de verano)', () => {
    const range = managuaDayRange('2026-12-15');
    expect(range.gte.toISOString()).toBe('2026-12-15T06:00:00.000Z');
    expect(range.lt.toISOString()).toBe('2026-12-16T06:00:00.000Z');
  });

  it('un movimiento de las 23:59 locales cae dentro del día y uno de las 00:00 del día siguiente no', () => {
    const range = managuaDayRange('2026-12-15');
    const endOfLocalDay = new Date('2026-12-16T05:59:59.999Z');
    const startOfNextLocalDay = new Date('2026-12-16T06:00:00.000Z');
    expect(endOfLocalDay >= range.gte && endOfLocalDay < range.lt).toBe(true);
    expect(startOfNextLocalDay < range.lt).toBe(false);
  });

  it('rechaza fechas inválidas', () => {
    expect(() => managuaDayRange('15/12/2026')).toThrow(BadRequestException);
    expect(() => managuaDayRange('2026-02-31')).toThrow(BadRequestException);
  });
});
