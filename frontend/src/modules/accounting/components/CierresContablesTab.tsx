import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Lock,
  LockOpen,
  Plus,
  RefreshCw,
  Eye,
  Download,
  CheckCircle2,
  AlertCircle,
  GitCompareArrows,
  X,
  TrendingUp,
  TrendingDown,
  Minus,
  Search,
  RotateCcw,
} from 'lucide-react';
import {
  crearCierreContable,
  listarCierresContables,
  obtenerCierreContable,
  reabrirCierreContable,
  recerrarCierreContable,
  type CierreContableDetalle,
  type CierreContableResumen,
} from '../services/accounting.api';
import { exportAccountingEstadosFinancierosExcel } from '../../cxc/services/export-estado-cuenta.service';

const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const formatCurrency = (amount: number) => {
  const val = Number.isNaN(Number(amount)) ? 0 : Number(amount);
  return `C$ ${val.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const formatDate = (dateStr?: string | null) => {
  if (!dateStr) return '—';
  const clean = String(dateStr).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) {
    const d = new Date(
      Number(parts[0]),
      Number(parts[1]) - 1,
      Number(parts[2]),
    );
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('es-NI', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    }
  }
  return clean;
};

const buildPeriodoSuggestion = (
  fechaIso: string,
  tipo: 'APERTURA' | 'MENSUAL' | 'ANUAL',
) => {
  const [yStr, mStr] = fechaIso.split('-');
  const anio = yStr || String(new Date().getFullYear());
  const mesNum = Math.max(1, Math.min(12, Number(mStr) || 12));
  const mesNombre = MESES_ES[mesNum - 1] || 'Diciembre';
  const mesPad = String(mesNum).padStart(2, '0');

  if (tipo === 'ANUAL') {
    return {
      codigo: `${anio}-ANUAL`,
      nombre: `Cierre Anual ${anio}`,
    };
  }
  if (tipo === 'APERTURA') {
    return {
      codigo: `${anio}-${mesPad}-INI`,
      nombre: `Corte Inicial ${mesNombre} ${anio}`,
    };
  }
  return {
    codigo: `${anio}-${mesPad}`,
    nombre: `Cierre Mensual ${mesNombre} ${anio}`,
  };
};

export const CierresContablesTab: React.FC = () => {
  const [cierres, setCierres] = useState<CierreContableResumen[]>([]);
  const [bloqueosActivos, setBloqueosActivos] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filtros
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filtroTipo, setFiltroTipo] = useState<string>('TODOS');

  // Visor de detalle congelado
  const [selectedDetalle, setSelectedDetalle] =
    useState<CierreContableDetalle | null>(null);
  const [loadingDetalleId, setLoadingDetalleId] = useState<string | null>(null);
  const [detalleSubTab, setDetalleSubTab] = useState<
    'BALANCE' | 'PL' | 'BALANZA' | 'BANCOS'
  >('BALANCE');
  const [exportingId, setExportingId] = useState<string | null>(null);

  // Comparador lado a lado
  const [compareAId, setCompareAId] = useState<string>('');
  const [compareBId, setCompareBId] = useState<string>('');

  // Modal Guardar Nuevo Cierre
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const defaultFecha = new Date().toISOString().slice(0, 10);
  const defaultSugg = buildPeriodoSuggestion(defaultFecha, 'MENSUAL');
  const [formTipo, setFormTipo] = useState<'APERTURA' | 'MENSUAL' | 'ANUAL'>(
    'MENSUAL',
  );
  const [formFechaCorte, setFormFechaCorte] = useState<string>(defaultFecha);
  const [formCodigo, setFormCodigo] = useState<string>(defaultSugg.codigo);
  const [formNombre, setFormNombre] = useState<string>(defaultSugg.nombre);
  const [formBloquear, setFormBloquear] = useState<boolean>(false);
  const [formNotas, setFormNotas] = useState<string>('');

  // Modal Reabrir
  const [reabrirTarget, setReabrirTarget] =
    useState<CierreContableResumen | null>(null);
  const [motivoReapertura, setMotivoReapertura] = useState<string>('');

  // Modal Recerrar
  const [recerrarTarget, setRecerrarTarget] =
    useState<CierreContableResumen | null>(null);
  const [recerrarBloquear, setRecerrarBloquear] = useState<boolean>(false);
  const [recerrarNotas, setRecerrarNotas] = useState<string>('');

  const loadCierres = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await listarCierresContables();
      const list = res?.cierres || [];
      setCierres(list);
      setBloqueosActivos(res?.bloqueosActivos || 0);
      if (list.length >= 2) {
        setCompareBId((prev) => prev || list[0].id);
        setCompareAId((prev) => prev || list[1].id);
      } else if (list.length === 1) {
        setCompareAId(list[0].id);
        setCompareBId('');
      }
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'No se pudo cargar el histórico de cierres contables.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCierres();
  }, [loadCierres]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || isSubmitting) return;
      if (showCreateModal) setShowCreateModal(false);
      else if (reabrirTarget) setReabrirTarget(null);
      else if (recerrarTarget) setRecerrarTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showCreateModal, reabrirTarget, recerrarTarget, isSubmitting]);

  const handleOpenCreateModal = (preset?: {
    tipo: 'APERTURA' | 'MENSUAL' | 'ANUAL';
    fechaCorte?: string;
    notas?: string;
  }) => {
    const tipo = preset?.tipo || 'MENSUAL';
    const fecha = preset?.fechaCorte || new Date().toISOString().slice(0, 10);
    const sugg = buildPeriodoSuggestion(fecha, tipo);
    setFormTipo(tipo);
    setFormFechaCorte(fecha);
    setFormCodigo(sugg.codigo);
    setFormNombre(sugg.nombre);
    setFormBloquear(tipo === 'ANUAL');
    setFormNotas(preset?.notas || '');
    setError(null);
    setShowCreateModal(true);
  };

  const handleTipoOrFechaChange = (
    nextFecha: string,
    nextTipo: 'APERTURA' | 'MENSUAL' | 'ANUAL',
  ) => {
    setFormFechaCorte(nextFecha);
    setFormTipo(nextTipo);
    const sugg = buildPeriodoSuggestion(nextFecha, nextTipo);
    setFormCodigo(sugg.codigo);
    setFormNombre(sugg.nombre);
  };

  const handleCrearCierre = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const creado = await crearCierreContable({
        codigoPeriodo: formCodigo.trim(),
        nombrePeriodo: formNombre.trim(),
        tipoCierre: formTipo,
        fechaCorte: formFechaCorte,
        bloquearMovimientos: formBloquear,
        notas: formNotas.trim() || undefined,
      });
      setShowCreateModal(false);
      setSuccessMsg(
        `Cierre "${creado.nombrePeriodo}" (${creado.codigoPeriodo}) guardado y congelado correctamente.`,
      );
      setSelectedDetalle(creado);
      setDetalleSubTab('BALANCE');
      await loadCierres();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'No se pudo generar el cierre contable del período.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerDetalle = async (cierreId: string) => {
    setLoadingDetalleId(cierreId);
    setError(null);
    try {
      const det = await obtenerCierreContable(cierreId);
      setSelectedDetalle(det);
      setDetalleSubTab('BALANCE');
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'No se pudo cargar el detalle congelado del cierre.',
      );
    } finally {
      setLoadingDetalleId(null);
    }
  };

  const handleExportarCierreExcel = async (cierreId: string) => {
    setExportingId(cierreId);
    setError(null);
    try {
      const det =
        selectedDetalle?.id === cierreId
          ? selectedDetalle
          : await obtenerCierreContable(cierreId);
      await exportAccountingEstadosFinancierosExcel({
        cxcData: {
          resumenGlobal: {
            totalFacturado: 0,
            totalCobrado: 0,
            totalPendiente: det.saldoCxc,
            totalVencido: 0,
          },
          clientes: [],
        },
        cxpData: {
          resumenGlobal: {
            totalGastosMantenimiento: 0,
            totalPendientePago: det.saldoCxp,
            totalPagado: 0,
          },
          cuentasPorPagar: [],
        },
        plData: det.plSnapshot,
        balanceData: det.balanceSnapshot,
      });
      setSuccessMsg(
        `Excel histórico del período ${det.codigoPeriodo} generado correctamente.`,
      );
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'No se pudo exportar el Excel del cierre histórico.',
      );
    } finally {
      setExportingId(null);
    }
  };

  const handleConfirmReabrir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reabrirTarget) return;
    setIsSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await reabrirCierreContable(reabrirTarget.id, motivoReapertura.trim());
      const cod = reabrirTarget.codigoPeriodo;
      setReabrirTarget(null);
      setMotivoReapertura('');
      setSuccessMsg(
        `Período ${cod} reabierto. Ahora puedes registrar ajustes y luego volver a cerrarlo para actualizar su fotografía.`,
      );
      if (selectedDetalle?.id === reabrirTarget.id) {
        setSelectedDetalle((prev) =>
          prev ? { ...prev, estado: 'REABIERTO' } : null,
        );
      }
      await loadCierres();
    } catch (err: any) {
      setError(
        err?.response?.data?.message || 'No se pudo reabrir el período.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmRecerrar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recerrarTarget) return;
    setIsSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await recerrarCierreContable(recerrarTarget.id, {
        bloquearMovimientos: recerrarBloquear,
        notas: recerrarNotas.trim() || undefined,
      });
      setRecerrarTarget(null);
      setSuccessMsg(
        `Período ${updated.codigoPeriodo} recerrado y fotografía financiera actualizada.`,
      );
      if (selectedDetalle?.id === updated.id) {
        setSelectedDetalle(updated);
      }
      await loadCierres();
    } catch (err: any) {
      setError(
        err?.response?.data?.message || 'No se pudo recerrar el período.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const cierresFiltrados = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return cierres.filter((c) => {
      if (filtroTipo !== 'TODOS' && c.tipoCierre !== filtroTipo) return false;
      if (q) {
        return (
          c.codigoPeriodo.toLowerCase().includes(q) ||
          c.nombrePeriodo.toLowerCase().includes(q) ||
          (c.notas || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [cierres, filtroTipo, searchTerm]);

  const ultimoCierre = cierres[0] || null;
  const compareA = cierres.find((c) => c.id === compareAId) || null;
  const compareB = cierres.find((c) => c.id === compareBId) || null;

  const comparisonRows = useMemo(() => {
    if (!compareA || !compareB) return [];
    const metrics: Array<{
      label: string;
      key: keyof CierreContableResumen;
      favorableUp: boolean;
    }> = [
      { label: 'Ingresos Operativos Brutos', key: 'totalIngresos', favorableUp: true },
      { label: 'Costos Operativos y de Venta', key: 'totalCostos', favorableUp: false },
      { label: 'Utilidad Bruta', key: 'utilidadBruta', favorableUp: true },
      { label: 'Gastos de Administración y Nómina', key: 'totalGastos', favorableUp: false },
      { label: 'Utilidad Neta del Ejercicio', key: 'utilidadNeta', favorableUp: true },
      { label: 'Total Activos', key: 'totalActivos', favorableUp: true },
      { label: 'Total Pasivos', key: 'totalPasivos', favorableUp: false },
      { label: 'Total Patrimonio', key: 'totalPatrimonio', favorableUp: true },
      { label: 'Disponibilidad Caja + Bancos', key: 'disponibilidadCajaBancos', favorableUp: true },
      { label: 'Saldo Cuentas por Cobrar (CxC)', key: 'saldoCxc', favorableUp: false },
      { label: 'Saldo Cuentas por Pagar (CxP)', key: 'saldoCxp', favorableUp: false },
    ];

    return metrics.map((m) => {
      const valA = Number(compareA[m.key] || 0);
      const valB = Number(compareB[m.key] || 0);
      const diff = Math.round((valB - valA) * 100) / 100;
      const pct =
        Math.abs(valA) > 0.009
          ? Math.round((diff / Math.abs(valA)) * 10000) / 100
          : null;
      return { ...m, valA, valB, diff, pct };
    });
  }, [compareA, compareB]);

  return (
    <div className="space-y-4">
      {/* Encabezado y Acciones */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl px-5 py-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2">
            <Archive className="w-4 h-4 text-[#1D2B4E]" />
            <span>Cierres Contables e Histórico de Estados Financieros</span>
          </h3>
          <p className="text-xs text-[#686B76] mt-0.5">
            Congela fotografías oficiales de Balance General, Estado de Resultados (P&amp;L), Balanza y Tesorería por período y compáralos en el tiempo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadCierres}
            disabled={isLoading}
            title="Recargar historial de cierres"
            className="btn-precision-outline py-2 px-3 text-xs cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
            />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenCreateModal({ tipo: 'MENSUAL' })}
            className="btn-precision-primary py-2 px-4 text-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#FDC62B]" />
            <span>Guardar Cierre de Período</span>
          </button>
        </div>
      </div>

      {/* KPIs Compactos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Cierres Guardados
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {cierres.length}
          </span>
          <span className="text-[11px] text-[#686B76]">
            Instantáneas históricas en BD
          </span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Último Período Guardado
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5 truncate">
            {ultimoCierre ? ultimoCierre.codigoPeriodo : 'Sin cierres'}
          </span>
          <span className="text-[11px] text-[#686B76] block truncate">
            {ultimoCierre
              ? `Corte: ${formatDate(ultimoCierre.fechaCorte)}`
              : 'Guarda tu primer corte contable'}
          </span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Utilidad Neta (Último Cierre)
          </span>
          <span
            className={`text-lg sm:text-xl font-bold tracking-tight tabular-nums block mt-0.5 ${
              ultimoCierre && ultimoCierre.utilidadNeta < 0
                ? 'text-red-700'
                : 'text-emerald-700'
            }`}
          >
            {ultimoCierre ? formatCurrency(ultimoCierre.utilidadNeta) : 'C$ 0.00'}
          </span>
          <span className="text-[11px] text-[#686B76]">
            Resultado congelado al corte
          </span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Períodos con Bloqueo Activo
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {bloqueosActivos}
          </span>
          <span className="text-[11px] text-[#686B76]">
            Protegen fechas contra edición
          </span>
        </div>
      </div>

      {/* Alertas */}
      {error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-1 rounded-lg hover:bg-red-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="p-1 rounded-lg hover:bg-emerald-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Guía rápida cuando aún no existen cierres guardados */}
      {!isLoading && cierres.length === 0 && (
        <div className="bg-[#EEF2F8] border border-[#DCE2EC] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h4 className="text-sm font-semibold text-[#1D2B4E]">
              Aún no has guardado ningún cierre histórico de estados financieros
            </h4>
            <p className="text-xs text-[#4A5568] leading-relaxed">
              Recomendación para BM Construcciones: guarda primero una fotografía de apertura/base o el cierre del mes en curso para congelar Balance General, P&amp;L y Balanza y poder comparar mes contra mes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                handleOpenCreateModal({
                  tipo: 'APERTURA',
                  fechaCorte: '2026-10-31',
                  notas: 'Corte base con saldos iniciales oficiales BM Construcciones',
                })
              }
              className="btn-precision-outline py-2 px-3 text-xs cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Guardar Corte Base (Oct 2026)</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenCreateModal({ tipo: 'MENSUAL' })}
              className="btn-precision-primary py-2 px-3.5 text-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#FDC62B]" />
              <span>Guardar Cierre Actual</span>
            </button>
          </div>
        </div>
      )}

      {/* Tabla de Cierres Históricos */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-[#1D2B4E]">
              Historial de Cierres Contables Guardados
            </h4>
            <p className="text-[11px] text-[#686B76]">
              Cada cierre conserva intactos los saldos, cuentas y resultados al momento del corte.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar período..."
                className="precision-input pl-8 pr-7 py-1.5 text-xs w-44 bg-white"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <select
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value)}
              className="precision-input w-auto py-1.5 px-3 text-xs font-semibold bg-white"
            >
              <option value="TODOS">Todos los tipos</option>
              <option value="APERTURA">Apertura / Base</option>
              <option value="MENSUAL">Mensuales</option>
              <option value="ANUAL">Anuales</option>
            </select>
          </div>
        </div>

        {isLoading ? (
          <div className="p-10 text-center">
            <div className="w-7 h-7 border-[3px] border-[#1D2B4E] border-t-[#FDC62B] rounded-full animate-spin mx-auto mb-2" />
            <p className="text-xs font-medium text-[#686B76]">
              Cargando cierres contables guardados...
            </p>
          </div>
        ) : cierresFiltrados.length === 0 ? (
          <div className="p-8 text-center text-xs font-medium text-[#686B76]">
            No hay cierres contables registrados para el criterio seleccionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  <th className="py-2.5 px-4">Período</th>
                  <th className="py-2.5 px-3 text-center">Tipo</th>
                  <th className="py-2.5 px-3">Fecha Corte</th>
                  <th className="py-2.5 px-3 text-right">Total Activos</th>
                  <th className="py-2.5 px-3 text-right">Ingresos</th>
                  <th className="py-2.5 px-3 text-right">Utilidad Neta</th>
                  <th className="py-2.5 px-3 text-right">Caja + Bancos</th>
                  <th className="py-2.5 px-3 text-center">Estado</th>
                  <th className="py-2.5 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE]">
                {cierresFiltrados.map((c) => {
                  const isClosed = c.estado === 'CERRADO';
                  const isViewing = selectedDetalle?.id === c.id;
                  return (
                    <tr
                      key={c.id}
                      className={`transition-colors ${
                        isViewing ? 'bg-[#EEF2F8]/60' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                          {c.codigoPeriodo}
                        </div>
                        <div className="font-semibold text-[#1D2B4E]">
                          {c.nombrePeriodo}
                        </div>
                        {c.cerradoPorNombre && (
                          <div className="text-[11px] text-[#686B76]">
                            Por: {c.cerradoPorNombre}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            c.tipoCierre === 'ANUAL'
                              ? 'bg-[#1D2B4E] text-[#FDC62B] border-[#1D2B4E]'
                              : c.tipoCierre === 'APERTURA'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                          }`}
                        >
                          {c.tipoCierre}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#686B76] whitespace-nowrap">
                        {formatDate(c.fechaCorte)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1B1D22] tabular-nums whitespace-nowrap">
                        {formatCurrency(c.totalActivos)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1B1D22] tabular-nums whitespace-nowrap">
                        {formatCurrency(c.totalIngresos)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          c.utilidadNeta < 0
                            ? 'text-red-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatCurrency(c.utilidadNeta)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                        {formatCurrency(c.disponibilidadCajaBancos)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="inline-flex flex-col items-center gap-1">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              isClosed
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {isClosed ? (
                              <Lock className="w-2.5 h-2.5" />
                            ) : (
                              <LockOpen className="w-2.5 h-2.5" />
                            )}
                            {c.estado}
                          </span>
                          {isClosed && c.bloquearMovimientos && (
                            <span className="text-[10px] text-[#686B76]">
                              Fechas bloqueadas
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleVerDetalle(c.id)}
                            disabled={loadingDetalleId === c.id}
                            title="Ver Balance General, P&L y Balanza congelados"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EEF2F8] hover:bg-[#1D2B4E] text-[#1D2B4E] hover:text-white border border-[#DCE2EC] text-xs font-semibold transition-all cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>
                              {loadingDetalleId === c.id ? '...' : 'Ver'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleExportarCierreExcel(c.id)}
                            disabled={exportingId === c.id}
                            title="Descargar Excel histórico de este cierre"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#F8FAFC] text-[#1D2B4E] border border-[#DCE2EC] text-xs font-semibold transition-all cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              {exportingId === c.id ? '...' : 'Excel'}
                            </span>
                          </button>

                          {isClosed ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReabrirTarget(c);
                                setMotivoReapertura('');
                              }}
                              title="Reabrir período para permitir ajustes auditados"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition-all cursor-pointer"
                            >
                              <LockOpen className="w-3.5 h-3.5" />
                              <span>Reabrir</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setRecerrarTarget(c);
                                setRecerrarBloquear(c.bloquearMovimientos);
                                setRecerrarNotas(c.notas || '');
                              }}
                              title="Volver a cerrar y actualizar la fotografía financiera"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 hover:border-emerald-600 text-xs font-semibold transition-all cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Recerrar</span>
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
        )}
      </div>

      {/* Visor de Estados Financieros Congelados */}
      {selectedDetalle && (
        <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#1D2B4E] text-white flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-[#FDC62B]">
                  {selectedDetalle.codigoPeriodo}
                </span>
                <span className="text-sm font-semibold">
                  {selectedDetalle.nombrePeriodo}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Fotografía congelada al {formatDate(selectedDetalle.fechaCorte)}
                {selectedDetalle.notas ? ` · ${selectedDetalle.notas}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportarCierreExcel(selectedDetalle.id)}
                disabled={exportingId === selectedDetalle.id}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FDC62B] hover:bg-[#EAB308] text-[#1D2B4E] text-xs font-bold transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar Excel</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedDetalle(null)}
                title="Cerrar visor histórico"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Subtabs internos del visor */}
          <div className="px-5 py-2.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'BALANCE', label: 'Balance General' },
                { id: 'PL', label: 'Estado de Resultados (P&L)' },
                { id: 'BALANZA', label: 'Balanza de Comprobación' },
                { id: 'BANCOS', label: 'Bancos y Caja' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setDetalleSubTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  detalleSubTab === t.id
                    ? 'bg-[#1D2B4E] text-white'
                    : 'text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="p-5">
            {detalleSubTab === 'BALANCE' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="border border-[#DCE2EC] rounded-xl p-4 bg-[#F8FAFC] space-y-2.5">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-emerald-700 border-b border-[#E5E8EE] pb-2">
                    Activos Congelados
                  </h5>
                  <div className="flex justify-between">
                    <span>Efectivo y Bancos</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatCurrency(
                        selectedDetalle.balanceSnapshot?.activos?.corrientes
                          ?.efectivoYBancos || 0,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Cuentas por Cobrar</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatCurrency(
                        selectedDetalle.balanceSnapshot?.activos?.corrientes
                          ?.cuentasPorCobrar || 0,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total Activo Corriente</span>
                    <span className="font-mono font-bold tabular-nums">
                      {formatCurrency(
                        selectedDetalle.balanceSnapshot?.activos?.corrientes
                          ?.totalActivoCorriente || 0,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total Activo No Corriente Neto</span>
                    <span className="font-mono font-bold tabular-nums">
                      {formatCurrency(
                        selectedDetalle.balanceSnapshot?.activos?.noCorrientes
                          ?.totalActivoNoCorriente || 0,
                      )}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[#E5E8EE] flex justify-between text-sm font-bold text-emerald-800">
                    <span>TOTAL ACTIVOS</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(selectedDetalle.totalActivos)}
                    </span>
                  </div>
                </div>

                <div className="border border-[#DCE2EC] rounded-xl p-4 bg-[#F8FAFC] space-y-2.5">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-amber-700 border-b border-[#E5E8EE] pb-2">
                    Pasivos y Patrimonio Congelados
                  </h5>
                  <div className="flex justify-between">
                    <span>Total Pasivos</span>
                    <span className="font-mono font-bold tabular-nums">
                      {formatCurrency(selectedDetalle.totalPasivos)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Capital Social y Utilidades Acumuladas</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatCurrency(
                        selectedDetalle.balanceSnapshot?.patrimonio
                          ?.capitalContableYUtilidades || 0,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Resultado del Ejercicio</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatCurrency(
                        selectedDetalle.balanceSnapshot?.patrimonio
                          ?.resultadoDelEjercicio || 0,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total Patrimonio</span>
                    <span className="font-mono font-bold tabular-nums">
                      {formatCurrency(selectedDetalle.totalPatrimonio)}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[#E5E8EE] flex justify-between text-sm font-bold text-[#1D2B4E]">
                    <span>TOTAL PASIVOS + PATRIMONIO</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(
                        selectedDetalle.totalPasivos +
                          selectedDetalle.totalPatrimonio,
                      )}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {detalleSubTab === 'PL' && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                    <span className="text-[11px] font-semibold uppercase text-[#686B76] block">
                      Ingresos Brutos
                    </span>
                    <span className="text-base font-bold text-emerald-700 font-mono tabular-nums">
                      {formatCurrency(selectedDetalle.totalIngresos)}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                    <span className="text-[11px] font-semibold uppercase text-[#686B76] block">
                      Costos Operativos
                    </span>
                    <span className="text-base font-bold text-amber-700 font-mono tabular-nums">
                      {formatCurrency(selectedDetalle.totalCostos)}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                    <span className="text-[11px] font-semibold uppercase text-[#686B76] block">
                      Gastos Adm. y Nómina
                    </span>
                    <span className="text-base font-bold text-red-700 font-mono tabular-nums">
                      {formatCurrency(selectedDetalle.totalGastos)}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#1D2B4E] text-white">
                    <span className="text-[11px] font-semibold uppercase text-slate-300 block">
                      Utilidad Neta
                    </span>
                    <span className="text-base font-bold text-[#FDC62B] font-mono tabular-nums">
                      {formatCurrency(selectedDetalle.utilidadNeta)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {detalleSubTab === 'BALANZA' && (
              <div className="overflow-x-auto border border-[#DCE2EC] rounded-xl max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76] sticky top-0">
                      <th className="py-2 px-3">Código</th>
                      <th className="py-2 px-3">Cuenta</th>
                      <th className="py-2 px-3 text-right">Mov. Debe</th>
                      <th className="py-2 px-3 text-right">Mov. Haber</th>
                      <th className="py-2 px-3 text-right">Saldo Deudor</th>
                      <th className="py-2 px-3 text-right">Saldo Acreedor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E8EE]">
                    {(selectedDetalle.balanzaSnapshot?.cuentas || [])
                      .filter(
                        (c) =>
                          c.aceptaMovimiento &&
                          (c.saldoInicialDebe > 0 ||
                            c.saldoInicialHaber > 0 ||
                            c.movimientoDebe > 0 ||
                            c.movimientoHaber > 0),
                      )
                      .map((c) => (
                        <tr key={c.codigo} className="hover:bg-[#F8FAFC]">
                          <td className="py-2 px-3 font-mono text-[11px] font-semibold text-[#1D2B4E]">
                            {c.codigo}
                          </td>
                          <td className="py-2 px-3 font-medium text-[#1D2B4E]">
                            {c.nombre}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {c.movimientoDebe > 0
                              ? formatCurrency(c.movimientoDebe)
                              : '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {c.movimientoHaber > 0
                              ? formatCurrency(c.movimientoHaber)
                              : '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                            {c.saldoFinalDeudor > 0
                              ? formatCurrency(c.saldoFinalDeudor)
                              : '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold text-[#1D2B4E] tabular-nums">
                            {c.saldoFinalAcreedor > 0
                              ? formatCurrency(c.saldoFinalAcreedor)
                              : '—'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}

            {detalleSubTab === 'BANCOS' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {(selectedDetalle.bancosSnapshot?.cuentas || []).map((b) => (
                  <div
                    key={b.codigo}
                    className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono text-[11px] font-semibold text-[#686B76] block">
                        {b.codigo} · {b.grupo}
                      </span>
                      <span className="font-semibold text-[#1D2B4E]">
                        {b.nombre}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                      {formatCurrency(b.saldoActual)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Comparador de Períodos Lado a Lado */}
      {cierres.length >= 2 && (
        <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2">
                <GitCompareArrows className="w-4 h-4 text-[#1D2B4E]" />
                <span>Comparador de Períodos Financieros</span>
              </h4>
              <p className="text-[11px] text-[#686B76]">
                Analiza variaciones en Córdobas (C$) y porcentaje (%) entre dos cierres guardados.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-[#686B76]">Base (A):</span>
                <select
                  value={compareAId}
                  onChange={(e) => setCompareAId(e.target.value)}
                  className="precision-input w-auto py-1.5 px-3 text-xs font-semibold bg-white"
                >
                  {cierres.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.codigoPeriodo} — {c.nombrePeriodo}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-[#686B76]">
                  Comparado (B):
                </span>
                <select
                  value={compareBId}
                  onChange={(e) => setCompareBId(e.target.value)}
                  className="precision-input w-auto py-1.5 px-3 text-xs font-semibold bg-white"
                >
                  {cierres.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.codigoPeriodo} — {c.nombrePeriodo}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {compareA && compareB && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                    <th className="py-2.5 px-4">Indicador Contable</th>
                    <th className="py-2.5 px-4 text-right">
                      {compareA.codigoPeriodo}
                    </th>
                    <th className="py-2.5 px-4 text-right">
                      {compareB.codigoPeriodo}
                    </th>
                    <th className="py-2.5 px-4 text-right">Variación (C$)</th>
                    <th className="py-2.5 px-4 text-right">Variación (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EE]">
                  {comparisonRows.map((row) => {
                    const isPositive = row.diff > 0.009;
                    const isNegative = row.diff < -0.009;
                    const isGood = isPositive
                      ? row.favorableUp
                      : isNegative
                        ? !row.favorableUp
                        : null;
                    return (
                      <tr
                        key={row.key}
                        className="hover:bg-[#F8FAFC] transition-colors"
                      >
                        <td className="py-2.5 px-4 font-semibold text-[#1D2B4E]">
                          {row.label}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-[#4A5568] tabular-nums whitespace-nowrap">
                          {formatCurrency(row.valA)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                          {formatCurrency(row.valB)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            isGood === true
                              ? 'text-emerald-700'
                              : isGood === false
                                ? 'text-red-700'
                                : 'text-[#686B76]'
                          }`}
                        >
                          {isPositive ? '+' : ''}
                          {formatCurrency(row.diff)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums border ${
                              isGood === true
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : isGood === false
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : 'bg-[#F8FAFC] text-[#686B76] border-[#DCE2EC]'
                            }`}
                          >
                            {isPositive ? (
                              <TrendingUp className="w-3 h-3" />
                            ) : isNegative ? (
                              <TrendingDown className="w-3 h-3" />
                            ) : (
                              <Minus className="w-3 h-3" />
                            )}
                            {row.pct === null
                              ? 'N/A'
                              : `${row.pct > 0 ? '+' : ''}${row.pct.toFixed(1)}%`}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal BM: Guardar Nuevo Cierre de Período */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="crear-cierre-modal-title"
          onClick={() => {
            if (!isSubmitting) setShowCreateModal(false);
          }}
        >
          <form
            onSubmit={handleCrearCierre}
            className="bg-white border border-[#DCE2EC] rounded-2xl shadow-xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#1D2B4E] flex items-center justify-center">
                  <Archive className="w-4 h-4 text-[#FDC62B]" />
                </div>
                <h3
                  id="crear-cierre-modal-title"
                  className="text-sm font-semibold text-[#1D2B4E]"
                >
                  Guardar Cierre Contable de Período
                </h3>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-[#4A5568] leading-relaxed">
                El sistema congelará los valores actuales de{' '}
                <strong className="text-[#1D2B4E]">
                  Balanza de Comprobación, Estado de Resultados (P&amp;L), Balance General y Bancos/Caja
                </strong>{' '}
                como registro histórico oficial.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                    Tipo de Cierre *
                  </label>
                  <select
                    value={formTipo}
                    onChange={(e) =>
                      handleTipoOrFechaChange(
                        formFechaCorte,
                        e.target.value as 'APERTURA' | 'MENSUAL' | 'ANUAL',
                      )
                    }
                    className="precision-input py-2 px-3 text-xs font-semibold bg-white"
                  >
                    <option value="APERTURA">APERTURA (Corte Base)</option>
                    <option value="MENSUAL">MENSUAL</option>
                    <option value="ANUAL">ANUAL (Cierre de Ejercicio)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                    Fecha de Corte *
                  </label>
                  <input
                    type="date"
                    required
                    value={formFechaCorte}
                    onChange={(e) =>
                      handleTipoOrFechaChange(e.target.value, formTipo)
                    }
                    className="precision-input py-2 px-3 text-xs font-mono font-semibold bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                    Código Período *
                  </label>
                  <input
                    type="text"
                    required
                    value={formCodigo}
                    onChange={(e) => setFormCodigo(e.target.value)}
                    placeholder="Ej. 2026-12"
                    className="precision-input py-2 px-3 text-xs font-mono font-semibold bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                    Nombre del Período *
                  </label>
                  <input
                    type="text"
                    required
                    value={formNombre}
                    onChange={(e) => setFormNombre(e.target.value)}
                    placeholder="Ej. Cierre Mensual Diciembre 2026"
                    className="precision-input py-2 px-3 text-xs bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Notas de Cierre (Opcional)
                </label>
                <input
                  type="text"
                  value={formNotas}
                  onChange={(e) => setFormNotas(e.target.value)}
                  placeholder="Ej. Conciliado contra bancos LA FISE y declaración DGI..."
                  className="precision-input py-2 px-3 text-xs bg-white"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] cursor-pointer">
                <input
                  type="checkbox"
                  checked={formBloquear}
                  onChange={(e) => setFormBloquear(e.target.checked)}
                  className="mt-0.5 rounded border-[#DCE2EC] accent-[#1D2B4E]"
                />
                <span>
                  <strong className="text-[#1D2B4E] block">
                    Bloquear asientos manuales hasta la fecha de corte
                  </strong>
                  <span className="text-[#686B76]">
                    Evita crear o anular comprobantes manuales con fecha igual o anterior al corte (se puede reabrir con motivo si se requiere ajuste).
                  </span>
                </span>
              </label>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowCreateModal(false)}
                className="btn-precision-outline py-2 px-3.5 text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-precision-primary py-2 px-4 text-xs cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-[#FDC62B]" />
                <span>
                  {isSubmitting ? 'Guardando cierre...' : 'Congelar y Guardar Cierre'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal BM: Reabrir Período */}
      {reabrirTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!isSubmitting) setReabrirTarget(null);
          }}
        >
          <form
            onSubmit={handleConfirmReabrir}
            className="bg-white border border-[#DCE2EC] rounded-2xl shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1D2B4E]">
                Reabrir Período {reabrirTarget.codigoPeriodo}
              </h3>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setReabrirTarget(null)}
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <p className="text-[#4A5568]">
                Al reabrir <strong>{reabrirTarget.nombrePeriodo}</strong> se levanta temporalmente el bloqueo de fechas y podrás volver a cerrarlo después para actualizar la fotografía congelada.
              </p>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Motivo de reapertura *
                </label>
                <input
                  type="text"
                  required
                  value={motivoReapertura}
                  onChange={(e) => setMotivoReapertura(e.target.value)}
                  placeholder="Ej. Ajuste de depreciación o conciliación bancaria"
                  className="precision-input py-2 px-3 text-xs bg-white"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setReabrirTarget(null)}
                className="btn-precision-outline py-2 px-3.5 text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !motivoReapertura.trim()}
                className="btn-precision-primary py-2 px-4 text-xs cursor-pointer"
              >
                <LockOpen className="w-3.5 h-3.5 text-[#FDC62B]" />
                <span>{isSubmitting ? 'Reabriendo...' : 'Confirmar Reapertura'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal BM: Recerrar Período Reabierto */}
      {recerrarTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!isSubmitting) setRecerrarTarget(null);
          }}
        >
          <form
            onSubmit={handleConfirmRecerrar}
            className="bg-white border border-[#DCE2EC] rounded-2xl shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1D2B4E]">
                Recerrar Período {recerrarTarget.codigoPeriodo}
              </h3>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setRecerrarTarget(null)}
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <p className="text-[#4A5568]">
                Se recalculará y guardará la nueva fotografía congelada de Balance General, P&amp;L, Balanza y Bancos para <strong>{recerrarTarget.nombrePeriodo}</strong>.
              </p>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Notas actualizadas
                </label>
                <input
                  type="text"
                  value={recerrarNotas}
                  onChange={(e) => setRecerrarNotas(e.target.value)}
                  className="precision-input py-2 px-3 text-xs bg-white"
                />
              </div>
              <label className="flex items-center gap-2 font-semibold text-[#1D2B4E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={recerrarBloquear}
                  onChange={(e) => setRecerrarBloquear(e.target.checked)}
                  className="rounded border-[#DCE2EC] accent-[#1D2B4E]"
                />
                <span>Mantener bloqueo de asientos manuales hasta el corte</span>
              </label>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setRecerrarTarget(null)}
                className="btn-precision-outline py-2 px-3.5 text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isSubmitting ? 'Recerrando...' : 'Recerrar y Actualizar'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
