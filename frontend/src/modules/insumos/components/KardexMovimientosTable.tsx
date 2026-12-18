import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowUpRight,
  ArrowDownLeft,
  RefreshCw,
  Search,
  Filter,
  Calendar,
  User,
  FileText,
  MapPin,
  Package,
  SlidersHorizontal,
  AlertTriangle,
  Printer,
} from 'lucide-react';
import type { InsumoMovimiento, TipoMovimientoInsumo, Insumo } from '../types/insumo.types';
import { getAllMovimientosInsumos, getMovimientosInsumos } from '../services/insumo.api';
import { formatCurrency } from '../../../shared/utils/formatters';
import type { InventarioPrintDocument } from '../../purchases/components/CompraTransaccionPrintView';
import { kardexMovimientoToPrint, kardexRangoToPrint } from '../utils/kardex-print';

interface KardexMovimientosTableProps {
  insumos: Insumo[];
  refreshTrigger?: number;
  onPrint?: (documento: InventarioPrintDocument) => void;
}

export const KardexMovimientosTable: React.FC<KardexMovimientosTableProps> = ({
  insumos,
  refreshTrigger = 0,
  onPrint,
}) => {
  const [movimientos, setMovimientos] = useState<InsumoMovimiento[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [printingRange, setPrintingRange] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tipoFilter, setTipoFilter] = useState<TipoMovimientoInsumo | 'ALL'>('ALL');
  const [insumoFilter, setInsumoFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');

  const filtroMovimientos = useCallback(() => {
    const desde = fechaDesde || undefined;
    const hasta = fechaHasta || undefined;
    return {
      tipo: tipoFilter !== 'ALL' ? tipoFilter : undefined,
      insumoId: insumoFilter !== 'ALL' ? insumoFilter : undefined,
      search: searchTerm.trim() || undefined,
      fechaDesde: desde && hasta && desde > hasta ? hasta : desde,
      fechaHasta: desde && hasta && desde > hasta ? desde : hasta,
    };
  }, [tipoFilter, insumoFilter, searchTerm, fechaDesde, fechaHasta]);

  const loadMovimientos = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getMovimientosInsumos({
        ...filtroMovimientos(),
        limit: 100,
      });
      setMovimientos(res.items || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Error al cargar el historial de movimientos.');
    } finally {
      setLoading(false);
    }
  }, [filtroMovimientos]);

  const printMovimiento = (mov: InsumoMovimiento) => {
    onPrint?.(kardexMovimientoToPrint(mov));
  };

  const printRango = async () => {
    if (!fechaDesde && !fechaHasta) {
      setError('Indique la fecha o el rango para imprimir los movimientos.');
      return;
    }
    const rawDesde = fechaDesde || fechaHasta;
    const rawHasta = fechaHasta || fechaDesde;
    const desde = rawDesde <= rawHasta ? rawDesde : rawHasta;
    const hasta = rawDesde <= rawHasta ? rawHasta : rawDesde;
    setPrintingRange(true);
    setError(null);
    try {
      const items = await getAllMovimientosInsumos({
        ...filtroMovimientos(),
        fechaDesde: desde,
        fechaHasta: hasta,
      });
      if (items.length === 0) {
        setError('No hay movimientos en ese rango para imprimir.');
        return;
      }
      onPrint?.(kardexRangoToPrint(items, desde, hasta));
    } catch (err: any) {
      setError(err.response?.data?.message || 'No se pudo preparar la impresión del kardex.');
    } finally {
      setPrintingRange(false);
    }
  };

  useEffect(() => {
    void loadMovimientos();
  }, [loadMovimientos, refreshTrigger]);

  const formatDate = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleString('es-NI', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  };

  const renderTipoBadge = (tipo: TipoMovimientoInsumo) => {
    const isSalida = tipo === 'SALIDA';
    const isEntrada = tipo === 'ENTRADA';

    return (
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wide border ${
          isSalida
            ? 'bg-amber-50 text-amber-800 border-amber-200'
            : isEntrada
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
        }`}
      >
        {isSalida ? (
          <ArrowUpRight className="w-3 h-3 text-amber-700" />
        ) : isEntrada ? (
          <ArrowDownLeft className="w-3 h-3 text-emerald-700" />
        ) : (
          <SlidersHorizontal className="w-3 h-3 text-[#1D2B4E]" />
        )}
        <span>{tipo}</span>
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Barra de Filtros */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3 bg-white p-3.5 rounded-xl border border-[#DCE2EC] shadow-2xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76]" />
          <input
            type="text"
            placeholder="Buscar por motivo, destino, referencia o insumo..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#DCE2EC] rounded-lg text-[#1D2B4E] placeholder:text-[#686B76] focus:bg-white focus:ring-2 focus:ring-[#FDC62B]/40 focus:border-[#FDC62B] focus:outline-hidden"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:flex md:items-center gap-2.5">
          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="Fecha desde"
              value={fechaDesde}
              onChange={(e) => setFechaDesde(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-[#DCE2EC] rounded-lg focus:ring-2 focus:ring-[#FDC62B]/40 focus:border-[#FDC62B] focus:outline-hidden font-medium text-[#1D2B4E]"
            />
            <input
              type="date"
              aria-label="Fecha hasta"
              value={fechaHasta}
              onChange={(e) => setFechaHasta(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-[#DCE2EC] rounded-lg focus:ring-2 focus:ring-[#FDC62B]/40 focus:border-[#FDC62B] focus:outline-hidden font-medium text-[#1D2B4E]"
            />
          </div>

          <div className="relative flex items-center">
            <Filter className="w-3.5 h-3.5 text-[#686B76] absolute left-3 pointer-events-none" />
            <select
              value={tipoFilter}
              onChange={(e) => setTipoFilter(e.target.value as TipoMovimientoInsumo | 'ALL')}
              aria-label="Filtrar por tipo de movimiento"
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#DCE2EC] rounded-lg focus:ring-2 focus:ring-[#FDC62B]/40 focus:border-[#FDC62B] focus:outline-hidden font-medium text-[#1D2B4E] cursor-pointer"
            >
              <option value="ALL">Todos los Movimientos</option>
              <option value="SALIDA">Salidas / Despachos</option>
              <option value="ENTRADA">Entradas / Compras</option>
              <option value="AJUSTE">Ajustes de Conteo</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={insumoFilter}
              onChange={(e) => setInsumoFilter(e.target.value)}
              aria-label="Filtrar por insumo"
              className="flex-1 md:w-56 px-3 py-2 text-xs bg-white border border-[#DCE2EC] rounded-lg focus:ring-2 focus:ring-[#FDC62B]/40 focus:border-[#FDC62B] focus:outline-hidden font-medium text-[#1D2B4E] truncate cursor-pointer"
            >
              <option value="ALL">Todos los Insumos</option>
              {insumos.map((ins) => (
                <option key={ins.id} value={ins.id}>
                  {ins.codigo ? `[${ins.codigo}] ` : ''}
                  {ins.nombre}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={loadMovimientos}
              title="Recargar kardex"
              aria-label="Recargar kardex"
              className="p-2 border border-[#DCE2EC] rounded-lg bg-white text-[#1D2B4E] hover:bg-[#F8FAFC] cursor-pointer transition-colors shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => void printRango()}
              disabled={printingRange}
              title="Imprimir movimientos de la fecha o el rango"
              aria-label="Imprimir movimientos de la fecha o el rango"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-[#1D2B4E] bg-white border border-[#DCE2EC] rounded-lg hover:bg-[#EEF2F8] cursor-pointer transition-colors shrink-0 disabled:opacity-60"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{printingRange ? 'Preparando…' : 'Imprimir'}</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadMovimientos}
            className="underline font-semibold cursor-pointer shrink-0"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Contenedor del Kardex */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-[#E5E8EE] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1D2B4E]">
              Kardex de Movimientos de Bodega
            </h3>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] tabular-nums">
              {total} registros
            </span>
          </div>
          <span className="text-[11px] text-[#686B76]">
            Entradas por compras, ajustes de conteo y salidas manuales o de taller
          </span>
        </div>

        {/* Vista Escritorio: Tabla */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5E8EE] bg-[#F8FAFC] text-[11px] font-semibold text-[#686B76] uppercase tracking-wider">
                <th className="py-2.5 px-4">Fecha & Hora</th>
                <th className="py-2.5 px-4">Insumo</th>
                <th className="py-2.5 px-4 text-center">Tipo</th>
                <th className="py-2.5 px-4 text-right">Cantidad</th>
                <th className="py-2.5 px-4 text-center">Stock (Ant → Nvo)</th>
                <th className="py-2.5 px-4">Motivo / Destino</th>
                <th className="py-2.5 px-4">Referencia</th>
                <th className="py-2.5 px-4">Usuario</th>
                <th className="py-2.5 px-4 text-center">Imprimir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EE] text-xs text-[#1D2B4E]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-[#686B76]">
                    <RefreshCw className="w-5 h-5 mx-auto mb-2 animate-spin text-[#1D2B4E]" />
                    Cargando movimientos del kardex...
                  </td>
                </tr>
              ) : movimientos.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-[#686B76]">
                    <Package className="w-8 h-8 mx-auto mb-2 text-[#DCE2EC]" />
                    <p className="font-semibold text-sm text-[#1D2B4E]">
                      No hay movimientos registrados
                    </p>
                    <p className="text-xs text-[#686B76] mt-1">
                      Las salidas manuales, ajustes de conteo y entradas de compras se reflejarán aquí.
                    </p>
                  </td>
                </tr>
              ) : (
                movimientos.map((mov) => {
                  const isSalida = mov.tipo === 'SALIDA';
                  const isEntrada = mov.tipo === 'ENTRADA';
                  const cantidadNum = Number(mov.cantidad);
                  const unidad = mov.insumo?.unidadMedida || 'und';
                  const hasCostoTotal =
                    mov.costoTotal !== null &&
                    mov.costoTotal !== undefined &&
                    Number(mov.costoTotal) > 0;

                  return (
                    <tr key={mov.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-2.5 px-4 whitespace-nowrap text-[#686B76] tabular-nums">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                          <span>{formatDate(mov.createdAt)}</span>
                        </div>
                      </td>

                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-[#1D2B4E]">
                          {mov.insumo?.nombre || 'Insumo'}
                        </div>
                        {mov.insumo?.codigo && (
                          <span className="text-[11px] text-[#686B76] font-mono">
                            {mov.insumo.codigo}
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-4 text-center whitespace-nowrap">
                        {renderTipoBadge(mov.tipo)}
                      </td>

                      <td className="py-2.5 px-4 text-right whitespace-nowrap tabular-nums">
                        <span
                          className={`font-semibold ${
                            isSalida
                              ? 'text-amber-700'
                              : isEntrada
                              ? 'text-emerald-700'
                              : 'text-[#1D2B4E]'
                          }`}
                        >
                          {isSalida ? '-' : isEntrada ? '+' : ''}
                          {cantidadNum} {unidad}
                        </span>
                        {hasCostoTotal && (
                          <div className="text-[11px] text-[#686B76]">
                            {formatCurrency(Number(mov.costoTotal))}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-4 text-center whitespace-nowrap tabular-nums text-[11px] text-[#686B76]">
                        <span>{Number(mov.stockAnterior)}</span>
                        <span className="mx-1.5 text-[#DCE2EC]">→</span>
                        <span className="font-semibold text-[#1D2B4E]">
                          {Number(mov.stockNuevo)}
                        </span>
                      </td>

                      <td className="py-2.5 px-4 max-w-xs">
                        <div className="text-[#1D2B4E] truncate" title={mov.motivo}>
                          {mov.motivo}
                        </div>
                        {mov.destino && (
                          <div
                            className="flex items-center gap-1 text-[11px] text-[#686B76] truncate mt-0.5"
                            title={mov.destino}
                          >
                            <MapPin className="w-3 h-3 text-[#686B76] shrink-0" />
                            <span>{mov.destino}</span>
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {mov.referencia ? (
                          <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-[#F8FAFC] border border-[#DCE2EC] font-mono font-semibold text-[#1D2B4E]">
                            <FileText className="w-3 h-3 text-[#686B76]" />
                            {mov.referencia}
                          </span>
                        ) : (
                          <span className="text-[#DCE2EC]">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-4 whitespace-nowrap text-[#686B76] text-[11px]">
                        {mov.usuario ? (
                          <div className="flex items-center gap-1">
                            <User className="w-3 h-3 text-[#686B76] shrink-0" />
                            <span>
                              {mov.usuario.nombre} {mov.usuario.apellido?.charAt(0)}.
                            </span>
                          </div>
                        ) : (
                          <span className="text-[#DCE2EC]">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => printMovimiento(mov)}
                          title="Imprimir Transacción de Inventario Bodega"
                          aria-label={`Imprimir movimiento ${mov.referencia || mov.insumo?.nombre || ''}`}
                          className="p-1.5 text-[#1D2B4E] hover:bg-[#EEF2F8] border border-[#DCE2EC] rounded-lg transition-colors cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Vista Móvil: Tarjetas Apiladas */}
        <div className="md:hidden divide-y divide-[#E5E8EE]">
          {loading ? (
            <div className="p-10 text-center text-xs text-[#686B76]">
              <RefreshCw className="w-5 h-5 mx-auto mb-2 animate-spin text-[#1D2B4E]" />
              Cargando movimientos del kardex...
            </div>
          ) : movimientos.length === 0 ? (
            <div className="p-10 text-center text-[#686B76] space-y-1.5">
              <Package className="w-8 h-8 mx-auto text-[#DCE2EC]" />
              <p className="font-semibold text-sm text-[#1D2B4E]">
                No hay movimientos registrados
              </p>
              <p className="text-xs text-[#686B76]">
                Las salidas manuales, ajustes y entradas de compras se reflejarán aquí.
              </p>
            </div>
          ) : (
            movimientos.map((mov) => {
              const isSalida = mov.tipo === 'SALIDA';
              const isEntrada = mov.tipo === 'ENTRADA';
              const cantidadNum = Number(mov.cantidad);
              const unidad = mov.insumo?.unidadMedida || 'und';
              const hasCostoTotal =
                mov.costoTotal !== null &&
                mov.costoTotal !== undefined &&
                Number(mov.costoTotal) > 0;

              return (
                <article key={mov.id} className="p-4 space-y-2.5 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-xs font-semibold text-[#1D2B4E] truncate">
                        {mov.insumo?.nombre || 'Insumo'}
                      </h4>
                      {mov.insumo?.codigo && (
                        <span className="text-[11px] font-mono text-[#686B76]">
                          {mov.insumo.codigo}
                        </span>
                      )}
                    </div>
                    <div className="shrink-0">{renderTipoBadge(mov.tipo)}</div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE] text-xs">
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        Cantidad
                      </span>
                      <span
                        className={`font-semibold tabular-nums ${
                          isSalida
                            ? 'text-amber-700'
                            : isEntrada
                            ? 'text-emerald-700'
                            : 'text-[#1D2B4E]'
                        }`}
                      >
                        {isSalida ? '-' : isEntrada ? '+' : ''}
                        {cantidadNum} {unidad}
                      </span>
                      {hasCostoTotal && (
                        <span className="block text-[11px] text-[#686B76] tabular-nums">
                          {formatCurrency(Number(mov.costoTotal))}
                        </span>
                      )}
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        Stock (Ant → Nvo)
                      </span>
                      <span className="text-xs tabular-nums text-[#686B76]">
                        {Number(mov.stockAnterior)}{' '}
                        <span className="text-[#DCE2EC]">→</span>{' '}
                        <strong className="font-semibold text-[#1D2B4E]">
                          {Number(mov.stockNuevo)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs">
                    <p className="text-[#1D2B4E]">{mov.motivo}</p>
                    {mov.destino && (
                      <div className="flex items-center gap-1 text-[11px] text-[#686B76]">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>{mov.destino}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E5E8EE] text-[11px] text-[#686B76]">
                    <div className="flex items-center gap-1 tabular-nums">
                      <Calendar className="w-3 h-3 shrink-0" />
                      <span>{formatDate(mov.createdAt)}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => printMovimiento(mov)}
                        title="Imprimir Transacción de Inventario Bodega"
                        aria-label={`Imprimir movimiento ${mov.referencia || mov.insumo?.nombre || ''}`}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#1D2B4E] bg-white border border-[#DCE2EC] rounded-lg"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Imprimir</span>
                      </button>
                      {mov.referencia && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#DCE2EC] font-mono font-semibold text-[#1D2B4E]">
                          <FileText className="w-3 h-3 text-[#686B76]" />
                          {mov.referencia}
                        </span>
                      )}
                      {mov.usuario && (
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3 h-3 shrink-0" />
                          {mov.usuario.nombre} {mov.usuario.apellido?.charAt(0)}.
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
