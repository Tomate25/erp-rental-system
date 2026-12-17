import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { getSalesRanking, getAllQuotations } from '../services/sales.api';
import type { AdvisorSalesStat, GlobalSalesTotals } from '../types/sales.types';
import type { Cotizacion } from '../../quotations/types/quotation.types';
import { EstadoCotizacionValues } from '../../quotations/types/quotation.types';
import { QuotationPrintView } from '../../quotations/components/QuotationPrintView';
import { getStoredUser } from '../../../shared/utils/auth-storage';
import {
  Trophy,
  Award,
  Users,
  Coins,
  Banknote,
  Percent,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  XCircle,
  Printer,
  Filter,
  ShieldCheck,
  Receipt,
  Calendar,
  Handshake,
  AlertTriangle,
  X,
  FileText,
} from 'lucide-react';

const WON_STATUSES = new Set<string>([
  EstadoCotizacionValues.ACEPTADA,
  'CONVERTIDA_A_CONTRATO',
  'FACTURADA',
]);

const PENDING_STATUSES = new Set<string>([
  EstadoCotizacionValues.BORRADOR,
  EstadoCotizacionValues.PENDIENTE,
  EstadoCotizacionValues.ENVIADA,
  EstadoCotizacionValues.VISTA,
]);

const REJECTED_STATUSES = new Set<string>([
  EstadoCotizacionValues.RECHAZADA,
  EstadoCotizacionValues.CANCELADA,
  EstadoCotizacionValues.VENCIDA,
]);

const buildMonthOptions = (count = 12): Array<{ value: string; label: string }> => {
  const options: Array<{ value: string; label: string }> = [
    { value: 'TODOS', label: 'Histórico completo' },
  ];
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('es-NI', { month: 'long', year: 'numeric' });
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const rawLabel = formatter.format(d);
    const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
    options.push({ value: `${yyyy}-${mm}`, label });
  }
  return options;
};

const getInitials = (name: string): string => {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BM';
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const getQuoteMonthKey = (q: Cotizacion): string => {
  const raw = q.fechaEmision || q.createdAt;
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

interface ResolvedQuoteAttribution {
  ownerId: string | null;
  ownerName: string;
  attendantId: string | null;
  attendantName: string | null;
  isSupport: boolean;
}

const resolveQuoteAttribution = (
  q: Cotizacion,
  advisorNameById: Map<string, string>,
): ResolvedQuoteAttribution => {
  const attendantId = q.asesorId || q.asesor?.id || null;
  const attendantName = q.asesor
    ? `${q.asesor.nombre} ${q.asesor.apellido}`.trim()
    : attendantId
      ? advisorNameById.get(attendantId) || null
      : null;

  const clientOwnerId = q.cliente?.vendedorId || null;
  const clientOwnerName = q.cliente?.vendedorAsignado
    ? `${q.cliente.vendedorAsignado.nombre} ${q.cliente.vendedorAsignado.apellido}`.trim()
    : clientOwnerId
      ? advisorNameById.get(clientOwnerId) || q.cliente?.vendedor || null
      : q.cliente?.vendedor || null;

  const ownerId = clientOwnerId || attendantId;
  const ownerName = clientOwnerName || attendantName || 'Sin titular asignado';
  const isSupport = Boolean(clientOwnerId && attendantId && clientOwnerId !== attendantId);

  return {
    ownerId,
    ownerName,
    attendantId,
    attendantName,
    isSupport,
  };
};

export const SalesDashboardPage: React.FC = () => {
  const [ranking, setRanking] = useState<AdvisorSalesStat[]>([]);
  const [globalTotals, setGlobalTotals] = useState<GlobalSalesTotals | null>(null);
  const [quotations, setQuotations] = useState<Cotizacion[]>([]);

  const [selectedMonth, setSelectedMonth] = useState<string>('TODOS');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filtros de cotizaciones y ordenamiento
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedAdvisor, setSelectedAdvisor] = useState<string>('ALL');
  const [onlySupport, setOnlySupport] = useState(false);
  const [sortBy, setSortBy] = useState<'VENTAS' | 'FACTURADO' | 'CONVERSION' | 'COTIZACIONES'>('VENTAS');

  // Vista de impresión
  const [printingQuotation, setPrintingQuotation] = useState<Cotizacion | null>(null);

  const monthOptions = useMemo(() => buildMonthOptions(12), []);
  const currentUser = getStoredUser<{ id?: string; roles?: unknown[] }>();

  const loadData = useCallback(async (mes: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [rankingData, quotesData] = await Promise.all([
        getSalesRanking(mes),
        getAllQuotations(),
      ]);
      setRanking(rankingData?.ranking || []);
      setGlobalTotals(rankingData?.globalTotals || null);
      setQuotations(quotesData || []);
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'No se pudieron cargar las métricas del ranking comercial.';
      setErrorMsg(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(selectedMonth);
  }, [selectedMonth, loadData]);

  const formatMoney = (val?: number) => {
    const amount = Number.isFinite(Number(val)) ? Number(val) : 0;
    return `C$ ${amount.toLocaleString('es-NI', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const advisorNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const adv of ranking) {
      map.set(adv.asesorId, adv.nombre);
    }
    return map;
  }, [ranking]);

  // Ordenar ranking según criterio elegido
  const sortedRanking = useMemo(() => {
    return [...ranking].sort((a, b) => {
      if (sortBy === 'VENTAS') {
        if (b.montoTotalVendido !== a.montoTotalVendido) {
          return b.montoTotalVendido - a.montoTotalVendido;
        }
        return (b.montoFacturado || 0) - (a.montoFacturado || 0);
      }
      if (sortBy === 'FACTURADO') {
        if ((b.montoFacturado || 0) !== (a.montoFacturado || 0)) {
          return (b.montoFacturado || 0) - (a.montoFacturado || 0);
        }
        return b.montoTotalVendido - a.montoTotalVendido;
      }
      if (sortBy === 'CONVERSION') {
        if (b.tasaConversion !== a.tasaConversion) return b.tasaConversion - a.tasaConversion;
        return b.montoTotalVendido - a.montoTotalVendido;
      }
      if (sortBy === 'COTIZACIONES') {
        if (b.totalCotizaciones !== a.totalCotizaciones) {
          return b.totalCotizaciones - a.totalCotizaciones;
        }
        return b.montoTotalVendido - a.montoTotalVendido;
      }
      return 0;
    });
  }, [ranking, sortBy]);

  const totalTeamSold = useMemo(
    () => sortedRanking.reduce((acc, item) => acc + (item.montoTotalVendido || 0), 0),
    [sortedRanking],
  );

  const top1 = sortedRanking[0];
  const top2 = sortedRanking[1];
  const top3 = sortedRanking[2];

  // Filtrado de cotizaciones con atribución por titular de cliente
  const filteredQuotations = useMemo(() => {
    let list = quotations;

    if (selectedMonth !== 'TODOS') {
      list = list.filter((q) => getQuoteMonthKey(q) === selectedMonth);
    }

    if (selectedStatus !== 'ALL') {
      if (selectedStatus === 'WON') {
        list = list.filter((q) => WON_STATUSES.has(q.estado));
      } else if (selectedStatus === 'PENDING') {
        list = list.filter((q) => PENDING_STATUSES.has(q.estado));
      } else if (selectedStatus === 'REJECTED') {
        list = list.filter((q) => REJECTED_STATUSES.has(q.estado));
      } else {
        list = list.filter((q) => q.estado === selectedStatus);
      }
    }

    if (selectedAdvisor !== 'ALL') {
      list = list.filter((q) => {
        const attr = resolveQuoteAttribution(q, advisorNameById);
        return attr.ownerId === selectedAdvisor;
      });
    }

    if (onlySupport) {
      list = list.filter((q) => resolveQuoteAttribution(q, advisorNameById).isSupport);
    }

    const q = searchQuery.toLowerCase().trim();
    if (q) {
      list = list.filter((item) => {
        const attr = resolveQuoteAttribution(item, advisorNameById);
        return (
          item.numeroCotizacion?.toLowerCase().includes(q) ||
          item.cliente?.nombre?.toLowerCase().includes(q) ||
          item.proyecto?.toLowerCase().includes(q) ||
          attr.ownerName.toLowerCase().includes(q) ||
          (attr.attendantName?.toLowerCase().includes(q) ?? false)
        );
      });
    }

    return list;
  }, [
    quotations,
    selectedMonth,
    selectedStatus,
    selectedAdvisor,
    onlySupport,
    searchQuery,
    advisorNameById,
  ]);

  const supportQuotesCount = useMemo(() => {
    return quotations.filter((q) => {
      if (selectedMonth !== 'TODOS' && getQuoteMonthKey(q) !== selectedMonth) return false;
      return resolveQuoteAttribution(q, advisorNameById).isSupport;
    }).length;
  }, [quotations, selectedMonth, advisorNameById]);

  const getStatusBadge = (estado: string) => {
    if (estado === 'FACTURADA') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold border border-emerald-200 whitespace-nowrap">
          <Receipt className="w-3 h-3" /> Facturada
        </span>
      );
    }
    if (estado === 'CONVERTIDA_A_CONTRATO' || estado === EstadoCotizacionValues.ACEPTADA) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold border border-emerald-200 whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3" /> Ganada
        </span>
      );
    }
    if (estado === EstadoCotizacionValues.EN_REVISION) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[11px] font-bold border border-sky-200 whitespace-nowrap">
          <Clock className="w-3 h-3" /> En Revisión
        </span>
      );
    }
    if (REJECTED_STATUSES.has(estado)) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[11px] font-bold border border-rose-200 whitespace-nowrap">
          <XCircle className="w-3 h-3" /> {estado === 'CANCELADA' ? 'Cancelada' : 'Rechazada'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11px] font-bold border border-amber-200 whitespace-nowrap">
        <Clock className="w-3 h-3" /> Pendiente
      </span>
    );
  };

  const selectedPeriodLabel =
    monthOptions.find((m) => m.value === selectedMonth)?.label || 'Histórico completo';

  if (printingQuotation) {
    return (
      <QuotationPrintView
        quotation={printingQuotation}
        onBack={() => setPrintingQuotation(null)}
      />
    );
  }

  return (
    <div className="space-y-6 animate-fadeIn max-w-7xl mx-auto pb-16">
      {/* Hero Corporativo BM */}
      <div className="rounded-3xl bg-[#1D2B4E] text-white p-6 sm:p-7 shadow-sm border border-[#1D2B4E] relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 w-72 h-72 rounded-full bg-[#FDC62B]/10 blur-3xl"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDC62B] text-[#1D2B4E] text-[11px] font-black tracking-wide uppercase">
                <Trophy className="w-3.5 h-3.5" />
                Ranking Comercial BM
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-white/90 text-[11px] font-semibold border border-white/15">
                <Banknote className="w-3.5 h-3.5 text-[#FDC62B]" />
                Córdobas (C$ NIO)
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-white/90 text-[11px] font-semibold border border-white/15">
                <Calendar className="w-3.5 h-3.5 text-[#FDC62B]" />
                {selectedPeriodLabel}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Ranking de Ventas y Rendimiento Comercial
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Seguimiento en vivo de ventas cerradas, facturación real y efectividad de conversión por vendedor titular de cartera.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-3 py-2">
              <Calendar className="w-4 h-4 text-[#FDC62B] shrink-0" />
              <select
                aria-label="Filtrar por período"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="bg-transparent text-white text-xs font-bold focus:outline-none cursor-pointer pr-1 [&>option]:text-[#1D2B4E]"
              >
                {monthOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => loadData(selectedMonth)}
              disabled={isLoading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FDC62B] hover:bg-[#eab31c] text-[#1D2B4E] text-xs font-black transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        </div>
      </div>

      {/* Banner de Regla de Propiedad del Cliente */}
      <div className="rounded-2xl bg-[#F8FAFC] border border-[#DCE2EC] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-[#1D2B4E]/10 text-[#1D2B4E] shrink-0 mt-0.5">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="text-xs text-[#334155] leading-relaxed">
            <span className="font-extrabold text-[#1D2B4E]">
              Regla de propiedad de cartera activa:{' '}
            </span>
            si un cliente pertenece a un vendedor y otro compañero lo atiende en su ausencia, el cliente conserva su titular y el{' '}
            <strong className="text-[#1D2B4E]">100% de la venta, facturación y comisión</strong>{' '}
            se acreditan al vendedor titular.
          </div>
        </div>
        {(globalTotals?.totalVentasPorApoyo || 0) > 0 && (
          <button
            type="button"
            onClick={() => setOnlySupport((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
              onlySupport
                ? 'bg-[#1D2B4E] text-[#FDC62B] border-[#1D2B4E]'
                : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
            }`}
          >
            <Handshake className="w-3.5 h-3.5" />
            {globalTotals?.totalVentasPorApoyo}{' '}
            {globalTotals?.totalVentasPorApoyo === 1
              ? 'venta por apoyo'
              : 'ventas por apoyo'}
          </button>
        )}
      </div>

      {/* Banner de error (sin alert nativo) */}
      {errorMsg && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-800 font-semibold">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="p-1 rounded-lg hover:bg-rose-100 text-rose-600 cursor-pointer"
            aria-label="Cerrar error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 5 Tarjetas KPI Ejecutivas */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-2xl border border-emerald-200 p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
              Ventas Cerradas
            </span>
            <div className="p-2 rounded-xl bg-emerald-600 text-white">
              <Trophy className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-xl font-black text-emerald-700 tabular-nums">
            {formatMoney(globalTotals?.montoGlobalVendido)}
          </p>
          <p className="text-[11px] text-emerald-700/80 font-semibold mt-1 tabular-nums">
            {globalTotals?.totalAprobadas || 0} cotizaciones ganadas
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE2EC] p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#1D2B4E]">
              Facturado Real
            </span>
            <div className="p-2 rounded-xl bg-[#1D2B4E] text-[#FDC62B]">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-xl font-black text-[#1D2B4E] tabular-nums">
            {formatMoney(globalTotals?.montoGlobalFacturado)}
          </p>
          <p className="text-[11px] text-[#64748B] font-semibold mt-1 tabular-nums">
            {globalTotals?.totalFacturasEmitidas || 0} facturas emitidas
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE2EC] p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Total Cotizado
            </span>
            <div className="p-2 rounded-xl bg-slate-100 text-[#1D2B4E]">
              <Coins className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-xl font-black text-[#1D2B4E] tabular-nums">
            {formatMoney(globalTotals?.montoGlobalCotizado)}
          </p>
          <p className="text-[11px] text-[#64748B] font-medium mt-1 tabular-nums">
            {globalTotals?.totalCotizaciones || 0} cotizaciones vigentes
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE2EC] p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Efectividad
            </span>
            <div className="p-2 rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
              <Percent className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-xl font-black text-[#1D2B4E] tabular-nums">
            {globalTotals?.tasaConversionPromedio || 0}%
          </p>
          <p className="text-[11px] text-[#64748B] font-medium mt-1 tabular-nums">
            {globalTotals?.totalPendientes || 0} en negociación
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE2EC] p-4 sm:p-5 shadow-2xs col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Equipo Activo
            </span>
            <div className="p-2 rounded-xl bg-slate-100 text-[#1D2B4E]">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-xl font-black text-[#1D2B4E] tabular-nums">
            {ranking.length}
          </p>
          <p className="text-[11px] text-[#64748B] font-medium mt-1 tabular-nums">
            {globalTotals?.totalVentasPorApoyo || 0} apoyos en ausencia
          </p>
        </div>
      </div>

      {/* Estado de carga inicial */}
      {isLoading && ranking.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#DCE2EC] p-14 text-center">
          <div className="w-9 h-9 border-3 border-[#1D2B4E] border-t-[#FDC62B] rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs font-semibold text-[#64748B]">
            Calculando ranking comercial por vendedor titular...
          </p>
        </div>
      ) : (
        <>
          {/* Podio de Honor Top 3 */}
          {top1 && (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-[#FDC62B]/20 text-[#1D2B4E]">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-[#1D2B4E]">
                      Podio de Honor: Top Vendedores
                    </h2>
                    <p className="text-[11px] text-[#64748B]">
                      Clasificación acreditada al titular de cada cliente
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs font-bold text-[#64748B]">
                  <span>Ordenar por:</span>
                  <select
                    aria-label="Ordenar ranking por"
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(
                        e.target.value as 'VENTAS' | 'FACTURADO' | 'CONVERSION' | 'COTIZACIONES',
                      )
                    }
                    className="bg-white border border-[#DCE2EC] rounded-xl px-3 py-1.5 text-xs text-[#1D2B4E] font-bold cursor-pointer focus:outline-none focus:border-[#1D2B4E]"
                  >
                    <option value="VENTAS">Mayor Monto Vendido (C$)</option>
                    <option value="FACTURADO">Mayor Monto Facturado (C$)</option>
                    <option value="CONVERSION">Mayor Tasa de Conversión (%)</option>
                    <option value="COTIZACIONES">Mayor Cantidad Cotizaciones</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
                {/* 2do Lugar (Plata) */}
                {top2 ? (
                  <div className="bg-white rounded-3xl p-5 border border-[#DCE2EC] shadow-xs relative flex flex-col justify-between order-2 md:order-1">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-black uppercase tracking-wider border border-slate-300">
                        <Award className="w-3 h-3" /> 2º Lugar · Plata
                      </span>
                      <span className="text-[11px] font-bold text-[#64748B] tabular-nums">
                        {top2.contratosGenerados} contratos
                      </span>
                    </div>

                    <div className="space-y-3.5">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-slate-100 text-[#1D2B4E] border border-slate-200 flex items-center justify-center font-black text-sm shrink-0">
                          {getInitials(top2.nombre)}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-black text-sm text-[#1D2B4E] truncate">
                            {top2.nombre}
                          </h3>
                          <p className="text-[11px] text-[#64748B] truncate">{top2.email}</p>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#DCE2EC]">
                        <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block">
                          Vendido Acreditado
                        </span>
                        <p className="text-lg font-black text-[#1D2B4E] tabular-nums mt-0.5">
                          {formatMoney(top2.montoTotalVendido)}
                        </p>
                        <span className="text-[11px] text-[#64748B] font-medium block mt-0.5 tabular-nums">
                          Facturado: {formatMoney(top2.montoFacturado)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                          <span className="text-[10px] text-[#64748B] block">Ganadas</span>
                          <strong className="text-[#1D2B4E] font-black tabular-nums">
                            {top2.cotizacionesAprobadas} / {top2.totalCotizaciones}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                          <span className="text-[10px] text-[#64748B] block">Conversión</span>
                          <strong className="text-[#1D2B4E] font-black tabular-nums">
                            {top2.tasaConversion}%
                          </strong>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="hidden md:block order-1" />
                )}

                {/* 1er Lugar (Oro BM Navy) */}
                <div className="bg-[#1D2B4E] text-white rounded-3xl p-6 border-2 border-[#FDC62B] shadow-md relative flex flex-col justify-between order-1 md:order-2">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#FDC62B] text-[#1D2B4E] text-[10px] font-black uppercase tracking-wider">
                      <Trophy className="w-3.5 h-3.5" /> 1º Lugar · Líder
                    </span>
                    <span className="text-[11px] font-bold text-[#FDC62B] tabular-nums">
                      {top1.contratosGenerados} contratos
                    </span>
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-center gap-3">
                      <div className="w-13 h-13 rounded-2xl bg-[#FDC62B] text-[#1D2B4E] flex items-center justify-center font-black text-base shrink-0 shadow-xs">
                        {getInitials(top1.nombre)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-black text-base text-white truncate">{top1.nombre}</h3>
                        <p className="text-[11px] text-slate-300 truncate">{top1.email}</p>
                        {top1.ventasAtendidasPorApoyo > 0 && (
                          <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-white/10 text-[#FDC62B] text-[10px] font-bold">
                            <Handshake className="w-3 h-3" />
                            Incluye {top1.ventasAtendidasPorApoyo} por apoyo
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-white/10 border border-white/15">
                      <span className="text-[10px] font-bold text-[#FDC62B] uppercase tracking-wider block">
                        Total Vendido Acreditado
                      </span>
                      <p className="text-2xl font-black text-white tabular-nums mt-0.5">
                        {formatMoney(top1.montoTotalVendido)}
                      </p>
                      <span className="text-[11px] text-slate-300 font-medium block mt-0.5 tabular-nums">
                        Facturado real: {formatMoney(top1.montoFacturado)} ({top1.facturasEmitidas}{' '}
                        fac.)
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                      <div className="p-2.5 rounded-xl bg-white/10 border border-white/10">
                        <span className="text-[10px] text-slate-300 block">Cierre de Ventas</span>
                        <strong className="text-white font-black tabular-nums">
                          {top1.cotizacionesAprobadas} de {top1.totalCotizaciones}
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white/10 border border-white/10">
                        <span className="text-[10px] text-slate-300 block">Tasa de Éxito</span>
                        <strong className="text-[#FDC62B] font-black text-sm tabular-nums">
                          {top1.tasaConversion}%
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3er Lugar (Bronce) */}
                {top3 ? (
                  <div className="bg-white rounded-3xl p-5 border border-[#DCE2EC] shadow-xs relative flex flex-col justify-between order-3">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[10px] font-black uppercase tracking-wider border border-amber-200">
                        <Award className="w-3 h-3" /> 3º Lugar · Bronce
                      </span>
                      <span className="text-[11px] font-bold text-[#64748B] tabular-nums">
                        {top3.contratosGenerados} contratos
                      </span>
                    </div>

                    <div className="space-y-3.5">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-900 border border-amber-200 flex items-center justify-center font-black text-sm shrink-0">
                          {getInitials(top3.nombre)}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-black text-sm text-[#1D2B4E] truncate">
                            {top3.nombre}
                          </h3>
                          <p className="text-[11px] text-[#64748B] truncate">{top3.email}</p>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#DCE2EC]">
                        <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block">
                          Vendido Acreditado
                        </span>
                        <p className="text-lg font-black text-[#1D2B4E] tabular-nums mt-0.5">
                          {formatMoney(top3.montoTotalVendido)}
                        </p>
                        <span className="text-[11px] text-[#64748B] font-medium block mt-0.5 tabular-nums">
                          Facturado: {formatMoney(top3.montoFacturado)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                          <span className="text-[10px] text-[#64748B] block">Ganadas</span>
                          <strong className="text-[#1D2B4E] font-black tabular-nums">
                            {top3.cotizacionesAprobadas} / {top3.totalCotizaciones}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                          <span className="text-[10px] text-[#64748B] block">Conversión</span>
                          <strong className="text-[#1D2B4E] font-black tabular-nums">
                            {top3.tasaConversion}%
                          </strong>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="hidden md:block order-3" />
                )}
              </div>
            </section>
          )}

          {/* Tabla Completa del Leaderboard */}
          <section className="bg-white rounded-3xl border border-[#DCE2EC] shadow-2xs overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-[#DCE2EC] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-[#1D2B4E]">
                  Tabla de Rendimiento Comercial
                </h2>
                <p className="text-xs text-[#64748B]">
                  Haz clic en un vendedor para filtrar sus cotizaciones en el registro inferior
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white border border-[#DCE2EC] text-xs font-bold text-[#1D2B4E] w-fit tabular-nums">
                <Users className="w-3.5 h-3.5 text-[#64748B]" />
                {sortedRanking.length} asesores evaluados
              </span>
            </div>

            {/* Vista móvil (< md): tarjetas */}
            <div className="md:hidden divide-y divide-[#DCE2EC]">
              {sortedRanking.map((item, index) => {
                const pos = index + 1;
                const share =
                  totalTeamSold > 0
                    ? Math.round((item.montoTotalVendido / totalTeamSold) * 1000) / 10
                    : 0;
                const isSelected = selectedAdvisor === item.asesorId;

                return (
                  <div
                    key={item.asesorId}
                    onClick={() =>
                      setSelectedAdvisor((prev) =>
                        prev === item.asesorId ? 'ALL' : item.asesorId,
                      )
                    }
                    className={`p-4 space-y-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#FDC62B]/10' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-full font-black text-xs inline-flex items-center justify-center shrink-0 ${
                            pos === 1
                              ? 'bg-[#FDC62B] text-[#1D2B4E]'
                              : pos === 2
                                ? 'bg-slate-200 text-slate-800'
                                : pos === 3
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-slate-100 text-[#64748B]'
                          }`}
                        >
                          {pos}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-black text-[#1D2B4E] truncate">
                            {item.nombre}
                          </p>
                          <p className="text-[11px] text-[#64748B] truncate">{item.email}</p>
                        </div>
                      </div>
                      <span className="text-xs font-black text-[#1D2B4E] bg-[#F8FAFC] border border-[#DCE2EC] px-2 py-0.5 rounded-lg tabular-nums">
                        {share}% cuota
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                        <span className="text-[10px] font-bold text-emerald-800 block">
                          Vendido
                        </span>
                        <span className="font-black text-emerald-700 tabular-nums">
                          {formatMoney(item.montoTotalVendido)}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                        <span className="text-[10px] font-bold text-[#64748B] block">
                          Facturado Real
                        </span>
                        <span className="font-black text-[#1D2B4E] tabular-nums">
                          {formatMoney(item.montoFacturado)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                      <span className="tabular-nums">
                        Ganadas: <strong className="text-[#1D2B4E]">{item.cotizacionesAprobadas}</strong>/{item.totalCotizaciones} ({item.tasaConversion}%)
                      </span>
                      {(item.ventasAtendidasPorApoyo > 0 || item.apoyosBrindados > 0) && (
                        <div className="flex flex-wrap gap-1">
                          {item.ventasAtendidasPorApoyo > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                              +{item.ventasAtendidasPorApoyo} por apoyo
                            </span>
                          )}
                          {item.apoyosBrindados > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 border border-sky-200 font-bold">
                              Apoyó {item.apoyosBrindados}x
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {sortedRanking.length === 0 && (
                <div className="p-10 text-center text-xs text-[#64748B]">
                  No se encontraron registros de ventas ni asesores comerciales para este período.
                </div>
              )}
            </div>

            {/* Vista escritorio (>= md): tabla B2B */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE2EC] bg-[#F8FAFC] text-[11px] font-extrabold text-[#64748B] uppercase tracking-wider">
                    <th className="py-3.5 px-4 text-center w-14">Pos</th>
                    <th className="py-3.5 px-4">Asesor Titular</th>
                    <th className="py-3.5 px-4 text-center">Ganadas / Cotiz.</th>
                    <th className="py-3.5 px-4">Conversión</th>
                    <th className="py-3.5 px-4">Participación</th>
                    <th className="py-3.5 px-4 text-right">Facturado Real</th>
                    <th className="py-3.5 px-4 text-right">Total Vendido</th>
                    <th className="py-3.5 px-4 text-right">Ticket Prom.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE2EC] text-xs">
                  {sortedRanking.map((item, index) => {
                    const pos = index + 1;
                    const isCurrent = currentUser?.id === item.asesorId;
                    const isSelected = selectedAdvisor === item.asesorId;
                    const share =
                      totalTeamSold > 0
                        ? Math.round((item.montoTotalVendido / totalTeamSold) * 1000) / 10
                        : 0;

                    return (
                      <tr
                        key={item.asesorId}
                        onClick={() =>
                          setSelectedAdvisor((prev) =>
                            prev === item.asesorId ? 'ALL' : item.asesorId,
                          )
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#FDC62B]/12'
                            : isCurrent
                              ? 'bg-[#F8FAFC]'
                              : 'hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <td className="py-3.5 px-4 text-center">
                          {pos === 1 ? (
                            <span className="w-7 h-7 rounded-full bg-[#FDC62B] text-[#1D2B4E] font-black text-xs inline-flex items-center justify-center shadow-2xs">
                              1
                            </span>
                          ) : pos === 2 ? (
                            <span className="w-7 h-7 rounded-full bg-slate-200 text-slate-800 font-black text-xs inline-flex items-center justify-center">
                              2
                            </span>
                          ) : pos === 3 ? (
                            <span className="w-7 h-7 rounded-full bg-amber-100 text-amber-900 font-black text-xs inline-flex items-center justify-center border border-amber-200">
                              3
                            </span>
                          ) : (
                            <span className="text-[#64748B] font-black text-xs tabular-nums">
                              #{pos}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs shrink-0 ${
                                pos === 1
                                  ? 'bg-[#1D2B4E] text-[#FDC62B]'
                                  : 'bg-slate-100 text-[#1D2B4E] border border-[#DCE2EC]'
                              }`}
                            >
                              {getInitials(item.nombre)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-extrabold text-[#1D2B4E]">
                                  {item.nombre}
                                </span>
                                {isCurrent && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#FDC62B] text-[#1D2B4E] text-[9px] font-black uppercase">
                                    Tú
                                  </span>
                                )}
                                {item.ventasAtendidasPorApoyo > 0 && (
                                  <span
                                    title="Ventas cerradas por otro compañero en ausencia del titular y acreditadas a este titular"
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold"
                                  >
                                    <Handshake className="w-2.5 h-2.5" />
                                    {item.ventasAtendidasPorApoyo} por apoyo
                                  </span>
                                )}
                                {item.apoyosBrindados > 0 && (
                                  <span
                                    title="Clientes de otros vendedores atendidos en apoyo por este asesor"
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold"
                                  >
                                    Apoyó {item.apoyosBrindados}x
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-[#64748B]">{item.email}</span>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-center tabular-nums">
                          <span className="font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                            {item.cotizacionesAprobadas}
                          </span>
                          <span className="text-[#64748B] font-semibold">
                            {' '}
                            / {item.totalCotizaciones}
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="space-y-1 w-28">
                            <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
                              <span className="text-[#1D2B4E]">{item.tasaConversion}%</span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  item.tasaConversion >= 60
                                    ? 'bg-emerald-500'
                                    : item.tasaConversion >= 30
                                      ? 'bg-[#FDC62B]'
                                      : 'bg-[#1D2B4E]/60'
                                }`}
                                style={{ width: `${Math.min(100, item.tasaConversion)}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="space-y-1 w-28">
                            <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
                              <span className="text-[#1D2B4E]">{share}%</span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#1D2B4E]"
                                style={{ width: `${Math.min(100, share)}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right tabular-nums">
                          <div className="font-bold text-[#1D2B4E]">
                            {formatMoney(item.montoFacturado)}
                          </div>
                          <div className="text-[10px] text-[#64748B]">
                            {item.facturasEmitidas}{' '}
                            {item.facturasEmitidas === 1 ? 'factura' : 'facturas'}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right font-black text-emerald-700 text-sm tabular-nums">
                          {formatMoney(item.montoTotalVendido)}
                        </td>

                        <td className="py-3.5 px-4 text-right text-[#334155] font-semibold tabular-nums">
                          {formatMoney(item.ticketPromedio)}
                        </td>
                      </tr>
                    );
                  })}

                  {sortedRanking.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-[#64748B]">
                        No se encontraron registros de ventas ni asesores comerciales para este período.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Registro Consolidado de Cotizaciones */}
          <section className="bg-white rounded-3xl border border-[#DCE2EC] shadow-2xs overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-[#DCE2EC] bg-[#F8FAFC] space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-black text-[#1D2B4E]">
                    Registro Consolidado de Cotizaciones
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Muestra el vendedor titular (quien acredita la venta) y si otro compañero atendió en ausencia
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white border border-[#DCE2EC] text-xs font-bold text-[#1D2B4E] w-fit tabular-nums">
                  <FileText className="w-3.5 h-3.5 text-[#64748B]" />
                  {filteredQuotations.length} resultados
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {/* Buscador */}
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Buscar folio, cliente, proyecto o vendedor..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 rounded-xl bg-white border border-[#DCE2EC] text-xs text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E]"
                  />
                </div>

                {/* Filtro por Titular */}
                <div className="flex items-center gap-1.5 bg-white border border-[#DCE2EC] px-3 py-2 rounded-xl text-xs">
                  <Users className="w-3.5 h-3.5 text-[#64748B]" />
                  <select
                    aria-label="Filtrar por vendedor titular"
                    value={selectedAdvisor}
                    onChange={(e) => setSelectedAdvisor(e.target.value)}
                    className="bg-transparent text-xs text-[#1D2B4E] font-bold focus:outline-none cursor-pointer"
                  >
                    <option value="ALL">Todos los Titulares</option>
                    {ranking.map((adv) => (
                      <option key={adv.asesorId} value={adv.asesorId}>
                        {adv.nombre}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Filtro por Estado */}
                <div className="flex items-center gap-1.5 bg-white border border-[#DCE2EC] px-3 py-2 rounded-xl text-xs">
                  <Filter className="w-3.5 h-3.5 text-[#64748B]" />
                  <select
                    aria-label="Filtrar por estado"
                    value={selectedStatus}
                    onChange={(e) => setSelectedStatus(e.target.value)}
                    className="bg-transparent text-xs text-[#1D2B4E] font-bold focus:outline-none cursor-pointer"
                  >
                    <option value="ALL">Todos los Estados</option>
                    <option value="WON">Ganadas / Contrato / Facturadas</option>
                    <option value="PENDING">Pendientes / Enviadas</option>
                    <option value={EstadoCotizacionValues.EN_REVISION}>En Revisión</option>
                    <option value="REJECTED">Rechazadas / Canceladas</option>
                  </select>
                </div>

                {/* Toggle solo apoyos */}
                {supportQuotesCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setOnlySupport((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      onlySupport
                        ? 'bg-[#1D2B4E] text-[#FDC62B] border-[#1D2B4E]'
                        : 'bg-white text-[#1D2B4E] border-[#DCE2EC] hover:bg-amber-50'
                    }`}
                  >
                    <Handshake className="w-3.5 h-3.5" />
                    Solo apoyos ({supportQuotesCount})
                  </button>
                )}

                {(selectedAdvisor !== 'ALL' ||
                  selectedStatus !== 'ALL' ||
                  onlySupport ||
                  searchQuery.trim() !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAdvisor('ALL');
                      setSelectedStatus('ALL');
                      setOnlySupport(false);
                      setSearchQuery('');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-[#64748B] hover:text-[#1D2B4E] hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Limpiar
                  </button>
                )}
              </div>
            </div>

            {/* Vista móvil (< md): tarjetas */}
            <div className="md:hidden divide-y divide-[#DCE2EC]">
              {filteredQuotations.map((q) => {
                const attr = resolveQuoteAttribution(q, advisorNameById);
                return (
                  <div key={q.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-black text-[#1D2B4E] text-sm">
                          {q.numeroCotizacion}
                          {q.version > 1 && (
                            <span className="ml-1 text-[10px] text-[#64748B] font-semibold">
                              v{q.version}
                            </span>
                          )}
                        </span>
                        <p className="font-bold text-xs text-[#1D2B4E] mt-0.5">
                          {q.cliente?.nombre || 'Cliente General'}
                        </p>
                      </div>
                      {getStatusBadge(q.estado)}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="space-y-1">
                        <div className="text-[11px] text-[#64748B]">
                          Titular:{' '}
                          <strong className="text-[#1D2B4E]">{attr.ownerName}</strong>
                        </div>
                        {attr.isSupport && attr.attendantName && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                            <Handshake className="w-3 h-3" />
                            Atendida por {attr.attendantName} (apoyo)
                          </span>
                        )}
                      </div>

                      <div className="text-right">
                        <div className="font-black text-sm text-[#1D2B4E] tabular-nums">
                          {formatMoney(q.total)}
                        </div>
                        <div className="text-[10px] text-[#64748B]">
                          {new Date(q.fechaEmision || q.createdAt).toLocaleDateString('es-NI')}
                        </div>
                      </div>
                    </div>

                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setPrintingQuotation(q)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DCE2EC] text-xs font-bold text-[#1D2B4E] hover:bg-[#F8FAFC] cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" /> Imprimir
                      </button>
                    </div>
                  </div>
                );
              })}

              {filteredQuotations.length === 0 && (
                <div className="p-10 text-center text-xs text-[#64748B]">
                  No se encontraron cotizaciones con los filtros seleccionados.
                </div>
              )}
            </div>

            {/* Vista escritorio (>= md): tabla B2B */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE2EC] bg-[#F8FAFC] text-[11px] font-extrabold text-[#64748B] uppercase tracking-wider">
                    <th className="py-3 px-4">Folio</th>
                    <th className="py-3 px-4">Cliente & Proyecto</th>
                    <th className="py-3 px-4">Titular (Acredita Comisión)</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4">Emisión</th>
                    <th className="py-3 px-4 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE2EC] text-xs">
                  {filteredQuotations.map((q) => {
                    const attr = resolveQuoteAttribution(q, advisorNameById);
                    return (
                      <tr key={q.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-3.5 px-4 font-black text-[#1D2B4E] whitespace-nowrap">
                          {q.numeroCotizacion}
                          {q.version > 1 && (
                            <span className="ml-1 text-[10px] text-[#64748B] font-semibold">
                              v{q.version}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <p className="font-bold text-[#1D2B4E]">
                            {q.cliente?.nombre || 'Cliente General'}
                          </p>
                          <span className="text-[11px] text-[#64748B]">
                            {q.proyecto || 'Sin proyecto especificado'}
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 rounded-lg bg-[#1D2B4E]/10 text-[#1D2B4E] text-[10px] font-black flex items-center justify-center shrink-0">
                                {getInitials(attr.ownerName)}
                              </span>
                              <span className="font-bold text-[#1D2B4E]">{attr.ownerName}</span>
                            </div>
                            {attr.isSupport && attr.attendantName && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                <Handshake className="w-3 h-3" />
                                Atendida por {attr.attendantName} (apoyo)
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right font-black text-[#1D2B4E] tabular-nums whitespace-nowrap">
                          {formatMoney(q.total)}
                        </td>

                        <td className="py-3.5 px-4">{getStatusBadge(q.estado)}</td>

                        <td className="py-3.5 px-4 text-[#64748B] tabular-nums whitespace-nowrap">
                          {new Date(q.fechaEmision || q.createdAt).toLocaleDateString('es-NI')}
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => setPrintingQuotation(q)}
                            title="Imprimir Cotización Oficial"
                            className="p-2 rounded-xl border border-[#DCE2EC] text-[#64748B] hover:text-[#1D2B4E] hover:border-[#1D2B4E] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {filteredQuotations.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-[#64748B]">
                        No se encontraron cotizaciones con los criterios seleccionados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
