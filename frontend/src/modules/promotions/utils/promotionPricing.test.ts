import { describe, expect, it } from 'vitest';
import {
  calculatePromotionQuotationPricing,
  formatCordobas,
  getPromotionValidityStatus,
} from './promotionPricing';
import type { Promocion } from '../types/promotion.types';

const basePromo: Promocion = {
  id: 'promo-test',
  empresaId: 'emp-1',
  codigo: 'COMBO-3D',
  nombre: 'Combo Cimentación 3 Días',
  descripcion: '2 compactadoras + 1 cortadora',
  precioCombo: 1800,
  tipoCobro: 'POR_DIA',
  diasMinimos: 3,
  fechaInicio: '2026-01-01',
  fechaFin: '2026-12-31',
  activo: true,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  items: [
    {
      id: 'i-1',
      equipoId: 'eq-1',
      cantidad: 2,
      equipo: {
        id: 'eq-1',
        codigo: '01-69',
        descripcion: 'COMPACTADORA WEBER',
        precioRentaDia: 660,
        precioRentaHora: 82.5,
      },
    },
    {
      id: 'i-2',
      equipoId: 'eq-2',
      cantidad: 1,
      equipo: {
        id: 'eq-2',
        codigo: '02-161',
        descripcion: 'CORTADORA HUSQVARNA',
        precioRentaDia: 916,
        precioRentaHora: 114.5,
      },
    },
  ],
};

describe('promotionPricing - Cálculo financiero y vigencia de Combos', () => {
  it('formatea montos en Córdobas (C$)', () => {
    expect(formatCordobas(1800)).toContain('C$');
    expect(formatCordobas(1800)).toContain('800.00');
  });

  it('calcula correctamente el total del combo multiplicando tarifa diaria por días (sin dividir entre diasMinimos)', () => {
    // Catálogo por día: 2*660 + 1*916 = 2,236/día -> 3 días = 6,708
    // Combo por día: 1,800/día -> 3 días = 5,400
    // Ahorro real: 6,708 - 5,400 = 1,308 (19%)
    const res = calculatePromotionQuotationPricing(basePromo, 3);
    expect(res.effectiveDays).toBe(3);
    expect(res.adjustedToMinDays).toBe(false);
    expect(res.subtotalCatalogo).toBe(6708);
    expect(res.precioComboTotal).toBe(5400);
    expect(res.ahorroTotal).toBe(1308);
    expect(res.porcentajeAhorro).toBe(19);
  });

  it('reporta incumplimiento de días mínimos sin alterar ocultamente la duración de las líneas hasta que se ajuste el período', () => {
    const res = calculatePromotionQuotationPricing(basePromo, 1);
    expect(res.meetsMinDays).toBe(false);
    expect(res.adjustedToMinDays).toBe(true);
    expect(res.effectiveDays).toBe(1);
    expect(res.duracionUnidad).toBe(1);
    expect(res.ahorroTotal).toBe(0);
  });

  it('calcula correctamente combos por hora usando tarifa horaria de catálogo', () => {
    const hourlyPromo: Promocion = {
      ...basePromo,
      tipoCobro: 'POR_HORA',
      diasMinimos: 1,
      precioCombo: 220, // C$ 220/hr (vs 2*82.5 + 114.5 = 279.5/hr)
    };
    const res = calculatePromotionQuotationPricing(hourlyPromo, 1); // 8 horas
    expect(res.isHourly).toBe(true);
    expect(res.duracionUnidad).toBe(8);
    expect(res.subtotalCatalogo).toBe(2236);
    expect(res.precioComboTotal).toBe(1760);
    expect(res.ahorroTotal).toBe(476);
  });

  it('detecta vigencia VIGENTE, PROGRAMADA y VENCIDA correctamente', () => {
    const refDate = new Date(2026, 5, 15); // 15 jun 2026
    expect(
      getPromotionValidityStatus(
        { fechaInicio: '2026-06-01', fechaFin: '2026-06-30' },
        refDate,
      ),
    ).toBe('VIGENTE');
    expect(
      getPromotionValidityStatus(
        { fechaInicio: '2026-07-01', fechaFin: '2026-07-31' },
        refDate,
      ),
    ).toBe('PROGRAMADA');
    expect(
      getPromotionValidityStatus(
        { fechaInicio: '2026-01-01', fechaFin: '2026-05-31' },
        refDate,
      ),
    ).toBe('VENCIDA');
  });
});
