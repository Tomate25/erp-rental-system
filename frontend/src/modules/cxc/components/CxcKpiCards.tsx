import React from 'react';
import type { KpiTramoItem, MonedaTipo } from '../types/cxc.types';
import {
  DollarSign,
  AlertCircle,
  Clock,
  CheckCircle2,
  TrendingUp,
  AlertTriangle,
} from 'lucide-react';

interface CxcKpiCardsProps {
  kpis: KpiTramoItem[];
  totalCartera: number;
  totalDocumentos: number;
  moneda: MonedaTipo;
  onMonedaChange: (m: MonedaTipo) => void;
  tipoCambioBcn: number;
  avisoFaltaTasaBcn?: boolean;
}

export const CxcKpiCards: React.FC<CxcKpiCardsProps> = ({
  kpis,
  totalCartera,
  totalDocumentos,
  moneda,
  onMonedaChange,
  tipoCambioBcn,
  avisoFaltaTasaBcn,
}) => {
  const getTramoStyle = (id: string) => {
    switch (id) {
      case 'corriente':
        return {
          icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />,
          bar: 'bg-emerald-500',
          accent: 'border-t-emerald-500',
          pctText: 'text-emerald-700',
        };
      case '1_30':
        return {
          icon: <Clock className="w-4 h-4 text-[#1D2B4E] shrink-0" />,
          bar: 'bg-[#1D2B4E]',
          accent: 'border-t-[#1D2B4E]',
          pctText: 'text-[#1D2B4E]',
        };
      case '31_60':
        return {
          icon: <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />,
          bar: 'bg-amber-500',
          accent: 'border-t-amber-500',
          pctText: 'text-amber-700',
        };
      case '61_90':
        return {
          icon: <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />,
          bar: 'bg-amber-600',
          accent: 'border-t-amber-600',
          pctText: 'text-amber-800',
        };
      case '90_mas':
        return {
          icon: <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />,
          bar: 'bg-red-600',
          accent: 'border-t-red-600',
          pctText: 'text-red-700',
        };
      default:
        return {
          icon: <TrendingUp className="w-4 h-4 text-[#686B76] shrink-0" />,
          bar: 'bg-[#4A5568]',
          accent: 'border-t-[#4A5568]',
          pctText: 'text-[#1D2B4E]',
        };
    }
  };

  const formatMonto = (valor: number) => {
    const symbol = moneda === 'USD' ? '$' : 'C$';
    return `${symbol} ${valor.toLocaleString('es-NI', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  return (
    <div className="space-y-3">
      {/* Barra superior: TC Oficial BCN y selector de moneda */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-2.5 bg-white rounded-xl border border-[#DCE2EC] shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#F8FAFC] border border-[#DCE2EC] rounded-lg text-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-[#FDC62B] shrink-0" />
            <DollarSign className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0" />
            <span className="font-medium text-[#686B76]">TC Oficial BCN:</span>
            <span className="font-semibold text-[#1D2B4E] tabular-nums">
              1 USD = {tipoCambioBcn.toFixed(4)} NIO
            </span>
          </div>
          {avisoFaltaTasaBcn && (
            <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-md border border-amber-200 font-medium">
              (Tasa referencial BCN más reciente)
            </span>
          )}
        </div>

        {/* Toggle Moneda 1 Clic */}
        <div className="flex items-center justify-between sm:justify-end gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] hidden md:inline">
            Visualización:
          </span>
          <div
            className="inline-flex w-full sm:w-auto p-0.5 bg-[#F4F6F9] rounded-lg border border-[#DCE2EC]"
            role="group"
            aria-label="Moneda de visualización"
          >
            <button
              type="button"
              onClick={() => onMonedaChange('NIO')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                moneda === 'NIO'
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'text-[#686B76] hover:text-[#1D2B4E]'
              }`}
            >
              C$ Córdobas
            </button>
            <button
              type="button"
              onClick={() => onMonedaChange('USD')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                moneda === 'USD'
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'text-[#686B76] hover:text-[#1D2B4E]'
              }`}
            >
              $ Dólares (USD)
            </button>
          </div>
        </div>
      </div>

      {/* Grid compacto de KPIs por Tramo + Total Cartera */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        {kpis.map((kpi) => {
          const style = getTramoStyle(kpi.tramoId);
          return (
            <div
              key={kpi.tramoId}
              className={`px-3.5 py-3 rounded-xl bg-white border border-[#DCE2EC] border-t-2 ${style.accent} shadow-2xs hover:border-[#1D2B4E]/35 transition-colors`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] truncate">
                  {kpi.nombre}
                </span>
                {style.icon}
              </div>

              <div
                className="mt-1.5 text-base sm:text-lg font-bold tracking-tight text-[#1D2B4E] tabular-nums truncate"
                title={formatMonto(kpi.montoVisualizado)}
              >
                {formatMonto(kpi.montoVisualizado)}
              </div>

              <div className="flex items-center justify-between gap-1 mt-2 pt-2 border-t border-[#E5E8EE] text-[11px] tabular-nums">
                <span className={`font-semibold ${style.pctText}`}>
                  {kpi.porcentaje.toFixed(1)}%
                </span>
                <span className="text-[#686B76]">{kpi.cantidadDocumentos} doc(s)</span>
              </div>

              <div className="w-full bg-[#EEF2F8] h-1 rounded-full overflow-hidden mt-1.5">
                <div
                  className={`h-full rounded-full transition-all ${style.bar}`}
                  style={{ width: `${Math.min(100, Math.max(0, kpi.porcentaje))}%` }}
                />
              </div>
            </div>
          );
        })}

        {/* Tarjeta Total Cartera — BM Navy corporativo con acento Gold */}
        <div className="px-3.5 py-3 rounded-xl bg-[#1D2B4E] text-white border border-[#1D2B4E] shadow-2xs">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 truncate">
              Total Cartera
            </span>
            <TrendingUp className="w-4 h-4 text-[#FDC62B] shrink-0" />
          </div>

          <div
            className="mt-1.5 text-base sm:text-lg font-bold tracking-tight text-white tabular-nums truncate"
            title={formatMonto(totalCartera)}
          >
            {formatMonto(totalCartera)}
          </div>

          <div className="flex items-center justify-between gap-1 mt-2 pt-2 border-t border-white/15 text-[11px] tabular-nums">
            <span className="font-semibold text-[#FDC62B]">100.0%</span>
            <span className="text-slate-200">{totalDocumentos} documentos</span>
          </div>

          <div className="w-full bg-white/15 h-1 rounded-full overflow-hidden mt-1.5">
            <div className="h-full bg-[#FDC62B] rounded-full w-full" />
          </div>
        </div>
      </div>
    </div>
  );
};
