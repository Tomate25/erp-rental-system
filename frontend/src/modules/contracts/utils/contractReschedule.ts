import type { Contract } from '../../operations/services/operations.api';
import { getContractEffectiveEndDate, toIsoDateInput } from './contractExtension';

export type ContractRescheduleStatus =
  | 'INVALID_RANGE'
  | 'UNCHANGED'
  | 'BLOCKED_BILLED_EXTEND'
  | 'BLOCKED_BILLED_SHORTEN'
  | 'SHIFT_BILLED'
  | 'SHIFT_UNBILLED'
  | 'RESIZE_UNBILLED';

export interface ContractRescheduleAnalysis {
  oldStartIso: string;
  oldEndIso: string;
  oldDays: number;
  newDays: number;
  deltaStartDays: number;
  deltaDays: number;
  isSameDuration: boolean;
  isUnchanged: boolean;
  hasBilledCortes: boolean;
  billedCortesCount: number;
  status: ContractRescheduleStatus;
  canSubmit: boolean;
  message: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseIsoUtcNoon(iso: string): number {
  const clean = (iso || '').slice(0, 10);
  if (!ISO_DATE_RE.test(clean)) return NaN;
  return Date.parse(`${clean}T12:00:00.000Z`);
}

export function diffIsoDays(startIso: string, endIso: string): number {
  const s = parseIsoUtcNoon(startIso);
  const e = parseIsoUtcNoon(endIso);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return 0;
  return Math.round((e - s) / 86400000);
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const clean = (isoDate || '').slice(0, 10);
  if (!ISO_DATE_RE.test(clean)) return '';
  const d = new Date(`${clean}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + Math.round(deltaDays));
  return d.toISOString().slice(0, 10);
}

export function countBilledCortes(
  contract: Pick<Contract, 'cortesFacturacion'>,
): number {
  return (contract.cortesFacturacion || []).filter((c) => {
    if (c.estado === 'ANULADO') return false;
    if (c.estado === 'FACTURADO') return true;
    return (c.facturas || []).some((f: any) => f?.estado !== 'CANCELADA');
  }).length;
}

export function analyzeContractReschedule(
  contract: Pick<Contract, 'fechaInicio' | 'fechaFin' | 'fechaFinPactada' | 'cortesFacturacion'>,
  newStartIso: string,
  newEndIso: string,
): ContractRescheduleAnalysis {
  const oldStartIso = toIsoDateInput(contract.fechaInicio);
  const oldEndIso = toIsoDateInput(getContractEffectiveEndDate(contract));
  const oldDays = Math.max(1, diffIsoDays(oldStartIso, oldEndIso));

  const cleanStart = (newStartIso || '').slice(0, 10);
  const cleanEnd = (newEndIso || '').slice(0, 10);
  const newDays = diffIsoDays(cleanStart, cleanEnd);
  const deltaStartDays =
    ISO_DATE_RE.test(cleanStart) && ISO_DATE_RE.test(oldStartIso)
      ? diffIsoDays(oldStartIso, cleanStart)
      : 0;
  const deltaDays = newDays - oldDays;
  const billedCortesCount = countBilledCortes(contract);
  const hasBilledCortes = billedCortesCount > 0;
  const isUnchanged = cleanStart === oldStartIso && cleanEnd === oldEndIso;
  const isSameDuration = newDays === oldDays;

  if (!ISO_DATE_RE.test(cleanStart) || !ISO_DATE_RE.test(cleanEnd) || newDays < 1) {
    return {
      oldStartIso,
      oldEndIso,
      oldDays,
      newDays: Number.isFinite(newDays) ? newDays : 0,
      deltaStartDays,
      deltaDays,
      isSameDuration: false,
      isUnchanged: false,
      hasBilledCortes,
      billedCortesCount,
      status: 'INVALID_RANGE',
      canSubmit: false,
      message: 'La fecha de finalización debe ser al menos 1 día posterior a la fecha de inicio.',
    };
  }

  if (isUnchanged) {
    return {
      oldStartIso,
      oldEndIso,
      oldDays,
      newDays,
      deltaStartDays: 0,
      deltaDays: 0,
      isSameDuration: true,
      isUnchanged: true,
      hasBilledCortes,
      billedCortesCount,
      status: 'UNCHANGED',
      canSubmit: false,
      message: 'Modifica al menos una fecha para reprogramar el período del contrato.',
    };
  }

  if (hasBilledCortes && !isSameDuration) {
    if (newDays > oldDays) {
      return {
        oldStartIso,
        oldEndIso,
        oldDays,
        newDays,
        deltaStartDays,
        deltaDays,
        isSameDuration: false,
        isUnchanged: false,
        hasBilledCortes: true,
        billedCortesCount,
        status: 'BLOCKED_BILLED_EXTEND',
        canSubmit: false,
        message: `Este contrato ya tiene ${billedCortesCount} corte(s) facturado(s). Para agregar días adicionales usa "Ampliar plazo"; aquí solo puedes desplazar la ventana manteniendo ${oldDays} día(s).`,
      };
    }

    return {
      oldStartIso,
      oldEndIso,
      oldDays,
      newDays,
      deltaStartDays,
      deltaDays,
      isSameDuration: false,
      isUnchanged: false,
      hasBilledCortes: true,
      billedCortesCount,
      status: 'BLOCKED_BILLED_SHORTEN',
      canSubmit: false,
      message: `Este contrato ya tiene ${billedCortesCount} corte(s) facturado(s). Para reducir días ya facturados registra un retorno anticipado o anula la factura primero; aquí solo puedes desplazar las fechas manteniendo ${oldDays} día(s).`,
    };
  }

  if (hasBilledCortes && isSameDuration) {
    const dir = deltaStartDays > 0 ? `+${deltaStartDays}` : `${deltaStartDays}`;
    return {
      oldStartIso,
      oldEndIso,
      oldDays,
      newDays,
      deltaStartDays,
      deltaDays: 0,
      isSameDuration: true,
      isUnchanged: false,
      hasBilledCortes: true,
      billedCortesCount,
      status: 'SHIFT_BILLED',
      canSubmit: true,
      message: `Corrimiento de ${dir} día(s) manteniendo ${oldDays} día(s). Las facturas, montos y asientos contables NO se modifican; solo se actualizan las fechas del contrato, reservas, logística y rango visible de cortes.`,
    };
  }

  if (isSameDuration) {
    const dir = deltaStartDays > 0 ? `+${deltaStartDays}` : `${deltaStartDays}`;
    return {
      oldStartIso,
      oldEndIso,
      oldDays,
      newDays,
      deltaStartDays,
      deltaDays: 0,
      isSameDuration: true,
      isUnchanged: false,
      hasBilledCortes: false,
      billedCortesCount: 0,
      status: 'SHIFT_UNBILLED',
      canSubmit: true,
      message: `Corrimiento de ${dir} día(s) manteniendo la misma duración (${oldDays} día(s)). Se actualizarán las fechas de cortes pendientes, reservas y solicitudes abiertas conservando los montos.`,
    };
  }

  const diffLabel = deltaDays > 0 ? `+${deltaDays}` : `${deltaDays}`;
  return {
    oldStartIso,
    oldEndIso,
    oldDays,
    newDays,
    deltaStartDays,
    deltaDays,
    isSameDuration: false,
    isUnchanged: false,
    hasBilledCortes: false,
    billedCortesCount: 0,
    status: 'RESIZE_UNBILLED',
    canSubmit: true,
    message: `Cambio de duración (${oldDays}d → ${newDays}d, ${diffLabel}d). Se actualizarán reservas, detalle de días y cortes pendientes sin modificar la cotización original.`,
  };
}
