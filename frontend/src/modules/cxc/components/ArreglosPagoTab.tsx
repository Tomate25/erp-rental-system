import React, { useState, useEffect, useMemo, useCallback } from 'react';
import type { ArregloPagoItem, MonedaTipo } from '../types/cxc.types';
import { cxcApi } from '../services/cxc.api';
import { SimuladorArregloModal } from './SimuladorArregloModal';
import {
  Plus,
  Search,
  ChevronDown,
  ChevronRight,
  Ban,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  X,
  CalendarDays,
  FileText,
  Loader2,
} from 'lucide-react';

interface ArreglosPagoTabProps {
  clientes: Array<{ id: string; nombre: string; rfc: string }>;
  moneda?: MonedaTipo;
  tipoCambioBcn: number;
  onDataChanged?: () => void;
}

type FiltroEstado = 'TODOS' | 'ACTIVOS' | 'INCUMPLIDO' | 'CANCELADO' | 'ANULADO';

const formatCordobas = (valor: number | string | null | undefined): string => {
  const num = Number(valor ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `C$ ${safe.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const formatUsd = (valor: number | string | null | undefined): string => {
  const num = Number(valor ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `US$ ${safe.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const formatFecha = (fecha: string): string => {
  if (!fecha) return '—';
  const parsed = new Date(fecha);
  if (Number.isNaN(parsed.getTime())) return fecha;
  return parsed.toLocaleDateString('es-NI', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const getEstadoBadgeClasses = (estado: string) => {
  switch (estado) {
    case 'FORMALIZADO':
    case 'VIGENTE':
      return {
        pill: 'bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]',
        dot: 'bg-[#1D2B4E]',
      };
    case 'SOLICITADO':
    case 'BORRADOR':
      return {
        pill: 'bg-amber-50 text-amber-700 border border-amber-200',
        dot: 'bg-amber-600',
      };
    case 'CANCELADO':
    case 'PAGADA':
      return {
        pill: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
        dot: 'bg-emerald-600',
      };
    case 'INCUMPLIDO':
    case 'VENCIDA':
    case 'ANULADO':
      return {
        pill: 'bg-red-50 text-red-700 border border-red-200',
        dot: 'bg-red-600',
      };
    default:
      return {
        pill: 'bg-[#F8FAFC] text-[#686B76] border border-[#DCE2EC]',
        dot: 'bg-[#686B76]',
      };
  }
};

export const ArreglosPagoTab: React.FC<ArreglosPagoTabProps> = ({
  clientes,
  moneda = 'NIO',
  tipoCambioBcn,
  onDataChanged,
}) => {
  const [arreglos, setArreglos] = useState<ArregloPagoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>('TODOS');
  const [modalNuevoOpen, setModalNuevoOpen] = useState(false);
  const [arregloExpandidoId, setArregloExpandidoId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  // Estado modal Aplicar Penalidad
  const [penalidadTarget, setPenalidadTarget] = useState<ArregloPagoItem | null>(null);
  const [penalidadLoading, setPenalidadLoading] = useState(false);
  const [penalidadError, setPenalidadError] = useState<string | null>(null);

  // Estado modal Anular Arreglo
  const [anularTarget, setAnularTarget] = useState<ArregloPagoItem | null>(null);
  const [anularMotivo, setAnularMotivo] = useState('');
  const [anularLoading, setAnularLoading] = useState(false);
  const [anularError, setAnularError] = useState<string | null>(null);

  const cargarArreglos = useCallback(async () => {
    setLoading(true);
    try {
      const data = await cxcApi.getArreglos();
      setArreglos(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error cargando arreglos:', err);
      setFeedback({
        tipo: 'error',
        texto: 'No se pudo cargar la lista de arreglos de pago.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargarArreglos();
  }, [cargarArreglos]);

  // Cierre con Escape para los modales de Penalidad y Anulación
  useEffect(() => {
    if (!penalidadTarget && !anularTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (penalidadTarget && !penalidadLoading) {
        setPenalidadTarget(null);
        setPenalidadError(null);
      }
      if (anularTarget && !anularLoading) {
        setAnularTarget(null);
        setAnularMotivo('');
        setAnularError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [penalidadTarget, penalidadLoading, anularTarget, anularLoading]);

  const abrirModalPenalidad = (arr: ArregloPagoItem) => {
    setPenalidadError(null);
    setPenalidadTarget(arr);
  };

  const confirmarAplicarPenalidad = async () => {
    if (!penalidadTarget) return;
    setPenalidadLoading(true);
    setPenalidadError(null);
    try {
      await cxcApi.aplicarPenalidad(penalidadTarget.id);
      const numero = penalidadTarget.numeroArreglo;
      setPenalidadTarget(null);
      setFeedback({
        tipo: 'ok',
        texto: `Penalidad por incumplimiento aplicada al acuerdo ${numero}. Se emitió la Nota de Débito correspondiente en Córdobas.`,
      });
      await cargarArreglos();
      onDataChanged?.();
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setPenalidadError(
        Array.isArray(msg) ? msg.join('. ') : msg || 'No se pudo aplicar la penalidad por mora.',
      );
    } finally {
      setPenalidadLoading(false);
    }
  };

  const abrirModalAnular = (arr: ArregloPagoItem) => {
    setAnularError(null);
    setAnularMotivo('');
    setAnularTarget(arr);
  };

  const confirmarAnular = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!anularTarget) return;
    const motivoLimpio = anularMotivo.trim();
    if (motivoLimpio.length < 5) {
      setAnularError('Ingrese un motivo descriptivo (mínimo 5 caracteres) para anular el acuerdo.');
      return;
    }

    setAnularLoading(true);
    setAnularError(null);
    try {
      await cxcApi.anularArreglo(anularTarget.id, motivoLimpio);
      const numero = anularTarget.numeroArreglo;
      setAnularTarget(null);
      setAnularMotivo('');
      setFeedback({
        tipo: 'ok',
        texto: `Acuerdo de pago ${numero} anulado. Las facturas consolidadas retornaron a la cartera ordinaria.`,
      });
      await cargarArreglos();
      onDataChanged?.();
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setAnularError(
        Array.isArray(msg) ? msg.join('. ') : msg || 'No se pudo anular el acuerdo de pago.',
      );
    } finally {
      setAnularLoading(false);
    }
  };

  const handleArregloCreado = async () => {
    setFeedback({
      tipo: 'ok',
      texto: 'Acuerdo de pago formalizado y activado correctamente.',
    });
    await cargarArreglos();
    onDataChanged?.();
  };

  // KPIs compactos
  const kpis = useMemo(() => {
    const activos = arreglos.filter((a) =>
      ['FORMALIZADO', 'VIGENTE', 'SOLICITADO'].includes(a.estado),
    );
    const incumplidos = arreglos.filter((a) => a.estado === 'INCUMPLIDO');
    const vigentesOIncumplidos = [...activos, ...incumplidos];

    const saldoPendienteTotal = vigentesOIncumplidos.reduce(
      (sum, a) => sum + Number(a.saldoPendiente || 0),
      0,
    );
    const capitalTotal = vigentesOIncumplidos.reduce(
      (sum, a) => sum + Number(a.capitalOriginal || 0),
      0,
    );
    const interesesYGastos = vigentesOIncumplidos.reduce(
      (sum, a) => sum + Number(a.montoTotalIntereses || 0) + Number(a.montoGastosAdmin || 0),
      0,
    );

    return {
      totalRegistros: arreglos.length,
      activosCount: activos.length,
      incumplidosCount: incumplidos.length,
      saldoPendienteTotal,
      capitalTotal,
      interesesYGastos,
    };
  }, [arreglos]);

  const arreglosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return arreglos.filter((a) => {
      const matchesEstado =
        filtroEstado === 'TODOS'
          ? true
          : filtroEstado === 'ACTIVOS'
          ? ['FORMALIZADO', 'VIGENTE', 'SOLICITADO', 'BORRADOR'].includes(a.estado)
          : a.estado === filtroEstado;

      if (!matchesEstado) return false;
      if (!q) return true;

      return (
        a.numeroArreglo.toLowerCase().includes(q) ||
        (a.cliente?.nombre || '').toLowerCase().includes(q) ||
        (a.sucursal?.nombre || '').toLowerCase().includes(q)
      );
    });
  }, [arreglos, busqueda, filtroEstado]);

  const tasaBcnSegura = Number(tipoCambioBcn) > 0 ? Number(tipoCambioBcn) : 36.6243;

  return (
    <div className="w-full space-y-4">
      {/* Banner de Feedback Inline */}
      {feedback && (
        <div
          role={feedback.tipo === 'error' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.tipo === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {feedback.tipo === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
            )}
            <span className="font-medium leading-snug">{feedback.texto}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Cerrar aviso"
            className="p-1 rounded-lg hover:bg-black/5 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Barra KPI Compacta (4 columnas) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Acuerdos Activos
          </div>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5">
            {kpis.activosCount}
          </div>
          <div className="text-[11px] text-[#686B76] tabular-nums mt-0.5">
            {kpis.incumplidosCount > 0
              ? `${kpis.incumplidosCount} incumplidos · ${kpis.totalRegistros} total`
              : `${kpis.totalRegistros} acuerdos registrados`}
          </div>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Saldo Pendiente ARR
          </div>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5 truncate">
            {formatCordobas(kpis.saldoPendienteTotal)}
          </div>
          <div className="text-[11px] text-[#686B76] mt-0.5">
            Cartera vigente bajo convenio
          </div>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Capital Consolidado
          </div>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5 truncate">
            {formatCordobas(kpis.capitalTotal)}
          </div>
          <div className="text-[11px] text-[#686B76] mt-0.5">
            Facturas reestructuradas
          </div>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Intereses + Gastos
          </div>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-amber-700 tabular-nums mt-0.5 truncate">
            {formatCordobas(kpis.interesesYGastos)}
          </div>
          <div className="text-[11px] text-[#686B76] mt-0.5">
            Financiamiento y gestión
          </div>
        </div>
      </div>

      {/* Barra de Búsqueda, Filtros y Acción Principal */}
      <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-[#DCE2EC] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76]" />
            <input
              type="text"
              placeholder="Buscar por No. acuerdo, cliente o sucursal..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="precision-input pl-9 pr-3 py-2 text-xs"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0">
            {(
              [
                { id: 'TODOS', label: 'Todos' },
                { id: 'ACTIVOS', label: 'Vigentes' },
                { id: 'INCUMPLIDO', label: 'Incumplidos' },
                { id: 'CANCELADO', label: 'Cancelados' },
                { id: 'ANULADO', label: 'Anulados' },
              ] as const
            ).map((tab) => {
              const active = filtroEstado === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFiltroEstado(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#1D2B4E] text-white'
                      : 'bg-[#F8FAFC] text-[#686B76] border border-[#DCE2EC] hover:text-[#1D2B4E] hover:bg-[#EEF2F8]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setModalNuevoOpen(true)}
          className="btn-precision-primary py-2 px-4 text-xs shrink-0"
        >
          <Plus className="w-4 h-4" />
          Simular / Formalizar Arreglo de Pago
        </button>
      </div>

      {/* Contenido Principal: Estado de carga / Vacío */}
      {loading ? (
        <div className="bg-white rounded-xl border border-[#DCE2EC] py-12 px-4 text-center text-xs text-[#686B76] flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#1D2B4E]" />
          <span>Cargando acuerdos de pago...</span>
        </div>
      ) : arreglosFiltrados.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#DCE2EC] py-12 px-4 text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-[#EEF2F8] text-[#1D2B4E] mx-auto flex items-center justify-center">
            <CalendarDays className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-[#1D2B4E]">
            {arreglos.length === 0
              ? 'No se han registrado acuerdos de pago'
              : 'Sin resultados para los filtros aplicados'}
          </p>
          <p className="text-xs text-[#686B76] max-w-md mx-auto">
            {arreglos.length === 0
              ? 'Consolida facturas a crédito vencidas en un calendario estructurado de cuotas usando el simulador.'
              : 'Ajusta el término de búsqueda o selecciona otro estado para visualizar los convenios.'}
          </p>
        </div>
      ) : (
        <>
          {/* VISTA DESKTOP: Tabla B2B de Alta Densidad */}
          <div className="hidden lg:block bg-white rounded-xl border border-[#DCE2EC] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  <tr>
                    <th className="py-2.5 px-3 w-9"></th>
                    <th className="py-2.5 px-4">No. Acuerdo</th>
                    <th className="py-2.5 px-4">Cliente</th>
                    <th className="py-2.5 px-4">Emisión / Plazo</th>
                    <th className="py-2.5 px-4 text-right">Capital Original</th>
                    <th className="py-2.5 px-4 text-right">Intereses + Gastos</th>
                    <th className="py-2.5 px-4 text-right">Total Acuerdo</th>
                    <th className="py-2.5 px-4 text-right">Saldo Pendiente</th>
                    <th className="py-2.5 px-4 text-center">Estado</th>
                    <th className="py-2.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EE]">
                  {arreglosFiltrados.map((arr) => {
                    const isExpanded = arregloExpandidoId === arr.id;
                    const badge = getEstadoBadgeClasses(arr.estado);
                    const interesesGastos =
                      Number(arr.montoTotalIntereses || 0) + Number(arr.montoGastosAdmin || 0);
                    const puedeOperar = arr.estado !== 'ANULADO' && arr.estado !== 'CANCELADO';
                    const penalidadEquiv =
                      Math.round(Number(arr.penalidadIncumplimientoUsd || 0) * tasaBcnSegura * 100) /
                      100;

                    return (
                      <React.Fragment key={arr.id}>
                        <tr className="hover:bg-[#F8FAFC] transition-colors">
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => setArregloExpandidoId(isExpanded ? null : arr.id)}
                              aria-expanded={isExpanded}
                              aria-label={`${isExpanded ? 'Ocultar' : 'Ver'} cuotas de ${arr.numeroArreglo}`}
                              className="p-1 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                              {arr.numeroArreglo}
                            </span>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-[#1D2B4E] leading-snug">
                              {arr.cliente?.nombre || 'Cliente sin nombre'}
                            </div>
                            {arr.sucursal?.nombre && (
                              <div className="text-[11px] text-[#686B76]">
                                {arr.sucursal.nombre}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <div className="text-[#1D2B4E] tabular-nums">
                              {formatFecha(arr.fechaEmision)}
                            </div>
                            <div className="text-[11px] text-[#686B76] tabular-nums">
                              {arr.numeroCuotas} cuotas · {arr.frecuencia}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right text-[#1D2B4E] tabular-nums whitespace-nowrap">
                            {formatCordobas(arr.capitalOriginal)}
                          </td>
                          <td className="py-2.5 px-4 text-right text-amber-700 font-medium tabular-nums whitespace-nowrap">
                            {formatCordobas(interesesGastos)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-semibold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                            {formatCordobas(arr.montoTotalArreglo)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                            {formatCordobas(arr.saldoPendiente)}
                          </td>
                          <td className="py-2.5 px-4 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${badge.pill}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                              {arr.estado}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              {puedeOperar ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => abrirModalPenalidad(arr)}
                                    title="Aplicar penalidad por incumplimiento"
                                    aria-label={`Aplicar penalidad a ${arr.numeroArreglo}`}
                                    className="p-1.5 rounded-lg text-[#686B76] hover:text-amber-700 hover:bg-amber-50 transition-colors"
                                  >
                                    <ShieldAlert className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => abrirModalAnular(arr)}
                                    title="Anular acuerdo de pago"
                                    aria-label={`Anular acuerdo ${arr.numeroArreglo}`}
                                    className="p-1.5 rounded-lg text-[#686B76] hover:text-red-700 hover:bg-red-50 transition-colors"
                                  >
                                    <Ban className="w-4 h-4" />
                                  </button>
                                </>
                              ) : (
                                <span className="text-[11px] text-[#686B76]">—</span>
                              )}
                            </div>
                          </td>
                        </tr>

                        {/* Fila Expandida: Calendario de Cuotas */}
                        {isExpanded && (
                          <tr className="bg-[#F8FAFC]">
                            <td colSpan={10} className="px-6 py-4 pl-12 border-t border-[#E5E8EE]">
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-semibold text-[#1D2B4E]">
                                    Calendario de Amortización ({arr.cuotas?.length || 0} cuotas)
                                  </span>
                                  {arr.documentos && arr.documentos.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-[11px] text-[#686B76]">· Facturas:</span>
                                      {arr.documentos.map((doc) => (
                                        <span
                                          key={doc.id}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-[#DCE2EC] font-mono text-[10px] font-semibold text-[#1D2B4E]"
                                        >
                                          <FileText className="w-3 h-3 text-[#686B76]" />
                                          {doc.factura?.folio || 'Factura'}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <span className="text-[11px] text-[#686B76] tabular-nums">
                                  Penalidad pactada:{' '}
                                  <strong className="text-[#1D2B4E]">
                                    {formatUsd(arr.penalidadIncumplimientoUsd)}
                                  </strong>{' '}
                                  (≈ {formatCordobas(penalidadEquiv)})
                                </span>
                              </div>

                              {arr.cuotas && arr.cuotas.length > 0 ? (
                                <div className="bg-white rounded-xl border border-[#DCE2EC] overflow-hidden">
                                  <table className="w-full text-left text-xs">
                                    <thead className="bg-[#F8FAFC] text-[#686B76] text-[11px] font-semibold uppercase tracking-wider border-b border-[#E5E8EE]">
                                      <tr>
                                        <th className="py-2 px-3">Cuota #</th>
                                        <th className="py-2 px-3">Vencimiento</th>
                                        <th className="py-2 px-3 text-right">Capital</th>
                                        <th className="py-2 px-3 text-right">Interés</th>
                                        <th className="py-2 px-3 text-right">Gastos Admin</th>
                                        <th className="py-2 px-3 text-right">Total Cuota</th>
                                        <th className="py-2 px-3 text-right">Saldo Cuota</th>
                                        <th className="py-2 px-3 text-center">Estado</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#E5E8EE]">
                                      {arr.cuotas.map((c) => {
                                        const cBadge = getEstadoBadgeClasses(c.estado);
                                        return (
                                          <tr key={c.id} className="hover:bg-[#F8FAFC] transition-colors">
                                            <td className="py-2 px-3 font-mono text-[11px] font-semibold text-[#1D2B4E] tabular-nums">
                                              #{c.numeroCuota}
                                            </td>
                                            <td className="py-2 px-3 text-[#686B76] tabular-nums">
                                              {formatFecha(c.fechaVencimiento)}
                                            </td>
                                            <td className="py-2 px-3 text-right text-[#1D2B4E] tabular-nums">
                                              {formatCordobas(c.capital)}
                                            </td>
                                            <td className="py-2 px-3 text-right text-amber-700 font-medium tabular-nums">
                                              {formatCordobas(c.interes)}
                                            </td>
                                            <td className="py-2 px-3 text-right text-[#686B76] tabular-nums">
                                              {formatCordobas(c.gastosAdmin)}
                                            </td>
                                            <td className="py-2 px-3 text-right font-semibold text-[#1D2B4E] tabular-nums">
                                              {formatCordobas(c.totalCuota)}
                                            </td>
                                            <td className="py-2 px-3 text-right font-bold text-[#1D2B4E] tabular-nums">
                                              {formatCordobas(c.saldoCuota)}
                                            </td>
                                            <td className="py-2 px-3 text-center">
                                              <span
                                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${cBadge.pill}`}
                                              >
                                                <span className={`w-1.5 h-1.5 rounded-full ${cBadge.dot}`} />
                                                {c.estado}
                                              </span>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <p className="text-xs text-[#686B76]">
                                  Este arreglo no tiene cuotas registradas.
                                </p>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* VISTA MÓVIL / TABLET: Tarjetas Responsivas con Acordeón de Cuotas */}
          <div className="lg:hidden space-y-3">
            {arreglosFiltrados.map((arr) => {
              const isExpanded = arregloExpandidoId === arr.id;
              const badge = getEstadoBadgeClasses(arr.estado);
              const interesesGastos =
                Number(arr.montoTotalIntereses || 0) + Number(arr.montoGastosAdmin || 0);
              const puedeOperar = arr.estado !== 'ANULADO' && arr.estado !== 'CANCELADO';
              const penalidadEquiv =
                Math.round(Number(arr.penalidadIncumplimientoUsd || 0) * tasaBcnSegura * 100) / 100;

              return (
                <div
                  key={arr.id}
                  className="bg-white rounded-xl border border-[#DCE2EC] overflow-hidden"
                >
                  <div className="p-4 space-y-3">
                    {/* Header Tarjeta */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#1D2B4E]">
                            {arr.numeroArreglo}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${badge.pill}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                            {arr.estado}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-[#1D2B4E] mt-1 leading-snug">
                          {arr.cliente?.nombre || 'Cliente sin nombre'}
                        </h3>
                        <p className="text-[11px] text-[#686B76] mt-0.5 tabular-nums">
                          {formatFecha(arr.fechaEmision)} · {arr.numeroCuotas} cuotas ({arr.frecuencia})
                        </p>
                      </div>
                    </div>

                    {/* Grilla de Montos */}
                    <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE] text-xs">
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                          Capital Original
                        </div>
                        <div className="font-semibold text-[#1D2B4E] tabular-nums mt-0.5">
                          {formatCordobas(arr.capitalOriginal)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                          Intereses + Gastos
                        </div>
                        <div className="font-semibold text-amber-700 tabular-nums mt-0.5">
                          {formatCordobas(interesesGastos)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                          Total Acuerdo
                        </div>
                        <div className="font-semibold text-[#1D2B4E] tabular-nums mt-0.5">
                          {formatCordobas(arr.montoTotalArreglo)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                          Saldo Pendiente
                        </div>
                        <div className="font-bold text-[#1D2B4E] tabular-nums mt-0.5">
                          {formatCordobas(arr.saldoPendiente)}
                        </div>
                      </div>
                    </div>

                    {/* Acciones + Botón Acordeón */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setArregloExpandidoId(isExpanded ? null : arr.id)}
                        aria-expanded={isExpanded}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D2B4E] hover:text-[#14203C]"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                        <span>
                          {isExpanded ? 'Ocultar' : 'Ver'} cuotas ({arr.cuotas?.length || 0})
                        </span>
                      </button>

                      {puedeOperar && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => abrirModalPenalidad(arr)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 hover:bg-amber-100 transition-colors"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Penalidad
                          </button>
                          <button
                            type="button"
                            onClick={() => abrirModalAnular(arr)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 transition-colors"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Anular
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Acordeón de Cuotas en Móvil */}
                  {isExpanded && (
                    <div className="border-t border-[#E5E8EE] bg-[#F8FAFC] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#686B76] tabular-nums">
                        <span className="font-semibold text-[#1D2B4E]">Calendario de Cuotas</span>
                        <span>
                          Penalidad: <strong className="text-[#1D2B4E]">{formatUsd(arr.penalidadIncumplimientoUsd)}</strong> (≈ {formatCordobas(penalidadEquiv)})
                        </span>
                      </div>

                      {arr.cuotas && arr.cuotas.length > 0 ? (
                        <div className="space-y-2">
                          {arr.cuotas.map((c) => {
                            const cBadge = getEstadoBadgeClasses(c.estado);
                            return (
                              <div
                                key={c.id}
                                className="p-3 rounded-lg bg-white border border-[#DCE2EC] text-xs space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] tabular-nums">
                                    Cuota #{c.numeroCuota} · {formatFecha(c.fechaVencimiento)}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${cBadge.pill}`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${cBadge.dot}`} />
                                    {c.estado}
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 gap-1 text-[11px] text-[#686B76]">
                                  <span>
                                    Capital: <strong className="text-[#1D2B4E] tabular-nums">{formatCordobas(c.capital)}</strong>
                                  </span>
                                  <span className="text-right">
                                    Interés: <strong className="text-amber-700 tabular-nums">{formatCordobas(c.interes)}</strong>
                                  </span>
                                  <span>
                                    Total: <strong className="text-[#1D2B4E] tabular-nums">{formatCordobas(c.totalCuota)}</strong>
                                  </span>
                                  <span className="text-right">
                                    Saldo: <strong className="text-[#1D2B4E] tabular-nums">{formatCordobas(c.saldoCuota)}</strong>
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-[#686B76]">Sin cuotas registradas.</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Modal BM Bottom-Sheet: Aplicar Penalidad por Incumplimiento */}
      {penalidadTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1D2B4E]/55 backdrop-blur-xs font-sans"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-penalidad-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !penalidadLoading) {
              setPenalidadTarget(null);
              setPenalidadError(null);
            }
          }}
        >
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="modal-penalidad-title" className="text-sm font-bold text-[#1D2B4E]">
                    Aplicar Penalidad por Incumplimiento
                  </h3>
                  <p className="text-xs text-[#686B76] mt-0.5">
                    Acuerdo <span className="font-mono font-semibold text-[#1D2B4E]">{penalidadTarget.numeroArreglo}</span> · {penalidadTarget.cliente?.nombre}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={penalidadLoading}
                onClick={() => {
                  setPenalidadTarget(null);
                  setPenalidadError(null);
                }}
                aria-label="Cerrar modal de penalidad"
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {penalidadError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="font-medium">{penalidadError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Penalidad Pactada (USD)
                  </div>
                  <div className="text-lg font-bold text-[#1D2B4E] tabular-nums mt-0.5">
                    {formatUsd(penalidadTarget.penalidadIncumplimientoUsd)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">
                    Equivalente Estimado (C$)
                  </div>
                  <div className="text-lg font-bold text-amber-800 tabular-nums mt-0.5">
                    {formatCordobas(
                      Number(penalidadTarget.penalidadIncumplimientoUsd || 0) * tasaBcnSegura,
                    )}
                  </div>
                  <div className="text-[10px] text-amber-700 mt-0.5 tabular-nums">
                    TC Oficial BCN: {tasaBcnSegura.toFixed(4)}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#EEF2F8]/70 border border-[#DCE2EC] text-[#1D2B4E] leading-relaxed">
                Al confirmar, el sistema emitirá automáticamente una <strong>Nota de Débito</strong> en Córdobas al tipo de cambio oficial BCN del día y cambiará el estado del acuerdo a <strong>INCUMPLIDO</strong>.
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
              <button
                type="button"
                disabled={penalidadLoading}
                onClick={() => {
                  setPenalidadTarget(null);
                  setPenalidadError(null);
                }}
                className="btn-precision-outline py-2 px-4 text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={penalidadLoading}
                onClick={confirmarAplicarPenalidad}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors disabled:opacity-50"
              >
                {penalidadLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Aplicando Penalidad...
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Confirmar y Emitir Nota de Débito
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal BM Bottom-Sheet: Anular Arreglo de Pago */}
      {anularTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1D2B4E]/55 backdrop-blur-xs font-sans"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-anular-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !anularLoading) {
              setAnularTarget(null);
              setAnularMotivo('');
              setAnularError(null);
            }
          }}
        >
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-center justify-center shrink-0">
                  <Ban className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="modal-anular-title" className="text-sm font-bold text-[#1D2B4E]">
                    Anular Acuerdo de Pago
                  </h3>
                  <p className="text-xs text-[#686B76] mt-0.5">
                    Acuerdo <span className="font-mono font-semibold text-[#1D2B4E]">{anularTarget.numeroArreglo}</span> · {anularTarget.cliente?.nombre}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={anularLoading}
                onClick={() => {
                  setAnularTarget(null);
                  setAnularMotivo('');
                  setAnularError(null);
                }}
                aria-label="Cerrar modal de anulación"
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={confirmarAnular}>
              <div className="p-5 space-y-4 text-xs">
                {anularError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="font-medium">{anularError}</span>
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-red-50/70 border border-red-200 text-red-800 leading-relaxed">
                  Esta acción anulará el acuerdo <strong>{anularTarget.numeroArreglo}</strong> (saldo pendiente{' '}
                  <strong className="tabular-nums">{formatCordobas(anularTarget.saldoPendiente)}</strong>) y restaurará las facturas consolidadas a estado <strong>PENDIENTE</strong> en la cartera ordinaria.
                </div>

                <div>
                  <label
                    htmlFor="motivo-anulacion-arr"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5"
                  >
                    Motivo de Anulación *
                  </label>
                  <textarea
                    id="motivo-anulacion-arr"
                    rows={3}
                    required
                    value={anularMotivo}
                    onChange={(e) => {
                      setAnularMotivo(e.target.value);
                      if (anularError) setAnularError(null);
                    }}
                    aria-invalid={Boolean(anularError)}
                    placeholder="Indique la razón administrativa o comercial de la anulación..."
                    className="precision-input text-xs resize-none"
                  />
                </div>
              </div>

              <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={anularLoading}
                  onClick={() => {
                    setAnularTarget(null);
                    setAnularMotivo('');
                    setAnularError(null);
                  }}
                  className="btn-precision-outline py-2 px-4 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={anularLoading || !anularMotivo.trim()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors disabled:opacity-50"
                >
                  {anularLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Anulando Acuerdo...
                    </>
                  ) : (
                    <>
                      <Ban className="w-3.5 h-3.5" />
                      Confirmar Anulación
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Simulador y Formalización */}
      <SimuladorArregloModal
        isOpen={modalNuevoOpen}
        onClose={() => setModalNuevoOpen(false)}
        onSuccess={handleArregloCreado}
        clientes={clientes}
        moneda={moneda}
        tipoCambioBcn={tipoCambioBcn}
      />
    </div>
  );
};
