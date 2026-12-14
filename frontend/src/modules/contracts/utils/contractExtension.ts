import type { Contract, CorteFacturacion } from '../../operations/services/operations.api';
import { amountForCumulativeDays, calendarDays, dailyGrossRate } from './cutPricing';

export interface ExtensionCutPreview {
  numero: number;
  inicio: Date;
  fin: Date;
  dias: number;
  monto: number;
}

export interface ContractExtensionPreview {
  fechaFinActual: Date;
  nuevaFechaFin: Date;
  inicioCortes: Date;
  diasAdicionales: number;
  diasCortes: number;
  tarifaDiaria: number | null;
  montoAdicional: number;
  cortes: ExtensionCutPreview[];
}

export function toIsoDateInput(dateInput: string | Date): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Managua',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return y && m && day ? `${y}-${m}-${day}` : d.toISOString().slice(0, 10);
}

export function addDaysToIsoDate(isoDate: string, daysToAdd: number): string {
  const clean = (isoDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return '';
  const d = new Date(`${clean}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + Math.max(0, Math.round(daysToAdd)));
  return d.toISOString().slice(0, 10);
}

export function getContractEffectiveEndDate(
  contract: Pick<Contract, 'fechaFin' | 'fechaFinPactada'>,
): Date {
  const fin = new Date(contract.fechaFin);
  if (contract.fechaFinPactada) {
    const pactada = new Date(contract.fechaFinPactada);
    if (!Number.isNaN(pactada.getTime()) && pactada > fin) {
      return pactada;
    }
  }
  return fin;
}

export function projectContractExtension(
  contract: Pick<Contract, 'fechaInicio' | 'fechaFin' | 'fechaFinPactada' | 'items' | 'cotizacion'>,
  cortes: Pick<CorteFacturacion, 'numeroCorte' | 'fechaFin' | 'estado'>[],
  nuevaFechaFinStr: string,
  periodoDias?: number,
  horasPorDiaMap?: Record<string, number>,
): ContractExtensionPreview | null {
  const cleanNew = (nuevaFechaFinStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanNew)) return null;

  const fechaFinActual = getContractEffectiveEndDate(contract);
  const nuevaFechaFin = new Date(`${cleanNew}T12:00:00.000Z`);
  if (Number.isNaN(nuevaFechaFin.getTime())) return null;

  const diasAdicionales = calendarDays(fechaFinActual, nuevaFechaFin);
  if (diasAdicionales < 1) return null;

  const cortesActivos = (cortes || [])
    .filter((c) => c.estado !== 'ANULADO')
    .sort((a, b) => a.numeroCorte - b.numeroCorte);
  const maxNumeroCorte = cortesActivos.reduce((max, c) => Math.max(max, c.numeroCorte), 0);
  const ultimoCorte = cortesActivos[cortesActivos.length - 1];
  const inicioCortes =
    ultimoCorte && new Date(ultimoCorte.fechaFin) > fechaFinActual
      ? new Date(ultimoCorte.fechaFin)
      : new Date(fechaFinActual);

  const diasCortes = calendarDays(inicioCortes, nuevaFechaFin);
  const tarifaDiaria = dailyGrossRate(
    {
      ...contract,
      fechaFin: fechaFinActual.toISOString(),
    },
    horasPorDiaMap,
  );

  const montoAdicional =
    tarifaDiaria !== null ? Math.round(tarifaDiaria * diasCortes * 100) / 100 : 0;

  const effectivePeriod =
    periodoDias && periodoDias >= 1 ? Math.floor(periodoDias) : Math.max(1, diasCortes);

  const numCortes = diasCortes >= 1 ? Math.max(1, Math.ceil(diasCortes / effectivePeriod)) : 0;
  const cuts: ExtensionCutPreview[] = [];
  let cursor = new Date(inicioCortes);
  let elapsed = 0;

  for (let i = 1; i <= numCortes; i++) {
    const end = new Date(cursor);
    end.setUTCDate(end.getUTCDate() + effectivePeriod);
    if (end > nuevaFechaFin || i === numCortes) {
      end.setTime(nuevaFechaFin.getTime());
    }
    const dias = calendarDays(cursor, end);
    const monto =
      tarifaDiaria !== null
        ? amountForCumulativeDays(tarifaDiaria, elapsed, dias)
        : 0;

    cuts.push({
      numero: maxNumeroCorte + i,
      inicio: new Date(cursor),
      fin: new Date(end),
      dias,
      monto,
    });

    elapsed += dias;
    cursor = new Date(end);
  }

  return {
    fechaFinActual,
    nuevaFechaFin,
    inicioCortes,
    diasAdicionales,
    diasCortes,
    tarifaDiaria,
    montoAdicional,
    cortes: cuts,
  };
}

export function totalExtendedDays(contract: Pick<Contract, 'ampliaciones'>): number {
  return (contract.ampliaciones || []).reduce(
    (sum, a) => sum + (Number(a.diasAdicionales) || 0),
    0,
  );
}
