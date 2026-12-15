import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Landmark,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  AlertCircle,
  Search,
  Building2,
  X,
} from 'lucide-react';
import {
  getCuentasBancarias,
  type CuentaBancariaResumen,
  type CuentasBancariasRes,
} from '../services/accounting.api';
import { numberingApi } from '../../numbering/services/numbering.api';
import { formatCurrency } from '../../../shared/utils/formatters';

export const BancosCuentasTab: React.FC = () => {
  const [data, setData] = useState<CuentasBancariasRes | null>(null);
  const [sucursales, setSucursales] = useState<Array<{ id: string; nombre: string }>>([]);
  const [sucursalFiltro, setSucursalFiltro] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCuenta, setSelectedCuenta] = useState<string>('TODAS');
  const [tipoFilter, setTipoFilter] = useState<'TODOS' | 'INGRESO' | 'EGRESO'>(
    'TODOS',
  );
  const [search, setSearch] = useState('');

  useEffect(() => {
    numberingApi
      .getSucursales()
      .then((list) => {
        if (Array.isArray(list)) setSucursales(list);
      })
      .catch(() => {
        setSucursales([]);
      });
  }, []);

  const loadBancos = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getCuentasBancarias(sucursalFiltro || undefined);
      setData(res);
    } catch {
      setError('No se pudo cargar el módulo de cuentas bancarias y caja.');
    } finally {
      setIsLoading(false);
    }
  }, [sucursalFiltro]);

  useEffect(() => {
    void loadBancos();
  }, [loadBancos]);

  const cuentas = useMemo<CuentaBancariaResumen[]>(
    () => data?.cuentas || [],
    [data],
  );
  const resumen = data?.resumen || {
    totalCaja: 0,
    totalBancos: 0,
    saldoTotalDisponible: 0,
    totalIngresos: 0,
    totalEgresos: 0,
    cantidadCuentas: 0,
  };

  const movimientosFiltrados = useMemo(() => {
    const list = data?.movimientos || [];
    const q = search.trim().toLowerCase();
    return list.filter((m) => {
      if (selectedCuenta !== 'TODAS' && m.cuentaCodigo !== selectedCuenta)
        return false;
      if (tipoFilter !== 'TODOS' && m.tipo !== tipoFilter) return false;
      if (q) {
        return (
          m.cuentaNombre.toLowerCase().includes(q) ||
          m.cuentaCodigo.toLowerCase().includes(q) ||
          m.documento.toLowerCase().includes(q) ||
          m.concepto.toLowerCase().includes(q) ||
          m.origen.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, selectedCuenta, tipoFilter, search]);

  const hasFilters =
    selectedCuenta !== 'TODAS' ||
    tipoFilter !== 'TODOS' ||
    search.trim() !== '';

  const formatDate = (val?: string) => {
    if (!val) return '—';
    const d = new Date(val);
    return Number.isNaN(d.getTime())
      ? '—'
      : d.toLocaleDateString('es-NI', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });
  };

  return (
    <div className="space-y-4">
      {/* Encabezado */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl px-5 py-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#1D2B4E]" />
            <span>Apartado Bancario y Caja (Disponibilidad por Cuenta)</span>
          </h3>
          <p className="text-xs text-[#686B76] mt-0.5">
            Saldos reales combinando Datos Iniciales, cobros de Facturación, Recibos CxC, pagos de Compras y Asientos Contables.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sucursales.length > 0 && (
            <div className="flex items-center gap-2 bg-[#F8FAFC] border border-[#DCE2EC] px-3 py-1.5 rounded-xl text-xs">
              <Building2 className="w-3.5 h-3.5 text-[#686B76]" />
              <select
                value={sucursalFiltro}
                onChange={(e) => setSucursalFiltro(e.target.value)}
                className="bg-transparent font-semibold text-[#1D2B4E] focus:outline-none text-xs"
              >
                <option value="">Todas las sucursales</option>
                {sucursales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={loadBancos}
            disabled={isLoading}
            title="Recalcular saldos bancarios y de caja"
            className="btn-precision-outline py-2 px-3.5 text-xs shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
            />
            <span>Actualizar Saldos</span>
          </button>
        </div>
      </div>

      {/* KPIs Compactos de Tesorería */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#1D2B4E] text-white px-4 py-3 rounded-xl border border-[#1D2B4E] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 block">
            Disponibilidad Total (Caja + Bancos)
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#FDC62B] tabular-nums block mt-0.5">
            {formatCurrency(resumen.saldoTotalDisponible)}
          </span>
          <span className="text-[11px] text-slate-300">
            {resumen.cantidadCuentas} cuentas oficiales BM
          </span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E] flex items-center gap-1">
            <Building2 className="w-3.5 h-3.5 text-[#686B76]" />
            <span>Total en Bancos (1102)</span>
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {formatCurrency(resumen.totalBancos)}
          </span>
          <span className="text-[11px] text-[#686B76]">
            LA FISE · BANPRO · Certificados
          </span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 flex items-center gap-1">
            <Wallet className="w-3.5 h-3.5" />
            <span>Total en Cajas (1101)</span>
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {formatCurrency(resumen.totalCaja)}
          </span>
          <span className="text-[11px] text-[#686B76]">
            Caja General y Caja Chica
          </span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Flujo de Movimientos
          </span>
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-bold tabular-nums mt-1">
            <span className="text-emerald-700">
              +{formatCurrency(resumen.totalIngresos)}
            </span>
            <span className="text-red-700">
              -{formatCurrency(resumen.totalEgresos)}
            </span>
          </div>
          <span className="text-[11px] text-[#686B76] block mt-0.5">
            Ingresos vs Egresos registrados
          </span>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadBancos}
            className="btn-precision-outline py-1 px-2.5 text-xs cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Tarjetas por Cuenta Bancaria / Caja */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {cuentas.map((cta) => {
          const isSelected = selectedCuenta === cta.codigo;
          const esNegativo = cta.saldoActual < 0;
          return (
            <button
              key={cta.codigo}
              type="button"
              onClick={() =>
                setSelectedCuenta(isSelected ? 'TODAS' : cta.codigo)
              }
              className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                isSelected
                  ? 'bg-[#EEF2F8] border-[#1D2B4E] ring-2 ring-[#FDC62B]/40 shadow-xs'
                  : 'bg-white border-[#DCE2EC] hover:border-[#1D2B4E]/50 shadow-2xs'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                      {cta.codigo}
                    </span>
                    <span
                      className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${
                        cta.grupo === 'BANCO'
                          ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {cta.grupo}
                    </span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#F8FAFC] text-[#686B76] border border-[#E5E8EE]">
                      {cta.moneda}
                    </span>
                  </div>
                  <h4 className="text-xs font-semibold text-[#1D2B4E] mt-1.5">
                    {cta.nombre}
                  </h4>
                </div>
                <span className="text-[11px] font-mono text-[#686B76] tabular-nums">
                  {cta.movimientosCount} mov.
                </span>
              </div>

              <div className="mt-3 pt-3 border-t border-[#E5E8EE] flex items-end justify-between gap-2">
                <div className="text-[11px] font-mono text-[#686B76] space-y-0.5 tabular-nums">
                  <div>Inicial: {formatCurrency(cta.saldoInicial)}</div>
                  <div className="flex flex-wrap gap-2">
                    <span className="text-emerald-700 font-semibold">
                      +{formatCurrency(cta.ingresos)}
                    </span>
                    <span className="text-red-700 font-semibold">
                      -{formatCurrency(cta.egresos)}
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] uppercase font-semibold tracking-wider text-[#686B76] block">
                    Saldo Actual
                  </span>
                  <span
                    className={`text-sm font-bold font-mono tabular-nums ${
                      esNegativo ? 'text-red-700' : 'text-[#1D2B4E]'
                    }`}
                  >
                    {formatCurrency(cta.saldoActual)}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Auxiliar de Movimientos Bancarios */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-[#1D2B4E]">
              Libro Auxiliar de Movimientos Bancarios y Caja
            </h4>
            <p className="text-[11px] text-[#686B76]">
              {selectedCuenta === 'TODAS'
                ? 'Mostrando movimientos de todas las cuentas (haz clic en una tarjeta arriba para filtrar).'
                : `Filtrado por cuenta ${selectedCuenta}`}{' '}
              ·{' '}
              <strong className="text-[#1D2B4E] tabular-nums">
                {movimientosFiltrados.length}
              </strong>{' '}
              registros
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76] pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar ref, concepto..."
                className="precision-input pl-8 pr-7 py-1.5 text-xs w-48 bg-white"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <select
              value={selectedCuenta}
              onChange={(e) => setSelectedCuenta(e.target.value)}
              className="precision-input w-auto py-1.5 px-3 text-xs font-semibold bg-white"
            >
              <option value="TODAS">Todas las cuentas</option>
              {cuentas.map((c) => (
                <option key={c.codigo} value={c.codigo}>
                  {c.codigo} - {c.nombre}
                </option>
              ))}
            </select>

            <select
              value={tipoFilter}
              onChange={(e) => setTipoFilter(e.target.value as any)}
              className="precision-input w-auto py-1.5 px-3 text-xs font-semibold bg-white"
            >
              <option value="TODOS">Ingresos y Egresos</option>
              <option value="INGRESO">Solo Ingresos (+)</option>
              <option value="EGRESO">Solo Egresos (-)</option>
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCuenta('TODAS');
                  setTipoFilter('TODOS');
                  setSearch('');
                }}
                className="btn-precision-outline py-1.5 px-2.5 text-xs cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Limpiar</span>
              </button>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="p-10 text-center">
            <div className="w-7 h-7 border-[3px] border-[#1D2B4E] border-t-[#FDC62B] rounded-full animate-spin mx-auto mb-2" />
            <p className="text-xs font-medium text-[#686B76]">
              Cargando movimientos bancarios...
            </p>
          </div>
        ) : movimientosFiltrados.length === 0 ? (
          <div className="p-10 text-center text-xs font-medium text-[#686B76]">
            No hay movimientos operativos adicionales en el filtro seleccionado (solo saldos iniciales).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  <th className="py-2.5 px-4">Fecha</th>
                  <th className="py-2.5 px-4">Cuenta Destino / Origen</th>
                  <th className="py-2.5 px-4">Documento</th>
                  <th className="py-2.5 px-4">Módulo</th>
                  <th className="py-2.5 px-4">Concepto</th>
                  <th className="py-2.5 px-4 text-right">Importe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE]">
                {movimientosFiltrados.map((m) => (
                  <tr
                    key={m.id}
                    className="hover:bg-[#F8FAFC] transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#686B76] whitespace-nowrap">
                      {formatDate(m.fecha)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] mr-1.5">
                        {m.cuentaCodigo}
                      </span>
                      <span className="font-semibold text-[#1D2B4E]">
                        {m.cuentaNombre}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-[#1D2B4E]">
                      {m.documento}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                        {m.origen}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-[#4A5568]">{m.concepto}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                      {m.tipo === 'INGRESO' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <ArrowDownLeft className="w-3.5 h-3.5" /> +
                          {formatCurrency(m.monto)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700">
                          <ArrowUpRight className="w-3.5 h-3.5" /> -
                          {formatCurrency(m.monto)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
