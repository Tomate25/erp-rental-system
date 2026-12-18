import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ShoppingBag,
  Truck,
  Package,
  Plus,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  CreditCard,
  RotateCcw,
  Ban,
  Calendar,
  RefreshCw,
  Building2,
  Receipt,
  ShieldCheck,
  X,
  Eye,
  FileText,
  Pencil,
  Printer,
} from 'lucide-react';
import {
  getResumenCompras,
  getComprasInsumos,
  getMaquinariaExterna,
  recibirCompraInsumo,
  anularCompraInsumo,
  registrarPagoCompraInsumo,
  devolverSubarriendo,
  registrarPagoSubarriendo,
} from '../services/purchases.api';
import { getProviders } from '../../providers/services/providers.api';
import { getInsumos } from '../../insumos/services/insumo.api';
import type { Provider } from '../../providers/types/provider.types';
import type { Insumo } from '../../insumos/types/insumo.types';
import type {
  CompraInsumo,
  EquipoExternoInventario,
  ResumenCompras,
  SubarriendoProveedor,
} from '../types/purchases.types';
import { CompraInsumoModal } from '../components/CompraInsumoModal';
import { SubarriendoModal } from '../components/SubarriendoModal';
import { EditMaquinariaExternaModal } from '../components/EditMaquinariaExternaModal';
import { PagoCompraModal } from '../components/PagoCompraModal';
import { CompraTransaccionPrintView } from '../components/CompraTransaccionPrintView';
import { formatCurrency, formatUnitCost } from '../../../shared/utils/formatters';
import { readTabFromUrl, syncTabToUrl } from '../../../shared/utils/module-navigation';

type PurchasesTab = 'maquinaria' | 'insumos';
const VALID_TABS: readonly PurchasesTab[] = ['maquinaria', 'insumos'];

const MODALIDAD_LABEL: Record<string, string> = {
  POR_DIA: 'Por Día',
  POR_HORA: 'Por Hora',
  POR_MES: 'Por Mes',
  MONTO_FIJO: 'Monto Fijo',
};

const formatDate = (value?: string | null): string => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  const isUtcMidnight =
    parsed.getUTCHours() === 0 &&
    parsed.getUTCMinutes() === 0 &&
    parsed.getUTCSeconds() === 0;
  return parsed.toLocaleDateString('es-NI', {
    timeZone: isUtcMidnight ? 'UTC' : 'America/Managua',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
};

const calcPeriodProgress = (startStr: string, endStr: string): number => {
  const start = new Date(startStr).getTime();
  const end = new Date(endStr).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 100;
  const pct = ((Date.now() - start) / (end - start)) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
};

export const PurchasesPage: React.FC = () => {
  const [activeTab, setActiveTabState] = useState<PurchasesTab>(() =>
    readTabFromUrl(VALID_TABS, 'maquinaria'),
  );
  const setActiveTab = (tab: PurchasesTab) => {
    setActiveTabState(tab);
    syncTabToUrl(tab);
  };

  const [resumen, setResumen] = useState<ResumenCompras | null>(null);
  const [compras, setCompras] = useState<CompraInsumo[]>([]);
  const [equiposExternos, setEquiposExternos] = useState<EquipoExternoInventario[]>([]);
  const [equiposInventario, setEquiposInventario] = useState<EquipoExternoInventario[]>([]);
  const [subarriendos, setSubarriendos] = useState<SubarriendoProveedor[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [insumos, setInsumos] = useState<Insumo[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [proveedorFilter, setProveedorFilter] = useState('');
  const [estadoCompraFilter, setEstadoCompraFilter] = useState('');
  const [estadoPagoFilter, setEstadoPagoFilter] = useState('');
  const [estadoSubFilter, setEstadoSubFilter] = useState('');

  // Modales externos
  const [isCompraModalOpen, setIsCompraModalOpen] = useState(false);
  const [isSubModalOpen, setIsSubModalOpen] = useState(false);
  const [selectedEquipoForSub, setSelectedEquipoForSub] =
    useState<EquipoExternoInventario | null>(null);
  const [editingEquipoExterno, setEditingEquipoExterno] = useState<{
    equipo: EquipoExternoInventario;
    subarriendo?: SubarriendoProveedor | null;
  } | null>(null);

  const [pagoTarget, setPagoTarget] = useState<{
    type: 'COMPRA' | 'SUBARRIENDO';
    id: string;
    title: string;
    subtitle: string;
    saldoPendiente: number;
  } | null>(null);

  // Modales internos (reemplazan window.confirm / window.prompt / window.alert)
  const [compraActionTarget, setCompraActionTarget] = useState<{
    action: 'RECIBIR' | 'ANULAR';
    compra: CompraInsumo;
  } | null>(null);
  const [compraActionLoading, setCompraActionLoading] = useState(false);
  const [compraActionError, setCompraActionError] = useState<string | null>(null);

  const [devolucionTarget, setDevolucionTarget] = useState<SubarriendoProveedor | null>(null);
  const [devolucionMonto, setDevolucionMonto] = useState('');
  const [devolucionFecha, setDevolucionFecha] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [devolucionDeshabilitar, setDevolucionDeshabilitar] = useState(true);
  const [devolucionObs, setDevolucionObs] = useState('');
  const [devolucionLoading, setDevolucionLoading] = useState(false);
  const [devolucionError, setDevolucionError] = useState<string | null>(null);

  const [detalleCompraTarget, setDetalleCompraTarget] = useState<CompraInsumo | null>(null);
  const [printingCompra, setPrintingCompra] = useState<CompraInsumo | null>(null);

  const showToast = useCallback((msg: string) => {
    setFeedback(msg);
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 5000);
    return () => clearTimeout(timer);
  }, [feedback]);

  // Cierre con tecla Escape para los modales internos
  useEffect(() => {
    const hasInternalModal = Boolean(
      compraActionTarget || devolucionTarget || detalleCompraTarget,
    );
    if (!hasInternalModal) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (compraActionTarget && !compraActionLoading) {
        setCompraActionTarget(null);
        setCompraActionError(null);
      } else if (devolucionTarget && !devolucionLoading) {
        setDevolucionTarget(null);
        setDevolucionError(null);
      } else if (detalleCompraTarget) {
        setDetalleCompraTarget(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    compraActionTarget,
    compraActionLoading,
    devolucionTarget,
    devolucionLoading,
    detalleCompraTarget,
  ]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [resData, cmpData, maqData, provData, insData] = await Promise.all([
        getResumenCompras(),
        getComprasInsumos({
          estado: estadoCompraFilter || undefined,
          estadoPago: estadoPagoFilter || undefined,
          proveedorId: proveedorFilter || undefined,
          search: searchTerm.trim() || undefined,
        }),
        getMaquinariaExterna({
          estado: estadoSubFilter || undefined,
          proveedorId: proveedorFilter || undefined,
          search: searchTerm.trim() || undefined,
        }),
        getProviders({ activo: true }),
        getInsumos({ activo: true }),
      ]);
      setResumen(resData);
      setCompras(cmpData);
      setEquiposExternos(maqData.equiposExternos);
      setEquiposInventario(
        maqData.equiposInventario?.length ? maqData.equiposInventario : maqData.equiposExternos,
      );
      setSubarriendos(maqData.subarriendos);
      setProviders(provData);
      setInsumos(insData);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Error al cargar el módulo de Compras.');
    } finally {
      setLoading(false);
    }
  }, [estadoCompraFilter, estadoPagoFilter, estadoSubFilter, proveedorFilter, searchTerm]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openCompraAction = (action: 'RECIBIR' | 'ANULAR', compra: CompraInsumo) => {
    setCompraActionError(null);
    setCompraActionTarget({ action, compra });
  };

  const handleConfirmCompraAction = async () => {
    if (!compraActionTarget) return;
    setCompraActionLoading(true);
    setCompraActionError(null);
    try {
      const { action, compra } = compraActionTarget;
      if (action === 'RECIBIR') {
        await recibirCompraInsumo(compra.id);
        showToast(`Compra ${compra.codigo} recibida en bodega con éxito.`);
      } else {
        await anularCompraInsumo(compra.id);
        showToast(`Compra ${compra.codigo} anulada correctamente.`);
      }
      setCompraActionTarget(null);
      await loadAll();
    } catch (err: any) {
      setCompraActionError(
        err.response?.data?.message || 'No se pudo completar la operación solicitada.',
      );
    } finally {
      setCompraActionLoading(false);
    }
  };

  const openDevolucionModal = (sub: SubarriendoProveedor) => {
    setDevolucionTarget(sub);
    setDevolucionMonto(String(Number(sub.montoFinal ?? sub.montoEstimado ?? 0)));
    setDevolucionFecha(new Date().toISOString().slice(0, 10));
    setDevolucionDeshabilitar(true);
    setDevolucionObs('');
    setDevolucionError(null);
  };

  const handleConfirmDevolucion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!devolucionTarget) return;
    const montoFinal = Number(devolucionMonto);
    if (devolucionMonto.trim() === '' || Number.isNaN(montoFinal) || montoFinal < 0) {
      setDevolucionError('Ingresa un monto final válido (mayor o igual a C$ 0.00).');
      return;
    }
    const yaPagado = Number(devolucionTarget.montoPagado || 0);
    if (montoFinal + 0.01 < yaPagado) {
      setDevolucionError(
        `El monto final no puede ser menor al monto ya pagado (${formatCurrency(yaPagado)}).`,
      );
      return;
    }
    if (devolucionFecha && devolucionTarget.fechaInicio) {
      const inicioDia = new Date(devolucionTarget.fechaInicio).toISOString().slice(0, 10);
      if (devolucionFecha < inicioDia) {
        setDevolucionError(
          `La fecha de devolución no puede ser anterior a la fecha de inicio (${inicioDia}).`,
        );
        return;
      }
    }

    setDevolucionLoading(true);
    setDevolucionError(null);
    try {
      await devolverSubarriendo(devolucionTarget.id, {
        montoFinal,
        fechaDevolucionReal: devolucionFecha || undefined,
        deshabilitarParaRenta: devolucionDeshabilitar,
        observaciones: devolucionObs.trim() || undefined,
      });
      showToast(
        `Maquinaria ${devolucionTarget.codigo} devuelta al proveedor${
          devolucionDeshabilitar ? ' y deshabilitada para renta' : ''
        }.`,
      );
      setDevolucionTarget(null);
      await loadAll();
    } catch (err: any) {
      const msg = err.response?.data?.message;
      setDevolucionError(
        Array.isArray(msg) ? msg.join(' · ') : msg || 'No se pudo registrar la devolución.',
      );
    } finally {
      setDevolucionLoading(false);
    }
  };

  const totalEquiposSinPeriodo = useMemo(
    () => equiposExternos.filter((e) => !e.subarriendos || e.subarriendos.length === 0).length,
    [equiposExternos],
  );

  const totalEquiposConPeriodo = equiposExternos.length - totalEquiposSinPeriodo;

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      proveedorFilter ||
      (activeTab === 'maquinaria'
        ? estadoSubFilter
        : estadoCompraFilter || estadoPagoFilter),
  );

  const clearFilters = () => {
    setSearchTerm('');
    setProveedorFilter('');
    setEstadoSubFilter('');
    setEstadoCompraFilter('');
    setEstadoPagoFilter('');
  };

  if (printingCompra) {
    return (
      <CompraTransaccionPrintView
        compra={printingCompra}
        onBack={() => setPrintingCompra(null)}
      />
    );
  }

  return (
    <div className="w-full space-y-4 pb-8 font-sans">
      {/* Header Corporativo Compacto BM */}
      <header className="bg-white border border-[#DCE2EC] rounded-2xl px-4 sm:px-5 py-4 shadow-2xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-[#1D2B4E] tracking-tight">
                Compras y Subarriendo de Maquinaria
              </h1>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FDC62B]" />
                Proveedores · Flota Externa · Insumos
              </span>
            </div>
            <p className="text-xs text-[#686B76] mt-0.5">
              Control de maquinaria prestada o subarrendada desde Inventario y órdenes de compra
              para Bodega de Insumos.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="btn-precision-outline text-xs px-3 py-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedEquipoForSub(null);
              setIsSubModalOpen(true);
            }}
            className="btn-precision-primary text-xs px-3.5 py-2 cursor-pointer"
          >
            <Truck className="w-4 h-4 text-[#FDC62B]" />
            <span>Registrar Maquinaria Externa</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCompraModalOpen(true)}
            className="btn-precision-tertiary text-xs px-3.5 py-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva Compra de Insumos</span>
          </button>
        </div>
      </header>

      {/* KPIs Compactos (4 columnas) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs flex items-start justify-between gap-2.5">
          <div className="min-w-0 space-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block truncate">
              Maquinaria Externa
            </span>
            <p className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
              {resumen?.equiposExternosInventario ?? equiposExternos.length}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#686B76] tabular-nums">
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                {resumen?.subarriendosActivos ?? 0} activos
              </span>
              {(resumen?.subarriendosPorVencer ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 font-medium text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">
                  {resumen?.subarriendosPorVencer} por vencer
                </span>
              )}
            </div>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs flex items-start justify-between gap-2.5">
          <div className="min-w-0 space-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block truncate">
              Compras de Insumos
            </span>
            <p className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums truncate">
              {formatCurrency(resumen?.totalCompradoInsumos ?? 0)}
            </p>
            <span className="text-[11px] text-[#686B76] block truncate tabular-nums">
              {resumen?.totalComprasInsumos ?? 0} órdenes recibidas en bodega
            </span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] flex items-center justify-center shrink-0">
            <Package className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs flex items-start justify-between gap-2.5">
          <div className="min-w-0 space-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block truncate">
              CxP Insumos a Crédito
            </span>
            <p className="text-lg sm:text-xl font-bold tracking-tight text-amber-700 tabular-nums truncate">
              {formatCurrency(resumen?.saldoPendienteCompras ?? 0)}
            </p>
            <span className="text-[11px] text-[#686B76] block truncate">
              Pendiente a proveedores de insumos
            </span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
            <Receipt className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#1D2B4E] border border-[#1D2B4E] text-white rounded-xl px-4 py-3 shadow-2xs flex items-start justify-between gap-2.5">
          <div className="min-w-0 space-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 block truncate">
              CxP Total Proveedores
            </span>
            <p className="text-lg sm:text-xl font-bold tracking-tight text-[#FDC62B] tabular-nums truncate">
              {formatCurrency(resumen?.cxpTotalProveedoresCompras ?? 0)}
            </p>
            <span className="text-[11px] text-slate-300 block truncate tabular-nums">
              Subarriendos: {formatCurrency(resumen?.saldoPendienteSubarriendos ?? 0)}
            </span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-white/10 text-[#FDC62B] flex items-center justify-center shrink-0">
            <CreditCard className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Banners Inline de Feedback y Error */}
      {feedback && (
        <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-xl flex items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Cerrar notificación"
            className="p-1 text-emerald-700 hover:bg-emerald-100 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span className="font-medium">{error}</span>
          </div>
          <button
            type="button"
            onClick={loadAll}
            className="px-2.5 py-1 bg-white border border-red-200 text-red-700 hover:bg-red-100 rounded-lg font-semibold shrink-0 cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Barra de Pestañas + Buscador + Filtros */}
      <div className="bg-white border border-[#DCE2EC] rounded-2xl p-3 shadow-2xs space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Pestañas con scroll horizontal en móvil */}
          <div className="overflow-x-auto -mx-1 px-1">
            <div className="inline-flex items-center gap-1 bg-[#F4F6F9] p-1 rounded-xl border border-[#E5E8EE] min-w-max">
              <button
                type="button"
                onClick={() => setActiveTab('maquinaria')}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'maquinaria'
                    ? 'bg-[#1D2B4E] text-white shadow-xs'
                    : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-white/70'
                }`}
              >
                <Truck
                  className={`w-4 h-4 ${
                    activeTab === 'maquinaria' ? 'text-[#FDC62B]' : 'text-[#686B76]'
                  }`}
                />
                <span>Maquinaria de Proveedores</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                    activeTab === 'maquinaria'
                      ? 'bg-white/15 text-[#FDC62B]'
                      : 'bg-[#E5E8EE] text-[#1D2B4E]'
                  }`}
                >
                  {equiposExternos.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('insumos')}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'insumos'
                    ? 'bg-[#1D2B4E] text-white shadow-xs'
                    : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-white/70'
                }`}
              >
                <Package
                  className={`w-4 h-4 ${
                    activeTab === 'insumos' ? 'text-[#FDC62B]' : 'text-[#686B76]'
                  }`}
                />
                <span>Compras de Insumos</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                    activeTab === 'insumos'
                      ? 'bg-white/15 text-[#FDC62B]'
                      : 'bg-[#E5E8EE] text-[#1D2B4E]'
                  }`}
                >
                  {compras.length}
                </span>
              </button>
            </div>
          </div>

          {/* Buscador y Filtros Responsivos */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2">
            <div className="relative sm:col-span-2 lg:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76] pointer-events-none" />
              <input
                type="text"
                placeholder="Buscar código, proveedor, factura..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-8 py-2 text-xs text-[#1D2B4E] placeholder-[#686B76] border border-[#DCE2EC] rounded-xl bg-[#F8FAFC] focus:bg-white focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={proveedorFilter}
              onChange={(e) => setProveedorFilter(e.target.value)}
              aria-label="Filtrar por proveedor"
              className="px-3 py-2 text-xs font-medium text-[#1D2B4E] border border-[#DCE2EC] rounded-xl bg-[#F8FAFC] focus:bg-white focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
            >
              <option value="">Todos los proveedores</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>

            {activeTab === 'maquinaria' ? (
              <select
                value={estadoSubFilter}
                onChange={(e) => setEstadoSubFilter(e.target.value)}
                aria-label="Filtrar estado de períodos"
                className="px-3 py-2 text-xs font-medium text-[#1D2B4E] border border-[#DCE2EC] rounded-xl bg-[#F8FAFC] focus:bg-white focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
              >
                <option value="">Todos los períodos</option>
                <option value="ACTIVO">Solo Activos</option>
                <option value="DEVUELTO">Solo Devueltos</option>
              </select>
            ) : (
              <>
                <select
                  value={estadoCompraFilter}
                  onChange={(e) => setEstadoCompraFilter(e.target.value)}
                  aria-label="Filtrar estado de compra"
                  className="px-3 py-2 text-xs font-medium text-[#1D2B4E] border border-[#DCE2EC] rounded-xl bg-[#F8FAFC] focus:bg-white focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                >
                  <option value="">Todos los estados</option>
                  <option value="RECIBIDA">Recibidas</option>
                  <option value="BORRADOR">Borradores</option>
                  <option value="ANULADA">Anuladas</option>
                </select>
                <select
                  value={estadoPagoFilter}
                  onChange={(e) => setEstadoPagoFilter(e.target.value)}
                  aria-label="Filtrar estado de pago"
                  className="px-3 py-2 text-xs font-medium text-[#1D2B4E] border border-[#DCE2EC] rounded-xl bg-[#F8FAFC] focus:bg-white focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                >
                  <option value="">Todo estado pago</option>
                  <option value="PENDIENTE">Pendientes</option>
                  <option value="PARCIAL">Parciales</option>
                  <option value="PAGADO">Pagadas</option>
                </select>
              </>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-semibold text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#F4F6F9] rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Contenido Principal */}
      {loading ? (
        <div className="bg-white border border-[#DCE2EC] rounded-2xl p-12 text-center shadow-2xs">
          <div className="w-7 h-7 border-3 border-[#1D2B4E] border-t-[#FDC62B] rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs font-medium text-[#686B76]">
            Cargando información de compras y maquinaria externa...
          </p>
        </div>
      ) : activeTab === 'maquinaria' ? (
        <div className="space-y-4">
          {/* SECCIÓN 1: EQUIPOS DE PROVEEDORES EN INVENTARIO */}
          <section className="bg-white border border-[#DCE2EC] rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E8EE] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#1D2B4E]" />
                  <span>Equipos en Inventario Clasificados &quot;De Proveedor&quot;</span>
                </h2>
                <p className="text-xs text-[#686B76] mt-0.5 tabular-nums">
                  {totalEquiposConPeriodo} con período activo · {totalEquiposSinPeriodo} pendientes
                  de asignar período de préstamo o subarriendo.
                </p>
              </div>
            </div>

            {equiposExternos.length === 0 ? (
              <div className="p-8 text-center bg-[#F8FAFC] rounded-xl border border-[#E5E8EE] space-y-1.5">
                <Truck className="w-7 h-7 text-[#686B76] mx-auto" />
                <p className="text-xs font-semibold text-[#1D2B4E]">
                  No hay maquinaria clasificada &quot;De proveedor&quot; en Inventario
                </p>
                <p className="text-[11px] text-[#686B76] max-w-md mx-auto">
                  Cuando registres o clasifiques un equipo como &quot;Proveedor (préstamo /
                  subalquiler)&quot; en Inventario, o lo registres desde el botón superior,
                  aparecerá aquí automáticamente.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {equiposExternos.map((eq) => {
                  const periodoActivo = eq.subarriendos?.[0];
                  const contratoCliente = eq.detallesContrato?.[0]?.contrato;
                  const provNombre =
                    eq.proveedor?.nombre || eq.proveedorNombre || 'Proveedor externo';
                  const progreso = periodoActivo
                    ? calcPeriodProgress(
                        periodoActivo.fechaInicio,
                        periodoActivo.fechaFinEstimada,
                      )
                    : 0;

                  return (
                    <div
                      key={eq.id}
                      className={`p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                        periodoActivo
                          ? 'bg-white border-[#DCE2EC] hover:border-[#1D2B4E]/35'
                          : 'bg-[#F8FAFC] border-amber-200/80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {eq.codigo && (
                              <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#1D2B4E] text-white">
                                {eq.codigo}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                eq.disponibleParaRenta
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-[#F4F6F9] text-[#686B76] border-[#DCE2EC]'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  eq.disponibleParaRenta ? 'bg-emerald-600' : 'bg-[#686B76]'
                                }`}
                              />
                              {eq.disponibleParaRenta ? 'Disponible p/ Renta' : 'No Promovible'}
                            </span>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EEF2F8] text-[#1D2B4E]">
                              {eq.estado}
                            </span>
                          </div>

                          <h3 className="text-sm font-semibold text-[#1D2B4E] truncate">
                            {eq.modelo}
                          </h3>
                          <p className="text-[11px] text-[#686B76] truncate">
                            {eq.categoria?.nombre || 'Equipo'} · {eq.marca?.nombre || 'S/M'}
                            {eq.numeroSerie ? ` · S/N: ${eq.numeroSerie}` : ''}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                            Tarifa Prov.
                          </span>
                          <span className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                            {eq.precioProveedor != null
                              ? formatCurrency(Number(eq.precioProveedor))
                              : '—'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-[#F8FAFC] px-3 py-2 rounded-lg border border-[#E5E8EE]">
                        <span className="font-semibold text-[#1D2B4E] flex items-center gap-1.5 min-w-0 truncate">
                          <Building2 className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                          <span className="truncate">{provNombre}</span>
                        </span>
                        {contratoCliente && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] font-semibold text-[10px] shrink-0">
                            <ShieldCheck className="w-3 h-3" /> {contratoCliente.codigo}
                          </span>
                        )}
                      </div>

                      {periodoActivo ? (
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] tabular-nums">
                            <span className="font-mono font-semibold text-emerald-700 flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" /> {periodoActivo.codigo}
                            </span>
                            <span className="text-[#686B76]">
                              {formatDate(periodoActivo.fechaInicio)} →{' '}
                              <strong className="text-[#1D2B4E]">
                                {formatDate(periodoActivo.fechaFinEstimada)}
                              </strong>
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-[#EEF2F8] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                progreso >= 90 ? 'bg-amber-500' : 'bg-emerald-600'
                              }`}
                              style={{ width: `${progreso}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 font-medium">
                          Sin período de préstamo/renta asignado con el proveedor.
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingEquipoExterno({
                              equipo: eq,
                              subarriendo: periodoActivo ?? null,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-white hover:bg-[#FFFDF5] text-[#1D2B4E] border border-[#DCE2EC] hover:border-[#D99B00] transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#D99B00]" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedEquipoForSub(eq);
                            setIsSubModalOpen(true);
                          }}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                            periodoActivo
                              ? 'bg-[#F4F6F9] hover:bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]'
                              : 'bg-[#1D2B4E] hover:bg-[#14203C] text-white'
                          }`}
                        >
                          {periodoActivo ? '+ Nuevo Período' : 'Asignar Período'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* SECCIÓN 2: CONTROL DE PERÍODOS CON PROVEEDORES */}
          <section className="bg-white border border-[#DCE2EC] rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#E5E8EE] bg-[#F8FAFC] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#1D2B4E] tabular-nums">
                  Control de Períodos con Proveedores ({subarriendos.length})
                </h2>
                <p className="text-xs text-[#686B76] mt-0.5">
                  Seguimiento de vencimientos, devoluciones y liquidación de cuentas por pagar al
                  proveedor.
                </p>
              </div>
            </div>

            {subarriendos.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#686B76]">
                Aún no hay períodos registrados. Haz clic en{' '}
                <strong className="text-[#1D2B4E]">Asignar Período</strong> sobre un equipo externo
                arriba o en{' '}
                <strong className="text-[#1D2B4E]">Registrar Maquinaria Externa</strong>.
              </div>
            ) : (
              <>
                {/* Desktop: Tabla B2B */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                        <th className="py-2.5 px-4">Código / Ref</th>
                        <th className="py-2.5 px-4">Maquinaria &amp; Tarifa</th>
                        <th className="py-2.5 px-4">Proveedor</th>
                        <th className="py-2.5 px-4">Período y Vigencia</th>
                        <th className="py-2.5 px-4 text-right">Liquidación</th>
                        <th className="py-2.5 px-4 text-center">Estado</th>
                        <th className="py-2.5 px-4 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E8EE]">
                      {subarriendos.map((sub) => {
                        const base = Number(sub.montoFinal ?? sub.montoEstimado ?? 0);
                        const pagado = Number(sub.montoPagado || 0);
                        const saldo = Math.max(0, base - pagado);
                        const pctPago =
                          base > 0 ? Math.min(100, Math.round((pagado / base) * 100)) : 100;
                        return (
                          <tr key={sub.id} className="hover:bg-[#F8FAFC] transition-colors">
                            <td className="py-3 px-4 font-mono">
                              <div className="font-semibold text-[#1D2B4E]">{sub.codigo}</div>
                              {sub.referenciaDocumento && (
                                <div className="text-[11px] text-[#686B76]">
                                  Doc: {sub.referenciaDocumento}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#1D2B4E]">
                                {sub.equipo?.codigo ? `[${sub.equipo.codigo}] ` : ''}
                                {sub.equipo?.modelo || 'Equipo'}
                              </div>
                              <div className="text-[11px] text-[#686B76] tabular-nums">
                                {MODALIDAD_LABEL[sub.modalidad] || sub.modalidad} ·{' '}
                                <span className="font-semibold text-[#1D2B4E]">
                                  {formatCurrency(Number(sub.tarifaProveedor))}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 font-medium text-[#1D2B4E]">
                              {sub.proveedorNombre}
                            </td>
                            <td className="py-3 px-4 text-[11px] space-y-1 tabular-nums">
                              <div className="text-[#1D2B4E]">
                                {formatDate(sub.fechaInicio)} → {formatDate(sub.fechaFinEstimada)}
                              </div>
                              {sub.vencido && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200">
                                  <AlertTriangle className="w-3 h-3" /> Vencido (
                                  {Math.abs(sub.diasRestantes || 0)}d)
                                </span>
                              )}
                              {sub.porVencer && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                  <Clock className="w-3 h-3" /> Vence en {sub.diasRestantes}d
                                </span>
                              )}
                              {sub.fechaDevolucionReal && (
                                <div className="text-[10px] text-emerald-700 font-medium">
                                  Devuelto: {formatDate(sub.fechaDevolucionReal)}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right space-y-1 tabular-nums">
                              <div className="font-semibold text-[#1D2B4E]">
                                {formatCurrency(base)}
                              </div>
                              <div className="w-24 ml-auto h-1.5 bg-[#EEF2F8] rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-600 rounded-full"
                                  style={{ width: `${pctPago}%` }}
                                />
                              </div>
                              <div className="text-[11px] text-[#686B76]">
                                Saldo:{' '}
                                <span
                                  className={
                                    saldo > 0
                                      ? 'text-red-700 font-semibold'
                                      : 'text-emerald-700 font-semibold'
                                  }
                                >
                                  {formatCurrency(saldo)}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-center space-y-1">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                  sub.estado === 'ACTIVO'
                                    ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                                    : sub.estado === 'DEVUELTO'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-red-50 text-red-700 border-red-200'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    sub.estado === 'ACTIVO'
                                      ? 'bg-[#1D2B4E]'
                                      : sub.estado === 'DEVUELTO'
                                        ? 'bg-emerald-600'
                                        : 'bg-red-600'
                                  }`}
                                />
                                {sub.estado}
                              </span>
                              <div className="text-[10px] font-medium text-[#686B76]">
                                {sub.estadoPago}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="flex justify-end items-center gap-1.5">
                                {(() => {
                                  const eqMatch = equiposExternos.find((e) => e.id === sub.equipoId);
                                  if (!eqMatch) return null;
                                  return (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingEquipoExterno({
                                          equipo: eqMatch,
                                          subarriendo: sub.estado === 'ACTIVO' ? sub : null,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-[#FFFDF5] text-[#1D2B4E] border border-[#DCE2EC] hover:border-[#D99B00] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                                      title="Editar código, datos de la máquina y período"
                                    >
                                      <Pencil className="w-3.5 h-3.5 text-[#D99B00]" />
                                      <span>Editar</span>
                                    </button>
                                  );
                                })()}
                                {saldo > 0 && sub.estado !== 'CANCELADO' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPagoTarget({
                                        type: 'SUBARRIENDO',
                                        id: sub.id,
                                        title: `Pagar Subarriendo ${sub.codigo}`,
                                        subtitle: sub.proveedorNombre,
                                        saldoPendiente: saldo,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                                  >
                                    <CreditCard className="w-3.5 h-3.5" />
                                    <span>Registrar Pago</span>
                                  </button>
                                )}
                                {sub.estado === 'ACTIVO' && (
                                  <button
                                    type="button"
                                    onClick={() => openDevolucionModal(sub)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-amber-50 text-[#1D2B4E] border border-[#DCE2EC] hover:border-amber-300 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5 text-amber-700" />
                                    <span>Devolver</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Móvil / Tablet: Tarjetas Responsivas */}
                <div className="lg:hidden divide-y divide-[#E5E8EE]">
                  {subarriendos.map((sub) => {
                    const base = Number(sub.montoFinal ?? sub.montoEstimado ?? 0);
                    const pagado = Number(sub.montoPagado || 0);
                    const saldo = Math.max(0, base - pagado);
                    const pctPago =
                      base > 0 ? Math.min(100, Math.round((pagado / base) * 100)) : 100;
                    return (
                      <div key={sub.id} className="p-4 space-y-3 bg-white">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-semibold text-[#1D2B4E]">
                                {sub.codigo}
                              </span>
                              {sub.referenciaDocumento && (
                                <span className="text-[11px] font-mono text-[#686B76]">
                                  · {sub.referenciaDocumento}
                                </span>
                              )}
                            </div>
                            <h3 className="text-sm font-semibold text-[#1D2B4E] mt-0.5">
                              {sub.equipo?.codigo ? `[${sub.equipo.codigo}] ` : ''}
                              {sub.equipo?.modelo || 'Equipo'}
                            </h3>
                            <p className="text-xs text-[#686B76]">{sub.proveedorNombre}</p>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${
                              sub.estado === 'ACTIVO'
                                ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                                : sub.estado === 'DEVUELTO'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-red-50 text-red-700 border-red-200'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                sub.estado === 'ACTIVO'
                                  ? 'bg-[#1D2B4E]'
                                  : sub.estado === 'DEVUELTO'
                                    ? 'bg-emerald-600'
                                    : 'bg-red-600'
                              }`}
                            />
                            {sub.estado}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 bg-[#F8FAFC] border border-[#E5E8EE] rounded-xl p-3 text-xs tabular-nums">
                          <div>
                            <span className="text-[10px] uppercase tracking-wider font-semibold text-[#686B76] block">
                              Tarifa ({MODALIDAD_LABEL[sub.modalidad] || sub.modalidad})
                            </span>
                            <span className="font-semibold text-[#1D2B4E]">
                              {formatCurrency(Number(sub.tarifaProveedor))}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] uppercase tracking-wider font-semibold text-[#686B76] block">
                              Total / Saldo
                            </span>
                            <span className="font-semibold text-[#1D2B4E] block">
                              {formatCurrency(base)}
                            </span>
                            <span
                              className={`text-[11px] font-semibold ${
                                saldo > 0 ? 'text-red-700' : 'text-emerald-700'
                              }`}
                            >
                              Saldo: {formatCurrency(saldo)}
                            </span>
                          </div>
                          <div className="col-span-2 pt-2 border-t border-[#E5E8EE] space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-[#686B76]">
                              <span>
                                {formatDate(sub.fechaInicio)} → {formatDate(sub.fechaFinEstimada)}
                              </span>
                              <span className="font-semibold text-[#1D2B4E]">{pctPago}% pagado</span>
                            </div>
                            <div className="h-1.5 w-full bg-[#E5E8EE] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-600 rounded-full"
                                style={{ width: `${pctPago}%` }}
                              />
                            </div>
                            {(sub.vencido || sub.porVencer || sub.fechaDevolucionReal) && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {sub.vencido && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200">
                                    <AlertTriangle className="w-3 h-3" /> Vencido (
                                    {Math.abs(sub.diasRestantes || 0)}d)
                                  </span>
                                )}
                                {sub.porVencer && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                    <Clock className="w-3 h-3" /> Vence en {sub.diasRestantes}d
                                  </span>
                                )}
                                {sub.fechaDevolucionReal && (
                                  <span className="text-[11px] text-emerald-700 font-medium">
                                    Devuelto: {formatDate(sub.fechaDevolucionReal)}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {(saldo > 0 || sub.estado === 'ACTIVO' || equiposExternos.some((e) => e.id === sub.equipoId)) && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {(() => {
                              const eqMatch = equiposExternos.find((e) => e.id === sub.equipoId);
                              if (!eqMatch) return null;
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingEquipoExterno({
                                      equipo: eqMatch,
                                      subarriendo: sub.estado === 'ACTIVO' ? sub : null,
                                    })
                                  }
                                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-[#FFFDF5] text-[#1D2B4E] border border-[#DCE2EC] hover:border-[#D99B00] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-[#D99B00]" />
                                  <span>Editar</span>
                                </button>
                              );
                            })()}
                            {saldo > 0 && sub.estado !== 'CANCELADO' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPagoTarget({
                                    type: 'SUBARRIENDO',
                                    id: sub.id,
                                    title: `Pagar Subarriendo ${sub.codigo}`,
                                    subtitle: sub.proveedorNombre,
                                    saldoPendiente: saldo,
                                  })
                                }
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold cursor-pointer"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                <span>Registrar Pago</span>
                              </button>
                            )}
                            {sub.estado === 'ACTIVO' && (
                              <button
                                type="button"
                                onClick={() => openDevolucionModal(sub)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-amber-50 text-[#1D2B4E] border border-[#DCE2EC] rounded-xl text-xs font-semibold cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5 text-amber-700" />
                                <span>Finalizar / Devolver</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      ) : (
        /* TAB: COMPRAS DE INSUMOS */
        <section className="bg-white border border-[#DCE2EC] rounded-2xl overflow-hidden shadow-2xs">
          {compras.length === 0 ? (
            <div className="p-12 text-center text-xs text-[#686B76] space-y-2">
              <ShoppingBag className="w-9 h-9 mx-auto text-[#686B76]/70" />
              <p className="font-semibold text-sm text-[#1D2B4E]">
                No hay compras de insumos registradas
              </p>
              <p className="max-w-md mx-auto">
                Registra tus compras multi-línea de repuestos y lubricantes aquí para alimentar el
                stock de Bodega, Kardex y Contabilidad automáticamente.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop: Tabla B2B */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                      <th className="py-2.5 px-4">Orden / Factura</th>
                      <th className="py-2.5 px-4">Proveedor y Fecha</th>
                      <th className="py-2.5 px-4">Detalle de Insumos</th>
                      <th className="py-2.5 px-4 text-right">Total y Saldo</th>
                      <th className="py-2.5 px-4 text-center">Estado</th>
                      <th className="py-2.5 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E8EE]">
                    {compras.map((cmp) => {
                      const total = Number(cmp.total || 0);
                      const pagado = Number(cmp.montoPagado || 0);
                      const saldo = Math.max(0, total - pagado);
                      const pct = total > 0 ? Math.min(100, Math.round((pagado / total) * 100)) : 100;
                      return (
                        <tr key={cmp.id} className="hover:bg-[#F8FAFC] transition-colors">
                          <td className="py-3 px-4 font-mono">
                            <div className="font-semibold text-[#1D2B4E]">{cmp.codigo}</div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span className="px-1.5 py-0.5 rounded bg-[#EEF2F8] text-[#1D2B4E] text-[10px] font-semibold font-sans">
                                {cmp.condicionPago}
                              </span>
                              {cmp.numeroFactura && (
                                <span className="text-[11px] text-[#686B76]">
                                  Fac: {cmp.numeroFactura}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#1D2B4E]">
                              {cmp.proveedorNombre}
                            </div>
                            <div className="text-[11px] text-[#686B76] tabular-nums">
                              {formatDate(cmp.fechaCompra)}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap gap-1.5 max-w-md">
                              {cmp.items?.slice(0, 3).map((it) => (
                                <span
                                  key={it.id}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE] text-[11px] text-[#1D2B4E]"
                                >
                                  <strong className="font-mono text-[#1D2B4E] tabular-nums">
                                    {Number(it.cantidad)}×
                                  </strong>
                                  <span className="font-medium">{it.insumo?.nombre || 'Insumo'}</span>
                                  <span className="text-[#686B76] tabular-nums">
                                    ({formatUnitCost(Number(it.costoUnitario))})
                                  </span>
                                </span>
                              ))}
                              {(cmp.items?.length || 0) > 3 && (
                                <button
                                  type="button"
                                  onClick={() => setDetalleCompraTarget(cmp)}
                                  className="px-2 py-0.5 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] text-[11px] font-semibold hover:bg-[#DCE2EC] cursor-pointer"
                                >
                                  +{(cmp.items?.length || 0) - 3} más
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right space-y-1 tabular-nums">
                            <div className="font-semibold text-[#1D2B4E]">
                              {formatCurrency(total)}
                            </div>
                            <div className="w-24 ml-auto h-1.5 bg-[#EEF2F8] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-600 rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="text-[11px] text-[#686B76]">
                              IVA: {formatCurrency(Number(cmp.ivaTotal))} · Saldo:{' '}
                              <span
                                className={
                                  saldo > 0
                                    ? 'text-red-700 font-semibold'
                                    : 'text-emerald-700 font-semibold'
                                }
                              >
                                {formatCurrency(saldo)}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center space-y-1">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                cmp.estado === 'RECIBIDA'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : cmp.estado === 'BORRADOR'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-red-50 text-red-700 border-red-200'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  cmp.estado === 'RECIBIDA'
                                    ? 'bg-emerald-600'
                                    : cmp.estado === 'BORRADOR'
                                      ? 'bg-amber-600'
                                      : 'bg-red-600'
                                }`}
                              />
                              {cmp.estado}
                            </span>
                            <div className="text-[10px] font-medium text-[#686B76]">
                              {cmp.estadoPago}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex justify-end items-center gap-1.5">
                              {cmp.estado === 'BORRADOR' && (
                                <button
                                  type="button"
                                  onClick={() => openCompraAction('RECIBIR', cmp)}
                                  className="px-2.5 py-1.5 bg-[#1D2B4E] hover:bg-[#14203C] text-white rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                                >
                                  Recibir
                                </button>
                              )}
                              {cmp.estado === 'RECIBIDA' && saldo > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPagoTarget({
                                      type: 'COMPRA',
                                      id: cmp.id,
                                      title: `Pagar Compra ${cmp.codigo}`,
                                      subtitle: cmp.proveedorNombre,
                                      saldoPendiente: saldo,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  <span>Registrar Pago</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setPrintingCompra(cmp)}
                                title="Imprimir Transacción de Inventario Bodega"
                                aria-label={`Imprimir comprobante de compra ${cmp.codigo}`}
                                className="p-1.5 text-[#1D2B4E] hover:bg-[#EEF2F8] border border-[#DCE2EC] rounded-lg transition-colors cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDetalleCompraTarget(cmp)}
                                title="Ver detalle de compra"
                                aria-label={`Ver detalle de compra ${cmp.codigo}`}
                                className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] border border-[#DCE2EC] rounded-lg transition-colors cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {cmp.estado !== 'ANULADA' &&
                                (cmp.pagos?.length ?? 0) === 0 &&
                                !(cmp.condicionPago === 'CREDITO' && pagado > 0) && (
                                  <button
                                    type="button"
                                    onClick={() => openCompraAction('ANULAR', cmp)}
                                    title="Anular compra y revertir stock"
                                    aria-label={`Anular compra ${cmp.codigo}`}
                                    className="p-1.5 text-red-600 hover:bg-red-50 border border-red-200 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                  </button>
                                )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Móvil / Tablet: Tarjetas Responsivas */}
              <div className="lg:hidden divide-y divide-[#E5E8EE]">
                {compras.map((cmp) => {
                  const total = Number(cmp.total || 0);
                  const pagado = Number(cmp.montoPagado || 0);
                  const saldo = Math.max(0, total - pagado);
                  const pct = total > 0 ? Math.min(100, Math.round((pagado / total) * 100)) : 100;
                  return (
                    <div key={cmp.id} className="p-4 space-y-3 bg-white">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-semibold text-[#1D2B4E]">
                              {cmp.codigo}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-[#EEF2F8] text-[#1D2B4E] text-[10px] font-semibold">
                              {cmp.condicionPago}
                            </span>
                            {cmp.numeroFactura && (
                              <span className="text-[11px] font-mono text-[#686B76]">
                                Fac: {cmp.numeroFactura}
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-semibold text-[#1D2B4E] mt-0.5 truncate">
                            {cmp.proveedorNombre}
                          </h3>
                          <p className="text-[11px] text-[#686B76] tabular-nums">
                            {formatDate(cmp.fechaCompra)}
                          </p>
                        </div>

                        <div className="text-right shrink-0 space-y-0.5">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                              cmp.estado === 'RECIBIDA'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : cmp.estado === 'BORRADOR'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-red-50 text-red-700 border-red-200'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                cmp.estado === 'RECIBIDA'
                                  ? 'bg-emerald-600'
                                  : cmp.estado === 'BORRADOR'
                                    ? 'bg-amber-600'
                                    : 'bg-red-600'
                              }`}
                            />
                            {cmp.estado}
                          </span>
                          <div className="text-[10px] font-medium text-[#686B76]">
                            {cmp.estadoPago}
                          </div>
                        </div>
                      </div>

                      {cmp.items && cmp.items.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {cmp.items.slice(0, 3).map((it) => (
                            <span
                              key={it.id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE] text-[11px] text-[#1D2B4E]"
                            >
                              <strong className="font-mono tabular-nums">
                                {Number(it.cantidad)}×
                              </strong>
                              <span>{it.insumo?.nombre || 'Insumo'}</span>
                            </span>
                          ))}
                          {cmp.items.length > 3 && (
                            <span className="px-2 py-0.5 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] text-[11px] font-semibold">
                              +{cmp.items.length - 3} más
                            </span>
                          )}
                        </div>
                      )}

                      <div className="bg-[#F8FAFC] border border-[#E5E8EE] rounded-xl p-3 space-y-2 tabular-nums">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#686B76]">Total Compra</span>
                          <span className="font-bold text-[#1D2B4E]">{formatCurrency(total)}</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#686B76]">
                          <span>IVA: {formatCurrency(Number(cmp.ivaTotal))}</span>
                          <span>
                            Saldo:{' '}
                            <strong
                              className={saldo > 0 ? 'text-red-700' : 'text-emerald-700'}
                            >
                              {formatCurrency(saldo)}
                            </strong>
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[#E5E8EE] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {cmp.estado === 'BORRADOR' && (
                          <button
                            type="button"
                            onClick={() => openCompraAction('RECIBIR', cmp)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#1D2B4E] hover:bg-[#14203C] text-white rounded-xl text-xs font-semibold cursor-pointer"
                          >
                            <Package className="w-3.5 h-3.5 text-[#FDC62B]" />
                            <span>Recibir</span>
                          </button>
                        )}
                        {cmp.estado === 'RECIBIDA' && saldo > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPagoTarget({
                                type: 'COMPRA',
                                id: cmp.id,
                                title: `Pagar Compra ${cmp.codigo}`,
                                subtitle: cmp.proveedorNombre,
                                saldoPendiente: saldo,
                              })
                            }
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>Registrar Pago</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPrintingCompra(cmp)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#EEF2F8] hover:bg-[#DCE2EC] text-[#1D2B4E] border border-[#DCE2EC] rounded-xl text-xs font-semibold cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Imprimir</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetalleCompraTarget(cmp)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-[#F4F6F9] text-[#1D2B4E] border border-[#DCE2EC] rounded-xl text-xs font-semibold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Detalle</span>
                        </button>
                        {cmp.estado !== 'ANULADA' &&
                          (cmp.pagos?.length ?? 0) === 0 &&
                          !(cmp.condicionPago === 'CREDITO' && pagado > 0) && (
                            <button
                              type="button"
                              onClick={() => openCompraAction('ANULAR', cmp)}
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-xs font-semibold cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>Anular</span>
                            </button>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* Modal Interno: Confirmación Recibir / Anular Compra (reemplaza window.confirm) */}
      {compraActionTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1D2B4E]/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="compra-action-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !compraActionLoading) {
              setCompraActionTarget(null);
              setCompraActionError(null);
            }
          }}
        >
          <div className="relative w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#DCE2EC] flex flex-col max-h-[92vh] overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE]">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    compraActionTarget.action === 'RECIBIR'
                      ? 'bg-[#1D2B4E] text-[#FDC62B]'
                      : 'bg-red-600 text-white'
                  }`}
                >
                  {compraActionTarget.action === 'RECIBIR' ? (
                    <Package className="w-4.5 h-4.5" />
                  ) : (
                    <Ban className="w-4.5 h-4.5" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3
                    id="compra-action-modal-title"
                    className="text-sm font-bold text-[#1D2B4E] truncate"
                  >
                    {compraActionTarget.action === 'RECIBIR'
                      ? `Recibir Compra ${compraActionTarget.compra.codigo}`
                      : `Anular Compra ${compraActionTarget.compra.codigo}`}
                  </h3>
                  <p className="text-xs text-[#686B76] truncate">
                    {compraActionTarget.compra.proveedorNombre}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCompraActionTarget(null);
                  setCompraActionError(null);
                }}
                disabled={compraActionLoading}
                aria-label="Cerrar confirmación"
                className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg cursor-pointer"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs overflow-y-auto">
              {compraActionError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span className="font-medium">{compraActionError}</span>
                </div>
              )}

              <div className="p-3.5 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl flex items-center justify-between gap-2">
                <span className="text-[#686B76] font-medium">Total de la Orden:</span>
                <span className="text-base font-bold text-[#1D2B4E] tabular-nums">
                  {formatCurrency(Number(compraActionTarget.compra.total || 0))}
                </span>
              </div>

              <p className="text-xs text-[#1D2B4E] leading-relaxed">
                {compraActionTarget.action === 'RECIBIR'
                  ? `¿Confirmar recepción de la compra ${compraActionTarget.compra.codigo} en Bodega de Insumos? Esta operación sumará las existencias al inventario y generará el movimiento de Kardex y el asiento contable.`
                  : `¿Confirmar anulación de la compra ${compraActionTarget.compra.codigo}? Esta operación revertirá las existencias ingresadas en Bodega de Insumos y marcará la orden como anulada.`}
              </p>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setCompraActionTarget(null);
                  setCompraActionError(null);
                }}
                disabled={compraActionLoading}
                className="btn-precision-outline w-full sm:w-auto cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmCompraAction}
                disabled={compraActionLoading}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 font-semibold text-sm rounded-xl shadow-sm transition-all w-full sm:w-auto disabled:opacity-50 cursor-pointer ${
                  compraActionTarget.action === 'RECIBIR'
                    ? 'bg-[#1D2B4E] hover:bg-[#14203C] text-white'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
              >
                {compraActionLoading
                  ? 'Procesando...'
                  : compraActionTarget.action === 'RECIBIR'
                    ? 'Confirmar Recepción'
                    : 'Confirmar Anulación'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Interno: Devolución / Cierre de Subarriendo (reemplaza window.prompt) */}
      {devolucionTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1D2B4E]/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="devolucion-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !devolucionLoading) {
              setDevolucionTarget(null);
              setDevolucionError(null);
            }
          }}
        >
          <div className="relative w-full max-w-lg bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#DCE2EC] flex flex-col max-h-[92vh] overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
                  <RotateCcw className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="devolucion-modal-title"
                    className="text-sm sm:text-base font-bold text-[#1D2B4E] truncate"
                  >
                    Finalizar / Devolver {devolucionTarget.codigo}
                  </h3>
                  <p className="text-xs text-[#686B76] truncate">
                    {devolucionTarget.equipo?.modelo || 'Maquinaria'} ·{' '}
                    {devolucionTarget.proveedorNombre}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDevolucionTarget(null);
                  setDevolucionError(null);
                }}
                disabled={devolucionLoading}
                aria-label="Cerrar modal de devolución"
                className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg cursor-pointer"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            <form onSubmit={handleConfirmDevolucion} className="flex flex-col flex-1 min-h-0">
              <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
                {devolucionError && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span className="font-medium">{devolucionError}</span>
                  </div>
                )}

                <div className="p-3.5 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl space-y-1.5 tabular-nums">
                  <div className="flex items-center justify-between text-[#686B76]">
                    <span>Vigencia pactada:</span>
                    <span className="font-semibold text-[#1D2B4E]">
                      {formatDate(devolucionTarget.fechaInicio)} →{' '}
                      {formatDate(devolucionTarget.fechaFinEstimada)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#686B76]">
                    <span>Monto estimado original:</span>
                    <span className="font-bold text-[#1D2B4E]">
                      {formatCurrency(Number(devolucionTarget.montoEstimado || 0))}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                      Monto Final Acordado (C$) <span className="text-red-600">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#686B76] pointer-events-none">
                        C$
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={devolucionMonto}
                        onChange={(e) => setDevolucionMonto(e.target.value)}
                        className="precision-input pl-9 text-right font-semibold tabular-nums"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                      Fecha Devolución Real
                    </label>
                    <input
                      type="date"
                      value={devolucionFecha}
                      onChange={(e) => setDevolucionFecha(e.target.value)}
                      className="precision-input tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Observaciones de Cierre
                  </label>
                  <input
                    type="text"
                    placeholder="Condición de devolución, horas trabajadas, ajustes..."
                    value={devolucionObs}
                    onChange={(e) => setDevolucionObs(e.target.value)}
                    className="precision-input"
                  />
                </div>

                <label className="flex items-start gap-2.5 p-3 bg-[#F8FAFC] border border-[#E5E8EE] rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={devolucionDeshabilitar}
                    onChange={(e) => setDevolucionDeshabilitar(e.target.checked)}
                    className="mt-0.5 rounded border-[#DCE2EC] text-[#1D2B4E]"
                  />
                  <span className="text-xs text-[#1D2B4E]">
                    <strong>Deshabilitar equipo para renta</strong> en Inventario al confirmar la
                    devolución al proveedor.
                  </span>
                </label>
              </div>

              <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setDevolucionTarget(null);
                    setDevolucionError(null);
                  }}
                  disabled={devolucionLoading}
                  className="btn-precision-outline w-full sm:w-auto cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={devolucionLoading}
                  className="btn-precision-primary w-full sm:w-auto cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-[#FDC62B]" />
                  <span>{devolucionLoading ? 'Guardando...' : 'Confirmar Devolución'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Interno: Detalle de Orden de Compra */}
      {detalleCompraTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1D2B4E]/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="detalle-compra-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetalleCompraTarget(null);
          }}
        >
          <div className="relative w-full max-w-2xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#DCE2EC] flex flex-col max-h-[92vh] overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
                  <FileText className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="detalle-compra-modal-title"
                    className="text-sm sm:text-base font-bold text-[#1D2B4E] truncate"
                  >
                    Detalle de Compra {detalleCompraTarget.codigo}
                  </h3>
                  <p className="text-xs text-[#686B76] truncate">
                    {detalleCompraTarget.proveedorNombre}
                    {detalleCompraTarget.numeroFactura
                      ? ` · Factura ${detalleCompraTarget.numeroFactura}`
                      : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetalleCompraTarget(null)}
                aria-label="Cerrar detalle de compra"
                className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg cursor-pointer"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F8FAFC] border border-[#E5E8EE] rounded-xl p-3.5 tabular-nums">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                    Fecha
                  </span>
                  <span className="font-semibold text-[#1D2B4E]">
                    {formatDate(detalleCompraTarget.fechaCompra)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                    Condición
                  </span>
                  <span className="font-semibold text-[#1D2B4E]">
                    {detalleCompraTarget.condicionPago}
                    {detalleCompraTarget.condicionPago === 'CREDITO'
                      ? ` (${detalleCompraTarget.plazoCreditoDias}d)`
                      : ''}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                    Estado
                  </span>
                  <span className="font-semibold text-[#1D2B4E]">{detalleCompraTarget.estado}</span>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                    Pago
                  </span>
                  <span className="font-semibold text-[#1D2B4E]">
                    {detalleCompraTarget.estadoPago}
                  </span>
                </div>
              </div>

              <div className="border border-[#DCE2EC] rounded-xl overflow-hidden">
                <div className="px-3.5 py-2 bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Ítems de la Compra ({detalleCompraTarget.items?.length || 0})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5E8EE] text-[11px] text-[#686B76]">
                        <th className="py-2 px-3.5 font-semibold">Insumo</th>
                        <th className="py-2 px-3 font-semibold text-right">Cant.</th>
                        <th className="py-2 px-3 font-semibold text-right">Costo Unit.</th>
                        <th className="py-2 px-3.5 font-semibold text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E8EE] tabular-nums">
                      {detalleCompraTarget.items?.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2 px-3.5 font-medium text-[#1D2B4E]">
                            {it.insumo?.nombre || 'Insumo'}
                            {it.insumo?.unidadMedida ? (
                              <span className="text-[11px] text-[#686B76]">
                                {' '}
                                ({it.insumo.unidadMedida})
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2 px-3 text-right text-[#1D2B4E]">
                            {Number(it.cantidad)}
                          </td>
                          <td className="py-2 px-3 text-right text-[#686B76]">
                            {formatUnitCost(Number(it.costoUnitario))}
                          </td>
                          <td className="py-2 px-3.5 text-right font-semibold text-[#1D2B4E]">
                            {formatCurrency(Number(it.total))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {detalleCompraTarget.notas && (
                <div className="p-3 bg-[#F8FAFC] border border-[#E5E8EE] rounded-xl">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block mb-0.5">
                    Notas
                  </span>
                  <p className="text-xs text-[#1D2B4E]">{detalleCompraTarget.notas}</p>
                </div>
              )}

              <div className="rounded-xl border border-[#DCE2EC] overflow-hidden tabular-nums">
                <div className="p-3.5 space-y-1.5 bg-white">
                  <div className="flex justify-between text-[#686B76]">
                    <span>Subtotal:</span>
                    <span className="font-semibold text-[#1D2B4E]">
                      {formatCurrency(Number(detalleCompraTarget.subtotal || 0))}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#686B76]">
                    <span>IVA (15%):</span>
                    <span className="font-semibold text-[#1D2B4E]">
                      {formatCurrency(Number(detalleCompraTarget.ivaTotal || 0))}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#686B76]">
                    <span>Pagado a la fecha:</span>
                    <span className="font-semibold text-emerald-700">
                      {formatCurrency(Number(detalleCompraTarget.montoPagado || 0))}
                    </span>
                  </div>
                </div>
                <div className="px-4 py-3 bg-[#1D2B4E] text-white flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Total / Saldo Pendiente
                  </span>
                  <div className="text-right">
                    <span className="text-sm font-bold text-[#FDC62B] block">
                      {formatCurrency(Number(detalleCompraTarget.total || 0))}
                    </span>
                    <span className="text-[11px] text-slate-300">
                      Saldo:{' '}
                      {formatCurrency(
                        Math.max(
                          0,
                          Number(detalleCompraTarget.total || 0) -
                            Number(detalleCompraTarget.montoPagado || 0),
                        ),
                      )}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setDetalleCompraTarget(null)}
                className="btn-precision-outline w-full sm:w-auto cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = detalleCompraTarget;
                  setDetalleCompraTarget(null);
                  setPrintingCompra(target);
                }}
                className="btn-precision-primary w-full sm:w-auto cursor-pointer"
              >
                <Printer className="w-4 h-4 text-[#FDC62B]" />
                <span>Imprimir Transacción</span>
              </button>
              {detalleCompraTarget.estado === 'RECIBIDA' &&
                Math.max(
                  0,
                  Number(detalleCompraTarget.total || 0) -
                    Number(detalleCompraTarget.montoPagado || 0),
                ) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const cmp = detalleCompraTarget;
                      const saldo = Math.max(
                        0,
                        Number(cmp.total || 0) - Number(cmp.montoPagado || 0),
                      );
                      setDetalleCompraTarget(null);
                      setPagoTarget({
                        type: 'COMPRA',
                        id: cmp.id,
                        title: `Pagar Compra ${cmp.codigo}`,
                        subtitle: cmp.proveedorNombre,
                        saldoPendiente: saldo,
                      });
                    }}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm rounded-xl shadow-sm w-full sm:w-auto cursor-pointer"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Registrar Pago</span>
                  </button>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Modales Principales del Módulo */}
      <CompraInsumoModal
        isOpen={isCompraModalOpen}
        onClose={() => setIsCompraModalOpen(false)}
        onSuccess={() => {
          showToast('Compra de insumos registrada e integrada con Bodega y Contabilidad.');
          void loadAll();
        }}
        providers={providers}
        insumos={insumos}
      />

      <SubarriendoModal
        isOpen={isSubModalOpen}
        onClose={() => {
          setIsSubModalOpen(false);
          setSelectedEquipoForSub(null);
        }}
        onSuccess={() => {
          showToast('Período de maquinaria externa registrado y sincronizado con Inventario.');
          void loadAll();
        }}
        equipos={equiposInventario}
        providers={providers}
        initialEquipo={selectedEquipoForSub}
      />

      <EditMaquinariaExternaModal
        isOpen={Boolean(editingEquipoExterno)}
        onClose={() => setEditingEquipoExterno(null)}
        onSuccess={() => {
          showToast('Maquinaria externa actualizada y sincronizada con Inventario y Contabilidad.');
          void loadAll();
        }}
        equipo={editingEquipoExterno?.equipo ?? null}
        subarriendo={editingEquipoExterno?.subarriendo ?? null}
        providers={providers}
      />

      {pagoTarget && (
        <PagoCompraModal
          isOpen={Boolean(pagoTarget)}
          onClose={() => setPagoTarget(null)}
          title={pagoTarget.title}
          subtitle={pagoTarget.subtitle}
          saldoPendiente={pagoTarget.saldoPendiente}
          onSubmitPago={async (payload) => {
            if (pagoTarget.type === 'COMPRA') {
              await registrarPagoCompraInsumo(pagoTarget.id, payload);
            } else {
              await registrarPagoSubarriendo(pagoTarget.id, payload);
            }
            showToast('Pago a proveedor registrado y contabilizado (210101).');
            await loadAll();
          }}
        />
      )}
    </div>
  );
};
