import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  Navigation,
  Package,
  Search,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { EmptyState } from '../../../shared/components/EmptyState';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';

export interface InTransitDispatchesSectionProps {
  dispatches: any[];
  onConfirmDelivery: (despacho: any) => void;
  onPrintActa: (despacho: any) => void;
  canWrite?: boolean;
}

type TransitFilter = 'all' | 'delayed' | 'recent';

export type TransitSeverity = 'recent' | 'delayed' | 'critical';

export interface TransitTimingInfo {
  elapsedLabel: string;
  hours: number;
  severity: TransitSeverity;
  statusLabel: string;
}

export function getTransitTiming(
  fechaDespacho?: string | Date | null,
  nowMs: number = Date.now(),
): TransitTimingInfo {
  if (!fechaDespacho) {
    return {
      elapsedLabel: 'Sin fecha',
      hours: 0,
      severity: 'recent',
      statusLabel: 'En ruta',
    };
  }

  const parsedMs = new Date(fechaDespacho).getTime();
  if (Number.isNaN(parsedMs)) {
    return {
      elapsedLabel: 'Sin fecha',
      hours: 0,
      severity: 'recent',
      statusLabel: 'En ruta',
    };
  }

  const diffMs = Math.max(0, nowMs - parsedMs);
  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = diffMs / 3600000;

  let elapsedLabel: string;
  if (totalMinutes < 1) {
    elapsedLabel = 'Hace < 1 min';
  } else if (totalMinutes < 60) {
    elapsedLabel = `Hace ${totalMinutes} min`;
  } else if (totalMinutes < 24 * 60) {
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    elapsedLabel = m > 0 ? `Hace ${h}h ${m}m` : `Hace ${h}h`;
  } else {
    const d = Math.floor(totalMinutes / (24 * 60));
    const remH = Math.floor((totalMinutes % (24 * 60)) / 60);
    elapsedLabel = remH > 0 ? `Hace ${d}d ${remH}h` : `Hace ${d}d`;
  }

  if (hours > 24) {
    return {
      elapsedLabel,
      hours,
      severity: 'critical',
      statusLabel: 'Alerta > 24h · Cobro pausado',
    };
  }
  if (hours >= 4) {
    return {
      elapsedLabel,
      hours,
      severity: 'delayed',
      statusLabel: 'Sin confirmar > 4h',
    };
  }
  return {
    elapsedLabel,
    hours,
    severity: 'recent',
    statusLabel: 'En ruta',
  };
}

function formatDateTimeShort(value?: string | Date | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-NI', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function buildSearchHaystack(d: any): string {
  const parts: string[] = [
    d.codigo || '',
    d.actaEntregaData?.folio || '',
    d.contrato?.codigo || '',
    d.contrato?.cliente?.nombre || '',
    d.contrato?.cliente?.direccion || '',
    d.actaEntregaData?.direccionObra || '',
    d.actaEntregaData?.conductor || '',
    d.operadorNombre || '',
    d.actaEntregaData?.placaVehiculo || '',
    d.vehiculoEnvio || '',
    d.actaEntregaData?.recibidoPor || '',
  ];

  for (const it of d.items || []) {
    parts.push(
      formatEquipmentFullName(it.equipo, { includeCode: true, fallback: '' }),
      it.equipo?.codigo || '',
      it.equipo?.descripcion || '',
      it.equipo?.modelo || '',
      it.numeroSerie || '',
      it.equipo?.numeroSerie || '',
    );
  }

  return parts.join(' ').toLowerCase();
}

const SEVERITY_BADGE_CLASS: Record<TransitSeverity, string> = {
  recent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  delayed: 'bg-amber-50 text-amber-700 border-amber-200',
  critical: 'bg-red-50 text-red-700 border-red-200',
};

const SEVERITY_DOT_CLASS: Record<TransitSeverity, string> = {
  recent: 'bg-emerald-600',
  delayed: 'bg-amber-500',
  critical: 'bg-red-600',
};

export const InTransitDispatchesSection: React.FC<InTransitDispatchesSectionProps> = ({
  dispatches,
  onConfirmDelivery,
  onPrintActa,
  canWrite = true,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<TransitFilter>('all');

  const enrichedDispatches = useMemo(() => {
    const nowMs = Date.now();
    return dispatches
      .map((dispatch) => ({
        dispatch,
        timing: getTransitTiming(dispatch.fechaDespacho, nowMs),
        haystack: buildSearchHaystack(dispatch),
      }))
      .sort((a, b) => b.timing.hours - a.timing.hours);
  }, [dispatches]);

  const counts = useMemo(() => {
    let delayed = 0;
    let critical = 0;
    let recent = 0;
    for (const entry of enrichedDispatches) {
      if (entry.timing.hours >= 4) {
        delayed += 1;
        if (entry.timing.severity === 'critical') critical += 1;
      } else {
        recent += 1;
      }
    }
    return {
      all: enrichedDispatches.length,
      delayed,
      critical,
      recent,
    };
  }, [enrichedDispatches]);

  const filteredEntries = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return enrichedDispatches.filter(({ timing, haystack }) => {
      if (filter === 'delayed' && timing.hours < 4) return false;
      if (filter === 'recent' && timing.hours >= 4) return false;
      if (normalizedQuery && !haystack.includes(normalizedQuery)) return false;
      return true;
    });
  }, [enrichedDispatches, filter, searchQuery]);

  if (dispatches.length === 0) {
    return (
      <EmptyState
        icon={CheckCircle2}
        title="No hay despachos en tránsito"
        description="Todos los despachos emitidos ya cuentan con confirmación de entrega en obra o aún no hay viajes activos hacia sitio."
        tone="primary"
      />
    );
  }

  const delayedChipTone =
    filter === 'delayed'
      ? counts.critical > 0
        ? 'bg-red-700 text-white border-red-700'
        : 'bg-amber-600 text-white border-amber-600'
      : counts.critical > 0
        ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100/70'
        : counts.delayed > 0
          ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100/70'
          : 'bg-white text-[#686B76] border-[#DCE2EC] hover:bg-[#F8FAFC]';

  return (
    <div className="space-y-4 w-full">
      {/* Barra superior compacta de búsqueda y filtros rápidos */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xl">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="text"
            aria-label="Buscar despachos en tránsito"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por contrato, acta, cliente, equipo, serie, obra o chofer..."
            className="precision-input py-2 pl-9 pr-9 text-xs sm:text-sm"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtros rápidos de tránsito">
          <button
            type="button"
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
              filter === 'all'
                ? 'bg-[#1D2B4E] text-white border-[#1D2B4E]'
                : 'bg-white text-[#1D2B4E] border-[#DCE2EC] hover:bg-[#F8FAFC]'
            }`}
          >
            Todos ({counts.all})
          </button>

          <button
            type="button"
            onClick={() => setFilter('delayed')}
            aria-pressed={filter === 'delayed'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer tabular-nums ${delayedChipTone}`}
          >
            {counts.delayed > 0 && <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />}
            Con retraso (&gt; 4h) ({counts.delayed})
          </button>

          <button
            type="button"
            onClick={() => setFilter('recent')}
            aria-pressed={filter === 'recent'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
              filter === 'recent'
                ? 'bg-[#1D2B4E] text-white border-[#1D2B4E]'
                : 'bg-white text-[#686B76] border-[#DCE2EC] hover:bg-[#F8FAFC] hover:text-[#1D2B4E]'
            }`}
          >
            Recientes (&lt; 4h) ({counts.recent})
          </button>
        </div>
      </div>

      {/* Resultado vacío por filtro/búsqueda */}
      {filteredEntries.length === 0 ? (
        <EmptyState
          icon={Navigation}
          title="Sin despachos en tránsito para este criterio"
          description="Ajusta el término de búsqueda o cambia el filtro rápido para ver los despachos activos en ruta."
          tone="neutral"
        >
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setFilter('all');
            }}
            className="btn-precision-outline text-xs py-2 px-3.5 cursor-pointer"
          >
            Restablecer filtros
          </button>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredEntries.map(({ dispatch: d, timing }) => {
            const actaCode = d.codigo || d.actaEntregaData?.folio || 'Sin acta';
            const contractCode = d.contrato?.codigo || 'Sin contrato';
            const clientName = d.contrato?.cliente?.nombre || 'Cliente sin especificar';
            const address = d.actaEntregaData?.direccionObra || d.contrato?.cliente?.direccion || '';
            const driver = d.actaEntregaData?.conductor || d.operadorNombre || '';
            const vehicle = d.actaEntregaData?.placaVehiculo || d.vehiculoEnvio || '';
            const receiver = d.actaEntregaData?.recibidoPor || '';
            const items: any[] = Array.isArray(d.items) ? d.items : [];
            const totalUnits = items.reduce((acc, it) => acc + (Number(it.cantidad) || 1), 0);
            const hasLogisticsMeta = Boolean(address || driver || vehicle || receiver);
            const isCritical = timing.severity === 'critical';

            return (
              <article
                key={d.id}
                className={`bg-white border border-[#DCE2EC] border-l-4 ${
                  isCritical ? 'border-l-red-500' : 'border-l-[#FDC62B]'
                } rounded-2xl overflow-hidden flex flex-col justify-between shadow-2xs`}
              >
                <div className="p-4 space-y-3.5">
                  {/* 1. Cabecera */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#EEF2F8] border border-[#DCE2EC] font-mono text-[11px] font-semibold text-[#1D2B4E]">
                          {actaCode}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#686B76]">
                          {contractCode}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-[#1D2B4E] truncate" title={clientName}>
                        {clientName}
                      </h3>
                    </div>

                    <div className="flex flex-wrap sm:flex-col sm:items-end gap-1 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold tabular-nums ${SEVERITY_BADGE_CLASS[timing.severity]}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${SEVERITY_DOT_CLASS[timing.severity]}`}
                        />
                        {timing.statusLabel}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#686B76] tabular-nums">
                        <Clock aria-hidden="true" className="w-3 h-3" />
                        {timing.elapsedLabel}
                      </span>
                    </div>
                  </div>

                  {/* 2. Mini línea de ruta (3 pasos compactos) */}
                  <div className="rounded-xl border border-[#E5E8EE] bg-[#F8FAFC] px-3 py-2.5">
                    <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-2 text-[11px]">
                      <li className="flex items-start gap-2 min-w-0">
                        <span className="mt-0.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 shrink-0">
                          <CheckCircle2 aria-hidden="true" className="w-3 h-3" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-[#1D2B4E] leading-tight">Salida patio</p>
                          <p className="text-[#686B76] tabular-nums truncate">
                            {formatDateTimeShort(d.fechaDespacho)}
                          </p>
                        </div>
                      </li>

                      <li className="flex items-start gap-2 min-w-0 sm:border-l sm:border-[#DCE2EC] sm:pl-2.5">
                        <span
                          className={`mt-0.5 inline-flex items-center justify-center w-4 h-4 rounded-full shrink-0 ${
                            isCritical ? 'bg-red-100' : 'bg-[#FEF0C7]'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`w-2 h-2 rounded-full ${isCritical ? 'bg-red-600' : 'bg-[#D99B00]'}`}
                          />
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-[#1D2B4E] leading-tight">En tránsito</p>
                          <p className={`truncate font-medium ${isCritical ? 'text-red-700' : 'text-amber-700'}`}>
                            Cobro pausado
                          </p>
                        </div>
                      </li>

                      <li className="flex items-start gap-2 min-w-0 sm:border-l sm:border-[#DCE2EC] sm:pl-2.5">
                        <span className="mt-0.5 inline-flex items-center justify-center w-4 h-4 rounded-full border border-[#DCE2EC] bg-white shrink-0">
                          <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#DCE2EC]" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-[#686B76] leading-tight">Entrega en obra</p>
                          <p className="text-[#686B76] truncate">Activa cobro</p>
                        </div>
                      </li>
                    </ol>
                  </div>

                  {/* 3. Equipos a bordo */}
                  <div className="bg-[#F8FAFC] border border-[#E5E8EE] rounded-xl p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                        <Package aria-hidden="true" className="w-3.5 h-3.5 text-[#1D2B4E]" />
                        Equipos a bordo
                      </span>
                      <span className="text-[11px] font-semibold text-[#686B76] tabular-nums">
                        {totalUnits} u.
                      </span>
                    </div>

                    {items.length === 0 ? (
                      <p className="text-xs text-[#686B76]">Sin detalle de equipos registrados</p>
                    ) : (
                      <ul className="divide-y divide-[#E5E8EE]">
                        {items.map((it: any, idx: number) => {
                          const qty = Number(it.cantidad) || 1;
                          const equipName = formatEquipmentFullName(it.equipo, {
                            includeCode: true,
                            fallback: 'Equipo',
                          });
                          const serial = it.numeroSerie || it.equipo?.numeroSerie || '';
                          return (
                            <li
                              key={it.id || `${d.id}-item-${idx}`}
                              className="py-1.5 first:pt-0.5 last:pb-0 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs"
                            >
                              <div className="flex items-baseline gap-1.5 min-w-0">
                                <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] bg-white border border-[#DCE2EC] rounded px-1.5 py-0.25 tabular-nums shrink-0">
                                  {qty}x
                                </span>
                                <span className="font-medium text-[#1D2B4E] break-words">
                                  {equipName}
                                </span>
                              </div>
                              {serial && (
                                <span className="font-mono text-[11px] text-[#686B76] shrink-0">
                                  S/N: {serial}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  {/* 4. Datos de obra / transporte */}
                  {hasLogisticsMeta && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-[#686B76] pt-0.5">
                      {address && (
                        <div className="flex items-start gap-1.5 sm:col-span-2 min-w-0">
                          <MapPin aria-hidden="true" className="w-3.5 h-3.5 text-[#1D2B4E] mt-0.5 shrink-0" />
                          <span className="text-[#1D2B4E] break-words">{address}</span>
                        </div>
                      )}
                      {(driver || vehicle) && (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Truck aria-hidden="true" className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                          <span className="truncate">
                            {[driver, vehicle].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      )}
                      {receiver && (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <UserCheck aria-hidden="true" className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                          <span className="truncate">Receptor: {receiver}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 5. Footer de acciones */}
                <div className="bg-[#F8FAFC] border-t border-[#E5E8EE] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onPrintActa(d)}
                    className="btn-precision-outline text-xs py-2 px-3 cursor-pointer"
                  >
                    <FileText aria-hidden="true" className="w-3.5 h-3.5 text-[#1D2B4E]" />
                    Ver Acta
                  </button>

                  <button
                    type="button"
                    disabled={canWrite === false}
                    onClick={() => onConfirmDelivery(d)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1D2B4E] hover:bg-[#14203C] active:bg-[#0F182E] text-white font-semibold text-xs shadow-2xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#FDC62B] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    title={
                      canWrite === false
                        ? 'No tienes permisos de escritura para confirmar entregas'
                        : 'Confirmar llegada física en obra y activar el cobro'
                    }
                  >
                    <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5 text-[#FDC62B]" />
                    Confirmar en obra
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
