import type { Promocion, PromocionItem } from '../types/promotion.types';

export type PromotionValidityStatus = 'VIGENTE' | 'PROGRAMADA' | 'VENCIDA';

export function formatCordobas(amount: number | string | null | undefined): string {
  const num = Number(amount) || 0;
  return `C$ ${num.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Determina la vigencia por calendario de una promoción respecto a la fecha actual (solo día).
 */
export function getPromotionValidityStatus(
  promo: Pick<Promocion, 'fechaInicio' | 'fechaFin'>,
  now: Date = new Date(),
): PromotionValidityStatus {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  if (promo.fechaInicio) {
    const start = new Date(promo.fechaInicio);
    const startDay = new Date(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()).getTime();
    if (Number.isFinite(startDay) && today < startDay) {
      return 'PROGRAMADA';
    }
  }

  if (promo.fechaFin) {
    const end = new Date(promo.fechaFin);
    const endDay = new Date(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()).getTime();
    if (Number.isFinite(endDay) && today > endDay) {
      return 'VENCIDA';
    }
  }

  return 'VIGENTE';
}

/**
 * Obtiene la tarifa unitaria de catálogo de un ítem del combo según tipoCobro (POR_DIA o POR_HORA).
 */
export function resolvePromotionItemUnitRate(
  item: PromocionItem,
  tipoCobro: 'POR_DIA' | 'POR_HORA' = 'POR_DIA',
): number {
  const eq = item.equipo;
  const prod = item.producto;
  const diaCatalogo =
    Number(eq?.precioRentaDia) ||
    Number(prod?.precioRentaDia) ||
    Number(item.precioUnitarioSugerido) ||
    0;

  if (tipoCobro === 'POR_HORA') {
    const horaCatalogo = Number(eq?.precioRentaHora) || 0;
    if (horaCatalogo > 0) return horaCatalogo;
    if (diaCatalogo > 0) return Math.round((diaCatalogo / 8) * 100) / 100;
    return Number(item.precioUnitarioSugerido) || 0;
  }

  return diaCatalogo;
}

/**
 * Calcula el desglose financiero exacto de aplicar un combo a una cotización.
 * - `precioCombo` siempre representa la tarifa del paquete por unidad de cobro (por día o por hora).
 * - Los ítems siempre se calculan con los días reales del Período de Renta (`requestedDays`) para
 *   evitar desfases o multiplicaciones al cambiar el período.
 * - Si `!isHourly && requestedDays < minDays`, `meetsMinDays` es `false` y el ahorro es `0` hasta
 *   que el usuario ajuste el Período de Renta al mínimo requerido.
 */
export function calculatePromotionQuotationPricing(
  promo: Promocion,
  diasCotizacion: number,
) {
  const isHourly = promo.tipoCobro === 'POR_HORA';
  const minDays = Math.max(1, Number(promo.diasMinimos) || 1);
  const requestedDays = Math.max(1, Number(diasCotizacion) || 1);
  const meetsMinDays = isHourly || requestedDays >= minDays;
  const effectiveDays = requestedDays;
  const duracionUnidad = isHourly ? effectiveDays * 8 : effectiveDays;

  const lineItems = (promo.items || []).map((it) => {
    const unitRate = resolvePromotionItemUnitRate(it, promo.tipoCobro);
    const cantidad = Math.max(1, Number(it.cantidad) || 1);
    const subtotal = Math.round(cantidad * duracionUnidad * unitRate * 100) / 100;
    return {
      item: it,
      cantidad,
      unitRate,
      subtotal,
    };
  });

  const subtotalCatalogo =
    Math.round(lineItems.reduce((sum, l) => sum + l.subtotal, 0) * 100) / 100;
  const tarifaComboUnitaria = Number(promo.precioCombo) || 0;
  const precioComboTotal =
    Math.round(tarifaComboUnitaria * duracionUnidad * 100) / 100;
  const rawAhorro =
    Math.round(Math.max(0, subtotalCatalogo - precioComboTotal) * 100) / 100;
  const ahorroTotal = meetsMinDays ? rawAhorro : 0;
  const porcentajeAhorro =
    subtotalCatalogo > 0 && ahorroTotal > 0
      ? Math.round((ahorroTotal / subtotalCatalogo) * 100)
      : 0;

  return {
    isHourly,
    minDays,
    meetsMinDays,
    effectiveDays,
    duracionUnidad,
    adjustedToMinDays: !meetsMinDays,
    lineItems,
    subtotalCatalogo,
    precioComboTotal,
    ahorroTotal,
    porcentajeAhorro,
  };
}
