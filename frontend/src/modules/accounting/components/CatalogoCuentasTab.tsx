import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  getCatalogoCuentas,
  type CuentaCatalogo,
} from '../services/accounting.api';
import {
  Search,
  Check,
  AlertCircle,
  RefreshCw,
  X,
  BookOpen,
} from 'lucide-react';

import defaultCatalogo from '../data/catalogo-cuentas-bm.json';

export function traducirTipoQB(tipo?: string): string {
  if (!tipo) return '—';
  const clean = tipo.trim();
  switch (clean) {
    case 'Bank':
      return 'Banco / Caja';
    case 'Other Current Asset':
      return 'Otro Activo Corriente';
    case 'Accounts Receivable':
    case 'Accounts Receivable (ver nota)':
      return 'Cuentas por Cobrar';
    case 'Fixed Asset':
      return 'Activo Fijo';
    case 'Other Asset':
      return 'Otro Activo';
    case 'Accounts Payable':
      return 'Cuentas por Pagar';
    case 'Other Current Liability':
      return 'Otro Pasivo Corriente';
    case 'Long Term Liability':
      return 'Pasivo No Corriente (Largo Plazo)';
    case 'Equity':
      return 'Patrimonio / Capital';
    case 'Income':
      return 'Ingresos Operativos';
    case 'Other Income':
      return 'Otros Ingresos';
    case 'Cost of Goods Sold':
      return 'Costo de Ventas';
    case 'Expense':
      return 'Gastos Operativos';
    case 'Other Expense':
      return 'Otros Gastos';
    default:
      return clean;
  }
}

export const CatalogoCuentasTab: React.FC = () => {
  const [cuentas, setCuentas] = useState<CuentaCatalogo[]>(
    defaultCatalogo as unknown as CuentaCatalogo[],
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [origenDatos, setOrigenDatos] = useState<'SERVIDOR' | 'LOCAL'>('LOCAL');

  const [filtroNivel, setFiltroNivel] = useState<number | 0>(0);
  const [filtroNaturaleza, setFiltroNaturaleza] = useState<
    'TODAS' | 'Deudora' | 'Acreedora'
  >('TODAS');
  const [searchTerm, setSearchTerm] = useState('');

  const loadCatalogo = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getCatalogoCuentas();
      if (res && res.cuentas && res.cuentas.length > 0) {
        setCuentas(res.cuentas);
        setOrigenDatos('SERVIDOR');
      } else {
        setCuentas((prev) =>
          prev.length > 0
            ? prev
            : (defaultCatalogo as unknown as CuentaCatalogo[]),
        );
        setOrigenDatos('LOCAL');
      }
    } catch (err: any) {
      console.warn(
        'Fallo consulta /accounting/catalogo, usando catálogo local sincronizado:',
        err,
      );
      setOrigenDatos('LOCAL');
      setCuentas((prev) =>
        prev.length > 0
          ? prev
          : (defaultCatalogo as unknown as CuentaCatalogo[]),
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalogo();
  }, [loadCatalogo]);

  const cuentasFiltradas = useMemo(() => {
    return cuentas.filter((c) => {
      if (filtroNivel !== 0 && c.nivel !== filtroNivel) return false;
      if (filtroNaturaleza !== 'TODAS' && c.naturaleza !== filtroNaturaleza)
        return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const matchesCodigo = c.codigo.toLowerCase().includes(q);
        const matchesNombre = c.nombre.toLowerCase().includes(q);
        const matchesTipo = c.tipo.toLowerCase().includes(q);
        const qbTraducido = traducirTipoQB(c.qbTipo).toLowerCase();
        const matchesMeta =
          c.mayorCodigo?.toLowerCase().includes(q) ||
          c.mayorNombre?.toLowerCase().includes(q) ||
          c.renglon?.toLowerCase().includes(q);
        const matchesQb =
          c.qbNombre?.toLowerCase().includes(q) ||
          c.qbTipo?.toLowerCase().includes(q) ||
          qbTraducido.includes(q);
        if (
          !matchesCodigo &&
          !matchesNombre &&
          !matchesTipo &&
          !matchesMeta &&
          !matchesQb
        )
          return false;
      }
      return true;
    });
  }, [cuentas, filtroNivel, filtroNaturaleza, searchTerm]);

  const stats = useMemo(() => {
    const total = cuentas.length;
    const nivel1 = cuentas.filter((c) => c.nivel === 1).length;
    const nivel2 = cuentas.filter((c) => c.nivel === 2).length;
    const nivel3 = cuentas.filter((c) => c.nivel === 3).length;
    const nivel4 = cuentas.filter((c) => c.nivel === 4).length;
    const control = cuentas.filter((c) => c.esControl).length;
    return { total, nivel1, nivel2, nivel3, nivel4, control };
  }, [cuentas]);

  const hasActiveFilters =
    filtroNivel !== 0 || filtroNaturaleza !== 'TODAS' || searchTerm.trim() !== '';

  return (
    <div className="space-y-4">
      {/* KPIs Compactos del Catálogo */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Total Cuentas (Árbol)
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {stats.total}
          </span>
          <span className="text-[11px] text-[#686B76] block">
            {stats.nivel4} operativas + {stats.control} control
          </span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Nivel 1 (Tipo)
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {stats.nivel1}
          </span>
          <span className="text-[11px] text-[#686B76]">Grupos principales</span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Nivel 2 (Rubro)
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {stats.nivel2}
          </span>
          <span className="text-[11px] text-[#686B76]">Clasificación contable</span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Nivel 3 (Mayor)
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#4A5568] tabular-nums block mt-0.5">
            {stats.nivel3}
          </span>
          <span className="text-[11px] text-[#686B76]">Cuentas de mayor</span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 block">
            Nivel 4 (Detalle Mov.)
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-emerald-700 tabular-nums block mt-0.5">
            {stats.nivel4}
          </span>
          <span className="text-[11px] text-[#686B76] block">
            Aceptan asientos y saldos
          </span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 block">
            Cuentas Control
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-amber-700 tabular-nums block mt-0.5">
            {stats.control}
          </span>
          <span className="text-[11px] text-[#686B76] block">
            Agrupadoras (N1+N2+N3)
          </span>
        </div>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por código (ej. 110101), nombre, mayor o renglón..."
            className="precision-input pl-9 pr-8 py-2 text-xs"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              title="Limpiar búsqueda"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Filtro de Nivel */}
          <div className="flex items-center gap-1 bg-[#F8FAFC] p-1 rounded-xl border border-[#DCE2EC] text-xs">
            <span className="text-[#686B76] px-2 text-[11px] font-semibold uppercase tracking-wider">
              Nivel:
            </span>
            {[
              { label: 'Todos', val: 0 },
              { label: 'N1', val: 1 },
              { label: 'N2', val: 2 },
              { label: 'N3', val: 3 },
              { label: 'N4', val: 4 },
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

          {/* Filtro Naturaleza */}
          <div className="flex items-center gap-1 bg-[#F8FAFC] p-1 rounded-xl border border-[#DCE2EC] text-xs">
            <span className="text-[#686B76] px-2 text-[11px] font-semibold uppercase tracking-wider">
              Naturaleza:
            </span>
            {(['TODAS', 'Deudora', 'Acreedora'] as const).map((nat) => (
              <button
                key={nat}
                type="button"
                onClick={() => setFiltroNaturaleza(nat)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  filtroNaturaleza === nat
                    ? 'bg-[#1D2B4E] text-white shadow-2xs'
                    : 'text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white'
                }`}
              >
                {nat}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadCatalogo}
            disabled={isLoading}
            title="Sincronizar catálogo oficial desde el servidor"
            className="btn-precision-outline py-2 px-3 text-xs cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
            />
            <span>Sincronizar</span>
          </button>
        </div>
      </div>

      {/* Tabla del Catálogo */}
      {isLoading ? (
        <div className="bg-white border border-[#DCE2EC] rounded-xl p-12 text-center shadow-2xs">
          <div className="w-8 h-8 border-[3px] border-[#1D2B4E] border-t-[#FDC62B] rounded-full animate-spin mx-auto mb-2" />
          <p className="text-xs font-medium text-[#686B76]">
            Cargando catálogo oficial de cuentas...
          </p>
        </div>
      ) : error ? (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-xl flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : (
        <div className="bg-white border border-[#DCE2EC] rounded-xl overflow-hidden shadow-2xs">
          <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#686B76]">
              <BookOpen className="w-3.5 h-3.5 text-[#1D2B4E]" />
              <span className="font-medium">
                Mostrando{' '}
                <strong className="text-[#1D2B4E] tabular-nums">
                  {cuentasFiltradas.length}
                </strong>{' '}
                de{' '}
                <strong className="text-[#1D2B4E] tabular-nums">
                  {cuentas.length}
                </strong>{' '}
                cuentas
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    origenDatos === 'SERVIDOR'
                      ? 'bg-emerald-600'
                      : 'bg-amber-600'
                  }`}
                />
                {origenDatos === 'SERVIDOR' ? 'Catálogo en BD' : 'Catálogo Base BM'}
              </span>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setFiltroNivel(0);
                  setFiltroNaturaleza('TODAS');
                  setSearchTerm('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#DCE2EC] text-xs font-semibold text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  <th className="py-2.5 px-4 w-32">Código</th>
                  <th className="py-2.5 px-4">Nombre de la Cuenta</th>
                  <th className="py-2.5 px-4 text-center w-20">Nivel</th>
                  <th className="py-2.5 px-4 w-32">Tipo</th>
                  <th className="py-2.5 px-4 text-center w-28">Naturaleza</th>
                  <th className="py-2.5 px-4 text-center w-28">Acepta Mov.</th>
                  <th className="py-2.5 px-4 w-52">Tipo QuickBooks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE]">
                {cuentasFiltradas.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-10 px-4 text-center text-xs font-medium text-[#686B76]"
                    >
                      No se encontraron cuentas para los filtros seleccionados.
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
                          <span
                            className={
                              isN1 || isN2
                                ? 'text-[#1D2B4E]'
                                : isN3
                                  ? 'text-[#4A5568]'
                                  : 'text-[#1B1D22]'
                            }
                          >
                            {c.codigo}
                          </span>
                        </td>

                        <td className="py-2.5 px-4">
                          <div
                            className="flex items-center gap-1.5"
                            style={{
                              paddingLeft: `${(c.nivel - 1) * 14}px`,
                            }}
                          >
                            {isN4 && (
                              <span className="text-[#686B76] text-[11px]">
                                ↳
                              </span>
                            )}
                            <span
                              className={
                                isN1
                                  ? 'text-xs font-bold uppercase tracking-wide text-[#1D2B4E]'
                                  : isN2 || isN3
                                    ? 'text-xs font-semibold text-[#1D2B4E]'
                                    : 'text-xs font-normal text-[#1D2B4E]'
                              }
                            >
                              {c.nombre}
                            </span>
                            {c.esControl && (
                              <span className="ml-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-semibold border border-amber-200">
                                Control
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-4 text-center">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                              isN1
                                ? 'bg-[#1D2B4E] text-white border-[#1D2B4E]'
                                : isN2
                                  ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                                  : isN3
                                    ? 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC]'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            N{c.nivel}
                          </span>
                        </td>

                        <td className="py-2.5 px-4 text-xs text-[#686B76]">
                          {c.tipo}
                        </td>

                        <td className="py-2.5 px-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                              c.naturaleza === 'Deudora'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                c.naturaleza === 'Deudora'
                                  ? 'bg-emerald-600'
                                  : 'bg-[#1D2B4E]'
                              }`}
                            />
                            {c.naturaleza}
                          </span>
                        </td>

                        <td className="py-2.5 px-4 text-center">
                          {c.aceptaMovimiento ? (
                            <span
                              title="Acepta asientos y saldos iniciales"
                              className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200"
                            >
                              <Check className="w-3 h-3" />
                            </span>
                          ) : (
                            <span className="text-[#686B76] font-mono text-[11px]">
                              —
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-4 text-xs">
                          {c.qbTipo ? (
                            <span className="font-semibold text-[#1D2B4E]">
                              {traducirTipoQB(c.qbTipo)}
                            </span>
                          ) : (
                            <span className="text-[#686B76] font-mono text-[11px]">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
