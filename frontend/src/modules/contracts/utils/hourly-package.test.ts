import { describe, expect, it } from 'vitest';
import { horasPorDiaSugeridas, resolverHorasPactadas } from './hourly-package';

describe('paquete de horas cotizadas', () => {
  it('5 horas en un día se cobran como 5 horas', () => {
    expect(horasPorDiaSugeridas(5, 1)).toBe(5);
    expect(resolverHorasPactadas(5, 5, 1)).toBe(5);
  });

  it('conserva las 5 horas cuando la sugerencia diaria se redondea', () => {
    expect(horasPorDiaSugeridas(5, 30)).toBe(0.17);
    expect(resolverHorasPactadas(0.17, 5, 30)).toBe(5);
  });

  it('recalcula el paquete si cambian las horas por día', () => {
    expect(resolverHorasPactadas(8, 5, 2)).toBe(16);
  });
});
