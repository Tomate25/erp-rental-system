/** Tope del campo horas/día al abrir o ampliar un contrato. */
export const HORAS_POR_DIA_MAX = 24;

export function roundHoras(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Horas por día que, multiplicadas por la duración, reconstruyen el paquete
 * cotizado. Se acota a 0,01–24 porque ese es el límite del campo de captura.
 */
export function horasPorDiaSugeridas(horasPactadas: number, dias: number): number {
  if (!(horasPactadas > 0) || !(dias > 0)) return 8;
  const rounded = roundHoras(horasPactadas / dias);
  if (rounded > HORAS_POR_DIA_MAX) return HORAS_POR_DIA_MAX;
  if (rounded < 0.01) return 0.01;
  return rounded;
}

/**
 * Conserva las horas pactadas (por ejemplo 5 h cotizadas) cuando el usuario
 * no cambió la sugerencia de horas/día. Si la cambió, el paquete pasa a ser
 * horas/día × días del contrato.
 */
export function resolverHorasPactadas(
  horasPorDia: number,
  horasPactadasActuales: number,
  dias: number,
): number {
  const quoted = Number(horasPactadasActuales);
  const days = Number(dias);
  const perDay = Number(horasPorDia);
  if (quoted > 0 && days > 0 && Number.isFinite(perDay)) {
    const sugeridas = horasPorDiaSugeridas(quoted, days);
    if (Math.abs(perDay - sugeridas) < 0.001) {
      return roundHoras(quoted);
    }
  }
  const span = days > 0 ? days : 0;
  return roundHoras(perDay * span);
}
