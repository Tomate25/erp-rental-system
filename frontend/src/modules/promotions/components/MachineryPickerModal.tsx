import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  X,
  Check,
  Plus,
  Minus,
  Layers,
  Tag,
  CheckCircle2,
  Package,
  AlertTriangle,
} from 'lucide-react';
import { getEquipments, getCategories } from '../../inventory/services/inventory.api';
import type { Equipment, Category } from '../../inventory/types/inventory.types';

export interface SelectedEquipmentItem {
  equipmentId: string;
  cantidad: number;
}

interface MachineryPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmSelection: (selected: Array<{ equipo: Equipment; cantidad: number }>) => void;
  alreadySelectedEquipmentIds?: string[];
  alreadySelectedItems?: SelectedEquipmentItem[];
}

const formatCordobas = (value: number | string | null | undefined): string => {
  const num = Number(value) || 0;
  return `C$ ${num.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

export const MachineryPickerModal: React.FC<MachineryPickerModalProps> = ({
  isOpen,
  onClose,
  onConfirmSelection,
  alreadySelectedEquipmentIds = [],
  alreadySelectedItems,
}) => {
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [filterStock, setFilterStock] = useState<'ALL' | 'AVAILABLE_ONLY' | 'OUT_OF_STOCK'>('ALL');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Mapa de selección temporal: { [equipoId]: cantidad }
  const [selectionMap, setSelectionMap] = useState<Record<string, number>>({});
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      setIsLoading(true);
      Promise.all([
        getEquipments().catch(() => []),
        getCategories().catch(() => []),
      ])
        .then(([eqs, cats]) => {
          setEquipments(eqs || []);
          setCategories(cats || []);
        })
        .finally(() => setIsLoading(false));

      // Preservar cantidades reales si se reciben en alreadySelectedItems; fallback a IDs
      const initialMap: Record<string, number> = {};
      alreadySelectedEquipmentIds.forEach((id) => {
        if (id) initialMap[id] = 1;
      });
      if (alreadySelectedItems && alreadySelectedItems.length > 0) {
        alreadySelectedItems.forEach(({ equipmentId, cantidad }) => {
          if (equipmentId) {
            initialMap[equipmentId] = Math.max(1, Number(cantidad) || 1);
          }
        });
      }

      setSelectionMap(initialMap);
      setSearch('');
      setSelectedCategory('ALL');
      setFilterStock('ALL');
    } else if (!isOpen) {
      wasOpenRef.current = false;
    }
  }, [isOpen, alreadySelectedEquipmentIds, alreadySelectedItems]);

  const filteredEquipments = useMemo(() => {
    const s = search.trim().toLowerCase();
    return equipments.filter((eq) => {
      const disp = Number(eq.cantidadDisponible) || 0;
      const isAvailable = disp > 0 && eq.estado === 'DISPONIBLE';

      if (filterStock === 'AVAILABLE_ONLY' && !isAvailable) return false;
      if (filterStock === 'OUT_OF_STOCK' && isAvailable) return false;
      if (selectedCategory !== 'ALL' && eq.categoriaId !== selectedCategory) return false;

      if (s) {
        const matchCode = eq.codigo?.toLowerCase().includes(s);
        const matchDesc = eq.descripcion?.toLowerCase().includes(s);
        const matchModel = eq.modelo?.toLowerCase().includes(s);
        const matchSerie = eq.numeroSerie?.toLowerCase().includes(s);
        const matchCat = eq.categoria?.nombre?.toLowerCase().includes(s);
        return Boolean(matchCode || matchDesc || matchModel || matchSerie || matchCat);
      }

      return true;
    });
  }, [equipments, selectedCategory, filterStock, search]);

  if (!isOpen) return null;

  const toggleSelectEquipment = (eqId: string) => {
    setSelectionMap((prev) => {
      const copy = { ...prev };
      if (copy[eqId]) {
        delete copy[eqId];
      } else {
        copy[eqId] = 1;
      }
      return copy;
    });
  };

  const handleQuantityChange = (eqId: string, delta: number) => {
    setSelectionMap((prev) => {
      const current = prev[eqId] || 0;
      const next = current + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[eqId];
        return copy;
      }
      return { ...prev, [eqId]: next };
    });
  };

  const selectedCount = Object.keys(selectionMap).length;
  const totalUnitsSelected = Object.values(selectionMap).reduce((sum, qty) => sum + qty, 0);

  const outOfStockSelectedCount = Object.keys(selectionMap).filter((eqId) => {
    const eq = equipments.find((e) => e.id === eqId);
    return eq && ((Number(eq.cantidadDisponible) || 0) <= 0 || eq.estado !== 'DISPONIBLE');
  }).length;

  const estimatedCatalogSum = Object.entries(selectionMap).reduce((sum, [eqId, qty]) => {
    const eq = equipments.find((e) => e.id === eqId);
    return sum + (Number(eq?.precioRentaDia) || 0) * qty;
  }, 0);

  const handleApply = () => {
    const selectedList: Array<{ equipo: Equipment; cantidad: number }> = [];
    Object.entries(selectionMap).forEach(([eqId, qty]) => {
      const eq = equipments.find((e) => e.id === eqId);
      if (eq && qty > 0) {
        selectedList.push({ equipo: eq, cantidad: qty });
      }
    });
    onConfirmSelection(selectedList);
    onClose();
  };

  const clearSelection = () => {
    setSelectionMap({});
  };

  return (
    <div className="fixed inset-0 z-[60] bg-[#0F182E]/65 backdrop-blur-xs flex items-center justify-center p-3 md:p-5 animate-fadeIn">
      <div className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl flex flex-col h-[90vh] overflow-hidden border border-[#DCE2EC]">
        {/* Header Corporativo */}
        <div className="px-5 py-4 border-b border-[#E5E8EE] bg-[#F8FAFC] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-[#1D2B4E] tracking-tight">
                  Catálogo de Maquinaria para Combo
                </h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] tabular-nums">
                  {equipments.length} equipos
                </span>
              </div>
              <p className="text-xs text-[#686B76] mt-0.5 truncate">
                Marca los equipos y ajusta las cantidades del paquete con visibilidad de stock actual.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-xl transition-colors cursor-pointer shrink-0"
            title="Cerrar catálogo"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Búsqueda y Filtros */}
        <div className="px-5 py-3 border-b border-[#E5E8EE] bg-white space-y-2.5">
          <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center justify-between">
            {/* Buscador en Vivo */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                placeholder="Buscar por código, descripción, modelo o serie..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-8 py-2 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-xs text-[#1D2B4E] placeholder:text-[#686B76] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] transition-all"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                  title="Limpiar búsqueda"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
              {/* Filtro Rápido de Stock */}
              <div className="inline-flex rounded-xl border border-[#DCE2EC] p-0.5 bg-[#F4F6F9] text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setFilterStock('ALL')}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                    filterStock === 'ALL'
                      ? 'bg-[#1D2B4E] text-white shadow-2xs'
                      : 'text-[#686B76] hover:text-[#1D2B4E]'
                  }`}
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={() => setFilterStock('AVAILABLE_ONLY')}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    filterStock === 'AVAILABLE_ONLY'
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'text-emerald-700 hover:bg-emerald-50'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      filterStock === 'AVAILABLE_ONLY' ? 'bg-white' : 'bg-emerald-600'
                    }`}
                  />
                  Con Stock
                </button>
                <button
                  type="button"
                  onClick={() => setFilterStock('OUT_OF_STOCK')}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    filterStock === 'OUT_OF_STOCK'
                      ? 'bg-red-700 text-white shadow-2xs'
                      : 'text-red-700 hover:bg-red-50'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      filterStock === 'OUT_OF_STOCK' ? 'bg-white' : 'bg-red-600'
                    }`}
                  />
                  Sin Stock
                </button>
              </div>

              {/* Contador de Selección Activa */}
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="px-2.5 py-1 rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] text-xs font-semibold text-[#1D2B4E] flex items-center gap-1.5 tabular-nums">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#1D2B4E]" />
                  <span>
                    {selectedCount} mod. ({totalUnitsSelected} uds.)
                  </span>
                </div>
                {selectedCount > 0 && (
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="px-2 py-1 text-xs font-semibold text-[#686B76] hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Categorías Pills */}
          {categories.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs">
              <span className="text-[11px] font-semibold text-[#686B76] uppercase tracking-wider shrink-0 mr-1">
                Categoría:
              </span>
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all shrink-0 cursor-pointer tabular-nums ${
                  selectedCategory === 'ALL'
                    ? 'bg-[#1D2B4E] text-white'
                    : 'bg-[#F8FAFC] text-[#4A5568] border border-[#DCE2EC] hover:bg-[#EEF2F8]'
                }`}
              >
                Todas ({equipments.length})
              </button>
              {categories.map((cat) => {
                const count = equipments.filter((e) => e.categoriaId === cat.id).length;
                if (count === 0) return null;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all shrink-0 cursor-pointer tabular-nums ${
                      selectedCategory === cat.id
                        ? 'bg-[#1D2B4E] text-white'
                        : 'bg-[#F8FAFC] text-[#4A5568] border border-[#DCE2EC] hover:bg-[#EEF2F8]'
                    }`}
                  >
                    {cat.nombre} ({count})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Grid de Maquinaria */}
        <div className="flex-1 overflow-y-auto p-4 md:p-5 bg-[#F4F6F9]">
          {isLoading ? (
            <div className="p-16 text-center text-xs text-[#686B76]">
              Cargando catálogo de maquinaria y disponibilidad...
            </div>
          ) : filteredEquipments.length === 0 ? (
            <div className="p-14 text-center rounded-xl border border-dashed border-[#DCE2EC] bg-white">
              <Package className="w-9 h-9 mx-auto text-[#686B76]/50 mb-2" />
              <p className="text-sm font-semibold text-[#1D2B4E]">
                No se encontraron equipos con los filtros actuales
              </p>
              <p className="text-xs text-[#686B76] mt-0.5">
                Ajusta el término de búsqueda, la categoría o el filtro de disponibilidad.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredEquipments.map((eq) => {
                const isSelected = Boolean(selectionMap[eq.id]);
                const qty = selectionMap[eq.id] || 0;
                const tarifaNum = Number(eq.precioRentaDia) || 0;
                const disp = Number(eq.cantidadDisponible) || 0;
                const hasStock = disp > 0 && eq.estado === 'DISPONIBLE';

                return (
                  <div
                    key={eq.id}
                    onClick={() => toggleSelectEquipment(eq.id)}
                    className={`flex flex-col justify-between p-3 rounded-xl border transition-all cursor-pointer select-none ${
                      isSelected
                        ? hasStock
                          ? 'bg-[#EEF2F8]/70 border-[#1D2B4E] ring-1 ring-[#1D2B4E] shadow-xs'
                          : 'bg-amber-50/70 border-amber-500 ring-1 ring-amber-500/50 shadow-xs'
                        : hasStock
                        ? 'bg-white border-[#DCE2EC] hover:border-[#1D2B4E]/50'
                        : 'bg-white/80 border-[#E5E8EE] hover:border-[#DCE2EC]'
                    }`}
                  >
                    <div>
                      {/* Código & Stock */}
                      <div className="flex items-center justify-between gap-1.5 mb-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold bg-[#F8FAFC] text-[#1D2B4E] border border-[#E5E8EE]">
                          <Tag className="w-2.5 h-2.5 text-[#686B76]" />
                          {eq.codigo || 'SIN-COD'}
                        </span>

                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border tabular-nums ${
                            hasStock
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-red-50 text-red-700 border-red-200'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              hasStock ? 'bg-emerald-600' : 'bg-red-600'
                            }`}
                          />
                          {hasStock ? `${disp} disp.` : `0 disp. (${eq.estado})`}
                        </span>
                      </div>

                      {/* Categoría */}
                      <div className="text-[10px] font-semibold text-[#686B76] uppercase tracking-wider mb-0.5 truncate">
                        {eq.categoria?.nombre || 'Equipo'}
                      </div>

                      {/* Descripción / Modelo */}
                      <h4 className="text-xs font-semibold text-[#1D2B4E] leading-snug line-clamp-2">
                        {eq.descripcion || eq.modelo || 'Maquinaria sin descripción'}
                      </h4>

                      {eq.modelo && eq.descripcion && eq.modelo !== eq.descripcion && (
                        <p className="text-[11px] text-[#686B76] mt-0.5 truncate">
                          Mod. {eq.modelo}
                        </p>
                      )}

                      {!hasStock && (
                        <div className="mt-2 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[10px] font-medium text-amber-800 flex items-center gap-1.5">
                          <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                          <span>Sin disponibilidad hoy ({eq.estado?.toLowerCase()})</span>
                        </div>
                      )}
                    </div>

                    {/* Footer de Tarjeta: Tarifa y Selector de Cantidad */}
                    <div
                      className="mt-2.5 pt-2.5 border-t border-[#E5E8EE] flex items-center justify-between gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div>
                        <span className="text-[10px] font-semibold text-[#686B76] uppercase tracking-wider block">
                          Tarifa Catálogo
                        </span>
                        <div className="text-xs font-bold text-[#1D2B4E] tabular-nums">
                          {formatCordobas(tarifaNum)}
                          <span className="text-[10px] text-[#686B76] font-normal ml-0.5">
                            /día
                          </span>
                        </div>
                      </div>

                      {isSelected ? (
                        <div className="flex items-center gap-1 bg-white border border-[#1D2B4E] rounded-lg p-0.5">
                          <button
                            type="button"
                            onClick={() => handleQuantityChange(eq.id, -1)}
                            className="w-6 h-6 flex items-center justify-center rounded-md text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer"
                            title="Disminuir cantidad"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-6 text-center text-xs font-bold text-[#1D2B4E] tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleQuantityChange(eq.id, 1)}
                            className="w-6 h-6 flex items-center justify-center rounded-md text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer"
                            title="Aumentar cantidad"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleSelectEquipment(eq.id)}
                          className="px-2.5 py-1 text-xs font-semibold text-[#1D2B4E] bg-[#EEF2F8] hover:bg-[#1D2B4E] hover:text-white border border-[#DCE2EC] hover:border-[#1D2B4E] rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Agregar</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Fijo con Resumen */}
        <div className="px-5 py-3.5 border-t border-[#E5E8EE] bg-[#F8FAFC] flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            <div>
              <span className="text-[#686B76]">Seleccionados: </span>
              <span className="font-semibold text-[#1D2B4E] tabular-nums">
                {selectedCount} modelos ({totalUnitsSelected} uds.)
              </span>
            </div>
            <div>
              <span className="text-[#686B76]">Suma catálogo: </span>
              <span className="font-bold text-[#1D2B4E] tabular-nums">
                {formatCordobas(estimatedCatalogSum)}/día
              </span>
            </div>
            {outOfStockSelectedCount > 0 && (
              <div className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md inline-flex items-center gap-1 tabular-nums">
                <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                <span>{outOfStockSelectedCount} sin stock hoy</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="btn-precision-outline !py-2 !px-3.5 !text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={selectedCount === 0}
              className="btn-precision-primary !py-2 !px-4 !text-xs cursor-pointer tabular-nums"
            >
              <Check className="w-4 h-4 text-[#FDC62B]" />
              <span>Aplicar selección ({selectedCount})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
