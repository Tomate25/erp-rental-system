import React, { useState, useEffect, useMemo } from 'react';
import type { ReciboCajaItem, MonedaTipo } from '../types/cxc.types';
import { cxcApi } from '../services/cxc.api';
import { ReciboCajaModal } from './ReciboCajaModal';
import {
  Plus,
  Search,
  Printer,
  Ban,
  AlertTriangle,
  Eye,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Receipt,
} from 'lucide-react';

interface RecibosCajaTabProps {
  clientes: Array<{ id: string; nombre: string; rfc: string }>;
  moneda: MonedaTipo;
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

const formatMetodoPago = (metodo?: string): string => {
  switch (metodo) {
    case 'TRANSFERENCIA':
      return 'Transferencia';
    case 'EFECTIVO':
      return 'Efectivo';
    case 'CHEQUE':
      return 'Cheque';
    case 'TARJETA':
      return 'Tarjeta';
    case 'ANTICIPO':
      return 'Anticipo';
    default:
      return metodo || '—';
  }
};

export const RecibosCajaTab: React.FC<RecibosCajaTabProps> = ({
  clientes,
  moneda,
  tipoCambioBcn,
  onDataChanged,
}) => {
  const [recibos, setRecibos] = useState<ReciboCajaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<'TODOS' | 'EMITIDO' | 'ANULADO'>('TODOS');

  const [modalNuevoOpen, setModalNuevoOpen] = useState(false);
  const [reciboDetalle, setReciboDetalle] = useState<ReciboCajaItem | null>(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);

  const [reciboAnular, setReciboAnular] = useState<ReciboCajaItem | null>(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');
  const [errorAnulacion, setErrorAnulacion] = useState<string | null>(null);
  const [anulando, setAnulando] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  useEffect(() => {
    cargarRecibos();
  }, []);

  // Cierre con Escape para modal de anulación y modal de detalle
  useEffect(() => {
    if (!reciboAnular && !reciboDetalle) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (reciboAnular && !anulando) {
        cerrarModalAnulacion();
      } else if (reciboDetalle) {
        setReciboDetalle(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [reciboAnular, reciboDetalle, anulando]);

  const cargarRecibos = async () => {
    setLoading(true);
    try {
      const data = await cxcApi.getRecibos();
      setRecibos(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: normalizeErrorMessage(err, 'No se pudieron cargar los recibos de caja.'),
      });
    } finally {
      setLoading(false);
    }
  };

  const abrirDetalleRecibo = async (recibo: ReciboCajaItem) => {
    setReciboDetalle(recibo);
    setCargandoDetalle(true);
    try {
      const completo = await cxcApi.getReciboPorId(recibo.id);
      if (completo) setReciboDetalle(completo);
    } catch {
      // Mantiene el resumen ya cargado si falla el detalle extendido
    } finally {
      setCargandoDetalle(false);
    }
  };

  const abrirModalAnulacion = (recibo: ReciboCajaItem) => {
    setReciboAnular(recibo);
    setMotivoAnulacion('');
    setErrorAnulacion(null);
  };

  const cerrarModalAnulacion = () => {
    setReciboAnular(null);
    setMotivoAnulacion('');
    setErrorAnulacion(null);
  };

  const handleConfirmarAnulacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reciboAnular) return;

    if (!motivoAnulacion.trim()) {
      setErrorAnulacion('Ingrese el motivo formal de anulación.');
      return;
    }

    setAnulando(true);
    setErrorAnulacion(null);
    try {
      await cxcApi.anularRecibo(reciboAnular.id, motivoAnulacion.trim());
      const numero = reciboAnular.numeroRecibo;
      cerrarModalAnulacion();
      setFeedback({
        type: 'success',
        message: `Recibo ${numero} anulado correctamente. Saldos y asiento contable revertidos.`,
      });
      await cargarRecibos();
      onDataChanged?.();
    } catch (err: any) {
      setErrorAnulacion(normalizeErrorMessage(err, 'Error al anular el recibo de caja.'));
    } finally {
      setAnulando(false);
    }
  };

  const handleReciboCreado = async () => {
    setFeedback({
      type: 'success',
      message: 'Recibo de caja emitido correctamente y contabilizado en cartera.',
    });
    await cargarRecibos();
    onDataChanged?.();
  };

  const kpis = useMemo(() => {
    const emitidos = recibos.filter((r) => r.estado === 'EMITIDO');
    const anulados = recibos.filter((r) => r.estado === 'ANULADO');
    const totalLiquidado = emitidos.reduce((sum, r) => sum + Number(r.totalLiquidado || 0), 0);
    const totalEfectivo = emitidos.reduce((sum, r) => sum + Number(r.montoEfectivoBancos || 0), 0);
    const totalRetenciones = emitidos.reduce(
      (sum, r) => sum + Number(r.montoRetencionIr || 0) + Number(r.montoRetencionImi || 0),
      0,
    );
    return {
      emitidosCount: emitidos.length,
      anuladosCount: anulados.length,
      totalLiquidado,
      totalEfectivo,
      totalRetenciones,
    };
  }, [recibos]);

  const recibosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return recibos.filter((r) => {
      if (filtroEstado !== 'TODOS' && r.estado !== filtroEstado) return false;
      if (!q) return true;
      const clienteNombre = r.cliente?.nombre || '';
      const ref = r.numeroTransferenciaReferencia || '';
      const banco = r.banco || '';
      const concepto = r.concepto || '';
      return (
        r.numeroRecibo.toLowerCase().includes(q) ||
        clienteNombre.toLowerCase().includes(q) ||
        ref.toLowerCase().includes(q) ||
        banco.toLowerCase().includes(q) ||
        concepto.toLowerCase().includes(q)
      );
    });
  }, [recibos, busqueda, filtroEstado]);

  return (
    <div className="w-full space-y-4 font-sans">
      {/* KPIs Compactos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Recibos Emitidos
          </p>
          <p className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {kpis.emitidosCount}
          </p>
          <p className="text-[11px] text-[#686B76] tabular-nums">
            {recibos.length} registrados · {kpis.anuladosCount} anulados
          </p>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Total Liquidado
          </p>
          <p className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {formatCordobas(kpis.totalLiquidado)}
          </p>
          <p className="text-[11px] text-[#686B76]">Recibos vigentes aplicados</p>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Efectivo y Bancos
          </p>
          <p className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {formatCordobas(kpis.totalEfectivo)}
          </p>
          <p className="text-[11px] text-[#686B76]">Ingreso neto a tesorería</p>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Retenciones Fiscales
          </p>
          <p className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {formatCordobas(kpis.totalRetenciones)}
          </p>
          <p className="text-[11px] text-[#686B76]">IR 2% + IMI 1% acreditado</p>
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

      {/* Barra de Búsqueda, Filtros y Acción */}
      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76]" />
            <input
              type="text"
              placeholder="Buscar por No. recibo, cliente, referencia o banco..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-[#1D2B4E] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
            />
          </div>

          <div className="inline-flex p-1 bg-[#F4F6F9] border border-[#E5E8EE] rounded-xl text-xs self-start sm:self-auto">
            {(['TODOS', 'EMITIDO', 'ANULADO'] as const).map((est) => (
              <button
                key={est}
                type="button"
                onClick={() => setFiltroEstado(est)}
                className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  filtroEstado === est
                    ? 'bg-[#1D2B4E] text-white'
                    : 'text-[#686B76] hover:text-[#1D2B4E]'
                }`}
              >
                {est === 'TODOS' ? 'Todos' : est === 'EMITIDO' ? 'Emitidos' : 'Anulados'}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setModalNuevoOpen(true)}
          className="btn-precision-primary py-2 text-xs w-full sm:w-auto cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Emitir Recibo de Caja
        </button>
      </div>

      {/* Tabla Desktop (hidden lg:block) */}
      <div className="hidden lg:block bg-white rounded-xl border border-[#DCE2EC] shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
              <tr>
                <th className="py-2.5 px-4">No. Recibo</th>
                <th className="py-2.5 px-3">Fecha</th>
                <th className="py-2.5 px-4">Cliente</th>
                <th className="py-2.5 px-3">Método / Ref</th>
                <th className="py-2.5 px-3 text-right">Efectivo / Banco</th>
                <th className="py-2.5 px-3 text-right">Ret. IR 2%</th>
                <th className="py-2.5 px-3 text-right">Ret. IMI 1%</th>
                <th className="py-2.5 px-4 text-right">Total Liquidado</th>
                <th className="py-2.5 px-3 text-center">Estado</th>
                <th className="py-2.5 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EE] text-[#1D2B4E]">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-[#686B76]">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-[#1D2B4E]" />
                      <span>Cargando recibos de caja...</span>
                    </div>
                  </td>
                </tr>
              ) : recibosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-[#686B76]">
                    No se encontraron recibos de caja con los criterios actuales.
                  </td>
                </tr>
              ) : (
                recibosFiltrados.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-[#1D2B4E] whitespace-nowrap">
                      {r.numeroRecibo}
                    </td>
                    <td className="py-2.5 px-3 text-[#686B76] whitespace-nowrap tabular-nums">
                      {formatFecha(r.fechaRecibo)}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[#1D2B4E]">{r.cliente?.nombre || '—'}</div>
                      {r.concepto && (
                        <div className="text-[11px] text-[#686B76] truncate max-w-xs" title={r.concepto}>
                          {r.concepto}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-medium text-[#1D2B4E]">
                        {formatMetodoPago(r.metodoPago)}
                      </span>
                      {r.numeroTransferenciaReferencia && (
                        <span className="block text-[11px] text-[#686B76] font-mono">
                          {r.numeroTransferenciaReferencia}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1B1D22]">
                      {formatCordobas(r.montoEfectivoBancos)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#686B76]">
                      {Number(r.montoRetencionIr) > 0 ? formatCordobas(r.montoRetencionIr) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#686B76]">
                      {Number(r.montoRetencionImi) > 0 ? formatCordobas(r.montoRetencionImi) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-[#1D2B4E]">
                      {formatCordobas(r.totalLiquidado)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                          r.estado === 'EMITIDO'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            r.estado === 'EMITIDO' ? 'bg-emerald-600' : 'bg-red-600'
                          }`}
                        />
                        {r.estado}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => abrirDetalleRecibo(r)}
                          className="p-1.5 text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer"
                          title="Ver detalle e imprimir recibo"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {r.estado === 'EMITIDO' && (
                          <button
                            type="button"
                            onClick={() => abrirModalAnulacion(r)}
                            className="p-1.5 text-[#686B76] hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Anular recibo de caja"
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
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
              <span>Cargando recibos de caja...</span>
            </div>
          </div>
        ) : recibosFiltrados.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#DCE2EC] p-8 text-center text-xs text-[#686B76]">
            No se encontraron recibos de caja con los criterios actuales.
          </div>
        ) : (
          recibosFiltrados.map((r) => {
            const retTotal = Number(r.montoRetencionIr || 0) + Number(r.montoRetencionImi || 0);
            return (
              <div
                key={r.id}
                className="bg-white rounded-xl border border-[#DCE2EC] p-4 space-y-3 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#1D2B4E]">
                        {r.numeroRecibo}
                      </span>
                      <span className="text-[11px] text-[#686B76] tabular-nums">
                        {formatFecha(r.fechaRecibo)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm font-semibold text-[#1D2B4E] truncate">
                      {r.cliente?.nombre || '—'}
                    </p>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                      r.estado === 'EMITIDO'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-red-50 text-red-700 border-red-200'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        r.estado === 'EMITIDO' ? 'bg-emerald-600' : 'bg-red-600'
                      }`}
                    />
                    {r.estado}
                  </span>
                </div>

                {r.concepto && (
                  <p className="text-xs text-[#686B76] line-clamp-2">{r.concepto}</p>
                )}

                <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE]">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                      Efectivo/Banco
                    </p>
                    <p className="text-xs font-mono font-semibold text-[#1D2B4E] tabular-nums">
                      {formatCordobas(r.montoEfectivoBancos)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                      Retenciones
                    </p>
                    <p className="text-xs font-mono text-[#686B76] tabular-nums">
                      {retTotal > 0 ? formatCordobas(retTotal) : '—'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                      Liquidado
                    </p>
                    <p className="text-xs font-mono font-bold text-[#1D2B4E] tabular-nums">
                      {formatCordobas(r.totalLiquidado)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-[#686B76] truncate">
                    {formatMetodoPago(r.metodoPago)}
                    {r.numeroTransferenciaReferencia ? ` · ${r.numeroTransferenciaReferencia}` : ''}
                  </span>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => abrirDetalleRecibo(r)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D2B4E] bg-[#F8FAFC] hover:bg-[#EEF2F8] border border-[#DCE2EC] rounded-lg cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Ver / Imprimir
                    </button>
                    {r.estado === 'EMITIDO' && (
                      <button
                        type="button"
                        onClick={() => abrirModalAnulacion(r)}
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

      {/* Modal de Detalle e Impresión Limpia */}
      {reciboDetalle && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1D2B4E]/60 backdrop-blur-[2px] font-sans"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReciboDetalle(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="detalle-recibo-title"
        >
          <div className="bg-white w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden border border-[#DCE2EC] shadow-xl">
            <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#1D2B4E] text-white border-b-2 border-[#FDC62B] shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#FDC62B]/15 border border-[#FDC62B]/40 flex items-center justify-center shrink-0">
                  <Receipt className="w-4 h-4 text-[#FDC62B]" />
                </div>
                <div className="min-w-0">
                  <h3 id="detalle-recibo-title" className="text-sm font-bold truncate">
                    Comprobante de Recibo {reciboDetalle.numeroRecibo}
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    BM Construcciones S.A. · Emisión {formatFecha(reciboDetalle.fechaRecibo)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReciboDetalle(null)}
                aria-label="Cerrar detalle"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E8EE]">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Cliente
                  </p>
                  <p className="text-sm font-bold text-[#1D2B4E]">
                    {reciboDetalle.cliente?.nombre || '—'}
                  </p>
                  {reciboDetalle.cliente?.rfc && (
                    <p className="text-[11px] text-[#686B76] font-mono">
                      RUC: {reciboDetalle.cliente.rfc}
                    </p>
                  )}
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                    reciboDetalle.estado === 'EMITIDO'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      reciboDetalle.estado === 'EMITIDO' ? 'bg-emerald-600' : 'bg-red-600'
                    }`}
                  />
                  {reciboDetalle.estado}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Método de Pago
                  </p>
                  <p className="mt-0.5 font-semibold text-[#1D2B4E]">
                    {formatMetodoPago(reciboDetalle.metodoPago)}
                  </p>
                  {reciboDetalle.banco && (
                    <p className="text-[11px] text-[#686B76] truncate">{reciboDetalle.banco}</p>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Referencia / Sucursal
                  </p>
                  <p className="mt-0.5 font-mono font-semibold text-[#1D2B4E]">
                    {reciboDetalle.numeroTransferenciaReferencia || 'Sin referencia'}
                  </p>
                  <p className="text-[11px] text-[#686B76]">
                    {reciboDetalle.sucursal?.nombre || 'Sucursal principal'}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE2EC] overflow-hidden">
                <div className="px-3.5 py-2 bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Desglose de Liquidación
                </div>
                <div className="p-3.5 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-[#686B76]">Efectivo / Bancos</span>
                    <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums">
                      {formatCordobas(reciboDetalle.montoEfectivoBancos)}
                    </span>
                  </div>
                  {Number(reciboDetalle.montoRetencionIr) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-[#686B76]">
                        Retención IR 2%{' '}
                        {reciboDetalle.noConstanciaRetencionIr
                          ? `(Const. ${reciboDetalle.noConstanciaRetencionIr})`
                          : ''}
                      </span>
                      <span className="font-mono text-[#1D2B4E] tabular-nums">
                        {formatCordobas(reciboDetalle.montoRetencionIr)}
                      </span>
                    </div>
                  )}
                  {Number(reciboDetalle.montoRetencionImi) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-[#686B76]">
                        Retención IMI 1%{' '}
                        {reciboDetalle.noConstanciaRetencionImi
                          ? `(Const. ${reciboDetalle.noConstanciaRetencionImi})`
                          : ''}
                      </span>
                      <span className="font-mono text-[#1D2B4E] tabular-nums">
                        {formatCordobas(reciboDetalle.montoRetencionImi)}
                      </span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-[#E5E8EE] flex justify-between items-baseline">
                    <span className="font-semibold text-[#1D2B4E]">Total Liquidado</span>
                    <span className="text-base font-bold font-mono text-[#1D2B4E] tabular-nums">
                      {formatCordobas(reciboDetalle.totalLiquidado)}
                    </span>
                  </div>
                  {Number(reciboDetalle.montoExcedenteAnticipo) > 0 && (
                    <div className="flex justify-between text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg">
                      <span>Excedente acreditado a Anticipos (210409)</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatCordobas(reciboDetalle.montoExcedenteAnticipo)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {cargandoDetalle ? (
                <div className="flex items-center gap-2 text-[#686B76] py-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D2B4E]" />
                  <span>Cargando documentos aplicados...</span>
                </div>
              ) : Array.isArray(reciboDetalle.aplicaciones) &&
                reciboDetalle.aplicaciones.length > 0 ? (
                <div className="rounded-xl border border-[#DCE2EC] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Documentos Amortizados ({reciboDetalle.aplicaciones.length})
                  </div>
                  <div className="divide-y divide-[#E5E8EE]">
                    {reciboDetalle.aplicaciones.map((app: any) => {
                      const docLabel =
                        app.factura?.folio ||
                        app.notaDebito?.numeroNota ||
                        (app.cuotaArreglo ? `Cuota #${app.cuotaArreglo.numeroCuota}` : app.tipoDocumento);
                      return (
                        <div key={app.id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-semibold text-[#1D2B4E]">
                              {docLabel}
                            </span>
                            <span className="ml-2 text-[10px] text-[#686B76]">
                              Saldo restante: {formatCordobas(app.saldoRestante)}
                            </span>
                          </div>
                          <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                            {formatCordobas(app.montoCapitalAplicado)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Concepto
                </p>
                <p className="text-xs text-[#1D2B4E] leading-relaxed">
                  {reciboDetalle.concepto || 'Sin concepto registrado.'}
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 shrink-0 print:hidden">
              <button
                type="button"
                onClick={() => setReciboDetalle(null)}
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
                Imprimir Comprobante
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal BM Bottom-Sheet de Anulación */}
      {reciboAnular && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1D2B4E]/60 backdrop-blur-[2px] font-sans"
          onClick={(e) => {
            if (e.target === e.currentTarget && !anulando) cerrarModalAnulacion();
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="anular-recibo-title"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl max-h-[90vh] flex flex-col overflow-hidden border border-[#DCE2EC] shadow-xl">
            <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#1D2B4E] text-white border-b-2 border-[#FDC62B]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-red-500/20 border border-red-400/40 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4.5 h-4.5 text-[#FDC62B]" />
                </div>
                <div className="min-w-0">
                  <h3 id="anular-recibo-title" className="text-sm font-bold truncate">
                    Anular Recibo de Caja
                  </h3>
                  <p className="text-[11px] text-slate-300 font-mono truncate">
                    {reciboAnular.numeroRecibo}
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
                    {reciboAnular.cliente?.nombre || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#686B76]">Total Liquidado:</span>
                  <span className="font-mono font-bold text-[#1D2B4E] tabular-nums">
                    {formatCordobas(reciboAnular.totalLiquidado)}
                  </span>
                </div>
              </div>

              <p className="text-xs text-[#686B76] leading-relaxed">
                Esta acción revertirá la póliza contable generada y restaurará los saldos pendientes de los documentos amortizados.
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

      {/* Modal de Nuevo Recibo */}
      <ReciboCajaModal
        isOpen={modalNuevoOpen}
        onClose={() => setModalNuevoOpen(false)}
        onSuccess={handleReciboCreado}
        clientes={clientes}
        moneda={moneda}
        tipoCambioBcn={tipoCambioBcn}
      />
    </div>
  );
};
