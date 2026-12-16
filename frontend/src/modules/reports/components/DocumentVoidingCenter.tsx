import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  BookOpen,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  History,
  Landmark,
  Layers,
  Package,
  Receipt,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Truck,
  User,
  X,
} from 'lucide-react';
import { reportsApi } from '../services/reports.api';
import { exportVoidingHistoryToExcel } from '../services/export-report-excel.service';
import type {
  TipoDocumentoAnulable,
  VoidableDocumentRow,
  VoidingBehaviorMatrixRule,
  VoidingHistoryResponse,
  VoidingImpactPreview,
} from '../types/reports.types';
import { VoidingImpactModal } from './VoidingImpactModal';

const PRIMARY_DOC_TYPES: TipoDocumentoAnulable[] = [
  'FACTURA',
  'RECIBO_CAJA',
  'COMPRA_INSUMO',
  'CONTRATO',
  'NOTA_CXC',
];

type TipoFiltroValue = TipoDocumentoAnulable | 'PRINCIPALES' | 'TODOS';

const QUICK_TYPE_PILLS: Array<{
  value: TipoFiltroValue;
  label: string;
  icon: typeof FileText;
}> = [
  { value: 'PRINCIPALES', label: 'Principales (5)', icon: Layers },
  { value: 'FACTURA', label: 'Facturas', icon: Receipt },
  { value: 'RECIBO_CAJA', label: 'Recibos de Caja', icon: Landmark },
  { value: 'COMPRA_INSUMO', label: 'Compras de Insumos', icon: ShoppingBag },
  { value: 'CONTRATO', label: 'Contratos', icon: FileCheck2 },
  { value: 'NOTA_CXC', label: 'Notas CxC', icon: FileText },
  { value: 'COTIZACION', label: 'Cotizaciones', icon: ClipboardList },
  { value: 'SUBARRIENDO_PROVEEDOR', label: 'Subarriendos', icon: Truck },
  { value: 'ASIENTO_MANUAL', label: 'Asientos Manuales', icon: Calculator },
  { value: 'TODOS', label: 'Ver Todos', icon: BookOpen },
];

const DOC_TYPE_META: Record<
  TipoDocumentoAnulable,
  { label: string; badgeClass: string; icon: typeof FileText }
> = {
  FACTURA: {
    label: 'Factura',
    badgeClass: 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]',
    icon: Receipt,
  },
  RECIBO_CAJA: {
    label: 'Recibo Caja',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: Landmark,
  },
  COMPRA_INSUMO: {
    label: 'Compra Insumo',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: ShoppingBag,
  },
  CONTRATO: {
    label: 'Contrato',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    icon: FileCheck2,
  },
  NOTA_CXC: {
    label: 'Nota CxC',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    icon: FileText,
  },
  COTIZACION: {
    label: 'Cotización',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: ClipboardList,
  },
  SUBARRIENDO_PROVEEDOR: {
    label: 'Subarriendo',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    icon: Truck,
  },
  ASIENTO_MANUAL: {
    label: 'Asiento Manual',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    icon: Calculator,
  },
};

const fmtCurrency = (val: number) =>
  `C$ ${Number(val || 0).toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const fmtShortDate = (value?: string | null) => {
  if (!value) return '—';
  const clean = value.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return value;
};

const fmtDateTime = (value?: string | null) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value.slice(0, 16).replace('T', ' ');
  return new Intl.DateTimeFormat('es-NI', {
    timeZone: 'America/Managua',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
};

const formatAuditDetails = (raw?: string | null): string => {
  if (!raw) return '—';
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const parts: string[] = [];
      if (parsed.folio) parts.push(`Folio: ${parsed.folio}`);
      if (parsed.codigo) parts.push(`Código: ${parsed.codigo}`);
      if (parsed.motivo) parts.push(`Motivo: ${parsed.motivo}`);
      if (parsed.total !== undefined) parts.push(`Total: ${fmtCurrency(Number(parsed.total))}`);
      if (parts.length > 0) return parts.join(' · ');
    }
  } catch {
    // Texto plano
  }
  return raw;
};

interface DocumentVoidingCenterProps {
  canExecuteVoiding: boolean;
}

export function DocumentVoidingCenter({
  canExecuteVoiding,
}: DocumentVoidingCenterProps) {
  const [subTab, setSubTab] = useState<'documentos' | 'matriz' | 'historial'>('documentos');
  const [tipoFiltro, setTipoFiltro] = useState<TipoFiltroValue>('PRINCIPALES');
  const [estadoFiltro, setEstadoFiltro] = useState<'ACTIVOS' | 'ANULADOS' | 'TODOS'>('ACTIVOS');
  const [search, setSearch] = useState('');
  const [matrixFilter, setMatrixFilter] = useState<'TODAS' | 'INVENTARIO' | 'CONTABILIDAD'>('TODAS');

  const [docs, setDocs] = useState<VoidableDocumentRow[]>([]);
  const [allTypeCounts, setAllTypeCounts] = useState<Partial<Record<TipoDocumentoAnulable, number>>>({});
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [matrix, setMatrix] = useState<VoidingBehaviorMatrixRule[]>([]);
  const [loadingMatrix, setLoadingMatrix] = useState(false);

  const [history, setHistory] = useState<VoidingHistoryResponse | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [preview, setPreview] = useState<VoidingImpactPreview | null>(null);
  const [exportingHistory, setExportingHistory] = useState(false);

  const fetchDocuments = useCallback(async () => {
    setLoadingDocs(true);
    setLoadError(null);
    try {
      const apiTipo: TipoDocumentoAnulable | '' =
        tipoFiltro === 'PRINCIPALES' || tipoFiltro === 'TODOS' ? '' : tipoFiltro;
      const res = await reportsApi.listVoidableDocuments({
        tipoDocumento: apiTipo,
        estadoFiltro,
        search,
      });
      if (apiTipo === '') {
        const counts: Partial<Record<TipoDocumentoAnulable, number>> = {};
        for (const d of res.documentos) {
          counts[d.tipoDocumento] = (counts[d.tipoDocumento] || 0) + 1;
        }
        setAllTypeCounts(counts);
      }
      const filteredDocs =
        tipoFiltro === 'PRINCIPALES'
          ? res.documentos.filter((d) => PRIMARY_DOC_TYPES.includes(d.tipoDocumento))
          : res.documentos;
      setDocs(filteredDocs);
    } catch (e) {
      console.error('Error cargando documentos anulables:', e);
      setLoadError('No se pudieron cargar los documentos. Intenta actualizar nuevamente.');
    } finally {
      setLoadingDocs(false);
    }
  }, [tipoFiltro, estadoFiltro, search]);

  const fetchMatrix = useCallback(async () => {
    setLoadingMatrix(true);
    try {
      const data = await reportsApi.getVoidingMatrix();
      setMatrix(data);
    } catch (e) {
      console.error('Error cargando matriz de comportamiento:', e);
    } finally {
      setLoadingMatrix(false);
    }
  }, []);

  const fetchHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const apiTipo: TipoDocumentoAnulable | '' =
        tipoFiltro === 'PRINCIPALES' || tipoFiltro === 'TODOS' ? '' : tipoFiltro;
      const data = await reportsApi.getVoidingHistory({
        tipoDocumento: apiTipo,
        search: historySearch || search,
      });
      setHistory(data);
    } catch (e) {
      console.error('Error cargando historial de anulaciones:', e);
    } finally {
      setLoadingHistory(false);
    }
  }, [tipoFiltro, search, historySearch]);

  useEffect(() => {
    if (subTab === 'documentos') {
      void fetchDocuments();
    } else if (subTab === 'matriz' && matrix.length === 0) {
      void fetchMatrix();
    } else if (subTab === 'historial') {
      void fetchHistory();
    }
  }, [subTab, fetchDocuments, fetchMatrix, fetchHistory, matrix.length]);

  const kpis = useMemo(() => {
    let activos = 0;
    let anulados = 0;
    let montoActivos = 0;
    let montoAnulados = 0;
    let conInventario = 0;
    let conContabilidad = 0;

    for (const d of docs) {
      const m = Number(d.monto || 0);
      if (d.estaAnulado) {
        anulados++;
        montoAnulados += m;
      } else {
        activos++;
        montoActivos += m;
      }
      if (d.afectaInventario) conInventario++;
      if (d.afectaContabilidad) conContabilidad++;
    }

    return {
      total: docs.length,
      activos,
      anulados,
      montoActivos,
      montoAnulados,
      conInventario,
      conContabilidad,
    };
  }, [docs]);

  const filteredMatrix = useMemo(() => {
    if (matrixFilter === 'INVENTARIO') return matrix.filter((r) => r.afectaInventario);
    if (matrixFilter === 'CONTABILIDAD') return matrix.filter((r) => r.afectaContabilidad);
    return matrix;
  }, [matrix, matrixFilter]);

  const historySummary = useMemo(() => {
    if (!history) return { totalAnulados: 0, montoAnulado: 0, totalEventos: 0 };
    const montoAnulado = history.documentosAnulados.reduce(
      (sum, d) => sum + Number(d.monto || 0),
      0,
    );
    return {
      totalAnulados: history.totalDocumentosAnulados,
      montoAnulado,
      totalEventos: history.bitacoraAnulaciones.length,
    };
  }, [history]);

  const handleOpenPreview = async (doc: VoidableDocumentRow) => {
    setModalOpen(true);
    setPreview(null);
    setLoadingPreview(true);
    try {
      const data = await reportsApi.previewVoiding(
        doc.tipoDocumento,
        doc.documentoId,
      );
      setPreview(data);
    } catch (e) {
      console.error('Error generando previsualización de anulación:', e);
      setModalOpen(false);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleConfirmVoid = async (motivo: string) => {
    if (!preview) throw new Error('Sin documento seleccionado.');
    const res = await reportsApi.executeVoiding({
      tipoDocumento: preview.tipoDocumento,
      documentoId: preview.documentoId,
      motivo,
    });
    await fetchDocuments();
    if (history) {
      void fetchHistory();
    }
    return res;
  };

  const handleExportHistory = async () => {
    if (!history) return;
    setExportingHistory(true);
    try {
      await exportVoidingHistoryToExcel(history);
    } finally {
      setExportingHistory(false);
    }
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Sub-navegación Corporativa BM del Centro de Anulación */}
      <div className="bg-white border border-[#DCE2EC] rounded-2xl p-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('documentos')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              subTab === 'documentos'
                ? 'bg-[#1D2B4E] text-white shadow-2xs'
                : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#F4F6F9]'
            }`}
          >
            <Ban className={`w-3.5 h-3.5 ${subTab === 'documentos' ? 'text-[#FDC62B]' : ''}`} />
            <span>Anular Documentos</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                subTab === 'documentos'
                  ? 'bg-white/15 text-[#FDC62B]'
                  : 'bg-[#EEF2F8] text-[#1D2B4E]'
              }`}
            >
              {kpis.total}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('matriz')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              subTab === 'matriz'
                ? 'bg-[#1D2B4E] text-white shadow-2xs'
                : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#F4F6F9]'
            }`}
          >
            <BookOpen className={`w-3.5 h-3.5 ${subTab === 'matriz' ? 'text-[#FDC62B]' : ''}`} />
            <span>Matriz de Comportamiento (Inventario y Contabilidad)</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('historial')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              subTab === 'historial'
                ? 'bg-[#1D2B4E] text-white shadow-2xs'
                : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#F4F6F9]'
            }`}
          >
            <History className={`w-3.5 h-3.5 ${subTab === 'historial' ? 'text-[#FDC62B]' : ''}`} />
            <span>Historial de Anulaciones</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              canExecuteVoiding
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-[#F4F6F9] text-[#686B76] border-[#DCE2EC]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {canExecuteVoiding ? 'Anulación autorizada' : 'Solo consulta y auditoría'}
          </span>
        </div>
      </div>

      {/* TAB 1: DOCUMENTOS ANULABLES */}
      {subTab === 'documentos' && (
        <div className="space-y-4">
          {/* 4 KPI Cards Ejecutivas BM */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                Documentos en Vista
              </div>
              <div className="mt-1 text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
                {kpis.total}
              </div>
              <div className="mt-0.5 text-[11px] text-[#686B76] tabular-nums">
                {kpis.activos} activos · {kpis.anulados} anulados
              </div>
            </div>

            <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                Vigentes / Anulables
              </div>
              <div className="mt-1 text-xl font-bold tracking-tight text-emerald-700 tabular-nums truncate">
                {fmtCurrency(kpis.montoActivos)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#686B76] tabular-nums">
                {kpis.activos} documento(s) vigentes
              </div>
            </div>

            <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                Anulados en Vista
              </div>
              <div className="mt-1 text-xl font-bold tracking-tight text-rose-700 tabular-nums truncate">
                {fmtCurrency(kpis.montoAnulados)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#686B76] tabular-nums">
                {kpis.anulados} documento(s) cancelados
              </div>
            </div>

            <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                Trazabilidad Automática
              </div>
              <div className="mt-1 flex items-baseline gap-2.5 tabular-nums">
                <span className="text-xl font-bold text-[#1D2B4E]">{kpis.conContabilidad}</span>
                <span className="text-[11px] font-medium text-[#686B76]">contables</span>
                <span className="text-[#DCE2EC]">·</span>
                <span className="text-xl font-bold text-amber-700">{kpis.conInventario}</span>
                <span className="text-[11px] font-medium text-[#686B76]">stock</span>
              </div>
              <div className="mt-0.5 text-[11px] text-[#686B76]">
                Previsualización antes de confirmar
              </div>
            </div>
          </div>

          {/* Barra de Filtros BM (2 Niveles + Reglas de Protección Compactas) */}
          <div className="bg-white border border-[#DCE2EC] rounded-2xl p-4 space-y-3.5 shadow-2xs">
            {/* Nivel 1: Tipo de documento con íconos y conteo */}
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_TYPE_PILLS.map((pill) => {
                const active = tipoFiltro === pill.value;
                const Icon = pill.icon;
                const count =
                  pill.value !== 'PRINCIPALES' && pill.value !== 'TODOS'
                    ? allTypeCounts[pill.value]
                    : undefined;
                return (
                  <button
                    key={pill.value}
                    type="button"
                    onClick={() => setTipoFiltro(pill.value)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                      active
                        ? 'bg-[#1D2B4E] text-white border-[#1D2B4E] shadow-2xs'
                        : 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC] hover:bg-[#EEF2F8] hover:text-[#1D2B4E]'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 ${active ? 'text-[#FDC62B]' : 'text-[#686B76]'}`}
                    />
                    <span>{pill.label}</span>
                    {count !== undefined && count > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-md text-[10px] font-semibold tabular-nums ${
                          active
                            ? 'bg-white/15 text-[#FDC62B]'
                            : 'bg-white text-[#1D2B4E] border border-[#E5E8EE]'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Nivel 2: Estado segmentado + Buscador + Actualizar */}
            <div className="flex flex-col md:flex-row md:items-center gap-2.5 pt-2.5 border-t border-[#E5E8EE]">
              <div
                className="inline-flex items-center bg-[#F4F6F9] border border-[#E5E8EE] p-1 rounded-xl shrink-0"
                role="group"
                aria-label="Filtrar por estado de anulación"
              >
                {(
                  [
                    { value: 'ACTIVOS', label: 'Activos / Vigentes' },
                    { value: 'ANULADOS', label: 'Anulados' },
                    { value: 'TODOS', label: 'Todos' },
                  ] as const
                ).map((opt) => {
                  const active = estadoFiltro === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setEstadoFiltro(opt.value)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-white text-[#1D2B4E] shadow-2xs'
                          : 'text-[#686B76] hover:text-[#1D2B4E]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por folio, código de contrato, cliente o proveedor..."
                  className="precision-input pl-9 pr-8 py-2 text-xs w-full"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[#686B76] hover:text-[#1D2B4E] rounded cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => void fetchDocuments()}
                disabled={loadingDocs}
                className="btn-precision-outline text-xs py-2 px-3.5 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingDocs ? 'animate-spin' : ''}`} />
                <span>Actualizar</span>
              </button>
            </div>

            {/* Franja Compacta de Reglas de Protección */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1 text-[11px]">
              <div className="px-3 py-2 rounded-xl bg-[#FFFDF5] border border-[#FDC62B]/45 text-[#4A5568] flex items-start gap-2">
                <ShieldAlert className="w-3.5 h-3.5 text-[#D99B00] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#1D2B4E]">Factura con Recibo:</strong> anula primero el Recibo de Caja y luego la Factura.
                </span>
              </div>
              <div className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE] text-[#4A5568] flex items-start gap-2">
                <Truck className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#1D2B4E]">Equipos en obra:</strong> despachos ejecutados no se anulan directo; registra el Retorno en Operaciones.
                </span>
              </div>
              <div className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE] text-[#4A5568] flex items-start gap-2">
                <Package className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#1D2B4E]">Compras de insumos:</strong> se bloquea la anulación si el stock ya fue consumido en taller.
                </span>
              </div>
            </div>
          </div>

          {loadError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 flex items-center justify-between gap-3"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void fetchDocuments()}
                className="underline cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          )}

          {/* Listado Dual Responsivo (Desktop Tabla B2B + Móvil Tarjetas) */}
          <div className="bg-white border border-[#DCE2EC] rounded-2xl overflow-hidden shadow-2xs">
            {loadingDocs ? (
              <div className="py-14 flex flex-col items-center justify-center gap-2.5 text-xs text-[#686B76]">
                <div className="animate-spin rounded-full h-7 w-7 border-2 border-[#1D2B4E] border-t-transparent" />
                <span className="font-medium">Consultando documentos del ERP...</span>
              </div>
            ) : docs.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-2">
                <div className="w-11 h-11 rounded-2xl bg-[#EEF2F8] text-[#1D2B4E] mx-auto flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-[#1D2B4E]">
                  No se encontraron documentos con los filtros seleccionados
                </p>
                <p className="text-xs text-[#686B76] max-w-md mx-auto">
                  Prueba cambiando el tipo de documento, el filtro de estado o limpiando la búsqueda.
                </p>
                {(search || tipoFiltro !== 'PRINCIPALES' || estadoFiltro !== 'ACTIVOS') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setTipoFiltro('PRINCIPALES');
                      setEstadoFiltro('ACTIVOS');
                    }}
                    className="btn-precision-outline text-xs py-1.5 px-3 mt-1 cursor-pointer"
                  >
                    Restablecer filtros
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Vista Escritorio: Tabla B2B Limpia */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                        <th className="py-3 px-4">Documento y Fecha</th>
                        <th className="py-3 px-4">Cliente / Proveedor y Detalle</th>
                        <th className="py-3 px-4 text-right">Monto</th>
                        <th className="py-3 px-4 text-center">Impacto</th>
                        <th className="py-3 px-4 text-center">Estado</th>
                        <th className="py-3 px-4 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E8EE]">
                      {docs.map((doc) => {
                        const meta = DOC_TYPE_META[doc.tipoDocumento] || {
                          label: doc.tipoDocumento.replace(/_/g, ' '),
                          badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                          icon: FileText,
                        };
                        const TypeIcon = meta.icon;
                        return (
                          <tr
                            key={`${doc.tipoDocumento}-${doc.documentoId}`}
                            className={`transition-colors ${
                              doc.estaAnulado
                                ? 'bg-rose-50/20 hover:bg-rose-50/40'
                                : 'hover:bg-[#F8FAFC]'
                            }`}
                          >
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${meta.badgeClass}`}
                                >
                                  <TypeIcon className="w-3 h-3 shrink-0" />
                                  {meta.label}
                                </span>
                                <span className="font-mono font-bold text-[#1D2B4E]">
                                  {doc.codigo}
                                </span>
                              </div>
                              <div className="mt-1 text-[11px] text-[#686B76] tabular-nums flex items-center gap-1">
                                <Clock className="w-3 h-3 shrink-0" />
                                {fmtShortDate(doc.fecha)}
                              </div>
                            </td>

                            <td className="py-3 px-4 max-w-md">
                              <div className="font-semibold text-[#1D2B4E] truncate" title={doc.tercero}>
                                {doc.tercero}
                              </div>
                              <div
                                className="text-[11px] text-[#686B76] truncate mt-0.5"
                                title={doc.descripcion}
                              >
                                {doc.descripcion}
                              </div>
                            </td>

                            <td className="py-3 px-4 text-right font-bold tabular-nums text-[#1D2B4E] whitespace-nowrap">
                              {fmtCurrency(doc.monto)}
                            </td>

                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {doc.afectaInventario && (
                                  <span
                                    className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold inline-flex items-center gap-1"
                                    title="Afecta Inventario / Flota"
                                  >
                                    <Package className="w-3 h-3" /> Inv
                                  </span>
                                )}
                                {doc.afectaContabilidad && (
                                  <span
                                    className="px-2 py-0.5 rounded-full bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-[10px] font-semibold inline-flex items-center gap-1"
                                    title="Afecta Cuentas Contables"
                                  >
                                    <Calculator className="w-3 h-3" /> Cont
                                  </span>
                                )}
                                {!doc.afectaInventario && !doc.afectaContabilidad && (
                                  <span className="text-[11px] text-[#686B76]">—</span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                                  doc.estaAnulado
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    doc.estaAnulado ? 'bg-rose-600' : 'bg-emerald-600'
                                  }`}
                                />
                                {doc.estado}
                              </span>
                            </td>

                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => void handleOpenPreview(doc)}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  doc.estaAnulado
                                    ? 'bg-white text-[#1D2B4E] border border-[#DCE2EC] hover:bg-[#EEF2F8]'
                                    : 'bg-rose-600 text-white hover:bg-rose-700 shadow-2xs'
                                }`}
                              >
                                {doc.estaAnulado ? (
                                  <>
                                    <Eye className="w-3.5 h-3.5" />
                                    Ver detalle
                                  </>
                                ) : (
                                  <>
                                    <Ban className="w-3.5 h-3.5" />
                                    Anular
                                  </>
                                )}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Vista Móvil / Tablet: Tarjetas Responsivas */}
                <div className="lg:hidden divide-y divide-[#E5E8EE]">
                  {docs.map((doc) => {
                    const meta = DOC_TYPE_META[doc.tipoDocumento] || {
                      label: doc.tipoDocumento.replace(/_/g, ' '),
                      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                      icon: FileText,
                    };
                    const TypeIcon = meta.icon;
                    return (
                      <div
                        key={`${doc.tipoDocumento}-${doc.documentoId}`}
                        className="p-4 space-y-3 bg-white"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${meta.badgeClass}`}
                              >
                                <TypeIcon className="w-3 h-3" />
                                {meta.label}
                              </span>
                              <span className="font-mono text-xs font-bold text-[#1D2B4E]">
                                {doc.codigo}
                              </span>
                              <span className="text-[11px] text-[#686B76] tabular-nums">
                                · {fmtShortDate(doc.fecha)}
                              </span>
                            </div>
                            <h4 className="text-sm font-semibold text-[#1D2B4E] truncate">
                              {doc.tercero}
                            </h4>
                            <p className="text-[11px] text-[#686B76] line-clamp-2">
                              {doc.descripcion}
                            </p>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                              doc.estaAnulado
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {doc.estado}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                          <div className="flex items-center gap-1.5">
                            {doc.afectaInventario && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold inline-flex items-center gap-1">
                                <Package className="w-3 h-3" /> Inv
                              </span>
                            )}
                            {doc.afectaContabilidad && (
                              <span className="px-2 py-0.5 rounded-full bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-[10px] font-semibold inline-flex items-center gap-1">
                                <Calculator className="w-3 h-3" /> Cont
                              </span>
                            )}
                          </div>
                          <span className="font-bold text-sm text-[#1D2B4E] tabular-nums">
                            {fmtCurrency(doc.monto)}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleOpenPreview(doc)}
                          className={`w-full py-2 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                            doc.estaAnulado
                              ? 'bg-[#EEF2F8] text-[#1D2B4E] hover:bg-[#DCE2EC]'
                              : 'bg-rose-600 text-white hover:bg-rose-700'
                          }`}
                        >
                          {doc.estaAnulado ? (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              Ver detalle de anulación
                            </>
                          ) : (
                            <>
                              <Ban className="w-3.5 h-3.5" />
                              Revisar impacto y Anular
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MATRIZ DE COMPORTAMIENTO (INVENTARIO + CONTABILIDAD) */}
      {subTab === 'matriz' && (
        <div className="space-y-4">
          <div className="bg-[#1D2B4E] text-white rounded-2xl p-5 border-b-2 border-[#FDC62B] flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#FDC62B]">
                <ShieldCheck className="w-4 h-4" />
                Política Oficial de Integridad · BM Construcciones
              </div>
              <h3 className="text-base font-bold">
                Reglas Oficiales de Anulación — Inventario y Contabilidad BM Construcciones
              </h3>
              <p className="text-xs text-white/80 max-w-3xl">
                Consulta exactamente qué ocurre con la flota de maquinaria, la bodega de insumos, las cuentas del catálogo contable (Debe/Haber) y los estados financieros al anular cada tipo de documento.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 bg-white/10 p-1 rounded-xl shrink-0 self-start lg:self-auto">
              {(
                [
                  { id: 'TODAS', label: `Todas (${matrix.length})` },
                  { id: 'INVENTARIO', label: 'Mueven Inventario' },
                  { id: 'CONTABILIDAD', label: 'Reversión Contable' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMatrixFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    matrixFilter === f.id
                      ? 'bg-[#FDC62B] text-[#1D2B4E]'
                      : 'text-white/85 hover:bg-white/10'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {loadingMatrix ? (
            <div className="bg-white border border-[#DCE2EC] rounded-2xl p-12 text-center text-xs font-medium text-[#686B76]">
              Cargando matriz de reglas de anulación...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredMatrix.map((rule) => {
                const meta = DOC_TYPE_META[rule.tipoDocumento];
                const RuleIcon = meta?.icon || FileText;
                return (
                  <div
                    key={rule.tipoDocumento}
                    className="bg-white border border-[#DCE2EC] rounded-2xl overflow-hidden shadow-2xs flex flex-col"
                  >
                    <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0 mt-0.5">
                          <RuleIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                            {rule.modulo}
                          </span>
                          <h4 className="text-sm font-bold text-[#1D2B4E] leading-snug">
                            {rule.nombre}
                          </h4>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            rule.afectaInventario
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-white text-[#686B76] border-[#DCE2EC]'
                          }`}
                        >
                          {rule.afectaInventario ? 'Mueve Inventario' : 'Sin Stock'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            rule.afectaContabilidad
                              ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                              : 'bg-white text-[#686B76] border-[#DCE2EC]'
                          }`}
                        >
                          {rule.afectaContabilidad ? 'Reversión Contable' : 'Sin Póliza'}
                        </span>
                      </div>
                    </div>

                    <div className="p-4 space-y-2.5 text-xs flex-1">
                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                        <div className="font-bold text-[#1D2B4E] flex items-center gap-1.5 mb-1">
                          <Package className="w-3.5 h-3.5 text-[#D99B00]" />
                          Comportamiento del Inventario
                        </div>
                        <p className="text-[#4A5568] leading-relaxed">
                          {rule.comportamientoInventario}
                        </p>
                      </div>

                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                        <div className="font-bold text-[#1D2B4E] flex items-center gap-1.5 mb-1">
                          <Calculator className="w-3.5 h-3.5 text-[#1D2B4E]" />
                          Comportamiento Contable y Cuentas
                        </div>
                        <p className="text-[#4A5568] leading-relaxed">
                          {rule.comportamientoContable}
                        </p>
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {rule.cuentasAfectadas.map((cta) => (
                            <span
                              key={cta}
                              className="px-2 py-0.5 rounded-md bg-white border border-[#DCE2EC] text-[#1D2B4E] font-mono font-semibold text-[10px]"
                            >
                              {cta}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200/80">
                        <div className="font-bold text-emerald-900 flex items-center gap-1.5 mb-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Efecto en Estados Financieros
                        </div>
                        <p className="text-[#37474F]">{rule.efectoEstadosFinancieros}</p>
                      </div>

                      <div className="p-3 rounded-xl bg-rose-50/50 border border-rose-200/80">
                        <div className="font-bold text-rose-900 flex items-center gap-1.5 mb-1">
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                          Bloqueos de Seguridad
                        </div>
                        <ul className="list-disc pl-4 text-rose-900/90 space-y-0.5">
                          {rule.reglasBloqueo.map((r, idx) => (
                            <li key={idx}>{r}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: HISTORIAL DE ANULACIONES */}
      {subTab === 'historial' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#DCE2EC] rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-2xs">
            <div>
              <h3 className="text-sm font-bold text-[#1D2B4E]">
                Historial y Bitácora Forense de Anulaciones
              </h3>
              <p className="text-xs text-[#686B76]">
                Registro inmutable de documentos anulados, responsable, fecha y motivo oficial.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Filtrar historial..."
                  className="precision-input pl-8 pr-3 py-1.5 text-xs w-full"
                />
              </div>
              <button
                type="button"
                disabled={!history || exportingHistory}
                onClick={() => void handleExportHistory()}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {exportingHistory ? 'Exportando...' : 'Exportar Historial a Excel'}
              </button>
            </div>
          </div>

          {history && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Documentos Anulados
                </span>
                <p className="mt-1 text-xl font-bold text-rose-700 tabular-nums">
                  {historySummary.totalAnulados}
                </p>
              </div>
              <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Monto Total Anulado
                </span>
                <p className="mt-1 text-xl font-bold text-[#1D2B4E] tabular-nums">
                  {fmtCurrency(historySummary.montoAnulado)}
                </p>
              </div>
              <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Eventos en Bitácora Forense
                </span>
                <p className="mt-1 text-xl font-bold text-[#1D2B4E] tabular-nums">
                  {historySummary.totalEventos}
                </p>
              </div>
            </div>
          )}

          {loadingHistory ? (
            <div className="bg-white border border-[#DCE2EC] rounded-2xl p-12 text-center text-xs font-medium text-[#686B76]">
              Cargando historial de anulaciones...
            </div>
          ) : history ? (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              {/* Documentos Anulados */}
              <div className="xl:col-span-6 bg-white border border-[#DCE2EC] rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between">
                  <span className="font-bold text-xs text-[#1D2B4E]">
                    Documentos Anulados ({history.totalDocumentosAnulados})
                  </span>
                  <span className="text-[11px] text-[#686B76]">Clic en ver para auditar</span>
                </div>
                <div className="overflow-x-auto max-h-[500px]">
                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-[#F8FAFC] text-[#686B76] uppercase text-[10px] sticky top-0 border-b border-[#E5E8EE]">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Documento</th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Tercero</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">Monto</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">Auditar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E8EE]">
                      {history.documentosAnulados.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-10 text-center text-[#686B76]">
                            No hay documentos anulados registrados.
                          </td>
                        </tr>
                      ) : (
                        history.documentosAnulados.map((d) => {
                          const meta = DOC_TYPE_META[d.tipoDocumento];
                          return (
                            <tr
                              key={`${d.tipoDocumento}-${d.documentoId}`}
                              className="hover:bg-[#F8FAFC] transition-colors"
                            >
                              <td className="px-3.5 py-2.5 whitespace-nowrap">
                                <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold text-[10px] mr-1.5">
                                  {meta?.label || d.tipoDocumento}
                                </span>
                                <span className="font-mono font-bold text-[#1D2B4E]">
                                  {d.codigo}
                                </span>
                                <div className="text-[10px] text-[#686B76] mt-0.5 tabular-nums">
                                  {fmtShortDate(d.fecha)}
                                </div>
                              </td>
                              <td className="px-3.5 py-2.5 text-[#1D2B4E] font-medium max-w-[180px] truncate">
                                {d.tercero}
                              </td>
                              <td className="px-3.5 py-2.5 text-right tabular-nums font-bold text-[#1D2B4E] whitespace-nowrap">
                                {fmtCurrency(d.monto)}
                              </td>
                              <td className="px-3.5 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => void handleOpenPreview(d)}
                                  className="p-1.5 rounded-lg border border-[#DCE2EC] text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer"
                                  title="Ver detalle de anulación"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Bitácora Forense Timeline */}
              <div className="xl:col-span-6 bg-white border border-[#DCE2EC] rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between">
                  <span className="font-bold text-xs text-[#1D2B4E]">
                    Bitácora Forense ({history.bitacoraAnulaciones.length} eventos)
                  </span>
                  <span className="text-[11px] text-[#686B76]">Trazabilidad inmutable</span>
                </div>
                <div className="divide-y divide-[#E5E8EE] max-h-[500px] overflow-y-auto">
                  {history.bitacoraAnulaciones.length === 0 ? (
                    <div className="px-4 py-10 text-center text-xs text-[#686B76]">
                      Sin eventos de anulación en bitácora.
                    </div>
                  ) : (
                    history.bitacoraAnulaciones.map((b) => (
                      <div key={b.id} className="p-3.5 hover:bg-[#F8FAFC] transition-colors space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200 font-semibold text-[10px]">
                            {b.accion.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[11px] text-[#686B76] tabular-nums">
                            {fmtDateTime(b.fecha)}
                          </span>
                        </div>
                        <p className="text-[#1D2B4E] leading-relaxed break-words">
                          {formatAuditDetails(b.detalles)}
                        </p>
                        <div className="flex items-center gap-1.5 text-[11px] text-[#686B76]">
                          <User className="w-3 h-3" />
                          <span>Ejecutado por: <strong className="text-[#1D2B4E]">{b.usuario}</strong></span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {modalOpen && (
        <VoidingImpactModal
          preview={preview}
          loading={loadingPreview}
          canExecute={canExecuteVoiding}
          onClose={() => {
            setModalOpen(false);
            setPreview(null);
          }}
          onConfirmVoid={handleConfirmVoid}
        />
      )}
    </div>
  );
}
