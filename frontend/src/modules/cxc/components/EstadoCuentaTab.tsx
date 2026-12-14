import React, { useState, useEffect } from 'react';
import type {
  ClienteEstadoCuentaOption,
  EstadoCuentaResponse,
  MonedaTipo,
} from '../types/cxc.types';
import { cxcApi } from '../services/cxc.api';
import { CxcClientPicker } from './CxcClientPicker';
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
  X,
  RotateCcw,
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
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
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
    } catch (err: any) {
      console.error('Error cargando estado de cuenta:', err);
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message ||
          err?.message ||
          'No se pudo cargar el estado de cuenta del cliente.',
      });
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
            'No hay estados de cuenta que coincidan con el filtro actual. Desmarca "Solo clientes con movimientos / saldo" para descargar todos los clientes.',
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
            'No hay estados de cuenta que coincidan con el filtro actual. Desmarca "Solo clientes con movimientos / saldo" para generar todos.',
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
    return `${symbol} ${valor.toLocaleString('es-NI', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const getMovimientoBadgeStyle = (tipo: string) => {
    switch (tipo) {
      case 'FACTURA':
        return 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]';
      case 'RECIBO_CAJA':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'NOTA_DEBITO':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      default:
        return 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC]';
    }
  };

  const hasDateFilters = Boolean(fechaDesde || fechaHasta);

  return (
    <div className="space-y-4 font-sans">
      {/* Selector de Cliente, Rango de Fechas y Descargas */}
      <div className="bg-white p-4 rounded-xl border border-[#DCE2EC] shadow-2xs space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-2 lg:col-span-5">
            <label
              htmlFor="cxc-ec-cliente"
              className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1 tabular-nums"
            >
              Seleccionar Cliente ({clientesCatalogo.length})
            </label>
            <CxcClientPicker
              id="cxc-ec-cliente"
              clientes={clientesCatalogo}
              value={selectedClienteId}
              onChange={(id) => setSelectedClienteId(id)}
              placeholder="Buscar cliente para ver su estado de cuenta..."
              title="Seleccionar Cliente — Estado de Cuenta"
              subtitle="Busca por nombre, RUC/Cédula o filtra clientes con saldo o movimientos"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="cxc-ec-desde"
              className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1"
            >
              Desde
            </label>
            <input
              id="cxc-ec-desde"
              type="date"
              value={fechaDesde}
              onChange={(e) => setFechaDesde(e.target.value)}
              className="precision-input !py-2 !px-3 !text-xs font-medium tabular-nums"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="cxc-ec-hasta"
              className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1"
            >
              Hasta
            </label>
            <input
              id="cxc-ec-hasta"
              type="date"
              value={fechaHasta}
              onChange={(e) => setFechaHasta(e.target.value)}
              className="precision-input !py-2 !px-3 !text-xs font-medium tabular-nums"
            />
          </div>

          {/* Botones de Descarga Individual */}
          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap sm:flex-nowrap items-center justify-start lg:justify-end gap-2">
            <button
              type="button"
              onClick={handleDescargarIndividualExcel}
              disabled={!estadoCuenta || downloadingSingle}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl hover:bg-emerald-100 disabled:opacity-50 shadow-2xs cursor-pointer transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              {downloadingSingle ? 'Generando...' : 'Descargar Excel'}
            </button>
            <button
              type="button"
              onClick={() => estadoCuenta && printEstadoCuentaPdf(estadoCuenta)}
              disabled={!estadoCuenta}
              className="flex-1 sm:flex-initial btn-precision-primary !py-2 !px-3 !text-xs whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              Imprimir / PDF
            </button>
          </div>
        </div>

        {/* Limpieza rápida de rango de fechas */}
        {hasDateFilters && (
          <div className="flex items-center justify-between gap-2 text-xs pt-1">
            <span className="text-[#686B76] tabular-nums">
              Rango filtrado: {fechaDesde || 'Inicio'} — {fechaHasta || 'Hoy'}
            </span>
            <button
              type="button"
              onClick={() => {
                setFechaDesde('');
                setFechaHasta('');
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D2B4E] hover:text-[#14203C] px-2.5 py-1 rounded-lg bg-[#F4F6F9] hover:bg-[#EEF2F8] border border-[#DCE2EC] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Limpiar fechas
            </button>
          </div>
        )}

        {/* Barra de Descarga Masiva de TODOS los Estados de Cuenta */}
        <div className="pt-3 border-t border-[#E5E8EE] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold text-[#1D2B4E] flex items-center gap-1.5">
              <Files className="w-4 h-4 text-[#1D2B4E] shrink-0" />
              Descarga Masiva (Todos los Clientes)
            </span>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#686B76] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={soloConMovimientos}
                onChange={(e) => setSoloConMovimientos(e.target.checked)}
                className="rounded border-[#DCE2EC] accent-[#1D2B4E] focus:ring-[#FDC62B]"
              />
              Solo clientes con movimientos / saldo
            </label>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={handleDescargarTodosExcel}
              disabled={downloadingAllExcel}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-xl hover:bg-emerald-800 disabled:opacity-50 shadow-2xs cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>
                {downloadingAllExcel
                  ? 'Descargando todos...'
                  : 'Descargar Todos los Estados de Cuenta (Excel)'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleDescargarTodosPdf}
              disabled={downloadingAllPdf}
              className="btn-precision-primary !py-2 !px-3.5 !text-xs cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>
                {downloadingAllPdf ? 'Generando PDF...' : 'Descargar Todos (PDF / Imprimir)'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Banner inline de feedback */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span className="break-words">{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="Cerrar mensaje"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-xs text-[#686B76] font-medium bg-white rounded-xl border border-[#DCE2EC] shadow-2xs">
          Cargando movimientos del cliente...
        </div>
      ) : !estadoCuenta ? (
        <div className="p-12 text-center text-xs text-[#686B76] font-medium bg-white rounded-xl border border-[#DCE2EC] shadow-2xs">
          Seleccione un cliente para ver su estado de cuenta oficial o utilice los botones de descarga masiva.
        </div>
      ) : (
        <div className="space-y-4">
          {/* Ficha Fiscal del Cliente */}
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#DCE2EC] shadow-2xs">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-[#1D2B4E] tracking-tight">
                    {estadoCuenta.cliente.nombre}
                  </h2>
                  {estadoCuenta.cliente.esRetenedor && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <ShieldCheck className="w-3 h-3" />
                      Agente Retenedor DGI
                    </span>
                  )}
                </div>
                <div className="text-xs text-[#686B76] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>
                    RUC / Cédula:{' '}
                    <span className="font-mono font-semibold text-[#1D2B4E]">
                      {estadoCuenta.cliente.rfc || 'N/A'}
                    </span>
                  </span>
                  {estadoCuenta.cliente.direccion && (
                    <span>• {estadoCuenta.cliente.direccion}</span>
                  )}
                  {estadoCuenta.cliente.diasCredito > 0 && (
                    <span className="tabular-nums">
                      • Crédito: {estadoCuenta.cliente.diasCredito} días
                    </span>
                  )}
                </div>
              </div>

              {/* Tarjetas resumen compactas */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 w-full lg:w-auto">
                <div className="px-3.5 py-2.5 bg-[#F8FAFC] rounded-xl border border-[#DCE2EC] sm:text-right sm:min-w-[135px]">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                    Total Cargos
                  </span>
                  <div className="text-sm font-bold text-[#1D2B4E] tabular-nums mt-0.5">
                    {formatMonto(estadoCuenta.resumen.totalCargos)}
                  </div>
                </div>
                <div className="px-3.5 py-2.5 bg-emerald-50/70 rounded-xl border border-emerald-200 sm:text-right sm:min-w-[135px]">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 block">
                    Total Abonos
                  </span>
                  <div className="text-sm font-bold text-emerald-700 tabular-nums mt-0.5">
                    {formatMonto(estadoCuenta.resumen.totalAbonos)}
                  </div>
                </div>
                <div className="px-3.5 py-2.5 bg-[#1D2B4E] rounded-xl border border-[#1D2B4E] sm:text-right sm:min-w-[150px]">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 block">
                    Saldo Actual
                  </span>
                  <div className="text-base font-bold text-white tabular-nums mt-0.5">
                    {formatMonto(estadoCuenta.resumen.saldoActualVisualizado)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Tabla de Movimientos Cronológicos (Desktop) */}
          <div className="hidden lg:block bg-white rounded-xl border border-[#DCE2EC] shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#686B76] font-semibold text-[11px] uppercase tracking-wider border-b border-[#E5E8EE]">
                  <tr>
                    <th className="py-2.5 px-4">Fecha</th>
                    <th className="py-2.5 px-3 text-center">Tipo</th>
                    <th className="py-2.5 px-3">No. Documento</th>
                    <th className="py-2.5 px-4">Concepto / Detalle</th>
                    <th className="py-2.5 px-3 text-right">Cargo (Debe)</th>
                    <th className="py-2.5 px-3 text-right">Abono (Haber)</th>
                    <th className="py-2.5 px-4 text-right">Saldo Acumulado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EE] text-[#1D2B4E]">
                  {estadoCuenta.movimientos.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[#686B76]">
                        No hay movimientos registrados para este cliente en el periodo seleccionado.
                      </td>
                    </tr>
                  ) : (
                    estadoCuenta.movimientos.map((m) => (
                      <tr key={m.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-2.5 px-4 text-[#686B76] whitespace-nowrap tabular-nums">
                          {new Date(m.fecha).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getMovimientoBadgeStyle(
                              m.tipoMovimiento,
                            )}`}
                          >
                            {m.tipoMovimiento}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-[#1D2B4E] whitespace-nowrap">
                          {m.numeroDocumento}
                        </td>
                        <td className="py-2.5 px-4 text-[#1D2B4E] max-w-sm truncate" title={m.concepto}>
                          {m.concepto}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-[#1D2B4E] whitespace-nowrap tabular-nums">
                          {m.cargo > 0 ? (
                            <span className="inline-flex items-center justify-end gap-1">
                              {formatMonto(m.cargo)}
                              <ArrowDownRight className="w-3 h-3 text-red-600" />
                            </span>
                          ) : (
                            <span className="text-[#686B76]/50">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-emerald-700 whitespace-nowrap tabular-nums">
                          {m.abono > 0 ? (
                            <span className="inline-flex items-center justify-end gap-1">
                              {formatMonto(m.abono)}
                              <ArrowUpRight className="w-3 h-3 text-emerald-600" />
                            </span>
                          ) : (
                            <span className="text-[#686B76]/50">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-[#1D2B4E] whitespace-nowrap tabular-nums">
                          {formatMonto(m.saldoAcumulado)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tarjetas Responsivas de Movimientos (Móvil / Tablet) */}
          <div className="lg:hidden space-y-2.5">
            {estadoCuenta.movimientos.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#DCE2EC] p-8 text-center text-xs text-[#686B76]">
                No hay movimientos registrados para este cliente en el periodo seleccionado.
              </div>
            ) : (
              estadoCuenta.movimientos.map((m) => (
                <div
                  key={m.id}
                  className="bg-white rounded-xl border border-[#DCE2EC] p-3.5 shadow-2xs space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                        {m.numeroDocumento}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${getMovimientoBadgeStyle(
                          m.tipoMovimiento,
                        )}`}
                      >
                        {m.tipoMovimiento}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#686B76] tabular-nums shrink-0">
                      {new Date(m.fecha).toLocaleDateString()}
                    </span>
                  </div>

                  <p className="text-xs text-[#1D2B4E] leading-relaxed">{m.concepto}</p>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E5E8EE] tabular-nums">
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                        Cargo
                      </span>
                      <span className="text-xs font-semibold text-[#1D2B4E]">
                        {m.cargo > 0 ? formatMonto(m.cargo) : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                        Abono
                      </span>
                      <span className="text-xs font-semibold text-emerald-700">
                        {m.abono > 0 ? formatMonto(m.abono) : '—'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                        Saldo
                      </span>
                      <span className="text-xs font-bold text-[#1D2B4E]">
                        {formatMonto(m.saldoAcumulado)}
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
