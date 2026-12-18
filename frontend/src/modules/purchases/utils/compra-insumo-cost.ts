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
