export const MAX_UNIT_COST_DECIMALS = 5;
export const UNIT_COST_INPUT_STEP = '0.00001';

/** True when the typed cost has more than 5 significant decimal places. */
export function unitCostExceedsPrecision(
  raw: string,
  maxDecimals = MAX_UNIT_COST_DECIMALS,
): boolean {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized.includes('.')) return false;
  const fraction = normalized.split('.')[1] ?? '';
  return fraction.replace(/0+$/, '').length > maxDecimals;
}

export function roundMoney2(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Un centavo. El costo unitario tiene 5 decimales; el total de la línea ya está en centavos. */
export const DOCUMENT_TOTAL_TOLERANCE = 0.01;

/** |total del documento − total calculado|, ambos en centavos. */
export function documentTotalGap(documentTotal: number, calculatedTotal: number): number {
  return roundMoney2(
    Math.abs(roundMoney2(documentTotal) - roundMoney2(calculatedTotal)),
  );
}

export function documentTotalsMatch(
  documentTotal: number,
  calculatedTotal: number,
): boolean {
  if (!Number.isFinite(documentTotal) || !Number.isFinite(calculatedTotal)) return false;
  return documentTotalGap(documentTotal, calculatedTotal) <= DOCUMENT_TOTAL_TOLERANCE;
}

/**
 * La compra de contado cabe en el saldo si el total, ya redondeado a centavos,
 * no supera el saldo disponible de la balanza.
 */
export function cashBalanceCovers(saldoDisponible: number, purchaseTotal: number): boolean {
  if (!Number.isFinite(saldoDisponible) || !Number.isFinite(purchaseTotal)) return false;
  return roundMoney2(purchaseTotal) <= roundMoney2(saldoDisponible) + 0.001;
}
