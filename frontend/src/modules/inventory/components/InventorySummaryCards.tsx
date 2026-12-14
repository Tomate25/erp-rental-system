import React from 'react';
import type { InventorySummary } from '../types/grouped-inventory.types';
import { Package, CheckCircle2, Building2, CalendarClock, Wrench, TrendingUp } from 'lucide-react';

interface InventorySummaryCardsProps {
  summary: InventorySummary;
  className?: string;
}

export const InventorySummaryCards: React.FC<InventorySummaryCardsProps> = ({
  summary,
  className = '',
}) => {
  const {
    totalUnidades,
    porcentajeOcupacion,
    unidadesDisponibles,
    unidadesAlquiladas,
    unidadesReservadas,
    unidadesEnReparacion,
  } = summary;

  return (
    <div className={`grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 ${className}`}>
      {/* 1. Total Unidades */}
      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] leading-tight">
            Total Unidades
          </span>
          <span className="w-7 h-7 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] flex items-center justify-center shrink-0">
            <Package className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </div>
        <div>
          <div className="text-lg sm:text-xl font-bold text-[#1D2B4E] tracking-tight tabular-nums">
            {totalUnidades.toLocaleString('es-NI')}
          </div>
          <span className="text-[11px] text-[#686B76] block truncate">Flota completa registrada</span>
        </div>
      </div>

      {/* 2. Unidades Disponibles */}
      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] leading-tight">
            Disponibles en Bodega
          </span>
          <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/70 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </div>
        <div>
          <div className="text-lg sm:text-xl font-bold text-emerald-700 tracking-tight tabular-nums">
            {unidadesDisponibles.toLocaleString('es-NI')}
          </div>
          <span className="text-[11px] text-[#686B76] block truncate">Listas para despacho inmediato</span>
        </div>
      </div>

      {/* 3. En Uso / Rentadas en Obra */}
      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] leading-tight">
            En Uso / Rentadas
          </span>
          <span className="w-7 h-7 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] flex items-center justify-center shrink-0">
            <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </div>
        <div>
          <div className="text-lg sm:text-xl font-bold text-[#1D2B4E] tracking-tight tabular-nums">
            {unidadesAlquiladas.toLocaleString('es-NI')}
          </div>
          <span className="text-[11px] text-[#686B76] block truncate">Activas en obra con clientes</span>
        </div>
      </div>

      {/* 4. Reservadas (En cotizaciones / contratos) */}
      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] leading-tight">
            Reservadas
          </span>
          <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 border border-amber-200/80 flex items-center justify-center shrink-0">
            <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </div>
        <div>
          <div className="text-lg sm:text-xl font-bold text-amber-700 tracking-tight tabular-nums">
            {unidadesReservadas.toLocaleString('es-NI')}
          </div>
          <span className="text-[11px] text-[#686B76] block truncate">En cotización o por despachar</span>
        </div>
      </div>

      {/* 5. En Reparación / Mantenimiento */}
      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] leading-tight">
            En Reparación / Taller
          </span>
          <span className="w-7 h-7 rounded-lg bg-red-50 text-red-700 border border-red-200/80 flex items-center justify-center shrink-0">
            <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </div>
        <div>
          <div className="text-lg sm:text-xl font-bold text-red-700 tracking-tight tabular-nums">
            {unidadesEnReparacion.toLocaleString('es-NI')}
          </div>
          <span className="text-[11px] text-[#686B76] block truncate">Mantenimiento preventivo o avería</span>
        </div>
      </div>

      {/* 6. % Ocupación General */}
      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] border-b-2 border-b-[#FDC62B] shadow-2xs flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] leading-tight">
            % Ocupación General
          </span>
          <span className="w-7 h-7 rounded-lg bg-[#FEF0C7] text-[#1D2B4E] flex items-center justify-center shrink-0">
            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </div>
        <div>
          <div className="text-lg sm:text-xl font-bold text-[#1D2B4E] tracking-tight tabular-nums">
            {porcentajeOcupacion}%
          </div>
          <span className="text-[11px] text-[#686B76] block truncate tabular-nums">
            {(unidadesAlquiladas + unidadesReservadas).toLocaleString('es-NI')} rentadas + reservadas
          </span>
        </div>
      </div>
    </div>
  );
};
