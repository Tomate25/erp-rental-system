import React from 'react';
import type { StatusCounts } from '../types/grouped-inventory.types';

interface StatusChipsProps {
  counts: StatusCounts;
  compact?: boolean;
  className?: string;
}

export const StatusChips: React.FC<StatusChipsProps> = ({
  counts,
  compact = false,
  className = '',
}) => {
  const { DISPONIBLE, ALQUILADO, RESERVADO, EN_REPARACION, BAJA } = counts;

  if (compact) {
    // Formato conciso con badges distintivos de estado: "3 disp · 2 rent · 1 rep"
    const parts: React.ReactNode[] = [];
    if (DISPONIBLE > 0) {
      parts.push(
        <span
          key="disp"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums bg-emerald-50 text-emerald-700 border border-emerald-200"
          title={`${DISPONIBLE} unidades disponibles en bodega`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" aria-hidden="true" />
          <span>{DISPONIBLE} disp</span>
        </span>
      );
    }
    if (ALQUILADO > 0) {
      parts.push(
        <span
          key="rent"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]"
          title={`${ALQUILADO} unidades alquiladas en obra`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#1D2B4E] shrink-0" aria-hidden="true" />
          <span>{ALQUILADO} rent</span>
        </span>
      );
    }
    if (RESERVADO > 0) {
      parts.push(
        <span
          key="res"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums bg-amber-50 text-amber-700 border border-amber-200"
          title={`${RESERVADO} unidades reservadas en cotización o contrato`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
          <span>{RESERVADO} res</span>
        </span>
      );
    }
    if (EN_REPARACION > 0) {
      parts.push(
        <span
          key="rep"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums bg-red-50 text-red-700 border border-red-200"
          title={`${EN_REPARACION} unidades en reparación o taller`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-red-600 shrink-0" aria-hidden="true" />
          <span>{EN_REPARACION} rep</span>
        </span>
      );
    }
    if (BAJA > 0) {
      parts.push(
        <span
          key="baja"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums bg-[#F8FAFC] text-[#686B76] border border-[#DCE2EC]"
          title={`${BAJA} unidades dadas de baja`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#686B76] shrink-0" aria-hidden="true" />
          <span>{BAJA} baja</span>
        </span>
      );
    }

    if (parts.length === 0) {
      return <span className="text-[#686B76] text-xs italic">Sin unidades</span>;
    }

    return (
      <div className={`flex flex-wrap items-center gap-1 text-xs ${className}`}>
        {parts.map((p, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <span className="text-[#DCE2EC] font-semibold" aria-hidden="true">·</span>}
            {p}
          </React.Fragment>
        ))}
      </div>
    );
  }

  // Formato chips completos individuales
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {DISPONIBLE > 0 && (
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular-nums bg-emerald-50 text-emerald-700 border border-emerald-200"
          title={`${DISPONIBLE} unidades disponibles`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" aria-hidden="true" />
          <span>{DISPONIBLE} Disponibles</span>
        </span>
      )}
      {ALQUILADO > 0 && (
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular-nums bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]"
          title={`${ALQUILADO} unidades alquiladas`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#1D2B4E] shrink-0" aria-hidden="true" />
          <span>{ALQUILADO} Alquilados</span>
        </span>
      )}
      {RESERVADO > 0 && (
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular-nums bg-amber-50 text-amber-700 border border-amber-200"
          title={`${RESERVADO} unidades reservadas`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
          <span>{RESERVADO} Reservados</span>
        </span>
      )}
      {EN_REPARACION > 0 && (
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular-nums bg-red-50 text-red-700 border border-red-200"
          title={`${EN_REPARACION} unidades en reparación`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-red-600 shrink-0" aria-hidden="true" />
          <span>{EN_REPARACION} En reparación</span>
        </span>
      )}
      {BAJA > 0 && (
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular-nums bg-[#F8FAFC] text-[#686B76] border border-[#DCE2EC]"
          title={`${BAJA} unidades dadas de baja`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#686B76] shrink-0" aria-hidden="true" />
          <span>{BAJA} De baja</span>
        </span>
      )}
    </div>
  );
};
