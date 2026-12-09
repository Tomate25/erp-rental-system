import React, { useState, useEffect } from 'react';
import type {
  ClienteEstadoCuentaOption,
  EstadoCuentaResponse,
  MonedaTipo,
} from '../types/cxc.types';
import { cxcApi } from '../services/cxc.api';
import {
  exportEstadoCuentaExcel,
  exportTodosEstadosCuentaExcel,
  printEstadoCuentaPdf,
  printTodosEstadosCuentaPdf,
} from '../services/export-estado-cuenta.service';
import {
  Printer,
  ShieldCheck,
  ArrowDownRight,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  Files,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

interface EstadoCuentaTabProps {
  clientes: Array<{ id: string; nombre: string; rfc: string }>;
  clienteInicialId?: string | null;
  moneda: MonedaTipo;
}

export const EstadoCuentaTab: React.FC<EstadoCuentaTabProps> = ({
  clientes,
  clienteInicialId,
  moneda,
}) => {
  const [clientesCatalogo, setClientesCatalogo] = useState<ClienteEstadoCuentaOption[]>(
    clientes.map((c) => ({ id: c.id, nombre: c.nombre, rfc: c.rfc })),
  );
  const [selectedClienteId, setSelectedClienteId] = useState<string>(
    clienteInicialId || clientes[0]?.id || '',
  );
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [soloConMovimientos, setSoloConMovimientos] = useState(false);
  const [loading, setLoading] = useState(false);
  const [downloadingSingle, setDownloadingSingle] = useState(false);
  const [downloadingAllExcel, setDownloadingAllExcel] = useState(false);
  const [downloadingAllPdf, setDownloadingAllPdf] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [estadoCuenta, setEstadoCuenta] = useState<EstadoCuentaResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    cxcApi
      .getClientesEstadoCuenta()
      .then((list) => {
        if (cancelled || !Array.isArray(list) || list.length === 0) return;
        setClientesCatalogo(list);
        setSelectedClienteId((prev) => prev || clienteInicialId || list[0].id);
      })
      .catch(() => {
        if (!cancelled && clientes.length > 0) {
          setClientesCatalogo(clientes);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [clientes, clienteInicialId]);

  useEffect(() => {
    if (clienteInicialId) {
      setSelectedClienteId(clienteInicialId);
    }
  }, [clienteInicialId]);

  useEffect(() => {
    if (!selectedClienteId) return;
    cargarEstadoCuenta();
  }, [selectedClienteId, moneda, fechaDesde, fechaHasta]);

  const cargarEstadoCuenta = async () => {
    if (!selectedClienteId) return;
    setLoading(true);
    try {
      const data = await cxcApi.getEstadoCuenta(selectedClienteId, {
        moneda,
        fechaDesde: fechaDesde || undefined,
        fechaHasta: fechaHasta || undefined,
      });
      setEstadoCuenta(data);
    } catch (err) {
      console.error('Error cargando estado de cuenta:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDescargarIndividualExcel = async () => {
    if (!estadoCuenta) return;
    setDownloadingSingle(true);
    setFeedback(null);
    try {
      const fileName = await exportEstadoCuentaExcel(estadoCuenta);
      setFeedback({
        type: 'success',
        message: `Estado de cuenta descargado en Excel: ${fileName}`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'No se pudo descargar el estado de cuenta en Excel.',
      });
    } finally {
      setDownloadingSingle(false);
    }
  };

  const handleDescargarTodosExcel = async () => {
    setDownloadingAllExcel(true);
    setFeedback(null);
    try {
      const payload = await cxcApi.getTodosEstadosCuenta({
        moneda,
        fechaDesde: fechaDesde || undefined,
        fechaHasta: fechaHasta || undefined,
        soloConMovimientos,
      });
      if (!payload.estadosCuenta || payload.estadosCuenta.length === 0) {
        setFeedback({
          type: 'error',
          message:
            'No hay estados de cuenta que coincidan con el filtro actual. Desmarca "Solo con movimientos" para descargar todos los clientes.',
        });
        return;
      }
      const fileName = await exportTodosEstadosCuentaExcel(payload);
      setFeedback({
        type: 'success',
        message: `Se descargaron ${payload.estadosCuenta.length} estados de cuenta en Excel: ${fileName}`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message ||
          err?.message ||
          'No se pudieron descargar todos los estados de cuenta.',
      });
    } finally {
      setDownloadingAllExcel(false);
    }
  };

  const handleDescargarTodosPdf = async () => {
    setDownloadingAllPdf(true);
    setFeedback(null);
    try {
      const payload = await cxcApi.getTodosEstadosCuenta({
        moneda,
        fechaDesde: fechaDesde || undefined,
        fechaHasta: fechaHasta || undefined,
        soloConMovimientos,
      });
      if (!payload.estadosCuenta || payload.estadosCuenta.length === 0) {
        setFeedback({
          type: 'error',
          message:
            'No hay estados de cuenta que coincidan con el filtro actual. Desmarca "Solo con movimientos" para generar todos.',
        });
        return;
      }
      printTodosEstadosCuentaPdf(payload);
      setFeedback({
        type: 'success',
        message: `Vista PDF / Impresión generada para ${payload.estadosCuenta.length} estados de cuenta.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message ||
          err?.message ||
          'No se pudo generar el PDF consolidado de estados de cuenta.',
      });
    } finally {
      setDownloadingAllPdf(false);
    }
  };

  const formatMonto = (valor: number) => {
    const symbol = moneda === 'USD' ? '$' : 'C$';
    return `${symbol} ${valor.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Selector de Cliente, Rango de Fechas y Descargas */}
      <div className="bg-white p-4 rounded-2xl border border-[#E5E8EE] shadow-xs space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-80">
              <label className="block text-[11px] font-bold text-[#747780] uppercase mb-1">
                Seleccionar Cliente ({clientesCatalogo.length})
              </label>
              <select
                value={selectedClienteId}
                onChange={(e) => setSelectedClienteId(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-white border border-[#E5E8EE] rounded-xl focus:ring-1 focus:ring-[#1A73E8] focus:border-[#1A73E8] font-bold text-[#1B1D22]"
              >
                <option value="">-- Seleccionar cliente --</option>
                {clientesCatalogo.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre} ({c.rfc || 'Sin RUC'})
                    {c.totalMovimientos && c.totalMovimientos > 0
                      ? ` · ${c.totalMovimientos} mov.`
                      : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#747780] uppercase mb-1">Desde</label>
              <input
                type="date"
                value={fechaDesde}
                onChange={(e) => setFechaDesde(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-[#E5E8EE] rounded-xl text-[#1B1D22] font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#747780] uppercase mb-1">Hasta</label>
              <input
                type="date"
                value={fechaHasta}
                onChange={(e) => setFechaHasta(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-[#E5E8EE] rounded-xl text-[#1B1D22] font-medium"
              />
            </div>
          </div>

          {/* Botones de Descarga Individual */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDescargarIndividualExcel}
              disabled={!estadoCuenta || downloadingSingle}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl hover:bg-emerald-100 disabled:opacity-50 shadow-xs cursor-pointer transition-all"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {downloadingSingle ? 'Generando...' : 'Descargar Excel'}
            </button>
            <button
              type="button"
              onClick={() => estadoCuenta && printEstadoCuentaPdf(estadoCuenta)}
              disabled={!estadoCuenta}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold bg-[#1A73E8] text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 shadow-xs cursor-pointer transition-all"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir / PDF
            </button>
          </div>
        </div>

        {/* Barra de Descarga Masiva de TODOS los Estados de Cuenta */}
        <div className="pt-3 border-t border-[#E5E8EE] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-black text-[#1B1D22] flex items-center gap-1.5">
              <Files className="w-4 h-4 text-[#1A73E8]" />
              Descarga Masiva (Todos los Clientes)
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#37474F] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={soloConMovimientos}
                onChange={(e) => setSoloConMovimientos(e.target.checked)}
                className="rounded border-slate-300 text-[#1A73E8] focus:ring-[#1A73E8]"
              />
              Solo clientes con movimientos / saldo
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDescargarTodosExcel}
              disabled={downloadingAllExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-extrabold bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 disabled:opacity-50 shadow-xs cursor-pointer transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadingAllExcel
                ? 'Descargando todos...'
                : 'Descargar Todos los Estados de Cuenta (Excel)'}
            </button>
            <button
              type="button"
              onClick={handleDescargarTodosPdf}
              disabled={downloadingAllPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-extrabold bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50 shadow-xs cursor-pointer transition-all"
            >
              <Printer className="w-3.5 h-3.5" />
              {downloadingAllPdf ? 'Generando PDF...' : 'Descargar Todos (PDF / Imprimir)'}
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] underline cursor-pointer shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-[#747780] font-medium bg-white rounded-2xl border border-[#E5E8EE]">
          Cargando movimientos del cliente...
        </div>
      ) : !estadoCuenta ? (
        <div className="p-12 text-center text-[#747780] font-medium bg-white rounded-2xl border border-[#E5E8EE]">
          Seleccione un cliente para ver su estado de cuenta oficial o utilice los botones de descarga masiva.
        </div>
      ) : (
        <div className="space-y-4">
          {/* Ficha Fiscal del Cliente */}
          <div className="bg-white p-5 rounded-2xl border border-[#E5E8EE] shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-black text-[#1B1D22]">{estadoCuenta.cliente.nombre}</h2>
                  {estadoCuenta.cliente.esRetenedor && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <ShieldCheck className="w-3 h-3" />
                      Agente Retenedor DGI
                    </span>
                  )}
                </div>
                <div className="text-xs text-[#747780] mt-1 font-medium">
                  RUC / Cédula: <span className="font-bold text-[#1B1D22]">{estadoCuenta.cliente.rfc}</span>
                  {estadoCuenta.cliente.direccion && ` • ${estadoCuenta.cliente.direccion}`}
                </div>
              </div>

              {/* Tarjetas resumen */}
              <div className="flex items-center gap-3">
                <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E5E8EE] text-right min-w-[120px]">
                  <span className="text-[10px] text-[#747780] uppercase font-bold block">Total Cargos</span>
                  <div className="text-sm font-black text-[#1B1D22] font-mono mt-0.5">
                    {formatMonto(estadoCuenta.resumen.totalCargos)}
                  </div>
                </div>
                <div className="p-3 bg-emerald-50/60 rounded-xl border border-emerald-200 text-right min-w-[120px]">
                  <span className="text-[10px] text-emerald-800 uppercase font-bold block">Total Abonos</span>
                  <div className="text-sm font-black text-emerald-700 font-mono mt-0.5">
                    {formatMonto(estadoCuenta.resumen.totalAbonos)}
                  </div>
                </div>
                <div className="p-3 bg-[#E8F0FE] rounded-xl border border-[#1A73E8]/30 text-right min-w-[140px]">
                  <span className="text-[10px] text-[#1A73E8] uppercase font-black block">Saldo Actual</span>
                  <div className="text-base font-black text-[#1A73E8] font-mono mt-0.5">
                    {formatMonto(estadoCuenta.resumen.saldoActualVisualizado)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Tabla de Movimientos Cronológicos */}
          <div className="bg-white rounded-2xl border border-[#E5E8EE] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4F6F9] text-[#747780] font-extrabold text-[10px] uppercase border-b border-[#E5E8EE]">
                  <tr>
                    <th className="py-3 px-4">Fecha</th>
                    <th className="py-3 px-3">Tipo</th>
                    <th className="py-3 px-3">No. Documento</th>
                    <th className="py-3 px-4">Concepto / Detalle</th>
                    <th className="py-3 px-3 text-right">Cargo (Debe)</th>
                    <th className="py-3 px-3 text-right">Abono (Haber)</th>
                    <th className="py-3 px-4 text-right font-black">Saldo Acumulado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EE] font-medium text-[#1B1D22]">
                  {estadoCuenta.movimientos.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[#747780] font-medium">
                        No hay movimientos registrados para este cliente en el periodo seleccionado.
                      </td>
                    </tr>
                  ) : (
                    estadoCuenta.movimientos.map((m) => (
                      <tr key={m.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 text-[#747780] whitespace-nowrap">
                          {new Date(m.fecha).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                              m.tipoMovimiento === 'FACTURA'
                                ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                : m.tipoMovimiento === 'RECIBO_CAJA'
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : m.tipoMovimiento === 'NOTA_DEBITO'
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-purple-50 text-purple-800 border border-purple-200'
                            }`}
                          >
                            {m.tipoMovimiento}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-black text-[#1A73E8] whitespace-nowrap">
                          {m.numeroDocumento}
                        </td>
                        <td className="py-3 px-4 text-[#1B1D22] max-w-xs truncate">
                          {m.concepto}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-[#1B1D22] whitespace-nowrap font-mono">
                          {m.cargo > 0 ? (
                            <span className="flex items-center justify-end gap-1">
                              {formatMonto(m.cargo)}
                              <ArrowDownRight className="w-3 h-3 text-rose-500 inline" />
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-emerald-700 whitespace-nowrap font-mono">
                          {m.abono > 0 ? (
                            <span className="flex items-center justify-end gap-1">
                              {formatMonto(m.abono)}
                              <ArrowUpRight className="w-3 h-3 text-emerald-500 inline" />
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-black text-[#1B1D22] whitespace-nowrap font-mono">
                          {formatMonto(m.saldoAcumulado)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
