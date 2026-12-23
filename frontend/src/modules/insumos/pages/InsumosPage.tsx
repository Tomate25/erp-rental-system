import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Package,
  Plus,
  Search,
  AlertTriangle,
  ArrowUpDown,
  Edit2,
  Trash2,
  CheckCircle2,
  Coins,
  ShieldAlert,
  ArrowUpRight,
  History,
  X,
  Info,
  PackageX,
  Printer,
} from 'lucide-react';
import type { Insumo } from '../types/insumo.types';
import { getInsumos, deleteInsumo, getCategoriasInsumos } from '../services/insumo.api';
import { InsumoModal } from '../components/InsumoModal';
import { AjustarStockModal } from '../components/AjustarStockModal';
import {
  RegistrarMovimientoModal,
  type MovimientoSuccessResult,
} from '../components/RegistrarMovimientoModal';
import { KardexMovimientosTable } from '../components/KardexMovimientosTable';
import {
  CompraTransaccionPrintView,
  type InventarioPrintDocument,
} from '../../purchases/components/CompraTransaccionPrintView';
import { CrearCategoriaModal } from '../components/CrearCategoriaModal';
import { ModalShell, btnOutlineCls } from '../components/ModalShell';
import { formatCurrency, formatUnitCost } from '../../../shared/utils/formatters';

export const InsumosPage: React.FC = () => {
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [categoriesList, setCategoriesList] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [categoriaFilter, setCategoriaFilter] = useState<string>('ALL');
  const [soloBajoStock, setSoloBajoStock] = useState(false);

  const [activeTab, setActiveTab] = useState<'catalogo' | 'salidas' | 'kardex'>('catalogo');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedInsumo, setSelectedInsumo] = useState<Insumo | null>(null);

  const [isCrearCategoriaOpen, setIsCrearCategoriaOpen] = useState(false);
  const [isAjustarOpen, setIsAjustarOpen] = useState(false);
  const [insumoParaAjuste, setInsumoParaAjuste] = useState<Insumo | null>(null);

  const [isMovimientoOpen, setIsMovimientoOpen] = useState(false);
  const [insumoParaMovimiento, setInsumoParaMovimiento] = useState<Insumo | null>(null);
  const [kardexRefreshKey, setKardexRefreshKey] = useState(0);
  const [kardexPrint, setKardexPrint] = useState<InventarioPrintDocument | null>(null);
  const [kardexPrintBackLabel, setKardexPrintBackLabel] = useState('Volver al Kardex');
  const [lastSalidaPrintDoc, setLastSalidaPrintDoc] = useState<InventarioPrintDocument | null>(null);

  const [insumoParaEliminar, setInsumoParaEliminar] = useState<Insumo | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [feedbackMessage, setFeedbackMessage] = useState<{
    text: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getInsumos({
        categoria: categoriaFilter !== 'ALL' ? categoriaFilter : undefined,
        search: searchTerm.trim() || undefined,
        bajoStock: soloBajoStock ? true : undefined,
      });
      setInsumos(data);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Error al cargar los insumos de bodega.');
    } finally {
      setLoading(false);
    }
  }, [categoriaFilter, searchTerm, soloBajoStock]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    void getCategoriasInsumos()
      .then(setCategoriesList)
      .catch(() => setCategoriesList([]));
  }, [kardexRefreshKey]);

  const showFeedback = (text: string, type: 'success' | 'error' | 'info' = 'success') => {
    setFeedbackMessage({ text, type });
  };

  const distinctCategories = useMemo(() => {
    const set = new Set<string>();
    categoriesList.forEach((c) => set.add(c.toUpperCase()));
    insumos.forEach((i) => {
      if (i.categoria) set.add(i.categoria.toUpperCase());
    });
    return Array.from(set);
  }, [categoriesList, insumos]);

  const stats = useMemo(() => {
    const totalItems = insumos.length;
    let bajoStockCount = 0;
    let agotadosCount = 0;
    let totalValorizado = 0;

    for (const item of insumos) {
      const actual = Number(item.stockActual);
      const minimo = Number(item.stockMinimo);
      const costo = Number(item.costoUnitario);

      if (actual <= 0) {
        agotadosCount++;
      }
      if (actual <= minimo && minimo > 0) {
        bajoStockCount++;
      }
      totalValorizado += actual * costo;
    }

    return {
      totalItems,
      bajoStockCount,
      agotadosCount,
      totalValorizado: Math.round(totalValorizado * 100) / 100,
    };
  }, [insumos]);

  const handleEdit = (insumo: Insumo) => {
    setSelectedInsumo(insumo);
    setIsModalOpen(true);
  };

  const handleOpenAjuste = (insumo: Insumo) => {
    setInsumoParaAjuste(insumo);
    setIsAjustarOpen(true);
  };

  const handleOpenSalidaManual = (insumo?: Insumo) => {
    setInsumoParaMovimiento(insumo || null);
    setIsMovimientoOpen(true);
  };

  const handleMovimientoSuccess = (result?: MovimientoSuccessResult) => {
    void loadData();
    setKardexRefreshKey((prev) => prev + 1);
    if (result?.printDoc) {
      setLastSalidaPrintDoc(result.printDoc);
      if (result.openPrintNow) {
        setKardexPrintBackLabel(
          activeTab === 'salidas'
            ? 'Volver a Salidas Agrupadas'
            : activeTab === 'kardex'
              ? 'Volver al Kardex'
              : 'Volver a Bodega de Insumos',
        );
        setKardexPrint(result.printDoc);
        return;
      }
      const refText = result.referencia ? ` (Ref: ${result.referencia})` : '';
      showFeedback(
        `Salida de ${result.count || 1} insumo(s) registrada con éxito${refText}.`,
        'success',
      );
      return;
    }
    setLastSalidaPrintDoc(null);
    showFeedback('Movimiento de bodega registrado con éxito.', 'success');
  };

  const handleInsumoSaved = () => {
    void loadData();
    setKardexRefreshKey((prev) => prev + 1);
    showFeedback(
      selectedInsumo
        ? 'Insumo actualizado correctamente en bodega.'
        : 'Nuevo insumo registrado con éxito.',
      'success',
    );
  };

  const handleAjusteSuccess = () => {
    void loadData();
    setKardexRefreshKey((prev) => prev + 1);
    showFeedback('Ajuste de existencias registrado en Kardex con éxito.', 'success');
  };

  const handleConfirmDelete = async () => {
    if (!insumoParaEliminar) return;
    setDeleting(true);

    try {
      const res = await deleteInsumo(insumoParaEliminar.id);
      setInsumoParaEliminar(null);
      showFeedback(res.message || 'Acción completada con éxito.', 'success');
      await loadData();
      setKardexRefreshKey((prev) => prev + 1);
    } catch (err: any) {
      setInsumoParaEliminar(null);
      showFeedback(
        err.response?.data?.message || 'No se pudo dar de baja o eliminar el insumo.',
        'error',
      );
    } finally {
      setDeleting(false);
    }
  };

  const renderStockBadge = (actual: number, minimo: number) => {
    const isZero = actual <= 0;
    const isLow = actual <= minimo && minimo > 0;

    if (isZero) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
          <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
          Agotado
        </span>
      );
    }
    if (isLow) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full tabular-nums">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-700" />
          Bajo mínimo ({minimo})
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full tabular-nums">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
        Óptimo (Mín: {minimo})
      </span>
    );
  };

  if (kardexPrint) {
    return (
      <CompraTransaccionPrintView
        documento={kardexPrint}
        onBack={() => setKardexPrint(null)}
        backLabel={kardexPrintBackLabel}
      />
    );
  }

  return (
    <div className="w-full space-y-5 pb-10">
      {/* Header Principal */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white px-5 py-4 rounded-xl border border-[#DCE2EC] shadow-2xs">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-lg font-bold tracking-tight text-[#1D2B4E]">
              Bodega de Insumos & Taller
            </h1>
            <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
              Gestión de Existencias
            </span>
          </div>
          <p className="text-xs text-[#686B76] mt-0.5">
            Inventario de lubricantes, repuestos y consumibles, conteo físico y despacho de salidas de almacén. Las compras de insumos se registran en el módulo de Compras.
          </p>
        </div>

        <button
          onClick={() => {
            setSelectedInsumo(null);
            setIsModalOpen(true);
          }}
          type="button"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1D2B4E] hover:bg-[#14203C] active:bg-[#0F182E] rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Registrar Nuevo Insumo</span>
        </button>
      </header>

      {/* Barra Operativa y Navegación de Vistas */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-white p-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 md:pb-0">
          <button
            type="button"
            onClick={() => setActiveTab('catalogo')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'catalogo'
                ? 'bg-[#1D2B4E] text-white'
                : 'bg-[#F8FAFC] text-[#686B76] border border-[#DCE2EC] hover:text-[#1D2B4E] hover:bg-[#EEF2F8]'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Catálogo de Insumos</span>
            <span
              className={`text-[11px] px-2 py-0.5 rounded-full font-semibold tabular-nums ${
                activeTab === 'catalogo'
                  ? 'bg-white/15 text-[#FDC62B]'
                  : 'bg-white text-[#1D2B4E] border border-[#DCE2EC]'
              }`}
            >
              {stats.totalItems}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('salidas')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'salidas'
                ? 'bg-[#1D2B4E] text-white'
                : 'bg-[#F8FAFC] text-[#686B76] border border-[#DCE2EC] hover:text-[#1D2B4E] hover:bg-[#EEF2F8]'
            }`}
          >
            <ArrowUpRight className="w-4 h-4" />
            <span>Salidas Agrupadas (Vales)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('kardex')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'kardex'
                ? 'bg-[#1D2B4E] text-white'
                : 'bg-[#F8FAFC] text-[#686B76] border border-[#DCE2EC] hover:text-[#1D2B4E] hover:bg-[#EEF2F8]'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Kardex / Historial de Movimientos</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => handleOpenSalidaManual()}
            type="button"
            className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-[#1D2B4E] bg-[#FDC62B] hover:bg-[#EAB308] active:bg-[#CA8A04] rounded-lg transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
          >
            <ArrowUpRight className="w-4 h-4" />
            <span>Registrar Salida Manual</span>
          </button>
        </div>
      </div>

      {/* Banner de Feedback Dismissible */}
      {feedbackMessage && (
        <div
          role="status"
          className={`px-4 py-3 text-xs rounded-xl border flex items-center justify-between gap-3 ${
            feedbackMessage.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : feedbackMessage.type === 'info'
              ? 'bg-[#EEF2F8] border-[#DCE2EC] text-[#1D2B4E]'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedbackMessage.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            ) : feedbackMessage.type === 'info' ? (
              <Info className="w-4 h-4 text-[#1D2B4E] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span className="font-medium">{feedbackMessage.text}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {feedbackMessage.type === 'success' && lastSalidaPrintDoc && (
              <button
                type="button"
                onClick={() => {
                  setKardexPrintBackLabel(
                    activeTab === 'kardex' ? 'Volver al Kardex' : 'Volver a Bodega de Insumos',
                  );
                  setKardexPrint(lastSalidaPrintDoc);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-[#1D2B4E] bg-[#FDC62B] hover:bg-[#EAB308] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir comprobante</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setFeedbackMessage(null);
                setLastSalidaPrintDoc(null);
              }}
              aria-label="Cerrar notificación"
              className="p-1 rounded-md hover:bg-black/5 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {activeTab === 'catalogo' ? (
        <>
          {/* KPIs Compactos en 4 Columnas */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="px-4 py-3 bg-white border border-[#DCE2EC] rounded-xl shadow-2xs flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block truncate">
                  Insumos Registrados
                </span>
                <p className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
                  {stats.totalItems}
                </p>
                <span className="text-[11px] text-[#686B76] block truncate tabular-nums">
                  {distinctCategories.length} categorías en catálogo
                </span>
              </div>
              <div className="p-2.5 bg-[#EEF2F8] border border-[#DCE2EC] text-[#1D2B4E] rounded-lg shrink-0">
                <Package className="w-4 h-4" />
              </div>
            </div>

            <div className="px-4 py-3 bg-white border border-[#DCE2EC] rounded-xl shadow-2xs flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block truncate">
                  Stock Bajo / Crítico
                </span>
                <p
                  className={`text-lg sm:text-xl font-bold tracking-tight tabular-nums ${
                    stats.bajoStockCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {stats.bajoStockCount}
                </p>
                <span className="text-[11px] text-[#686B76] block truncate">
                  {stats.bajoStockCount > 0 ? 'Requieren reposición' : 'Niveles óptimos'}
                </span>
              </div>
              <div
                className={`p-2.5 rounded-lg border shrink-0 ${
                  stats.bajoStockCount > 0
                    ? 'bg-amber-50 border-amber-200 text-amber-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                {stats.bajoStockCount > 0 ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
              </div>
            </div>

            <div className="px-4 py-3 bg-white border border-[#DCE2EC] rounded-xl shadow-2xs flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block truncate">
                  Agotados (Stock 0)
                </span>
                <p
                  className={`text-lg sm:text-xl font-bold tracking-tight tabular-nums ${
                    stats.agotadosCount > 0 ? 'text-red-700' : 'text-[#1D2B4E]'
                  }`}
                >
                  {stats.agotadosCount}
                </p>
                <span className="text-[11px] text-[#686B76] block truncate">
                  {stats.agotadosCount > 0
                    ? 'Sin existencias disponibles'
                    : 'Sin quiebres de stock'}
                </span>
              </div>
              <div
                className={`p-2.5 rounded-lg border shrink-0 ${
                  stats.agotadosCount > 0
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-[#EEF2F8] border-[#DCE2EC] text-[#1D2B4E]'
                }`}
              >
                <PackageX className="w-4 h-4" />
              </div>
            </div>

            <div className="px-4 py-3 bg-white border border-[#DCE2EC] rounded-xl shadow-2xs flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block truncate">
                  Valor en Bodega
                </span>
                <p className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums truncate">
                  {formatCurrency(stats.totalValorizado)}
                </p>
                <span className="text-[11px] text-[#686B76] block truncate">
                  Inventario valorizado al costo
                </span>
              </div>
              <div className="p-2.5 bg-[#FEF0C7] border border-[#FDC62B]/60 text-[#1D2B4E] rounded-lg shrink-0">
                <Coins className="w-4 h-4" />
              </div>
            </div>
          </div>

          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 text-red-800 text-xs rounded-xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={loadData}
                className="underline font-semibold cursor-pointer shrink-0"
              >
                Reintentar
              </button>
            </div>
          )}

          {/* Barra de Filtros */}
          <div className="bg-white p-3.5 rounded-xl border border-[#DCE2EC] shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76]" />
                <input
                  type="text"
                  placeholder="Buscar por nombre, código de insumo o especificación..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#DCE2EC] rounded-lg text-[#1D2B4E] placeholder:text-[#686B76] focus:bg-white focus:ring-2 focus:ring-[#FDC62B]/40 focus:border-[#FDC62B] focus:outline-hidden"
                />
              </div>

              <label
                className={`flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-lg border cursor-pointer select-none whitespace-nowrap transition-colors ${
                  soloBajoStock
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-white border-[#DCE2EC] text-[#1D2B4E] hover:bg-[#F8FAFC]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={soloBajoStock}
                  onChange={(e) => setSoloBajoStock(e.target.checked)}
                  className="rounded-sm border-[#DCE2EC] accent-[#1D2B4E] cursor-pointer"
                />
                <span className="flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
                  Solo con stock bajo
                </span>
              </label>
            </div>

            {/* Pills de Categorías */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs">
              <button
                type="button"
                onClick={() => setCategoriaFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap cursor-pointer border ${
                  categoriaFilter === 'ALL'
                    ? 'bg-[#1D2B4E] text-white border-[#1D2B4E]'
                    : 'bg-[#F8FAFC] text-[#686B76] border-[#DCE2EC] hover:text-[#1D2B4E] hover:bg-[#EEF2F8]'
                }`}
              >
                Todos los insumos
              </button>
              {distinctCategories.map((cat) => {
                const isActive = categoriaFilter.toUpperCase() === cat.toUpperCase();
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoriaFilter(cat)}
                    className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap cursor-pointer border ${
                      isActive
                        ? 'bg-[#1D2B4E] text-white border-[#1D2B4E]'
                        : 'bg-[#F8FAFC] text-[#686B76] border-[#DCE2EC] hover:text-[#1D2B4E] hover:bg-[#EEF2F8]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setIsCrearCategoriaOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold text-[#1D2B4E] bg-[#EEF2F8] hover:bg-[#DCE2EC] border border-[#DCE2EC] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nueva categoría</span>
              </button>
            </div>
          </div>

          {/* Catálogo de Insumos (Escritorio + Móvil) */}
          <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
            {loading ? (
              <div className="p-12 text-center text-xs font-medium text-[#686B76]">
                Cargando catálogo de insumos y consumibles...
              </div>
            ) : insumos.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Package className="w-8 h-8 text-[#DCE2EC] mx-auto" />
                <p className="text-sm font-semibold text-[#1D2B4E]">No se encontraron insumos</p>
                <p className="text-xs text-[#686B76] max-w-sm mx-auto">
                  {searchTerm || soloBajoStock || categoriaFilter !== 'ALL'
                    ? 'No hay registros que coincidan con los filtros seleccionados.'
                    : 'Aún no has registrado insumos en la bodega. Haz clic en "Registrar Nuevo Insumo" para comenzar.'}
                </p>
              </div>
            ) : (
              <>
                {/* Vista Escritorio: Tabla */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[#686B76] font-semibold uppercase tracking-wider text-[11px]">
                      <tr>
                        <th className="px-4 py-2.5">Insumo</th>
                        <th className="px-4 py-2.5">Categoría</th>
                        <th className="px-4 py-2.5 text-right">Existencia Actual</th>
                        <th className="px-4 py-2.5 text-right">Costo Compra</th>
                        <th className="px-4 py-2.5">Tratamiento Fiscal</th>
                        <th className="px-4 py-2.5">Proveedor Habitual</th>
                        <th className="px-4 py-2.5 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E8EE]">
                      {insumos.map((item) => {
                        const actual = Number(item.stockActual);
                        const minimo = Number(item.stockMinimo);

                        return (
                          <tr
                            key={item.id}
                            className="hover:bg-[#F8FAFC] transition-colors text-[#1D2B4E]"
                          >
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-[#1D2B4E]">{item.nombre}</div>
                              <div className="text-[11px] text-[#686B76] flex items-center gap-1.5 mt-0.5">
                                {item.codigo && (
                                  <span className="font-mono text-[11px] font-semibold bg-[#EEF2F8] px-1.5 py-0.5 rounded text-[#1D2B4E]">
                                    {item.codigo}
                                  </span>
                                )}
                                <span>Unidad: {item.unidadMedida}</span>
                              </div>
                            </td>

                            <td className="px-4 py-2.5">
                              <span className="inline-block px-2 py-0.5 text-[11px] font-semibold rounded-md bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                                {item.categoria}
                              </span>
                            </td>

                            <td className="px-4 py-2.5 text-right">
                              <div className="font-bold text-sm text-[#1D2B4E] tabular-nums">
                                {actual}{' '}
                                <span className="text-[11px] font-normal text-[#686B76]">
                                  {item.unidadMedida}
                                </span>
                              </div>
                              <div className="mt-1">{renderStockBadge(actual, minimo)}</div>
                            </td>

                            <td className="px-4 py-2.5 text-right tabular-nums">
                              <div className="font-semibold text-[#1D2B4E]">
                                {formatUnitCost(Number(item.costoUnitario))}
                              </div>
                              {item.precioVenta !== null && item.precioVenta !== undefined && (
                                <div className="text-[11px] text-[#686B76] mt-0.5">
                                  Venta: {formatCurrency(Number(item.precioVenta))}
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-2.5">
                              <div className="space-y-1">
                                <span
                                  className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded-md border ${
                                    item.costoIncluyeIva
                                      ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                                      : 'bg-[#F8FAFC] text-[#686B76] border-[#E5E8EE]'
                                  }`}
                                >
                                  {item.costoIncluyeIva ? 'Costo con IVA' : 'Costo Neto'}
                                </span>
                                <div
                                  className={`text-[11px] ${
                                    item.aplicaIva
                                      ? 'text-[#686B76]'
                                      : 'text-amber-700 font-semibold'
                                  }`}
                                >
                                  {item.aplicaIva ? 'Facturación: +IVA' : 'Facturación: EXENTO'}
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-2.5">
                              {item.proveedor ? (
                                <span className="font-medium text-[#1D2B4E]">
                                  {item.proveedor.nombre}
                                </span>
                              ) : (
                                <span className="text-[#686B76] italic">No especificado</span>
                              )}
                            </td>

                            <td className="px-4 py-2.5">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenSalidaManual(item)}
                                  title="Despachar salida manual de este insumo"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#1D2B4E] bg-[#FEF0C7] hover:bg-[#FDC62B] border border-[#FDC62B]/70 rounded-lg transition-colors cursor-pointer"
                                >
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                  <span>Salida</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenAjuste(item)}
                                  title="Ajuste de inventario / conteo físico"
                                  aria-label={`Ajustar stock de ${item.nombre}`}
                                  className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg border border-[#DCE2EC] transition-colors cursor-pointer"
                                >
                                  <ArrowUpDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleEdit(item)}
                                  title="Editar ficha de insumo"
                                  aria-label={`Editar ${item.nombre}`}
                                  className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg border border-[#DCE2EC] transition-colors cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInsumoParaEliminar(item)}
                                  title="Dar de baja / eliminar insumo"
                                  aria-label={`Eliminar ${item.nombre}`}
                                  className="p-1.5 text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg border border-red-200 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Vista Móvil: Tarjetas Apiladas */}
                <div className="md:hidden divide-y divide-[#E5E8EE]">
                  {insumos.map((item) => {
                    const actual = Number(item.stockActual);
                    const minimo = Number(item.stockMinimo);

                    return (
                      <article key={item.id} className="p-4 space-y-3 bg-white">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-[#1D2B4E] leading-snug">
                              {item.nombre}
                            </h3>
                            <div className="flex items-center gap-1.5 mt-1 text-[11px] text-[#686B76]">
                              {item.codigo && (
                                <span className="font-mono font-semibold bg-[#EEF2F8] px-1.5 py-0.5 rounded text-[#1D2B4E]">
                                  {item.codigo}
                                </span>
                              )}
                              <span>Unidad: {item.unidadMedida}</span>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] shrink-0">
                            {item.categoria}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE]">
                          <div>
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                              Existencia actual
                            </span>
                            <div className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                              {actual}{' '}
                              <span className="text-[11px] font-normal text-[#686B76]">
                                {item.unidadMedida}
                              </span>
                            </div>
                            <div className="mt-1">{renderStockBadge(actual, minimo)}</div>
                          </div>

                          <div className="text-right">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                              Costo compra
                            </span>
                            <div className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                              {formatUnitCost(Number(item.costoUnitario))}
                            </div>
                            {item.precioVenta !== null && item.precioVenta !== undefined && (
                              <div className="text-[11px] text-[#686B76] tabular-nums mt-0.5">
                                Venta: {formatCurrency(Number(item.precioVenta))}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#686B76]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded bg-[#EEF2F8] text-[#1D2B4E] font-semibold">
                              {item.costoIncluyeIva ? 'Costo con IVA' : 'Costo Neto'}
                            </span>
                            <span
                              className={item.aplicaIva ? '' : 'text-amber-700 font-semibold'}
                            >
                              {item.aplicaIva ? 'Facturación: +IVA' : 'EXENTO'}
                            </span>
                          </div>
                          <span className="truncate">
                            {item.proveedor ? item.proveedor.nombre : 'Sin proveedor habitual'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 pt-1 border-t border-[#E5E8EE]">
                          <button
                            type="button"
                            onClick={() => handleOpenSalidaManual(item)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1D2B4E] bg-[#FEF0C7] hover:bg-[#FDC62B] border border-[#FDC62B]/70 rounded-lg transition-colors cursor-pointer"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                            <span>Salida</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenAjuste(item)}
                            title="Ajustar stock"
                            aria-label={`Ajustar stock de ${item.nombre}`}
                            className="p-2 text-[#1D2B4E] bg-white hover:bg-[#F8FAFC] rounded-lg border border-[#DCE2EC] transition-colors cursor-pointer"
                          >
                            <ArrowUpDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEdit(item)}
                            title="Editar insumo"
                            aria-label={`Editar ${item.nombre}`}
                            className="p-2 text-[#1D2B4E] bg-white hover:bg-[#F8FAFC] rounded-lg border border-[#DCE2EC] transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setInsumoParaEliminar(item)}
                            title="Dar de baja / eliminar"
                            aria-label={`Eliminar ${item.nombre}`}
                            className="p-2 text-red-600 bg-white hover:bg-red-50 rounded-lg border border-red-200 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </>
      ) : (
        <KardexMovimientosTable
          insumos={insumos}
          refreshTrigger={kardexRefreshKey}
          initialViewMode={activeTab === 'salidas' ? 'agrupado' : 'detalle'}
          onPrint={(doc) => {
            setKardexPrintBackLabel(
              activeTab === 'salidas' ? 'Volver a Salidas Agrupadas' : 'Volver al Kardex',
            );
            setKardexPrint(doc);
          }}
        />
      )}

      {/* Modal de Confirmación de Baja / Eliminación */}
      {insumoParaEliminar && (
        <ModalShell
          title="Confirmar Baja de Insumo"
          subtitle={insumoParaEliminar.nombre}
          badge={insumoParaEliminar.codigo || insumoParaEliminar.categoria}
          icon={<Trash2 className="w-4 h-4" />}
          onClose={() => {
            if (!deleting) setInsumoParaEliminar(null);
          }}
          widthClass="sm:max-w-md"
        >
          <div className="p-4 sm:p-5 space-y-4">
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#DCE2EC] text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#686B76]">Insumo</span>
                <span className="font-semibold text-[#1D2B4E] text-right">
                  {insumoParaEliminar.nombre}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#686B76]">Existencia actual</span>
                <span className="font-semibold text-[#1D2B4E] tabular-nums">
                  {Number(insumoParaEliminar.stockActual)} {insumoParaEliminar.unidadMedida}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Si este insumo cuenta con historial de{' '}
                <span className="font-semibold">taller, movimientos de Kardex o compras</span>, se{' '}
                <span className="font-semibold">desactivará</span> en vez de borrarse para conservar la trazabilidad contable. De lo contrario, se eliminará del catálogo.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 px-4 sm:px-5 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] shrink-0">
            <button
              type="button"
              onClick={() => setInsumoParaEliminar(null)}
              disabled={deleting}
              className={btnOutlineCls}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deleting ? 'Procesando...' : 'Confirmar Baja'}</span>
            </button>
          </div>
        </ModalShell>
      )}

      <InsumoModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setSelectedInsumo(null);
        }}
        onSuccess={handleInsumoSaved}
        insumoToEdit={selectedInsumo}
      />

      <RegistrarMovimientoModal
        isOpen={isMovimientoOpen}
        onClose={() => {
          setIsMovimientoOpen(false);
          setInsumoParaMovimiento(null);
        }}
        onSuccess={handleMovimientoSuccess}
        insumos={insumos}
        initialInsumo={insumoParaMovimiento}
      />

      {insumoParaAjuste && (
        <AjustarStockModal
          isOpen={isAjustarOpen}
          onClose={() => {
            setIsAjustarOpen(false);
            setInsumoParaAjuste(null);
          }}
          onSuccess={handleAjusteSuccess}
          insumo={insumoParaAjuste}
        />
      )}

      <CrearCategoriaModal
        isOpen={isCrearCategoriaOpen}
        onClose={() => setIsCrearCategoriaOpen(false)}
        onSuccess={(nuevaCat) => {
          setCategoriesList((prev) => Array.from(new Set([nuevaCat.nombre, ...prev])));
          setCategoriaFilter(nuevaCat.nombre);
          showFeedback(`Categoría "${nuevaCat.nombre}" creada con éxito.`, 'success');
        }}
      />
    </div>
  );
};
