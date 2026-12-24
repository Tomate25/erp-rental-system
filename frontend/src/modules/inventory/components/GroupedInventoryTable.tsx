import React, { useState } from 'react';
import type {
  GroupedProduct,
  ProductUnitsResponse,
  SerialUnitItem,
} from '../types/grouped-inventory.types';
import { StatusChips } from './StatusChips';
import { OccupancyBar } from './OccupancyBar';
import { OrigenProveedorNota } from './OrigenEquipoFields';
import {
  ChevronDown,
  ChevronRight,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Info,
  AlertTriangle,
  RotateCcw,
  Search,
  Plus,
  Maximize2,
  Sliders,
  Tag,
} from 'lucide-react';

export type GroupedSortField = 'nombre' | 'total' | 'ocupacion';
export type GroupedSortDirection = 'asc' | 'desc';

interface GroupedInventoryTableProps {
  products: GroupedProduct[];
  expandedUnitsMap: Record<string, ProductUnitsResponse>;
  loadingUnitsMap: Record<string, boolean>;
  onToggleExpand: (productoId: string) => void;
  onSelectUnit: (unit: SerialUnitItem | { codigo: string; nombre: string; productoId: string }) => void;
  onAddSerialUnit?: (product: GroupedProduct) => void;
  onAdjustQuantity?: (product: GroupedProduct) => void;
  onOpenBreakdownModal?: (product: GroupedProduct) => void;
  onOpenPricingModal?: (product: GroupedProduct) => void;
  sortField: GroupedSortField;
  sortDirection: GroupedSortDirection;
  onSortChange: (field: GroupedSortField) => void;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  className?: string;
}

const formatCordobas = (amount: number): string =>
  `C$ ${amount.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export const GroupedInventoryTable: React.FC<GroupedInventoryTableProps> = ({
  products,
  expandedUnitsMap,
  loadingUnitsMap,
  onToggleExpand,
  onSelectUnit,
  onAddSerialUnit,
  onAdjustQuantity,
  onOpenBreakdownModal,
  onOpenPricingModal,
  sortField,
  sortDirection,
  onSortChange,
  isLoading = false,
  error = null,
  onRetry,
  className = '',
}) => {
  const [expandedProductIds, setExpandedProductIds] = useState<Set<string>>(new Set());

  const handleRowToggle = (productoId: string) => {
    setExpandedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(productoId)) {
        next.delete(productoId);
      } else {
        next.add(productoId);
      }
      return next;
    });
    onToggleExpand(productoId);
  };

  const getSortIcon = (field: GroupedSortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-[#686B76] opacity-60 group-hover:opacity-100" />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-[#1D2B4E]" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-[#1D2B4E]" />
    );
  };

  const getUnitStatusBadge = (estado: string) => {
    switch (estado) {
      case 'DISPONIBLE':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'ALQUILADO':
        return 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]';
      case 'RESERVADO':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'EN_REPARACION':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'BAJA':
        return 'bg-[#F8FAFC] text-[#686B76] border-[#DCE2EC]';
      default:
        return 'bg-[#F8FAFC] text-[#686B76] border-[#DCE2EC]';
    }
  };

  const renderModalityBadge = (p: GroupedProduct) => {
    const mode = p.modalidadRenta ?? (p.tarifa === 'HORA' ? 'SOLO_HORA' : 'SOLO_DIA');
    const isSpecial = mode === 'SOLO_HORA' || mode === 'DIA_Y_HORA';
    const label =
      mode === 'DIA_Y_HORA' ? 'Día y hora' : mode === 'SOLO_HORA' ? 'Por hora' : 'Por día';
    return (
      <span
        className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${
          isSpecial
            ? 'bg-[#FEF0C7] text-[#1D2B4E] border-[#FDC62B]/60'
            : 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC]'
        }`}
      >
        {label}
      </span>
    );
  };

  const renderTariffSummary = (p: GroupedProduct) => {
    const hasDay = Number(p.precioDiaA || 0) > 0 || p.precioDiaB != null || p.precioDiaC != null;
    const hasHour = Number(p.precioHoraA || 0) > 0 || p.precioHoraB != null || p.precioHoraC != null;

    const dayLine = (
      <p key="day" className="text-[11px] font-mono text-[#4A5568] tabular-nums leading-snug">
        {hasHour && <span className="font-sans font-semibold text-[#686B76] mr-1">Día:</span>}
        <span>A {formatCordobas(Number(p.precioDiaA || 0))}</span>
        {p.precioDiaB != null && <span> · B {formatCordobas(Number(p.precioDiaB))}</span>}
        {p.precioDiaC != null && <span> · C {formatCordobas(Number(p.precioDiaC))}</span>}
      </p>
    );

    const hourLine = (
      <p key="hour" className="text-[11px] font-mono text-[#4A5568] tabular-nums leading-snug">
        {hasDay && <span className="font-sans font-semibold text-[#686B76] mr-1">Hora:</span>}
        <span>A {formatCordobas(Number(p.precioHoraA || 0))}</span>
        {p.precioHoraB != null && <span> · B {formatCordobas(Number(p.precioHoraB))}</span>}
        {p.precioHoraC != null && <span> · C {formatCordobas(Number(p.precioHoraC))}</span>}
      </p>
    );

    if (p.tarifa === 'HORA') {
      return (
        <div className="space-y-0.5">
          {hourLine}
          {hasDay && dayLine}
        </div>
      );
    }

    return (
      <div className="space-y-0.5">
        {dayLine}
        {hasHour && hourLine}
      </div>
    );
  };

  // Estado de error
  if (error) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-8 text-center space-y-3 shadow-2xs">
        <div className="w-11 h-11 bg-red-50 text-red-700 border border-red-200 rounded-xl flex items-center justify-center mx-auto">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-bold text-[#1D2B4E]">Error al cargar inventario</h3>
        <p className="text-xs text-[#686B76] max-w-md mx-auto">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reintentar
          </button>
        )}
      </div>
    );
  }

  // Estado de carga Skeleton
  if (isLoading) {
    return (
      <div className="bg-white rounded-xl border border-[#DCE2EC] p-4 space-y-3 shadow-2xs">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="animate-pulse flex items-center justify-between gap-4 py-2.5 border-b border-[#E5E8EE] last:border-b-0">
            <div className="space-y-2 flex-1">
              <div className="h-3.5 bg-[#EEF2F8] rounded w-2/3" />
              <div className="h-2.5 bg-[#F4F6F9] rounded w-1/3" />
            </div>
            <div className="h-5 bg-[#EEF2F8] rounded w-16" />
            <div className="h-5 bg-[#F4F6F9] rounded w-28 hidden sm:block" />
            <div className="h-3 bg-[#EEF2F8] rounded w-32 hidden md:block" />
          </div>
        ))}
      </div>
    );
  }

  // Estado vacío
  if (products.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-[#DCE2EC] p-10 text-center space-y-3 shadow-2xs">
        <div className="w-11 h-11 bg-[#EEF2F8] text-[#1D2B4E] rounded-xl flex items-center justify-center mx-auto">
          <Search className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-bold text-[#1D2B4E]">No hay artículos con estos filtros</h3>
        <p className="text-xs text-[#686B76] max-w-sm mx-auto">
          Verifica los términos de búsqueda, la familia o el estado seleccionado para encontrar equipos.
        </p>
      </div>
    );
  }

  return (
    <div className={`space-y-3 ${className}`}>
      {/* ============================================================== */}
      {/* VISTA ESCRITORIO (md y superior): TABLA CON ROWS EXPANDIBLES */}
      {/* ============================================================== */}
      <div className="hidden md:block bg-white rounded-xl border border-[#DCE2EC] shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold text-[#686B76] uppercase tracking-wider">
                <th scope="col" className="py-2.5 px-3 w-11 text-center">
                  <span className="sr-only">Expandir / Colapsar</span>
                </th>
                <th scope="col" className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => onSortChange('nombre')}
                    className="group inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider hover:text-[#1D2B4E] focus:outline-none cursor-pointer"
                  >
                    <span>Producto Normalizado</span>
                    {getSortIcon('nombre')}
                  </button>
                </th>
                <th scope="col" className="py-2.5 px-3">
                  Familia
                </th>
                <th scope="col" className="py-2.5 px-3">
                  Tarifa
                </th>
                <th scope="col" className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => onSortChange('total')}
                    className="group inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider hover:text-[#1D2B4E] focus:outline-none cursor-pointer ml-auto"
                  >
                    <span>Total</span>
                    {getSortIcon('total')}
                  </button>
                </th>
                <th scope="col" className="py-2.5 px-3">
                  Desglose por Estado
                </th>
                <th scope="col" className="py-2.5 px-4 min-w-[200px]">
                  <button
                    type="button"
                    onClick={() => onSortChange('ocupacion')}
                    className="group inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider hover:text-[#1D2B4E] focus:outline-none cursor-pointer"
                  >
                    <span>% Ocupación / Ocupadas</span>
                    {getSortIcon('ocupacion')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EE] text-xs">
              {products.map((p) => {
                const isExpanded = expandedProductIds.has(p.productoId);
                const unitsData = expandedUnitsMap[p.productoId];
                const isLoadingUnits = Boolean(loadingUnitsMap[p.productoId]);

                return (
                  <React.Fragment key={p.productoId}>
                    {/* Fila Principal del Producto */}
                    <tr
                      className={`hover:bg-[#F8FAFC] transition-colors ${
                        isExpanded ? 'bg-[#EEF2F8]/45' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleRowToggle(p.productoId)}
                          aria-expanded={isExpanded}
                          aria-controls={`units-detail-${p.productoId}`}
                          className={`p-1 rounded-lg transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDC62B] ${
                            isExpanded
                              ? 'bg-[#1D2B4E] text-white'
                              : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8]'
                          }`}
                          title={isExpanded ? 'Colapsar unidades' : 'Expandir unidades'}
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </button>
                      </td>

                      <td className="py-2.5 px-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-col min-w-0">
                            <span className="text-xs font-semibold text-[#1D2B4E] leading-snug">
                              {p.nombre}
                            </span>
                            {(p.incluyeProveedor || p.tieneNoPromovible) && (
                              <div className="mt-1 flex flex-wrap gap-1 items-center">
                                {p.incluyeProveedor && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block shrink-0" />
                                    Incluye equipo de proveedor
                                  </span>
                                )}
                                {p.tieneNoPromovible && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#F8FAFC] text-[#4A5568] border border-[#DCE2EC]">
                                    Hay unidades no promovibles
                                  </span>
                                )}
                              </div>
                            )}
                            <span className="text-[11px] text-[#686B76] mt-0.5">
                              {p.marca !== 'N/D' ? `${p.marca} · ` : ''}
                              {p.tipoControl === 'SERIALIZADO' ? 'Serializado' : 'Por cantidad'}
                            </span>
                          </div>
                          {onOpenBreakdownModal && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenBreakdownModal(p);
                              }}
                              className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer shrink-0"
                              title="Ver pantalla completa de desglose"
                              aria-label={`Ver desglose completo de ${p.nombre}`}
                            >
                              <Maximize2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-[#4A5568] font-medium">{p.familia}</td>

                      <td className="py-2.5 px-3">
                        <div className="flex flex-col gap-1 items-start">
                          {renderModalityBadge(p)}
                          {renderTariffSummary(p)}
                          {onOpenPricingModal && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenPricingModal(p);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#EEF2F8] hover:bg-[#1D2B4E] text-[#1D2B4E] hover:text-white border border-[#DCE2EC] transition-colors cursor-pointer"
                              title="Modificar precios por día/hora (A, B, C) y familia"
                            >
                              <Tag className="w-2.5 h-2.5" aria-hidden="true" />
                              <span>Precios A/B/C · Familia</span>
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[#1D2B4E] text-sm tabular-nums">
                        {p.total.toLocaleString('es-NI')}
                      </td>

                      <td className="py-2.5 px-3">
                        <StatusChips counts={p.porEstado} compact={true} />
                      </td>

                      <td className="py-2.5 px-4">
                        <OccupancyBar
                          counts={p.porEstado}
                          total={p.total}
                          rentedPercentage={p.porcentajeOcupacion}
                        />
                      </td>
                    </tr>

                    {/* Subfila Expandida */}
                    {isExpanded && (
                      <tr id={`units-detail-${p.productoId}`} className="bg-[#F4F6F9]/75">
                        <td colSpan={7} className="p-4 pl-10 border-t border-[#E5E8EE]">
                          {isLoadingUnits ? (
                            <div className="py-4 text-center text-[#686B76] text-xs animate-pulse">
                              Consultando inventario de {p.nombre}...
                            </div>
                          ) : !unitsData ? (
                            <div className="py-3 text-center text-[#686B76] text-xs italic">
                              No hay registros de unidades disponibles para este producto.
                            </div>
                          ) : unitsData.tipoControl === 'SERIALIZADO' ? (
                            /* Subtabla para Equipos con Serie */
                            <div className="bg-white rounded-xl border border-[#DCE2EC] overflow-hidden shadow-2xs">
                              <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E5E8EE] text-xs font-semibold text-[#1D2B4E] flex flex-wrap items-center justify-between gap-2">
                                <span className="tabular-nums">
                                  Unidades serializadas de {p.nombre} ({unitsData.unidades.length})
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] text-[#686B76] font-normal hidden lg:inline">
                                    Haz clic en una unidad para ver detalles
                                  </span>
                                  {onOpenBreakdownModal && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onOpenBreakdownModal(p);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-[11px] font-semibold rounded-lg transition-colors cursor-pointer"
                                      title="Abrir desglose en pantalla completa"
                                    >
                                      <Maximize2 className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">Pantalla completa</span>
                                    </button>
                                  )}
                                  {onAddSerialUnit && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onAddSerialUnit(p);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#1D2B4E] hover:bg-[#14203C] text-white text-[11px] font-semibold rounded-lg transition-colors shadow-2xs cursor-pointer"
                                      title="Agregar nueva unidad con número de serie a este producto"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      <span>Agregar unidad</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                  <thead>
                                    <tr className="bg-[#F8FAFC] text-[11px] font-semibold text-[#686B76] uppercase tracking-wider border-b border-[#E5E8EE]">
                                      <th scope="col" className="py-2 px-3">Código</th>
                                      <th scope="col" className="py-2 px-3">Marca / Modelo</th>
                                      <th scope="col" className="py-2 px-3">Serie</th>
                                      <th scope="col" className="py-2 px-3">Estado</th>
                                      <th scope="col" className="py-2 px-3">Cliente / Asignación</th>
                                      <th scope="col" className="py-2 px-3">Contrato</th>
                                      <th scope="col" className="py-2 px-3">F. Devolución</th>
                                      <th scope="col" className="py-2 px-2 text-center">Acción</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#E5E8EE]">
                                    {unitsData.unidades.map((unit) => (
                                      <tr
                                        key={unit.id}
                                        onClick={() => onSelectUnit(unit)}
                                        className="hover:bg-[#EEF2F8]/45 cursor-pointer transition-colors"
                                      >
                                        <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                          {unit.codigo}
                                          <OrigenProveedorNota
                                            origenEquipo={unit.origenEquipo}
                                            proveedorNombre={unit.proveedorNombre}
                                            precioProveedor={unit.precioProveedor}
                                            disponibleParaRenta={unit.disponibleParaRenta}
                                          />
                                        </td>
                                        <td className="py-2.5 px-3 text-[#1D2B4E]">
                                          {unit.marca} {unit.modelo ? `· ${unit.modelo}` : ''}
                                        </td>
                                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#686B76]">
                                          {unit.serie || 'S/N'}
                                        </td>
                                        <td className="py-2.5 px-3">
                                          <span
                                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${getUnitStatusBadge(
                                              unit.estado
                                            )}`}
                                          >
                                            {unit.estado}
                                          </span>
                                        </td>
                                        <td className="py-2.5 px-3 font-medium text-[#1D2B4E]">
                                          {unit.clienteAsignado || (
                                            <span className="text-[#686B76] italic font-normal">En Bodega</span>
                                          )}
                                        </td>
                                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#4A5568]">
                                          {unit.contratoNumero ? `#${unit.contratoNumero}` : '---'}
                                        </td>
                                        <td className="py-2.5 px-3 text-[#686B76] font-mono text-[11px] tabular-nums">
                                          {unit.fechaDevolucion || '---'}
                                        </td>
                                        <td className="py-2.5 px-2 text-center">
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              onSelectUnit(unit);
                                            }}
                                            className="p-1 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer"
                                            title="Ver detalle"
                                            aria-label={`Ver detalle de unidad ${unit.codigo}`}
                                          >
                                            <Info className="w-4 h-4" />
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          ) : (
                            /* Desglose para Artículos por Cantidad */
                            <div className="bg-white rounded-xl border border-[#DCE2EC] p-4 space-y-3 shadow-2xs">
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#E5E8EE] pb-2.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-semibold text-[#1D2B4E] uppercase tracking-wider">
                                    Desglose de Lote: {p.nombre}
                                  </span>
                                  {onOpenBreakdownModal && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onOpenBreakdownModal(p);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-[11px] font-semibold rounded-lg transition-colors cursor-pointer"
                                      title="Abrir desglose en pantalla completa"
                                    >
                                      <Maximize2 className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">Pantalla completa</span>
                                    </button>
                                  )}
                                  {onAdjustQuantity && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onAdjustQuantity(p);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FDC62B] hover:bg-[#EAB308] text-[#1D2B4E] text-[11px] font-bold rounded-lg transition-colors shadow-2xs cursor-pointer"
                                      title="Ajustar inventario por cantidad (compras, reposición, bajas)"
                                    >
                                      <Sliders className="w-3.5 h-3.5" />
                                      <span>Ajustar cantidad</span>
                                    </button>
                                  )}
                                </div>
                                <StatusChips counts={unitsData.desglose.porEstado} />
                              </div>

                              {unitsData.desglose.lotes && unitsData.desglose.lotes.length > 0 && (
                                <div className="space-y-1.5">
                                  {unitsData.desglose.lotes.map((lote) => (
                                    <div
                                      key={lote.id}
                                      className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE]"
                                    >
                                      <div>
                                        <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                          {lote.codigo}
                                        </span>
                                        {lote.origenEquipo === 'PROVEEDOR' ? (
                                          <OrigenProveedorNota
                                            origenEquipo={lote.origenEquipo}
                                            proveedorNombre={lote.proveedorNombre}
                                            precioProveedor={lote.precioProveedor}
                                            disponibleParaRenta={lote.disponibleParaRenta}
                                          />
                                        ) : (
                                          <span className="block text-[11px] text-[#686B76]">
                                            Propio (flota BM)
                                          </span>
                                        )}
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onSelectUnit({
                                            id: lote.id,
                                            codigo: lote.codigo,
                                            marca: p.marca,
                                            modelo: p.nombre,
                                            serie: 'S/N',
                                            estado: 'DISPONIBLE',
                                            categoriaId: lote.categoriaId ?? p.categoriaId,
                                            familia: lote.familia ?? p.familia,
                                            subcategoriaId: lote.subcategoriaId,
                                            modalidadRenta: lote.modalidadRenta ?? p.modalidadRenta,
                                            precioRentaDia: lote.precioRentaDia ?? p.precioDiaA,
                                            precioDiaB: lote.precioDiaB ?? p.precioDiaB,
                                            precioDiaC: lote.precioDiaC ?? p.precioDiaC,
                                            precioRentaHora: lote.precioRentaHora ?? p.precioHoraA,
                                            precioHoraB: lote.precioHoraB ?? p.precioHoraB,
                                            precioHoraC: lote.precioHoraC ?? p.precioHoraC,
                                            minimoHoras: lote.minimoHoras ?? p.minimoHoras,
                                            origenEquipo: lote.origenEquipo,
                                            proveedorNombre: lote.proveedorNombre,
                                            precioProveedor: lote.precioProveedor,
                                            disponibleParaRenta: lote.disponibleParaRenta,
                                          })
                                        }
                                        className="text-[11px] font-semibold text-[#1D2B4E] hover:underline shrink-0 cursor-pointer"
                                      >
                                        Editar unidad
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div>
                                <span className="text-[11px] font-semibold text-[#686B76] uppercase tracking-wider block mb-2 tabular-nums">
                                  Asignaciones activas por cliente ({unitsData.desglose.porCliente.length}):
                                </span>
                                {unitsData.desglose.porCliente.length > 0 ? (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                    {unitsData.desglose.porCliente.map((c, idx) => {
                                      const isReservado =
                                        c.estado === 'RESERVADO' ||
                                        c.contratoNumero?.includes('Cotización') ||
                                        c.contratoNumero?.includes('Reservado') ||
                                        c.contratoNumero?.startsWith('COT-');
                                      return (
                                        <div
                                          key={idx}
                                          className={`p-2.5 rounded-lg border text-xs space-y-1.5 ${
                                            isReservado
                                              ? 'bg-amber-50/70 border-amber-200'
                                              : 'bg-[#EEF2F8]/60 border-[#DCE2EC]'
                                          }`}
                                        >
                                          <div className="flex items-center justify-between gap-1.5">
                                            <span
                                              className="font-semibold text-[#1D2B4E] truncate"
                                              title={c.clienteNombre}
                                            >
                                              {c.clienteNombre}
                                            </span>
                                            <span
                                              className={`font-mono font-bold text-xs tabular-nums shrink-0 ${
                                                isReservado ? 'text-amber-700' : 'text-[#1D2B4E]'
                                              }`}
                                            >
                                              {c.cantidad.toLocaleString('es-NI')} u.
                                            </span>
                                          </div>
                                          <div className="flex items-center justify-between gap-2 text-[11px]">
                                            <span className="font-mono text-[#686B76] truncate">
                                              {c.contratoNumero?.startsWith('COT-')
                                                ? `Cotización ${c.contratoNumero}`
                                                : `Contrato #${c.contratoNumero}`}
                                            </span>
                                            <span
                                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold uppercase border shrink-0 ${
                                                isReservado
                                                  ? 'bg-amber-100 text-amber-800 border-amber-200'
                                                  : 'bg-white text-[#1D2B4E] border-[#DCE2EC]'
                                              }`}
                                            >
                                              {isReservado ? 'Reservado' : 'En Obra'}
                                            </span>
                                          </div>
                                          <div className="text-[11px] text-[#686B76] tabular-nums">
                                            Dev: {c.fechaDevolucion || 'Indefinido'}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <p className="text-xs text-[#686B76] italic">
                                    Todo el stock se encuentra actualmente en bodega o sin contratos vigentes.
                                  </p>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ============================================================== */}
      {/* VISTA MÓVIL (< md): TARJETAS RESPONSIVE CON BARRA DE OCUPACIÓN */}
      {/* ============================================================== */}
      <div className="md:hidden space-y-3">
        {products.map((p) => {
          const isExpanded = expandedProductIds.has(p.productoId);
          const unitsData = expandedUnitsMap[p.productoId];
          const isLoadingUnits = Boolean(loadingUnitsMap[p.productoId]);

          return (
            <div
              key={p.productoId}
              className="bg-white rounded-xl border border-[#DCE2EC] p-4 shadow-2xs space-y-3"
            >
              {/* Encabezado tarjeta */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-bold text-[#1D2B4E] leading-snug">{p.nombre}</h4>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <span className="text-xs text-[#686B76]">{p.familia}</span>
                    <span className="text-[#DCE2EC]" aria-hidden="true">·</span>
                    {renderModalityBadge(p)}
                  </div>
                  {(p.incluyeProveedor || p.tieneNoPromovible) && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {p.incluyeProveedor && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block shrink-0" />
                          Incluye equipo de proveedor
                        </span>
                      )}
                      {p.tieneNoPromovible && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#F8FAFC] text-[#4A5568] border border-[#DCE2EC]">
                          Hay unidades no promovibles
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="text-right shrink-0 bg-[#F8FAFC] border border-[#E5E8EE] rounded-lg px-2.5 py-1.5">
                  <span className="text-base font-bold font-mono text-[#1D2B4E] tabular-nums block leading-none">
                    {p.total.toLocaleString('es-NI')}
                  </span>
                  <span className="text-[10px] font-semibold text-[#686B76] uppercase tracking-wider mt-0.5 block">
                    Total u.
                  </span>
                </div>
              </div>

              {/* Tarifas en C$ + botón precios */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E8EE]">
                {renderTariffSummary(p)}
                {onOpenPricingModal && (
                  <button
                    type="button"
                    onClick={() => onOpenPricingModal(p)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-[#EEF2F8] hover:bg-[#1D2B4E] text-[#1D2B4E] hover:text-white border border-[#DCE2EC] transition-colors cursor-pointer"
                  >
                    <Tag className="w-3 h-3" aria-hidden="true" />
                    <span>Precios A/B/C · Familia</span>
                  </button>
                )}
              </div>

              {/* Chips y Barra de Ocupación */}
              <StatusChips counts={p.porEstado} compact={true} />
              <OccupancyBar
                counts={p.porEstado}
                total={p.total}
                rentedPercentage={p.porcentajeOcupacion}
              />

              {/* Botones de acción en móvil */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenBreakdownModal) {
                      onOpenBreakdownModal(p);
                    } else {
                      handleRowToggle(p.productoId);
                    }
                  }}
                  className="flex-1 py-2 px-3 bg-[#EEF2F8] hover:bg-[#DCE2EC]/70 text-[#1D2B4E] text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 border border-[#DCE2EC] transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Ver desglose</span>
                </button>
                {p.tipoControl === 'POR_CANTIDAD' && onAdjustQuantity && (
                  <button
                    type="button"
                    onClick={() => onAdjustQuantity(p)}
                    className="py-2 px-3 bg-[#FDC62B] hover:bg-[#EAB308] text-[#1D2B4E] text-xs font-bold rounded-xl flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    title="Ajustar cantidad de lote"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>Ajustar</span>
                  </button>
                )}
                {p.tipoControl === 'SERIALIZADO' && onAddSerialUnit && (
                  <button
                    type="button"
                    onClick={() => onAddSerialUnit(p)}
                    className="py-2 px-3 bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    title="Agregar unidad serializada"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Unidad</span>
                  </button>
                )}
              </div>

              {/* Detalle desplegado en móvil */}
              {isExpanded && (
                <div className="mt-3 pt-3 border-t border-[#E5E8EE] space-y-2">
                  {isLoadingUnits ? (
                    <div className="text-center text-xs text-[#686B76] py-2">Cargando...</div>
                  ) : !unitsData ? (
                    <div className="text-center text-xs text-[#686B76] py-2 italic">Sin datos</div>
                  ) : unitsData.tipoControl === 'SERIALIZADO' ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between pb-1">
                        <span className="text-[11px] font-semibold text-[#1D2B4E] tabular-nums">
                          Unidades con serie ({unitsData.unidades.length})
                        </span>
                        {onAddSerialUnit && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAddSerialUnit(p);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#1D2B4E] text-white text-[10px] font-semibold rounded-lg cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Unidad
                          </button>
                        )}
                      </div>
                      {unitsData.unidades.map((u) => (
                        <div
                          key={u.id}
                          onClick={() => onSelectUnit(u)}
                          className="bg-[#F8FAFC] p-2.5 rounded-xl border border-[#DCE2EC] flex items-center justify-between gap-2 text-xs cursor-pointer"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-semibold text-[#1D2B4E] block">
                              {u.codigo}
                            </span>
                            <OrigenProveedorNota
                              origenEquipo={u.origenEquipo}
                              proveedorNombre={u.proveedorNombre}
                              precioProveedor={u.precioProveedor}
                              disponibleParaRenta={u.disponibleParaRenta}
                            />
                            <span className="text-[#686B76] text-[11px]">
                              {u.clienteAsignado ? `Rentado a: ${u.clienteAsignado}` : 'En bodega'}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border shrink-0 ${getUnitStatusBadge(
                              u.estado
                            )}`}
                          >
                            {u.estado}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between pb-1">
                        <span className="text-[11px] font-semibold text-[#1D2B4E]">Lote por cantidad</span>
                        {onAdjustQuantity && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAdjustQuantity(p);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#FDC62B] text-[#1D2B4E] text-[10px] font-bold rounded-lg cursor-pointer"
                          >
                            <Sliders className="w-3 h-3" /> Ajustar
                          </button>
                        )}
                      </div>
                      {unitsData.desglose.lotes?.map((lote) => (
                        <div key={lote.id} className="bg-[#F8FAFC] p-2.5 rounded-lg border border-[#DCE2EC]">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                {lote.codigo}
                              </span>
                              {lote.origenEquipo === 'PROVEEDOR' ? (
                                <OrigenProveedorNota
                                  origenEquipo={lote.origenEquipo}
                                  proveedorNombre={lote.proveedorNombre}
                                  precioProveedor={lote.precioProveedor}
                                  disponibleParaRenta={lote.disponibleParaRenta}
                                />
                              ) : (
                                <span className="block text-[11px] text-[#686B76]">Propio (flota BM)</span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onSelectUnit({
                                  id: lote.id,
                                  codigo: lote.codigo,
                                  marca: p.marca,
                                  modelo: p.nombre,
                                  serie: 'S/N',
                                  estado: 'DISPONIBLE',
                                  categoriaId: lote.categoriaId ?? p.categoriaId,
                                  familia: lote.familia ?? p.familia,
                                  subcategoriaId: lote.subcategoriaId,
                                  modalidadRenta: lote.modalidadRenta ?? p.modalidadRenta,
                                  precioRentaDia: lote.precioRentaDia ?? p.precioDiaA,
                                  precioDiaB: lote.precioDiaB ?? p.precioDiaB,
                                  precioDiaC: lote.precioDiaC ?? p.precioDiaC,
                                  precioRentaHora: lote.precioRentaHora ?? p.precioHoraA,
                                  precioHoraB: lote.precioHoraB ?? p.precioHoraB,
                                  precioHoraC: lote.precioHoraC ?? p.precioHoraC,
                                  minimoHoras: lote.minimoHoras ?? p.minimoHoras,
                                  origenEquipo: lote.origenEquipo,
                                  proveedorNombre: lote.proveedorNombre,
                                  precioProveedor: lote.precioProveedor,
                                  disponibleParaRenta: lote.disponibleParaRenta,
                                })
                              }
                              className="text-[11px] font-semibold text-[#1D2B4E] hover:underline cursor-pointer"
                            >
                              Editar unidad
                            </button>
                          </div>
                        </div>
                      ))}
                      {unitsData.desglose.porCliente.map((c, idx) => (
                        <div key={idx} className="bg-[#F8FAFC] p-2.5 rounded-lg border border-[#DCE2EC]">
                          <div className="flex justify-between font-semibold text-[#1D2B4E]">
                            <span className="truncate">{c.clienteNombre}</span>
                            <span className="font-mono tabular-nums shrink-0">
                              {c.cantidad.toLocaleString('es-NI')} u.
                            </span>
                          </div>
                          <span className="text-[11px] text-[#686B76]">
                            {c.contratoNumero?.startsWith('COT-')
                              ? `Cotización ${c.contratoNumero}`
                              : `Contrato #${c.contratoNumero}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
