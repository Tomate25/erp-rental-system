import { describe, expect, it } from 'vitest';
import { roundMoney2, UNIT_COST_INPUT_STEP, unitCostExceedsPrecision } from './compra-insumo-cost';

describe('costo unitario de compra de insumos', () => {
  it('el input de costo avanza de 0.00001 en 0.00001', () => {
    expect(UNIT_COST_INPUT_STEP).toBe('0.00001');
  });

  it('permite hasta 5 decimales y rechaza el sexto', () => {
    expect(unitCostExceedsPrecision('12.34567')).toBe(false);
    expect(unitCostExceedsPrecision('12,34567')).toBe(false);
    expect(unitCostExceedsPrecision('12.345670')).toBe(false);
    expect(unitCostExceedsPrecision('12.345678')).toBe(true);
  });

  it('redondea el importe de la línea a 2 decimales sin recortar el costo', () => {
    const costo = 12.34567;
    expect(roundMoney2(3 * costo)).toBe(37.04);
    expect(roundMoney2(roundMoney2(3 * costo) * 0.15)).toBe(5.56);
  });
});
