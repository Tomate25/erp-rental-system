import React, { useState, useEffect, useMemo } from 'react';
import type { NotaItem, MonedaTipo } from '../types/cxc.types';
import { cxcApi } from '../services/cxc.api';
import { NotaModal } from './NotaModal';
import {
  Plus,
  Search,
  Ban,
  Eye,
  Printer,
  X,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileDiff,
} from 'lucide-react';

interface NotasDebitoCreditoTabProps {
  clientes: Array<{ id: string; nombre: string; rfc: string }>;
  moneda?: MonedaTipo;
  tipoCambioBcn: number;
  onDataChanged?: () => void;
}

const formatCordobas = (valor: number): string =>
  `C$ ${Number(valor || 0).toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatFecha = (fecha?: string | null): string => {
  if (!fecha) return '—';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-NI', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

const normalizeErrorMessage = (err: any, fallback: string): string => {
  const msg = err?.response?.data?.message ?? err?.message;
  if (Array.isArray(msg)) return msg.join(' · ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
};

const formatOrigen = (origen?: string): string => {
  switch (origen) {
    case 'RETORNO_DANO':
      return 'Daño en Retorno';
    case 'PENALIDAD_ARREGLO':
      return 'Penalidad Arreglo';
    case 'INTERES_MORA':
      return 'Intereses Mora';
    case 'AJUSTE':
      return 'Ajuste / Gasto Admin';
    case 'DEVOLUCION_EQUIPO':
      return 'Devolución / Desc.';
    default:
      return origen || '—';
  }
};

const getEstadoBadgeClasses = (estado: string) => {
  if (estado === 'PAGADA') {
    return {
      pill: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      dot: 'bg-emerald-600',
    };
  }
  if (estado === 'ANULADA') {
    return {
      pill: 'bg-red-50 text-red-700 border-red-200',
      dot: 'bg-red-600',
    };
  }
  return {
    pill: 'bg-amber-50 text-amber-700 border-amber-200',
    dot: 'bg-amber-600',
  };
};

export const NotasDebitoCreditoTab: React.FC<NotasDebitoCreditoTabProps> = ({
  clientes,
  tipoCambioBcn,
  onDataChanged,
}) => {
  const [notas, setNotas] = useState<NotaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<'TODAS' | 'DEBITO' | 'CREDITO'>('TODAS');
  const [modalOpen, setModalOpen] = useState(false);

  const [notaDetalle, setNotaDetalle] = useState<NotaItem | null>(null);
  const [notaAnular, setNotaAnular] = useState<NotaItem | null>(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');
  const [errorAnulacion, setErrorAnulacion] = useState<string | null>(null);
  const [anulando, setAnulando] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  useEffect(() => {
    cargarNotas();
  }, [filtroTipo]);

  // Cierre con Escape para modal de anulación y detalle
  useEffect(() => {
    if (!notaAnular && !notaDetalle) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (notaAnular && !anulando) {
        cerrarModalAnulacion();
      } else if (notaDetalle) {
        setNotaDetalle(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [notaAnular, notaDetalle, anulando]);

  const cargarNotas = async () => {
    setLoading(true);
    try {
      const data = await cxcApi.getNotas({
        tipoNota: filtroTipo !== 'TODAS' ? filtroTipo : undefined,
      });
      setNotas(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: normalizeErrorMessage(err, 'No se pudieron cargar las notas de débito y crédito.'),
      });
    } finally {
      setLoading(false);
    }
  };

  const abrirModalAnulacion = (nota: NotaItem) => {
    setNotaAnular(nota);
    setMotivoAnulacion('');
    setErrorAnulacion(null);
  };

  const cerrarModalAnulacion = () => {
    setNotaAnular(null);
    setMotivoAnulacion('');
    setErrorAnulacion(null);
  };

  const handleConfirmarAnulacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notaAnular) return;

    if (!motivoAnulacion.trim()) {
      setErrorAnulacion('Ingrese el motivo formal de anulación.');
      return;
    }

    setAnulando(true);
    setErrorAnulacion(null);
    try {
      await cxcApi.anularNota(notaAnular.id, motivoAnulacion.trim());
      const numero = notaAnular.numeroNota;
      cerrarModalAnulacion();
      setFeedback({
        type: 'success',
        message: `Nota ${numero} anulada correctamente y asiento contable revertido.`,
      });
      await cargarNotas();
      onDataChanged?.();
    } catch (err: any) {
      setErrorAnulacion(normalizeErrorMessage(err, 'Error al anular la nota.'));
    } finally {
      setAnulando(false);
    }
  };

  const handleNotaCreada = async () => {
    setFeedback({
      type: 'success',
      message: 'Nota emitida correctamente y contabilizada en cartera.',
    });
    await cargarNotas();
    onDataChanged?.();
  };

  const kpis = useMemo(() => {
    const vigentes = notas.filter((n) => n.estado !== 'ANULADA');
    const debitos = vigentes.filter((n) => n.tipoNota === 'DEBITO');
    const creditos = vigentes.filter((n) => n.tipoNota === 'CREDITO');
    const totalDebitos = debitos.reduce((acc, n) => acc + Number(n.total || 0), 0);
    const totalCreditos = creditos.reduce((acc, n) => acc + Number(n.total || 0), 0);
    const saldoPendiente = vigentes.reduce((acc, n) => acc + Number(n.saldoPendiente || 0), 0);
    const anuladas = notas.filter((n) => n.estado === 'ANULADA').length;
    const pagadas = notas.filter((n) => n.estado === 'PAGADA').length;

    return {
      debitosCount: debitos.length,
      totalDebitos,
      creditosCount: creditos.length,
      totalCreditos,
      saldoPendiente,
      anuladas,
      pagadas,
    };
  }, [notas]);

  const notasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return notas;
    return notas.filter(
      (n) =>
        n.numeroNota.toLowerCase().includes(q) ||
        (n.cliente?.nombre || '').toLowerCase().includes(q) ||
        (n.concepto || '').toLowerCase().includes(q) ||
        (n.facturaReferencia?.folio || '').toLowerCase().includes(q),
    );
  }, [notas, busqueda]);

  return (
    <div className="w-full space-y-4 font-sans">
      {/* KPIs Compactos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Notas de Débito (ND)
          </p>
          <p className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {formatCordobas(kpis.totalDebitos)}
          </p>
          <p className="text-[11px] text-[#686B76] tabular-nums">
            {kpis.debitosCount} cargo(s) vigentes
          </p>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Notas de Crédito (NC)
          </p>
          <p className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {formatCordobas(kpis.totalCreditos)}
          </p>
          <p className="text-[11px] text-[#686B76] tabular-nums">
            {kpis.creditosCount} abono(s) vigentes
          </p>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Saldo Pendiente
          </p>
          <p className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {formatCordobas(kpis.saldoPendiente)}
          </p>
          <p className="text-[11px] text-[#686B76]">Notas pendientes en cartera</p>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Cerradas / Anuladas
          </p>
          <p className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {kpis.pagadas} / {kpis.anuladas}
          </p>
          <p className="text-[11px] text-[#686B76] tabular-nums">
            {notas.length} nota(s) en listado actual
          </p>
        </div>
      </div>

      {/* Feedback Inline */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
            )}
            <span className="font-medium">{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Cerrar aviso"
            className="p-1 rounded-lg hover:bg-black/5 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Barra de Filtros y Acción */}
      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76]" />
            <input
              type="text"
              placeholder="Buscar por No. nota, cliente, concepto o factura..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-[#1D2B4E] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
            />
          </div>

          <div className="inline-flex p-1 bg-[#F4F6F9] border border-[#E5E8EE] rounded-xl text-xs self-start sm:self-auto">
            {(
              [
                { id: 'TODAS', label: 'Todas' },
                { id: 'DEBITO', label: 'Débito (ND)' },
                { id: 'CREDITO', label: 'Crédito (NC)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFiltroTipo(opt.id)}
                className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  filtroTipo === opt.id
                    ? 'bg-[#1D2B4E] text-white'
                    : 'text-[#686B76] hover:text-[#1D2B4E]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="btn-precision-primary py-2 text-xs w-full sm:w-auto cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Nueva Nota (ND / NC)
        </button>
      </div>

      {/* Tabla Desktop (hidden lg:block) */}
      <div className="hidden lg:block bg-white rounded-xl border border-[#DCE2EC] shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
              <tr>
                <th className="py-2.5 px-4">No. Nota</th>
                <th className="py-2.5 px-3">Tipo</th>
                <th className="py-2.5 px-4">Cliente / Concepto</th>
                <th className="py-2.5 px-3">Origen</th>
                <th className="py-2.5 px-3">Emisión / Vence</th>
                <th className="py-2.5 px-3 text-right">Subtotal</th>
                <th className="py-2.5 px-3 text-right">IVA</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-4 text-right">Saldo Pendiente</th>
                <th className="py-2.5 px-3 text-center">Estado</th>
                <th className="py-2.5 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EE] text-[#1D2B4E]">
              {loading ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-[#686B76]">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-[#1D2B4E]" />
                      <span>Cargando notas de débito y crédito...</span>
                    </div>
                  </td>
                </tr>
              ) : notasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-[#686B76]">
                    No se encontraron notas de débito o crédito.
                  </td>
                </tr>
              ) : (
                notasFiltradas.map((n) => {
                  const estBadge = getEstadoBadgeClasses(n.estado);
                  return (
                    <tr key={n.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-[#1D2B4E] whitespace-nowrap">
                        <div>{n.numeroNota}</div>
                        {n.facturaReferencia?.folio && (
                          <span className="text-[10px] font-normal text-[#686B76]">
                            Ref: {n.facturaReferencia.folio}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            n.tipoNota === 'DEBITO'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                          }`}
                        >
                          {n.tipoNota === 'DEBITO' ? 'DÉBITO' : 'CRÉDITO'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-[#1D2B4E]">
                          {n.cliente?.nombre || '—'}
                        </div>
                        <div className="text-[11px] text-[#686B76] truncate max-w-xs" title={n.concepto}>
                          {n.concepto}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[#686B76] whitespace-nowrap">
                        {formatOrigen(n.origen)}
                      </td>
                      <td className="py-2.5 px-3 text-[#686B76] whitespace-nowrap tabular-nums">
                        <div>{formatFecha(n.fechaEmision)}</div>
                        <div className="text-[10px]">Vence {formatFecha(n.fechaVence)}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1B1D22]">
                        {formatCordobas(n.subtotal)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#686B76]">
                        {Number(n.iva) > 0 ? formatCordobas(n.iva) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-[#1D2B4E]">
                        {formatCordobas(n.total)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-[#1D2B4E]">
                        {formatCordobas(n.saldoPendiente)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${estBadge.pill}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${estBadge.dot}`} />
                          {n.estado}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setNotaDetalle(n)}
                            title="Ver detalle e imprimir nota"
                            className="p-1.5 text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {n.estado !== 'ANULADA' && n.estado !== 'PAGADA' && (
                            <button
                              type="button"
                              onClick={() => abrirModalAnulacion(n)}
                              title="Anular nota"
                              className="p-1.5 text-[#686B76] hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tarjetas Táctiles Móvil / Tablet (lg:hidden) */}
      <div className="lg:hidden space-y-3">
        {loading ? (
          <div className="bg-white rounded-xl border border-[#DCE2EC] p-8 text-center text-xs text-[#686B76]">
            <div className="inline-flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#1D2B4E]" />
              <span>Cargando notas de débito y crédito...</span>
            </div>
          </div>
        ) : notasFiltradas.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#DCE2EC] p-8 text-center text-xs text-[#686B76]">
            No se encontraron notas de débito o crédito.
          </div>
        ) : (
          notasFiltradas.map((n) => {
            const estBadge = getEstadoBadgeClasses(n.estado);
            return (
              <div
                key={n.id}
                className="bg-white rounded-xl border border-[#DCE2EC] p-4 space-y-3 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold text-[#1D2B4E]">
                        {n.numeroNota}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          n.tipoNota === 'DEBITO'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                        }`}
                      >
                        {n.tipoNota === 'DEBITO' ? 'DÉBITO' : 'CRÉDITO'}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-[#1D2B4E] truncate">
                      {n.cliente?.nombre || '—'}
                    </p>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${estBadge.pill}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${estBadge.dot}`} />
                    {n.estado}
                  </span>
                </div>

                <p className="text-xs text-[#686B76] line-clamp-2">{n.concepto}</p>

                <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE]">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                      Subtotal
                    </p>
                    <p className="text-xs font-mono text-[#1D2B4E] tabular-nums">
                      {formatCordobas(n.subtotal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                      Total
                    </p>
                    <p className="text-xs font-mono font-semibold text-[#1D2B4E] tabular-nums">
                      {formatCordobas(n.total)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                      Saldo
                    </p>
                    <p className="text-xs font-mono font-bold text-[#1D2B4E] tabular-nums">
                      {formatCordobas(n.saldoPendiente)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="text-[11px] text-[#686B76] tabular-nums">
                    {formatOrigen(n.origen)} · Vence {formatFecha(n.fechaVence)}
                    {n.facturaReferencia?.folio && (
                      <span className="ml-1.5 font-mono text-[#1D2B4E]">
                        ({n.facturaReferencia.folio})
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setNotaDetalle(n)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D2B4E] bg-[#F8FAFC] hover:bg-[#EEF2F8] border border-[#DCE2EC] rounded-lg cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Detalle
                    </button>
                    {n.estado !== 'ANULADA' && n.estado !== 'PAGADA' && (
                      <button
                        type="button"
                        onClick={() => abrirModalAnulacion(n)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Anular
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal de Detalle e Impresión */}
      {notaDetalle && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1D2B4E]/60 backdrop-blur-[2px] font-sans"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNotaDetalle(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="detalle-nota-title"
        >
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden border border-[#DCE2EC] shadow-xl">
            <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#1D2B4E] text-white border-b-2 border-[#FDC62B] shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#FDC62B]/15 border border-[#FDC62B]/40 flex items-center justify-center shrink-0">
                  <FileDiff className="w-4 h-4 text-[#FDC62B]" />
                </div>
                <div className="min-w-0">
                  <h3 id="detalle-nota-title" className="text-sm font-bold truncate">
                    {notaDetalle.tipoNota === 'DEBITO' ? 'Nota de Débito' : 'Nota de Crédito'}{' '}
                    {notaDetalle.numeroNota}
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    BM Construcciones S.A. · Emisión {formatFecha(notaDetalle.fechaEmision)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNotaDetalle(null)}
                aria-label="Cerrar detalle"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E8EE]">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Cliente
                  </p>
                  <p className="text-sm font-bold text-[#1D2B4E]">
                    {notaDetalle.cliente?.nombre || '—'}
                  </p>
                  {notaDetalle.cliente?.rfc && (
                    <p className="text-[11px] text-[#686B76] font-mono">
                      RUC: {notaDetalle.cliente.rfc}
                    </p>
                  )}
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                    getEstadoBadgeClasses(notaDetalle.estado).pill
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      getEstadoBadgeClasses(notaDetalle.estado).dot
                    }`}
                  />
                  {notaDetalle.estado}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Origen / Condición
                  </p>
                  <p className="mt-0.5 font-semibold text-[#1D2B4E]">
                    {formatOrigen(notaDetalle.origen)}
                  </p>
                  <p className="text-[11px] text-[#686B76]">{notaDetalle.condicionPago}</p>
                </div>

                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Vencimiento / Referencia
                  </p>
                  <p className="mt-0.5 font-semibold text-[#1D2B4E] tabular-nums">
                    {formatFecha(notaDetalle.fechaVence)}
                  </p>
                  <p className="text-[11px] text-[#686B76] font-mono">
                    {notaDetalle.facturaReferencia?.folio
                      ? `Factura ${notaDetalle.facturaReferencia.folio}`
                      : notaDetalle.sucursal?.nombre || 'Sin factura ref.'}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE2EC] overflow-hidden">
                <div className="px-3.5 py-2 bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Desglose de Importes
                </div>
                <div className="p-3.5 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-[#686B76]">Subtotal</span>
                    <span className="font-mono text-[#1D2B4E] tabular-nums">
                      {formatCordobas(notaDetalle.subtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#686B76]">IVA (15%)</span>
                    <span className="font-mono text-[#1D2B4E] tabular-nums">
                      {formatCordobas(notaDetalle.iva)}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[#E5E8EE] flex justify-between items-baseline">
                    <span className="font-semibold text-[#1D2B4E]">Total Nota</span>
                    <span className="text-base font-bold font-mono text-[#1D2B4E] tabular-nums">
                      {formatCordobas(notaDetalle.total)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-[#686B76]">
                    <span>Saldo Pendiente</span>
                    <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums">
                      {formatCordobas(notaDetalle.saldoPendiente)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Concepto / Justificación
                </p>
                <p className="text-xs text-[#1D2B4E] leading-relaxed">{notaDetalle.concepto}</p>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 shrink-0 print:hidden">
              <button
                type="button"
                onClick={() => setNotaDetalle(null)}
                className="btn-precision-outline py-2 text-xs w-full sm:w-auto cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-precision-primary py-2 text-xs w-full sm:w-auto cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Imprimir Nota
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal BM Bottom-Sheet de Anulación */}
      {notaAnular && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1D2B4E]/60 backdrop-blur-[2px] font-sans"
          onClick={(e) => {
            if (e.target === e.currentTarget && !anulando) cerrarModalAnulacion();
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="anular-nota-title"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl max-h-[90vh] flex flex-col overflow-hidden border border-[#DCE2EC] shadow-xl">
            <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#1D2B4E] text-white border-b-2 border-[#FDC62B]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-red-500/20 border border-red-400/40 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4.5 h-4.5 text-[#FDC62B]" />
                </div>
                <div className="min-w-0">
                  <h3 id="anular-nota-title" className="text-sm font-bold truncate">
                    Anular {notaAnular.tipoNota === 'DEBITO' ? 'Nota de Débito' : 'Nota de Crédito'}
                  </h3>
                  <p className="text-[11px] text-slate-300 font-mono truncate">
                    {notaAnular.numeroNota}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={cerrarModalAnulacion}
                disabled={anulando}
                aria-label="Cerrar"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmarAnulacion} className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE] text-xs space-y-1">
                <div className="flex justify-between gap-2">
                  <span className="text-[#686B76]">Cliente:</span>
                  <span className="font-semibold text-[#1D2B4E] text-right">
                    {notaAnular.cliente?.nombre || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#686B76]">Total Nota:</span>
                  <span className="font-mono font-bold text-[#1D2B4E] tabular-nums">
                    {formatCordobas(notaAnular.total)}
                  </span>
                </div>
              </div>

              <p className="text-xs text-[#686B76] leading-relaxed">
                Esta acción anulará el documento y generará el asiento de reversión contable correspondiente.
              </p>

              {errorAnulacion && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorAnulacion}</span>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Motivo de anulación *
                </label>
                <textarea
                  value={motivoAnulacion}
                  onChange={(e) => {
                    setMotivoAnulacion(e.target.value);
                    if (errorAnulacion) setErrorAnulacion(null);
                  }}
                  rows={3}
                  required
                  placeholder="Indique la justificación formal de la anulación..."
                  className="precision-input py-2 text-xs"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 pt-2 border-t border-[#E5E8EE]">
                <button
                  type="button"
                  onClick={cerrarModalAnulacion}
                  disabled={anulando}
                  className="btn-precision-outline py-2 text-xs w-full sm:w-auto cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={anulando || !motivoAnulacion.trim()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-xl shadow-2xs transition-colors disabled:opacity-50 w-full sm:w-auto cursor-pointer"
                >
                  {anulando ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Anulando...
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

      {/* Modal de Nueva Nota */}
      <NotaModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={handleNotaCreada}
        clientes={clientes}
        tipoCambioBcn={tipoCambioBcn}
      />
    </div>
  );
};
