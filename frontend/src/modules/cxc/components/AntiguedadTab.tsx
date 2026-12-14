import React, { useState, useMemo, useEffect } from 'react';
import type { AntiguedadResponse, MonedaTipo, DocumentoCarteraItem } from '../types/cxc.types';
import { cxcApi } from '../services/cxc.api';
import { numberingApi } from '../../numbering/services/numbering.api';
import {
  exportAntiguedadCarteraExcel,
  exportTodosEstadosCuentaExcel,
} from '../services/export-estado-cuenta.service';
import {
  Search,
  Download,
  Printer,
  ChevronDown,
  ChevronRight,
  FileText,
  FileSpreadsheet,
  X,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';

interface AntiguedadTabProps {
  data: AntiguedadResponse;
  moneda: MonedaTipo;
  onFilterChange: (filters: any) => void;
  filtros: {
    sucursalId?: string;
    vendedorId?: string;
    tipoCliente?: string;
    fechaCorte?: string;
    criterioFecha?: 'VENCIMIENTO' | 'EMISION';
    clienteId?: string;
  };
  onSelectClienteParaEstadoCuenta?: (clienteId: string) => void;
}

export const AntiguedadTab: React.FC<AntiguedadTabProps> = ({
  data,
  moneda,
  onFilterChange,
  filtros,
  onSelectClienteParaEstadoCuenta,
}) => {
  const [subVista, setSubVista] = useState<'CARTERA' | 'POR_CLIENTE' | 'FACTURAS'>('POR_CLIENTE');
  const [busqueda, setBusqueda] = useState('');
  const [clienteExpandidoId, setClienteExpandidoId] = useState<string | null>(null);
  const [downloadingEstados, setDownloadingEstados] = useState(false);
  const [downloadingAntiguedad, setDownloadingAntiguedad] = useState(false);
  const [sucursales, setSucursales] = useState<Array<{ id: string; nombre: string; codigo: string }>>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    let active = true;
    numberingApi
      .getSucursales()
      .then((list) => {
        if (active && Array.isArray(list)) setSucursales(list);
      })
      .catch(() => {
        if (active) setSucursales([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDescargarTodosEstadosCuenta = async () => {
    setDownloadingEstados(true);
    setFeedback(null);
    try {
      const payload = await cxcApi.getTodosEstadosCuenta({
        moneda,
        soloConMovimientos: false,
      });
      if (!payload.estadosCuenta || payload.estadosCuenta.length === 0) {
        setFeedback({
          type: 'error',
          message: 'No se encontraron estados de cuenta disponibles para exportar.',
        });
        return;
      }
      const fileName = await exportTodosEstadosCuentaExcel(payload);
      setFeedback({
        type: 'success',
        message: `Estados de cuenta descargados en Excel (${payload.estadosCuenta.length} clientes): ${fileName}`,
      });
    } catch (err: any) {
      console.error('Error descargando todos los estados de cuenta:', err);
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message ||
          err?.message ||
          'No se pudieron descargar los estados de cuenta en Excel.',
      });
    } finally {
      setDownloadingEstados(false);
    }
  };

  const formatMonto = (valor: number) => {
    const symbol = moneda === 'USD' ? '$' : 'C$';
    return `${symbol} ${valor.toLocaleString('es-NI', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const getBarColor = (tramoId: string) => {
    switch (tramoId) {
      case 'corriente':
        return 'bg-emerald-500';
      case '1_30':
        return 'bg-[#1D2B4E]';
      case '31_60':
        return 'bg-amber-500';
      case '61_90':
        return 'bg-amber-600';
      default:
        return 'bg-red-600';
    }
  };

  const hasActiveFilters = Boolean(
    busqueda.trim() ||
      filtros.sucursalId ||
      filtros.fechaCorte ||
      (filtros.criterioFecha && filtros.criterioFecha !== 'VENCIMIENTO') ||
      filtros.tipoCliente,
  );

  const limpiarFiltros = () => {
    setBusqueda('');
    onFilterChange({});
  };

  // Clientes filtrados por búsqueda
  const clientesFiltrados = useMemo(() => {
    if (!busqueda.trim()) return data.clientes;
    const q = busqueda.toLowerCase();
    return data.clientes.filter(
      (c) =>
        c.clienteNombre.toLowerCase().includes(q) ||
        c.clienteRuc.toLowerCase().includes(q) ||
        (c.vendedorNombre && c.vendedorNombre.toLowerCase().includes(q)),
    );
  }, [data.clientes, busqueda]);

  // Lista plana de todos los documentos filtrados
  const todosDocumentos = useMemo(() => {
    const docs: DocumentoCarteraItem[] = [];
    clientesFiltrados.forEach((c) => {
      docs.push(...c.documentos);
    });
    return docs;
  }, [clientesFiltrados]);

  // Exportar Antigüedad de Cartera a Excel (.xlsx) con tablas, encabezados y auto-filtros
  const exportarExcel = async () => {
    setDownloadingAntiguedad(true);
    setFeedback(null);
    try {
      const fileName = await exportAntiguedadCarteraExcel({
        data,
        clientes: clientesFiltrados,
        documentos: todosDocumentos,
        moneda,
      });

      setFeedback({
        type: 'success',
        message: `Excel de antigüedad generado con tablas y filtros (3 hojas): ${fileName}`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'No se pudo generar el archivo Excel (.xlsx).',
      });
    } finally {
      setDownloadingAntiguedad(false);
    }
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Barra de Sub-vistas, Acciones y Filtros */}
      <div className="bg-white p-4 rounded-xl border border-[#DCE2EC] shadow-2xs space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Subvistas Tabs */}
          <div className="flex items-center p-1 bg-[#F4F6F9] rounded-xl border border-[#DCE2EC] overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setSubVista('CARTERA')}
              className={`px-3 py-1.5 text-xs rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                subVista === 'CARTERA'
                  ? 'bg-[#1D2B4E] text-white font-semibold shadow-2xs'
                  : 'text-[#686B76] hover:text-[#1D2B4E] font-medium'
              }`}
            >
              Cartera Consolidada
            </button>
            <button
              type="button"
              onClick={() => setSubVista('POR_CLIENTE')}
              className={`px-3 py-1.5 text-xs rounded-lg transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                subVista === 'POR_CLIENTE'
                  ? 'bg-[#1D2B4E] text-white font-semibold shadow-2xs'
                  : 'text-[#686B76] hover:text-[#1D2B4E] font-medium'
              }`}
            >
              Por Cliente ({clientesFiltrados.length})
            </button>
            <button
              type="button"
              onClick={() => setSubVista('FACTURAS')}
              className={`px-3 py-1.5 text-xs rounded-lg transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                subVista === 'FACTURAS'
                  ? 'bg-[#1D2B4E] text-white font-semibold shadow-2xs'
                  : 'text-[#686B76] hover:text-[#1D2B4E] font-medium'
              }`}
            >
              Detalle Facturas ({todosDocumentos.length})
            </button>
          </div>

          {/* Acciones: Exportar / Imprimir */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDescargarTodosEstadosCuenta}
              disabled={downloadingEstados}
              className="btn-precision-primary !py-2 !px-3 !text-xs cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>
                {downloadingEstados
                  ? 'Descargando...'
                  : 'Descargar Todos los Estados de Cuenta'}
              </span>
            </button>
            <button
              type="button"
              onClick={exportarExcel}
              disabled={downloadingAntiguedad}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-50 text-emerald-700 rounded-xl border border-emerald-200 hover:bg-emerald-100 transition-colors shadow-2xs cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              {downloadingAntiguedad ? 'Generando Excel...' : 'Exportar Excel (.xlsx)'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-precision-outline !py-2 !px-3 !text-xs cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              Imprimir
            </button>
          </div>
        </div>

        {/* Controles de Filtro en Línea */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-3 border-t border-[#E5E8EE]">
          {/* Buscador */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76] pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar cliente, RUC o vendedor..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="precision-input !pl-8 !pr-8 !py-2 !text-xs"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Sucursal */}
          <div>
            <select
              value={filtros.sucursalId || ''}
              onChange={(e) =>
                onFilterChange({ ...filtros, sucursalId: e.target.value || undefined })
              }
              aria-label="Filtrar por sucursal"
              className="precision-input !py-2 !px-3 !text-xs font-medium"
            >
              <option value="">Todas las Sucursales</option>
              {sucursales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre} ({s.codigo})
                </option>
              ))}
            </select>
          </div>

          {/* Fecha de Corte */}
          <div>
            <input
              type="date"
              value={filtros.fechaCorte || new Date().toISOString().slice(0, 10)}
              onChange={(e) => onFilterChange({ ...filtros, fechaCorte: e.target.value })}
              aria-label="Fecha de corte"
              className="precision-input !py-2 !px-3 !text-xs font-medium tabular-nums"
            />
          </div>

          {/* Criterio de Fecha */}
          <div>
            <select
              value={filtros.criterioFecha || 'VENCIMIENTO'}
              onChange={(e) =>
                onFilterChange({ ...filtros, criterioFecha: e.target.value as any })
              }
              aria-label="Criterio de fecha"
              className="precision-input !py-2 !px-3 !text-xs font-medium"
            >
              <option value="VENCIMIENTO">Por Fecha de Vencimiento</option>
              <option value="EMISION">Por Fecha de Emisión</option>
            </select>
          </div>

          {/* Tipo de Cliente */}
          <div>
            <select
              value={filtros.tipoCliente || ''}
              onChange={(e) =>
                onFilterChange({ ...filtros, tipoCliente: e.target.value || undefined })
              }
              aria-label="Filtrar por tipo de cliente"
              className="precision-input !py-2 !px-3 !text-xs font-medium"
            >
              <option value="">Todos los Tipos</option>
              <option value="A">Tipo A (Corporativo)</option>
              <option value="B">Tipo B (Estándar)</option>
              <option value="C">Tipo C (Riesgo)</option>
            </select>
          </div>
        </div>

        {/* Barra de limpieza rápida cuando hay filtros activos */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E8EE] text-xs">
            <span className="text-[#686B76] tabular-nums">
              Mostrando <span className="font-semibold text-[#1D2B4E]">{clientesFiltrados.length}</span> cliente(s) y{' '}
              <span className="font-semibold text-[#1D2B4E]">{todosDocumentos.length}</span> documento(s) con los filtros aplicados.
            </span>
            <button
              type="button"
              onClick={limpiarFiltros}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D2B4E] hover:text-[#14203C] px-2.5 py-1 rounded-lg bg-[#F4F6F9] hover:bg-[#EEF2F8] border border-[#DCE2EC] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Limpiar filtros
            </button>
          </div>
        )}
      </div>

      {/* Feedback Banner Inline */}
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

      {/* VISTA 1: CARTERA TOTAL CONSOLIDADA */}
      {subVista === 'CARTERA' && (
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#DCE2EC] shadow-2xs space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-[#1D2B4E]">
              Distribución de Cartera por Antigüedad de Vencimiento
            </h3>
            <p className="text-xs text-[#686B76] mt-0.5 tabular-nums">
              Total consolidado:{' '}
              <span className="font-semibold text-[#1D2B4E]">
                {formatMonto(data.resumenGlobal.totalCarteraVisualizada)}
              </span>{' '}
              en <span className="font-semibold text-[#1D2B4E]">{data.resumenGlobal.totalDocumentos}</span> documentos a la fecha de corte.
            </p>
          </div>

          {/* Gráfico de barras horizontal */}
          <div className="space-y-3">
            {data.kpisPorTramo.map((tramo) => (
              <div key={tramo.tramoId} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#1D2B4E]">{tramo.nombre}</span>
                  <span className="font-semibold text-[#1D2B4E] tabular-nums">
                    {formatMonto(tramo.montoVisualizado)}{' '}
                    <span className="text-[#686B76] font-medium">
                      ({tramo.porcentaje.toFixed(1)}%)
                    </span>
                  </span>
                </div>
                <div className="w-full bg-[#EEF2F8] h-2.5 rounded-full overflow-hidden border border-[#DCE2EC]/60">
                  <div
                    className={`h-full transition-all rounded-full ${getBarColor(tramo.tramoId)}`}
                    style={{ width: `${tramo.porcentaje > 0 ? Math.max(2, tramo.porcentaje) : 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Tabla de tramos (Desktop) */}
          <div className="hidden lg:block overflow-x-auto rounded-xl border border-[#DCE2EC]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#686B76] uppercase text-[11px] font-semibold tracking-wider border-b border-[#E5E8EE]">
                <tr>
                  <th className="py-2.5 px-4">Rango de Antigüedad</th>
                  <th className="py-2.5 px-4">Días</th>
                  <th className="py-2.5 px-4 text-right">No. Documentos</th>
                  <th className="py-2.5 px-4 text-right">Monto en {moneda}</th>
                  <th className="py-2.5 px-4 text-right">Participación %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE] text-[#1D2B4E]">
                {data.kpisPorTramo.map((t) => (
                  <tr key={t.tramoId} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-2.5 px-4 font-semibold">{t.nombre}</td>
                    <td className="py-2.5 px-4 text-[#686B76] tabular-nums">
                      {t.min === 0 ? '0 (Al día)' : `${t.min} a ${t.max >= 9999 ? 'más' : t.max}`}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">{t.cantidadDocumentos}</td>
                    <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                      {formatMonto(t.montoVisualizado)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-[#1D2B4E] tabular-nums">
                      {t.porcentaje.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Tarjetas de tramos (Móvil / Tablet) */}
          <div className="lg:hidden space-y-2.5">
            {data.kpisPorTramo.map((t) => (
              <div
                key={t.tramoId}
                className="p-3.5 rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#1D2B4E]">{t.nombre}</div>
                    <div className="text-[11px] text-[#686B76] tabular-nums">
                      {t.min === 0 ? '0 días (Al día)' : `${t.min} a ${t.max >= 9999 ? 'más' : t.max} días`}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-white border border-[#DCE2EC] text-[#1D2B4E] tabular-nums">
                    {t.porcentaje.toFixed(2)}%
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#E5E8EE] text-xs tabular-nums">
                  <span className="text-[#686B76]">{t.cantidadDocumentos} documento(s)</span>
                  <span className="font-bold text-[#1D2B4E]">{formatMonto(t.montoVisualizado)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VISTA 2: POR CLIENTE */}
      {subVista === 'POR_CLIENTE' && (
        <>
          {/* Tabla B2B Densa (Desktop) */}
          <div className="hidden lg:block bg-white rounded-xl border border-[#DCE2EC] shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#686B76] font-semibold text-[11px] uppercase tracking-wider border-b border-[#E5E8EE]">
                  <tr>
                    <th className="py-2.5 px-3 w-8"></th>
                    <th className="py-2.5 px-4">Cliente / RUC</th>
                    <th className="py-2.5 px-4">Vendedor</th>
                    {data.tramosDefinidos.map((t) => (
                      <th key={t.id} className="py-2.5 px-3 text-right whitespace-nowrap">
                        {t.nombre}
                      </th>
                    ))}
                    <th className="py-2.5 px-4 text-right">Total Cartera</th>
                    <th className="py-2.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EE]">
                  {clientesFiltrados.length === 0 ? (
                    <tr>
                      <td
                        colSpan={data.tramosDefinidos.length + 5}
                        className="py-12 text-center text-[#686B76]"
                      >
                        No se encontraron clientes con cartera pendiente bajo los filtros seleccionados.
                      </td>
                    </tr>
                  ) : (
                    clientesFiltrados.map((cliente) => {
                      const isExpanded = clienteExpandidoId === cliente.clienteId;
                      return (
                        <React.Fragment key={cliente.clienteId}>
                          <tr className="hover:bg-[#F8FAFC] transition-colors">
                            <td className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setClienteExpandidoId(isExpanded ? null : cliente.clienteId)
                                }
                                className="p-1 rounded-md text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer"
                                title={isExpanded ? 'Ocultar documentos' : 'Ver documentos pendientes'}
                                aria-label={isExpanded ? 'Ocultar documentos' : 'Ver documentos pendientes'}
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4" />
                                ) : (
                                  <ChevronRight className="w-4 h-4" />
                                )}
                              </button>
                            </td>
                            <td className="py-2.5 px-4">
                              <div className="font-semibold text-[#1D2B4E]">{cliente.clienteNombre}</div>
                              <div className="font-mono text-[11px] text-[#686B76]">
                                RUC: {cliente.clienteRuc || 'N/A'}
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-[#686B76]">
                              {cliente.vendedorNombre || (
                                <span className="text-[#686B76]/70">Sin asignar</span>
                              )}
                            </td>
                            {data.tramosDefinidos.map((t) => {
                              const val = cliente.tramos[t.id] || 0;
                              return (
                                <td
                                  key={t.id}
                                  className={`py-2.5 px-3 text-right tabular-nums whitespace-nowrap ${
                                    val > 0
                                      ? t.id === 'corriente'
                                        ? 'text-emerald-700 font-semibold'
                                        : 'text-red-700 font-semibold'
                                      : 'text-[#686B76]/50'
                                  }`}
                                >
                                  {val > 0 ? formatMonto(val) : '—'}
                                </td>
                              );
                            })}
                            <td className="py-2.5 px-4 text-right font-bold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                              {formatMonto(cliente.saldoTotalVisualizado)}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectClienteParaEstadoCuenta &&
                                  onSelectClienteParaEstadoCuenta(cliente.clienteId)
                                }
                                className="px-2.5 py-1 text-[11px] font-semibold bg-[#EEF2F8] hover:bg-[#1D2B4E] text-[#1D2B4E] hover:text-white rounded-lg border border-[#DCE2EC] transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Estado Cuenta
                              </button>
                            </td>
                          </tr>

                          {/* Detalle expandido de facturas del cliente */}
                          {isExpanded && (
                            <tr className="bg-[#F8FAFC]">
                              <td
                                colSpan={data.tramosDefinidos.length + 5}
                                className="p-4 pl-12 border-t border-[#E5E8EE]"
                              >
                                <div className="text-xs font-semibold text-[#1D2B4E] mb-2 flex items-center gap-1.5 tabular-nums">
                                  <FileText className="w-3.5 h-3.5 text-[#1D2B4E]" />
                                  Documentos pendientes de este cliente ({cliente.documentos.length})
                                </div>
                                <div className="overflow-x-auto bg-white rounded-xl border border-[#DCE2EC]">
                                  <table className="w-full text-left text-xs">
                                    <thead className="bg-[#F8FAFC] text-[#686B76] border-b border-[#E5E8EE] text-[11px] uppercase tracking-wider font-semibold">
                                      <tr>
                                        <th className="py-2 px-3">Folio</th>
                                        <th className="py-2 px-3">Tipo</th>
                                        <th className="py-2 px-3">Emisión</th>
                                        <th className="py-2 px-3">Vencimiento</th>
                                        <th className="py-2 px-3 text-right">Días Mora</th>
                                        <th className="py-2 px-3 text-center">Tramo</th>
                                        <th className="py-2 px-3 text-right">Saldo ({moneda})</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#E5E8EE] text-[#1D2B4E]">
                                      {cliente.documentos.map((doc) => (
                                        <tr key={doc.id} className="hover:bg-[#F8FAFC]">
                                          <td className="py-2 px-3 font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                            {doc.folio}
                                          </td>
                                          <td className="py-2 px-3 text-[#686B76]">{doc.tipoDocumento}</td>
                                          <td className="py-2 px-3 tabular-nums">
                                            {new Date(doc.fechaEmision).toLocaleDateString()}
                                          </td>
                                          <td className="py-2 px-3 tabular-nums">
                                            {new Date(doc.fechaVence).toLocaleDateString()}
                                          </td>
                                          <td className="py-2 px-3 text-right tabular-nums">
                                            {doc.diasMora > 0 ? (
                                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200">
                                                +{doc.diasMora} d
                                              </span>
                                            ) : (
                                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                Al día
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-center">
                                            <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F4F6F9] text-[#1D2B4E] border border-[#DCE2EC]">
                                              {doc.tramoNombre}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 text-right font-semibold tabular-nums">
                                            {formatMonto(doc.saldoPendienteVisualizado)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tarjetas Responsivas (Móvil / Tablet) */}
          <div className="lg:hidden space-y-3">
            {clientesFiltrados.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#DCE2EC] p-8 text-center text-xs text-[#686B76]">
                No se encontraron clientes con cartera pendiente bajo los filtros seleccionados.
              </div>
            ) : (
              clientesFiltrados.map((cliente) => {
                const isExpanded = clienteExpandidoId === cliente.clienteId;
                return (
                  <div
                    key={cliente.clienteId}
                    className="bg-white rounded-xl border border-[#DCE2EC] p-4 shadow-2xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#1D2B4E] truncate">
                          {cliente.clienteNombre}
                        </div>
                        <div className="font-mono text-[11px] text-[#686B76] mt-0.5">
                          RUC: {cliente.clienteRuc || 'N/A'}
                        </div>
                        <div className="text-[11px] text-[#686B76] mt-0.5">
                          Vendedor: {cliente.vendedorNombre || 'Sin asignar'} ·{' '}
                          <span className="tabular-nums">{cliente.totalDocumentos} doc(s)</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                          Total Cartera
                        </div>
                        <div className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                          {formatMonto(cliente.saldoTotalVisualizado)}
                        </div>
                      </div>
                    </div>

                    {/* Desglose por tramos */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-[#E5E8EE]">
                      {data.tramosDefinidos.map((t) => {
                        const val = cliente.tramos[t.id] || 0;
                        return (
                          <div
                            key={t.id}
                            className="px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE]"
                          >
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] truncate">
                              {t.nombre}
                            </div>
                            <div
                              className={`text-xs font-semibold tabular-nums mt-0.5 ${
                                val > 0
                                  ? t.id === 'corriente'
                                    ? 'text-emerald-700'
                                    : 'text-red-700'
                                  : 'text-[#686B76]/60'
                              }`}
                            >
                              {val > 0 ? formatMonto(val) : '—'}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Acciones de tarjeta */}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5E8EE]">
                      <button
                        type="button"
                        onClick={() =>
                          setClienteExpandidoId(isExpanded ? null : cliente.clienteId)
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D2B4E] hover:underline cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                        Documentos ({cliente.documentos.length})
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onSelectClienteParaEstadoCuenta &&
                          onSelectClienteParaEstadoCuenta(cliente.clienteId)
                        }
                        className="px-3 py-1.5 text-xs font-semibold bg-[#EEF2F8] hover:bg-[#1D2B4E] text-[#1D2B4E] hover:text-white rounded-lg border border-[#DCE2EC] transition-colors cursor-pointer"
                      >
                        Estado Cuenta
                      </button>
                    </div>

                    {/* Documentos expandidos en móvil */}
                    {isExpanded && (
                      <div className="space-y-2 pt-2 border-t border-[#E5E8EE]">
                        {cliente.documentos.map((doc) => (
                          <div
                            key={doc.id}
                            className="p-3 rounded-lg bg-[#F8FAFC] border border-[#DCE2EC] space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                {doc.folio}
                              </span>
                              <span className="text-xs font-bold text-[#1D2B4E] tabular-nums">
                                {formatMonto(doc.saldoPendienteVisualizado)}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#686B76] tabular-nums">
                              <span>
                                {doc.tipoDocumento} · Vence:{' '}
                                {new Date(doc.fechaVence).toLocaleDateString()}
                              </span>
                              {doc.diasMora > 0 ? (
                                <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 font-semibold">
                                  +{doc.diasMora} d mora
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                                  Al día
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* VISTA 3: DETALLE DE TODAS LAS FACTURAS */}
      {subVista === 'FACTURAS' && (
        <>
          {/* Tabla B2B Densa (Desktop) */}
          <div className="hidden lg:block bg-white rounded-xl border border-[#DCE2EC] shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#686B76] font-semibold text-[11px] uppercase tracking-wider border-b border-[#E5E8EE]">
                  <tr>
                    <th className="py-2.5 px-4">Folio / Referencia</th>
                    <th className="py-2.5 px-3">Tipo</th>
                    <th className="py-2.5 px-4">Cliente</th>
                    <th className="py-2.5 px-3">Sucursal</th>
                    <th className="py-2.5 px-3">Emisión</th>
                    <th className="py-2.5 px-3">Vencimiento</th>
                    <th className="py-2.5 px-3 text-right">Días Mora</th>
                    <th className="py-2.5 px-3 text-center">Tramo</th>
                    <th className="py-2.5 px-4 text-right">Saldo ({moneda})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EE] text-[#1D2B4E]">
                  {todosDocumentos.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-[#686B76]">
                        No se encontraron documentos de cartera pendientes.
                      </td>
                    </tr>
                  ) : (
                    todosDocumentos.map((doc) => (
                      <tr key={doc.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-[#1D2B4E]">
                          {doc.folio}
                        </td>
                        <td className="py-2.5 px-3 text-[#686B76]">{doc.tipoDocumento}</td>
                        <td className="py-2.5 px-4 font-semibold text-[#1D2B4E]">
                          {doc.clienteNombre}
                        </td>
                        <td className="py-2.5 px-3 text-[#686B76]">
                          {doc.sucursalNombre || 'Km 10.5'}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                          {new Date(doc.fechaEmision).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                          {new Date(doc.fechaVence).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {doc.diasMora > 0 ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200">
                              +{doc.diasMora}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              0
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F4F6F9] text-[#1D2B4E] border border-[#DCE2EC] whitespace-nowrap">
                            {doc.tramoNombre}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                          {formatMonto(doc.saldoPendienteVisualizado)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tarjetas Responsivas de Facturas (Móvil / Tablet) */}
          <div className="lg:hidden space-y-2.5">
            {todosDocumentos.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#DCE2EC] p-8 text-center text-xs text-[#686B76]">
                No se encontraron documentos de cartera pendientes.
              </div>
            ) : (
              todosDocumentos.map((doc) => (
                <div
                  key={doc.id}
                  className="bg-white rounded-xl border border-[#DCE2EC] p-3.5 shadow-2xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                          {doc.folio}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#F4F6F9] text-[#686B76] border border-[#DCE2EC]">
                          {doc.tipoDocumento}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-[#1D2B4E] mt-1 truncate">
                        {doc.clienteNombre}
                      </div>
                      <div className="text-[11px] text-[#686B76]">
                        {doc.sucursalNombre || 'Km 10.5'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                        Saldo ({moneda})
                      </div>
                      <div className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                        {formatMonto(doc.saldoPendienteVisualizado)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E8EE] text-[11px] tabular-nums">
                    <span className="text-[#686B76]">
                      Emisión: {new Date(doc.fechaEmision).toLocaleDateString()} · Vence:{' '}
                      {new Date(doc.fechaVence).toLocaleDateString()}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md font-medium bg-[#F4F6F9] text-[#1D2B4E] border border-[#DCE2EC]">
                        {doc.tramoNombre}
                      </span>
                      {doc.diasMora > 0 ? (
                        <span className="px-2 py-0.5 rounded-md font-semibold bg-red-50 text-red-700 border border-red-200">
                          +{doc.diasMora} d
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Al día
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
};
