import { BadRequestException } from '@nestjs/common';

/** Nicaragua no observa horario de verano: medianoche local es 06:00 UTC. */
const MANAGUA_UTC_OFFSET_HOURS = 6;

export function isIsoDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * Límites UTC de un día calendario en America/Managua.
 * `lt` es exclusivo: el rango [gte, lt) cubre las 24 horas locales.
 */
export function managuaDayRange(fecha: string): { gte: Date; lt: Date } {
  if (!isIsoDateOnly(fecha)) {
    throw new BadRequestException('La fecha debe tener formato YYYY-MM-DD.');
  }
  const [year, month, day] = fecha.split('-').map(Number);
  const gte = new Date(Date.UTC(year, month - 1, day, MANAGUA_UTC_OFFSET_HOURS, 0, 0, 0));
  const lt = new Date(gte.getTime() + 86_400_000);
  return { gte, lt };
}
