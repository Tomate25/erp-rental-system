import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  getLibroDiario,
  type PolizaDiario,
} from '../services/accounting.api';
import {
  BookOpen,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Search,
  Landmark,
  X,
  ChevronsUpDown,
} from 'lucide-react';

export const LibroDiarioTab: React.FC = () => {
  const [polizas, setPolizas] = useState<PolizaDiario[]>([]);
  const [totalPolizas, setTotalPolizas] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filtroTipo, setFiltroTipo] = useState<string>('TODAS');
  const [busqueda, setBusqueda] = useState<string>('');
  const [limite, setLimite] = useState<number>(50);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const loadDiario = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getLibroDiario(limite);
      if (res) {
        const list = res.polizas || [];
        setPolizas(list);
        setTotalPolizas(res.totalPolizas || 0);
        setExpandedIds((prev) => {
          if (prev.size > 0) return prev;
          return list.length > 0 ? new Set([list[0].id]) : new Set();
        });
      }
    } catch (err: any) {
      console.error(err);
      setError('Error al consultar el libro diario de pólizas.');
    } finally {
      setIsLoading(false);
    }
  }, [limite]);

  useEffect(() => {
    void loadDiario();
  }, [loadDiario]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const formatCurrency = (amount: number) => {
    const val = isNaN(Number(amount)) ? 0 : Number(amount);
    return `C$ ${val.toLocaleString('es-NI', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const formatDate = (dateStr?: string | Date) => {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('es-NI', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const polizasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return polizas.filter((p) => {
      if (filtroTipo !== 'TODAS' && p.tipoPoliza !== filtroTipo) return false;
      if (!q) return true;
      return (
        p.numeroPoliza.toLowerCase().includes(q) ||
        p.referenciaDoc.toLowerCase().includes(q) ||
        p.concepto.toLowerCase().includes(q) ||
        p.lineas.some(
          (l) =>
            l.cuentaCodigo.toLowerCase().includes(q) ||
            l.cuentaNombre.toLowerCase().includes(q) ||
            (l.concepto && l.concepto.toLowerCase().includes(q)),
        )
      );
    });
  }, [polizas, filtroTipo, busqueda]);

  const stats = useMemo(() => {
    const totalDebe = polizasFiltradas.reduce((s, p) => s + p.totalDebe, 0);
    const totalHaber = polizasFiltradas.reduce((s, p) => s + p.totalHaber, 0);
    const cuadradas = polizasFiltradas.filter((p) => p.cuadrado).length;
    const todasCuadradas =
      polizasFiltradas.length === 0 || cuadradas === polizasFiltradas.length;
    return { totalDebe, totalHaber, cuadradas, todasCuadradas };
  }, [polizasFiltradas]);

  const allExpanded =
    polizasFiltradas.length > 0 &&
    polizasFiltradas.every((p) => expandedIds.has(p.id));

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(polizasFiltradas.map((p) => p.id)));
    }
  };

  const tipoBadgeClass = (tipo: PolizaDiario['tipoPoliza']) => {
    switch (tipo) {
      case 'VENTAS':
        return 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]';
      case 'INGRESOS':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'EGRESOS':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      default:
        return 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC]';
    }
  };

  return (
    <div className="space-y-4">
      {/* Banner Superior */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl px-5 py-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#1D2B4E]" />
            <span>Libro Diario General (Pólizas Automáticas)</span>
          </h3>
          <p className="text-xs text-[#686B76] mt-0.5">
            Registro cronológico inalterable generado automáticamente por facturas, recibos de caja, asientos y mantenimiento.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={limite}
            onChange={(e) => setLimite(Number(e.target.value))}
            className="precision-input w-auto py-2 px-3 text-xs font-semibold"
          >
            <option value={25}>Últimas 25 pólizas</option>
            <option value={50}>Últimas 50 pólizas</option>
            <option value={100}>Últimas 100 pólizas</option>
            <option value={200}>Últimas 200 pólizas</option>
          </select>

          <button
            type="button"
            onClick={loadDiario}
            disabled={isLoading}
            title="Recargar libro diario"
            className="btn-precision-outline py-2 px-3.5 text-xs shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
            />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* KPIs Compactos */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Total Pólizas Registradas
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {totalPolizas}
          </span>
          <span className="text-[11px] text-[#686B76]">
            Mostrando {polizasFiltradas.length} en vista actual
          </span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Volumen Contable Procesado
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {formatCurrency(stats.totalDebe)}
          </span>
          <span className="text-[11px] text-[#686B76]">
            Suma de cargos en pólizas visibles
          </span>
        </div>

        <div
          className={`px-4 py-3 rounded-xl border shadow-2xs flex items-center gap-3 ${
            stats.todasCuadradas
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-amber-200 bg-amber-50/70'
          }`}
        >
          {stats.todasCuadradas ? (
            <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-7 h-7 text-amber-600 shrink-0" />
          )}
          <div>
            <span
              className={`text-[11px] font-semibold uppercase tracking-wider block ${
                stats.todasCuadradas ? 'text-emerald-800' : 'text-amber-800'
              }`}
            >
              Pólizas Cuadradas
            </span>
            <span
              className={`text-xs font-bold tabular-nums ${
                stats.todasCuadradas ? 'text-emerald-900' : 'text-amber-900'
              }`}
            >
              {stats.cuadradas} de {polizasFiltradas.length} (
              {stats.todasCuadradas
                ? '100% Partida Doble'
                : 'Revisar descuadre'}
              )
            </span>
          </div>
        </div>
      </div>

      {/* Barra de Filtros */}
      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-[#F8FAFC] p-1 rounded-xl border border-[#DCE2EC] text-xs">
          <span className="text-[#686B76] px-2 text-[11px] font-semibold uppercase tracking-wider">
            Tipo de Póliza:
          </span>
          {[
            { label: 'Todas', val: 'TODAS' },
            { label: 'Ventas (Facturas)', val: 'VENTAS' },
            { label: 'Ingresos (Cobros)', val: 'INGRESOS' },
            { label: 'Egresos (Gastos)', val: 'EGRESOS' },
            { label: 'Diario General', val: 'DIARIO' },
          ].map((t) => (
            <button
              key={t.val}
              type="button"
              onClick={() => setFiltroTipo(t.val)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                filtroTipo === t.val
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76] pointer-events-none" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar cuenta, banco, factura..."
              className="precision-input pl-8 pr-7 py-1.5 text-xs w-52 bg-white"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {polizasFiltradas.length > 0 && (
            <button
              type="button"
              onClick={toggleExpandAll}
              className="btn-precision-outline py-1.5 px-3 text-xs cursor-pointer"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
              <span>{allExpanded ? 'Colapsar todas' : 'Expandir todas'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Listado de Pólizas */}
      {isLoading ? (
        <div className="bg-white border border-[#DCE2EC] rounded-xl p-12 text-center shadow-2xs">
          <div className="w-8 h-8 border-[3px] border-[#1D2B4E] border-t-[#FDC62B] rounded-full animate-spin mx-auto mb-2" />
          <p className="text-xs font-medium text-[#686B76]">
            Cargando pólizas del libro diario...
          </p>
        </div>
      ) : error ? (
        <div className="px-4 py-3 bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadDiario}
            className="btn-precision-outline py-1 px-2.5 text-xs cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      ) : polizasFiltradas.length === 0 ? (
        <div className="bg-white border border-[#DCE2EC] rounded-xl p-10 text-center text-xs font-medium text-[#686B76] shadow-2xs">
          No se encontraron pólizas registradas para este filtro.
        </div>
      ) : (
        <div className="space-y-3">
          {polizasFiltradas.map((p) => {
            const isExpanded = expandedIds.has(p.id);

            return (
              <div
                key={p.id}
                className="bg-white border border-[#DCE2EC] rounded-xl overflow-hidden shadow-2xs transition-all hover:border-[#1D2B4E]/40"
              >
                {/* Header de la Póliza (Botón accesible) */}
                <button
                  type="button"
                  onClick={() => toggleExpand(p.id)}
                  className="w-full text-left px-4 py-3 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F8FAFC] hover:bg-[#EEF2F8]/50 transition-colors"
                >
                  <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                    <span className="p-1 rounded-lg text-[#686B76] shrink-0 mt-0.5 sm:mt-0">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 text-[#1D2B4E]" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-xs text-[#1D2B4E]">
                          {p.numeroPoliza}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${tipoBadgeClass(
                            p.tipoPoliza,
                          )}`}
                        >
                          {p.tipoPoliza}
                        </span>
                        <span className="text-[11px] text-[#686B76] font-mono">
                          Ref: {p.referenciaDoc}
                        </span>
                      </div>
                      <p className="text-xs text-[#4A5568] mt-0.5 truncate">
                        {p.concepto}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-xs shrink-0 pl-7 sm:pl-0">
                    <div className="text-right">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        Fecha
                      </span>
                      <span className="font-semibold text-[#1D2B4E] whitespace-nowrap">
                        {formatDate(p.fecha)}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        Importe
                      </span>
                      <span className="font-mono font-bold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                        {formatCurrency(p.totalDebe)}
                      </span>
                    </div>

                    {p.cuadrado ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                        Cuadrada
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200 text-[11px] font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                        Descuadre
                      </span>
                    )}
                  </div>
                </button>

                {/* Líneas de Partida Doble (Expandible) */}
                {isExpanded && (
                  <div className="border-t border-[#E5E8EE] bg-white overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                          <th className="py-2.5 px-4 w-28">Cuenta</th>
                          <th className="py-2.5 px-4">Descripción de Cuenta</th>
                          <th className="py-2.5 px-4">
                            Concepto / Referencia Analítica
                          </th>
                          <th className="py-2.5 px-4 text-right w-32">Debe</th>
                          <th className="py-2.5 px-4 text-right w-32">Haber</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E8EE]">
                        {p.lineas.map((l, lIdx) => {
                          const esTesoreria =
                            l.cuentaCodigo.startsWith('1101') ||
                            l.cuentaCodigo.startsWith('1102');
                          return (
                            <tr
                              key={lIdx}
                              className={
                                esTesoreria
                                  ? 'bg-emerald-50/40 hover:bg-emerald-50/70 transition-colors'
                                  : 'hover:bg-[#F8FAFC] transition-colors'
                              }
                            >
                              <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                {l.cuentaCodigo}
                              </td>
                              <td className="py-2.5 px-4 font-semibold text-[#1D2B4E]">
                                <div className="flex items-center gap-1.5">
                                  <span>{l.cuentaNombre}</span>
                                  {esTesoreria && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      <Landmark className="w-2.5 h-2.5" /> Banco
                                      / Caja
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-4 text-[#686B76]">
                                {l.concepto || '—'}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                                {l.debe > 0 ? formatCurrency(l.debe) : '—'}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                                {l.haber > 0 ? formatCurrency(l.haber) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-[#F8FAFC] font-mono font-bold border-t border-[#DCE2EC] text-xs">
                          <td
                            colSpan={3}
                            className="py-2.5 px-4 text-right font-sans uppercase text-[11px] tracking-wider text-[#686B76]"
                          >
                            Sumas Iguales:
                          </td>
                          <td className="py-2.5 px-4 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                            {formatCurrency(p.totalDebe)}
                          </td>
                          <td className="py-2.5 px-4 text-right text-[#1D2B4E] tabular-nums whitespace-nowrap">
                            {formatCurrency(p.totalHaber)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
