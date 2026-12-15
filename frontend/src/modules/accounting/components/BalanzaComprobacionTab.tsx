import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  getBalanzaComprobacion,
  type BalanzaComprobacionRes,
} from '../services/accounting.api';
import { numberingApi } from '../../numbering/services/numbering.api';
import {
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Scale,
  Building2,
  Search,
  X,
} from 'lucide-react';

export const BalanzaComprobacionTab: React.FC = () => {
  const [data, setData] = useState<BalanzaComprobacionRes | null>(null);
  const [sucursales, setSucursales] = useState<Array<{ id: string; nombre: string }>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sucursalFiltro, setSucursalFiltro] = useState<string>('');
  const [soloConMovimientos, setSoloConMovimientos] = useState<boolean>(true);
  const [filtroNivel, setFiltroNivel] = useState<number | 0>(0);
  const [busqueda, setBusqueda] = useState<string>('');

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

  const loadBalanza = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getBalanzaComprobacion(sucursalFiltro || undefined);
      setData(res);
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'No se pudo calcular la balanza de comprobación desde el servidor.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [sucursalFiltro]);

  useEffect(() => {
    void loadBalanza();
  }, [loadBalanza]);

  const formatCurrency = (amount: number) => {
    const val = isNaN(Number(amount)) ? 0 : Number(amount);
    return `C$ ${val.toLocaleString('es-NI', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const cuentasFiltradas = useMemo(() => {
    if (!data?.cuentas) return [];
    const q = busqueda.trim().toLowerCase();
    return data.cuentas.filter((c) => {
      if (filtroNivel !== 0 && c.nivel !== filtroNivel) return false;
      if (soloConMovimientos) {
        const tieneMov =
          (c.saldoInicialDebe || 0) > 0 ||
          (c.saldoInicialHaber || 0) > 0 ||
          (c.movimientoDebe || 0) > 0 ||
          (c.movimientoHaber || 0) > 0;
        if (!tieneMov) return false;
      }
      if (q) {
        if (
          !c.codigo.toLowerCase().includes(q) &&
          !c.nombre.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [data, soloConMovimientos, filtroNivel, busqueda]);

  // Evitar doble conteo al sumar filas jerárquicas: cuando se muestran todos los niveles, totalizar solo hojas (aceptaMovimiento)
  const filasParaSumar = useMemo(() => {
    if (filtroNivel === 0) {
      return cuentasFiltradas.filter((c) => c.aceptaMovimiento);
    }
    return cuentasFiltradas;
  }, [cuentasFiltradas, filtroNivel]);

  const totalSaldoInicialDebe = useMemo(
    () => filasParaSumar.reduce((s, c) => s + (c.saldoInicialDebe || 0), 0),
    [filasParaSumar],
  );

  const totalSaldoInicialHaber = useMemo(
    () => filasParaSumar.reduce((s, c) => s + (c.saldoInicialHaber || 0), 0),
    [filasParaSumar],
  );

  const totalMovDebe = useMemo(
    () => filasParaSumar.reduce((s, c) => s + (c.movimientoDebe || 0), 0),
    [filasParaSumar],
  );

  const totalMovHaber = useMemo(
    () => filasParaSumar.reduce((s, c) => s + (c.movimientoHaber || 0), 0),
    [filasParaSumar],
  );

  const totalSaldoDeudor = useMemo(
    () => filasParaSumar.reduce((s, c) => s + (c.saldoFinalDeudor || 0), 0),
    [filasParaSumar],
  );

  const totalSaldoAcreedor = useMemo(
    () => filasParaSumar.reduce((s, c) => s + (c.saldoFinalAcreedor || 0), 0),
    [filasParaSumar],
  );

  const diferenciaCuadre = Math.abs(
    (data?.totalSaldoFinalDeudor ?? totalSaldoDeudor) -
      (data?.totalSaldoFinalAcreedor ?? totalSaldoAcreedor),
  );
  const estaCuadrada =
    data !== null ? Boolean(data.cuadrada) && diferenciaCuadre < 0.05 : true;

  return (
    <div className="space-y-4">
      {/* Encabezado y Control de Filtros */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl px-5 py-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2">
            <Scale className="w-4 h-4 text-[#1D2B4E]" />
            <span>Balanza de Comprobación Dinámica</span>
          </h3>
          <p className="text-xs text-[#686B76] mt-0.5">
            Verificación de saldos y movimientos acumulados. Fecha de corte:{' '}
            <span className="font-mono font-semibold text-[#1D2B4E]">
              {data?.fechaCorte
                ? new Date(data.fechaCorte).toLocaleDateString('es-NI', {
                    dateStyle: 'long',
                  })
                : 'Actual'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de Sucursal Real (UUIDs de BD) */}
          <div className="flex items-center gap-2 bg-[#F8FAFC] border border-[#DCE2EC] px-3 py-1.5 rounded-xl text-xs">
            <Building2 className="w-3.5 h-3.5 text-[#686B76]" />
            <select
              value={sucursalFiltro}
              onChange={(e) => setSucursalFiltro(e.target.value)}
              className="bg-transparent font-semibold text-[#1D2B4E] focus:outline-none text-xs"
            >
              <option value="">Todas las sucursales (Consolidado)</option>
              {sucursales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={loadBalanza}
            disabled={isLoading}
            title="Recalcular balanza de comprobación"
            className="btn-precision-outline py-2 px-3.5 text-xs shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
            />
            <span>Recalcular</span>
          </button>
        </div>
      </div>

      {/* KPIs Compactos de Equilibrio Contable */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Saldo Inicial (Debe)
          </span>
          <span className="text-lg font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {formatCurrency(
              data?.totalSaldoInicialDebe ?? totalSaldoInicialDebe,
            )}
          </span>
          <span className="text-[11px] text-[#686B76]">Apertura contable</span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Total Movimiento Debe
          </span>
          <span className="text-lg font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {formatCurrency(data?.totalDebe || 0)}
          </span>
          <span className="text-[11px] text-[#686B76]">Cargos del periodo</span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Total Movimiento Haber
          </span>
          <span className="text-lg font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {formatCurrency(data?.totalHaber || 0)}
          </span>
          <span className="text-[11px] text-[#686B76]">Abonos del periodo</span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Diferencia de Cuadre
          </span>
          <span
            className={`text-lg font-bold tracking-tight tabular-nums block mt-0.5 ${
              estaCuadrada ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatCurrency(diferenciaCuadre)}
          </span>
          <span className="text-[11px] text-[#686B76]">
            Deudor vs Acreedor final
          </span>
        </div>

        <div
          className={`px-4 py-3 rounded-xl border shadow-2xs flex items-center gap-3 col-span-2 lg:col-span-1 ${
            estaCuadrada
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-red-200 bg-red-50/70'
          }`}
        >
          {estaCuadrada ? (
            <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-7 h-7 text-red-600 shrink-0" />
          )}
          <div className="min-w-0">
            <span
              className={`text-[11px] font-semibold uppercase tracking-wider block ${
                estaCuadrada ? 'text-emerald-800' : 'text-red-800'
              }`}
            >
              Estatus de Balanza
            </span>
            <span
              className={`text-xs font-bold block ${
                estaCuadrada ? 'text-emerald-900' : 'text-red-900'
              }`}
            >
              {estaCuadrada
                ? 'Balanza 100% Cuadrada'
                : 'Desbalance Detectado'}
            </span>
          </div>
        </div>
      </div>

      {/* Filtros de Visualización */}
      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Filtrar por código o cuenta..."
              className="precision-input pl-8 pr-7 py-1.5 text-xs"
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

          <label className="flex items-center gap-2 text-xs font-semibold text-[#1D2B4E] cursor-pointer px-2.5 py-1.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
            <input
              type="checkbox"
              checked={soloConMovimientos}
              onChange={(e) => setSoloConMovimientos(e.target.checked)}
              className="rounded border-[#DCE2EC] accent-[#1D2B4E]"
            />
            <span>Mostrar únicamente cuentas con movimientos o saldo</span>
          </label>
        </div>

        <div className="flex items-center gap-1 bg-[#F8FAFC] p-1 rounded-xl border border-[#DCE2EC] text-xs">
          <span className="text-[#686B76] px-2 text-[11px] font-semibold uppercase tracking-wider">
            Nivel:
          </span>
          {[
            { label: 'Todos', val: 0 },
            { label: 'N3 (Mayor)', val: 3 },
            { label: 'N4 (Subcuenta)', val: 4 },
          ].map((n) => (
            <button
              key={n.val}
              type="button"
              onClick={() => setFiltroNivel(n.val)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                filtroNivel === n.val
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white'
              }`}
            >
              {n.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabla de Balanza */}
      {isLoading ? (
        <div className="bg-white border border-[#DCE2EC] rounded-xl p-12 text-center shadow-2xs">
          <div className="w-8 h-8 border-[3px] border-[#1D2B4E] border-t-[#FDC62B] rounded-full animate-spin mx-auto mb-2" />
          <p className="text-xs font-medium text-[#686B76]">
            Calculando saldos y comprobando ecuación contable...
          </p>
        </div>
      ) : error ? (
        <div className="px-4 py-3 bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadBalanza}
            className="btn-precision-outline py-1.5 px-3 text-xs cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reintentar</span>
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#DCE2EC] rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  <th className="py-2.5 px-4 w-28">Código</th>
                  <th className="py-2.5 px-4">Nombre de la Cuenta</th>
                  <th className="py-2.5 px-3 text-center w-16">Nivel</th>
                  <th className="py-2.5 px-3 text-center w-24">Naturaleza</th>
                  <th className="py-2.5 px-3 text-right w-32">Inicial Debe</th>
                  <th className="py-2.5 px-3 text-right w-32">Inicial Haber</th>
                  <th className="py-2.5 px-3 text-right w-32">Mov. Debe</th>
                  <th className="py-2.5 px-3 text-right w-32">Mov. Haber</th>
                  <th className="py-2.5 px-3 text-right w-32">Saldo Deudor</th>
                  <th className="py-2.5 px-4 text-right w-32">
                    Saldo Acreedor
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE]">
                {cuentasFiltradas.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="py-10 px-4 text-center text-xs font-medium text-[#686B76]"
                    >
                      No hay movimientos registrados para los criterios seleccionados.
                    </td>
                  </tr>
                ) : (
                  cuentasFiltradas.map((c) => {
                    const isN1 = c.nivel === 1;
                    const isN2 = c.nivel === 2;
                    const isN3 = c.nivel === 3;
                    const isN4 = c.nivel === 4;

                    return (
                      <tr
                        key={c.codigo}
                        className={`hover:bg-[#F8FAFC] transition-colors ${
                          isN1
                            ? 'bg-[#EEF2F8]/70 font-bold text-[#1D2B4E]'
                            : isN2
                              ? 'bg-[#F8FAFC]/80 font-semibold text-[#1D2B4E]'
                              : isN3
                                ? 'font-medium text-[#1D2B4E]'
                                : 'text-[#1D2B4E]'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-mono text-[11px] font-semibold whitespace-nowrap">
                          {c.codigo}
                        </td>
                        <td className="py-2.5 px-4">
                          <div
                            className="flex items-center gap-1.5"
                            style={{ paddingLeft: `${(c.nivel - 1) * 12}px` }}
                          >
                            {isN4 && (
                              <span className="text-[#686B76] text-[11px]">
                                ↳
                              </span>
                            )}
                            <span className={isN1 ? 'font-bold' : isN2 || isN3 ? 'font-semibold' : ''}>
                              {c.nombre}
                            </span>
                            {c.esControl && (
                              <span className="ml-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-semibold border border-amber-200">
                                Control
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                            N{c.nivel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              c.naturaleza === 'Deudora'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                            }`}
                          >
                            {c.naturaleza}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[#4A5568] tabular-nums whitespace-nowrap">
                          {c.saldoInicialDebe > 0
                            ? formatCurrency(c.saldoInicialDebe)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[#4A5568] tabular-nums whitespace-nowrap">
                          {c.saldoInicialHaber > 0
                            ? formatCurrency(c.saldoInicialHaber)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1B1D22] tabular-nums whitespace-nowrap">
                          {c.movimientoDebe > 0
                            ? formatCurrency(c.movimientoDebe)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1B1D22] tabular-nums whitespace-nowrap">
                          {c.movimientoHaber > 0
                            ? formatCurrency(c.movimientoHaber)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                          {c.saldoFinalDeudor > 0
                            ? formatCurrency(c.saldoFinalDeudor)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                          {c.saldoFinalAcreedor > 0
                            ? formatCurrency(c.saldoFinalAcreedor)
                            : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {cuentasFiltradas.length > 0 && (
                <tfoot>
                  <tr className="bg-[#1D2B4E] text-white font-semibold">
                    <td
                      colSpan={4}
                      className="py-3 px-4 text-right uppercase tracking-wider text-[11px]"
                    >
                      Sumas Iguales de Comprobación:
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-200 tabular-nums whitespace-nowrap">
                      {formatCurrency(totalSaldoInicialDebe)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-200 tabular-nums whitespace-nowrap">
                      {formatCurrency(totalSaldoInicialHaber)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-emerald-300 tabular-nums whitespace-nowrap">
                      {formatCurrency(totalMovDebe)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-[#FDC62B] tabular-nums whitespace-nowrap">
                      {formatCurrency(totalMovHaber)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs font-bold text-emerald-300 tabular-nums whitespace-nowrap">
                      {formatCurrency(totalSaldoDeudor)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[#FDC62B] tabular-nums whitespace-nowrap">
                      {formatCurrency(totalSaldoAcreedor)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
