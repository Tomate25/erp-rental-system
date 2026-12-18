import { describe, expect, it } from 'vitest';
import {
  cashBalanceCovers,
  documentTotalGap,
  documentTotalsMatch,
  roundMoney2,
  UNIT_COST_INPUT_STEP,
  unitCostExceedsPrecision,
} from './compra-insumo-cost';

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

  it('acepta hasta un centavo de diferencia contra el total del documento', () => {
    expect(documentTotalsMatch(230.01, 230)).toBe(true);
    expect(documentTotalsMatch(229.99, 230)).toBe(true);
    expect(documentTotalsMatch(230.02, 230)).toBe(false);
    expect(documentTotalGap(42.62, 42.6)).toBe(0.02);
  });

  it('el saldo de caja cubre el total solo si alcanza el centavo', () => {
    expect(cashBalanceCovers(230, 230)).toBe(true);
    expect(cashBalanceCovers(229.99, 230)).toBe(false);
    expect(cashBalanceCovers(0, 230)).toBe(false);
  });
});
