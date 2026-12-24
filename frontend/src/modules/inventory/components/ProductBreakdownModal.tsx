import React, { useState, useEffect, useMemo, useId } from 'react';
import type {
  GroupedProduct,
  ProductUnitsResponse,
  SerialUnitItem,
} from '../types/grouped-inventory.types';
import { StatusChips } from './StatusChips';
import { OrigenProveedorNota } from './OrigenEquipoFields';
import { OccupancyBar } from './OccupancyBar';
import { formatCurrency } from '../../../shared/utils/formatters';
import {
  X,
  Plus,
  Sliders,
  Layers,
  Search,
  Package,
  Clock,
  User,
  ShieldCheck,
  Building2,
  Calendar,
  Info,
  Tag,
  ChevronRight,
} from 'lucide-react';

export interface ProductBreakdownModalProps {
  product: GroupedProduct | null;
  unitsData?: ProductUnitsResponse;
  isLoadingUnits?: boolean;
  isOpen: boolean;
  onClose: () => void;
  onSelectUnit: (unit: SerialUnitItem | { codigo: string; nombre: string; productoId: string }) => void;
  onAddSerialUnit?: (product: GroupedProduct) => void;
  onAdjustQuantity?: (product: GroupedProduct) => void;
  onOpenPricingModal?: (product: GroupedProduct) => void;
}

const inputCls =
  'w-full text-sm sm:text-xs px-3 py-2 rounded-lg border border-[#DCE2EC] bg-white text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] transition-colors';

export const ProductBreakdownModal: React.FC<ProductBreakdownModalProps> = ({
  product,
  unitsData,
  isLoadingUnits = false,
  isOpen,
  onClose,
  onSelectUnit,
  onAddSerialUnit,
  onAdjustQuantity,
  onOpenPricingModal,
}) => {
  const titleId = useId();
  const [filterQuery, setFilterQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    setFilterQuery('');
    setStatusFilter('ALL');
  }, [product?.productoId]);

  const filteredSerialUnits = useMemo(() => {
    if (!unitsData || unitsData.tipoControl !== 'SERIALIZADO') return [];
    let list = unitsData.unidades;
    if (statusFilter !== 'ALL') {
      list = list.filter((u) => u.estado === statusFilter);
    }
    if (filterQuery.trim()) {
      const q = filterQuery.toLowerCase().trim();
      list = list.filter(
        (u) =>
          u.codigo.toLowerCase().includes(q) ||
          (u.serie && u.serie.toLowerCase().includes(q)) ||
          (u.modelo && u.modelo.toLowerCase().includes(q)) ||
          (u.clienteAsignado && u.clienteAsignado.toLowerCase().includes(q)) ||
          (u.contratoNumero && u.contratoNumero.toLowerCase().includes(q))
      );
    }
    return list;
  }, [unitsData, statusFilter, filterQuery]);

  if (!isOpen || !product) return null;

  const isSerialized = product.tipoControl === 'SERIALIZADO';
  const isHourly = product.tarifa === 'HORA';

  const modalidad =
    product.modalidadRenta ?? (isHourly ? 'SOLO_HORA' : 'SOLO_DIA');
  const modalidadLabel =
    modalidad === 'DIA_Y_HORA'
      ? 'Tarifa Día y Hora'
      : modalidad === 'SOLO_HORA'
      ? 'Tarifa por Hora'
      : 'Tarifa por Día';
  const hasHourPrices =
    Number(product.precioHoraA || 0) > 0 ||
    product.precioHoraB != null ||
    product.precioHoraC != null;

  const getUnitStatusMeta = (estado: string) => {
    switch (estado) {
      case 'DISPONIBLE':
        return {
          label: 'Disponible',
          badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          dot: 'bg-emerald-600',
        };
      case 'ALQUILADO':
        return {
          label: 'Alquilado',
          badge: 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]',
          dot: 'bg-[#1D2B4E]',
        };
      case 'RESERVADO':
        return {
          label: 'Reservado',
          badge: 'bg-amber-50 text-amber-700 border-amber-200',
          dot: 'bg-amber-500',
        };
      case 'EN_REPARACION':
        return {
          label: 'En reparación',
          badge: 'bg-red-50 text-red-700 border-red-200',
          dot: 'bg-red-600',
        };
      case 'BAJA':
        return {
          label: 'De baja',
          badge: 'bg-[#F4F6F9] text-[#686B76] border-[#DCE2EC]',
          dot: 'bg-[#686B76]',
        };
      default:
        return {
          label: estado,
          badge: 'bg-[#F4F6F9] text-[#686B76] border-[#DCE2EC]',
          dot: 'bg-[#686B76]',
        };
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1D2B4E]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-t-2xl sm:rounded-xl border border-[#DCE2EC] shadow-xl w-full sm:max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* ENCABEZADO BM NAVY + BORDE GOLD */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#1D2B4E] border-b-2 border-[#FDC62B] text-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider bg-[#FDC62B] text-[#1D2B4E]">
                {isSerialized ? 'Serializado (1 u./serie)' : 'Por Cantidad (Lote)'}
              </span>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white/10 text-white/90 border border-white/15">
                {product.familia}
              </span>
              {product.marca && product.marca !== 'N/D' && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white/10 text-white/85 border border-white/15">
                  {product.marca}
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white/10 text-[#FDC62B] border border-white/15">
                {isHourly ? <Clock className="w-3 h-3" /> : <Layers className="w-3 h-3" />}
                <span>{modalidadLabel}</span>
              </span>
            </div>

            <h2 id={titleId} className="text-base sm:text-lg font-bold text-white tracking-tight truncate">
              {product.nombre}
            </h2>
            <p className="text-[11px] text-white/75">
              Desglose completo de existencias, asignaciones operativas en obra y trazabilidad de flota.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            aria-label="Cerrar desglose"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CUERPO SCROLLABLE */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1 text-xs text-[#1D2B4E] bg-[#F4F6F9]/40">
          {/* RESUMEN DE FLOTA Y TARIFAS VIGENTES */}
          <section className="bg-white rounded-xl border border-[#DCE2EC] p-4 space-y-3.5 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#EEF2F8] border border-[#DCE2EC] text-[#1D2B4E] rounded-xl flex items-center justify-center shrink-0">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                    Total en Flota
                  </span>
                  <div className="text-lg sm:text-xl font-bold text-[#1D2B4E] tabular-nums tracking-tight">
                    {product.total.toLocaleString('es-NI')}{' '}
                    <span className="text-xs font-medium text-[#686B76]">unidades</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onOpenPricingModal && (
                  <button
                    type="button"
                    onClick={() => onOpenPricingModal(product)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-[#F4F6F9] text-[#1D2B4E] border border-[#DCE2EC] text-xs font-semibold rounded-lg transition-colors"
                    title="Configurar y editar tarifas A, B y C"
                  >
                    <Tag className="w-3.5 h-3.5 text-[#1D2B4E]" />
                    <span>Tarifas A/B/C</span>
                  </button>
                )}

                {isSerialized ? (
                  onAddSerialUnit && (
                    <button
                      type="button"
                      onClick={() => onAddSerialUnit(product)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Unidad</span>
                    </button>
                  )
                ) : (
                  onAdjustQuantity && (
                    <button
                      type="button"
                      onClick={() => onAdjustQuantity(product)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#FDC62B] hover:bg-[#EAB308] text-[#1D2B4E] text-xs font-bold rounded-lg transition-colors"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Ajustar Stock / Lote</span>
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Tarifas Vigentes A, B y C */}
            <div className="pt-3 border-t border-[#E5E8EE] space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  <Tag className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0" />
                  <span>Tarifas por Día (C$/día)</span>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center">
                  <span
                    className="px-2.5 py-1 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-[11px] font-semibold font-mono tabular-nums text-center"
                    title="Precio A por día (Regular)"
                  >
                    A: {formatCurrency(product.precioDiaA || 0)}
                  </span>
                  <span
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold font-mono tabular-nums text-center"
                    title="Precio B por día (> 8 días)"
                  >
                    B: {product.precioDiaB != null ? formatCurrency(Number(product.precioDiaB)) : 'Sin definir'}
                  </span>
                  <span
                    className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold font-mono tabular-nums text-center"
                    title="Precio C por día (Especial)"
                  >
                    C: {product.precioDiaC != null ? formatCurrency(Number(product.precioDiaC)) : 'Sin definir'}
                  </span>
                </div>
              </div>

              {(hasHourPrices || isHourly) && (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                    <Clock className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0" />
                    <span>Tarifas por Hora (C$/hr)</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center">
                    <span
                      className="px-2.5 py-1 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-[11px] font-semibold font-mono tabular-nums text-center"
                      title="Precio A por hora (Regular)"
                    >
                      A: {product.precioHoraA != null ? formatCurrency(Number(product.precioHoraA)) : 'Sin definir'}
                    </span>
                    <span
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold font-mono tabular-nums text-center"
                      title="Precio B por hora (> 8 días)"
                    >
                      B: {product.precioHoraB != null ? formatCurrency(Number(product.precioHoraB)) : 'Sin definir'}
                    </span>
                    <span
                      className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold font-mono tabular-nums text-center"
                      title="Precio C por hora (Especial)"
                    >
                      C: {product.precioHoraC != null ? formatCurrency(Number(product.precioHoraC)) : 'Sin definir'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Chips y barra de ocupación */}
            <div className="pt-3 border-t border-[#E5E8EE] space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <StatusChips counts={product.porEstado} compact={false} />
                <span className="text-xs font-semibold text-[#1D2B4E] tabular-nums">
                  {product.porcentajeOcupacion}% ocupación activa
                </span>
              </div>
              <OccupancyBar
                counts={product.porEstado}
                total={product.total}
                rentedPercentage={product.porcentajeRentado}
              />
            </div>
          </section>

          {/* DESGLOSE POR TIPO DE CONTROL */}
          {isLoadingUnits ? (
            <div className="py-12 text-center text-[#686B76] bg-white rounded-xl border border-[#DCE2EC] space-y-2.5">
              <div className="w-7 h-7 border-2 border-[#1D2B4E] border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-medium">Cargando inventario detallado de {product.nombre}...</p>
            </div>
          ) : isSerialized ? (
            /* 1. EQUIPOS SERIALIZADOS */
            <section className="space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#1D2B4E] tabular-nums">
                    Listado de Unidades Físicas (
                    {unitsData?.tipoControl === 'SERIALIZADO' ? unitsData.unidades.length : 0})
                  </h3>
                  <p className="text-[11px] text-[#686B76]">
                    Selecciona una unidad para consultar su ficha técnica e historial operativo.
                  </p>
                </div>

                {/* Filtros */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="relative sm:w-52">
                    <Search className="w-3.5 h-3.5 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Buscar código, serie o cliente..."
                      value={filterQuery}
                      onChange={(e) => setFilterQuery(e.target.value)}
                      className={`${inputCls} pl-8`}
                    />
                  </div>

                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className={`${inputCls} sm:w-44 font-medium`}
                    aria-label="Filtrar unidades por estado"
                  >
                    <option value="ALL">Todos los estados</option>
                    <option value="DISPONIBLE">Disponibles</option>
                    <option value="ALQUILADO">Alquilados</option>
                    <option value="RESERVADO">Reservados</option>
                    <option value="EN_REPARACION">En Reparación</option>
                    <option value="BAJA">De Baja</option>
                  </select>
                </div>
              </div>

              {filteredSerialUnits.length > 0 ? (
                <>
                  {/* Tabla escritorio */}
                  <div className="hidden md:block bg-white rounded-xl border border-[#DCE2EC] overflow-hidden shadow-2xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold text-[#686B76] uppercase tracking-wider">
                            <th scope="col" className="py-2.5 px-3.5">Código</th>
                            <th scope="col" className="py-2.5 px-3.5">Serie</th>
                            <th scope="col" className="py-2.5 px-3.5">Origen</th>
                            <th scope="col" className="py-2.5 px-3.5 text-center">Estado</th>
                            <th scope="col" className="py-2.5 px-3.5">Ubicación / Asignación</th>
                            <th scope="col" className="py-2.5 px-3.5">Contrato</th>
                            <th scope="col" className="py-2.5 px-3.5">Devolución</th>
                            <th scope="col" className="py-2.5 px-3 text-right">Ficha</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E8EE]">
                          {filteredSerialUnits.map((u) => {
                            const statusMeta = getUnitStatusMeta(u.estado);
                            return (
                              <tr
                                key={u.id}
                                onClick={() => onSelectUnit(u)}
                                className="hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                              >
                                <td className="py-2.5 px-3.5 font-mono font-semibold text-[#1D2B4E] tabular-nums">
                                  {u.codigo}
                                </td>
                                <td className="py-2.5 px-3.5 font-mono text-[11px] text-[#4A5568] tabular-nums">
                                  {u.serie || 'S/N'}
                                </td>
                                <td className="py-2.5 px-3.5">
                                  {u.origenEquipo === 'PROVEEDOR' ? (
                                    <OrigenProveedorNota
                                      origenEquipo={u.origenEquipo}
                                      proveedorNombre={u.proveedorNombre}
                                      precioProveedor={u.precioProveedor}
                                      disponibleParaRenta={u.disponibleParaRenta}
                                    />
                                  ) : (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#F4F6F9] text-[#4A5568] border border-[#DCE2EC]">
                                      Propio (BM)
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3.5 text-center">
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusMeta.badge}`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                                    {statusMeta.label}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3.5">
                                  {u.clienteAsignado ? (
                                    <span className="inline-flex items-center gap-1.5 text-[#1D2B4E] font-semibold">
                                      <User className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                                      <span className="truncate max-w-[180px]" title={u.clienteAsignado}>
                                        {u.clienteAsignado}
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                      <span>Bodega Central</span>
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3.5 font-mono text-[11px] font-semibold text-[#1D2B4E] tabular-nums">
                                  {u.contratoNumero ? `#${u.contratoNumero}` : '—'}
                                </td>
                                <td className="py-2.5 px-3.5 font-mono text-[11px] text-[#686B76] tabular-nums">
                                  {u.fechaDevolucion || '—'}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onSelectUnit(u);
                                    }}
                                    className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors"
                                    title="Ver Ficha Técnica"
                                    aria-label={`Ver ficha técnica de ${u.codigo}`}
                                  >
                                    <Info className="w-4 h-4" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Tarjetas móvil */}
                  <div className="md:hidden space-y-2.5">
                    {filteredSerialUnits.map((u) => {
                      const statusMeta = getUnitStatusMeta(u.estado);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => onSelectUnit(u)}
                          className="w-full text-left bg-white p-3.5 rounded-xl border border-[#DCE2EC] hover:border-[#1D2B4E]/40 active:bg-[#F8FAFC] transition-colors space-y-2.5 shadow-2xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-[#1D2B4E] text-sm tabular-nums">
                              {u.codigo}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusMeta.badge}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                              {statusMeta.label}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                            <div>
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                                Serie
                              </span>
                              <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums">
                                {u.serie || 'S/N'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                                Ubicación
                              </span>
                              <span className="font-medium text-[#1D2B4E] truncate block">
                                {u.clienteAsignado || 'Bodega Central'}
                              </span>
                            </div>

                            {u.contratoNumero && (
                              <div>
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                                  Contrato
                                </span>
                                <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums">
                                  #{u.contratoNumero}
                                </span>
                              </div>
                            )}
                            {u.fechaDevolucion && (
                              <div>
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                                  Devolución
                                </span>
                                <span className="font-mono text-[#4A5568] tabular-nums">
                                  {u.fechaDevolucion}
                                </span>
                              </div>
                            )}

                            {u.origenEquipo === 'PROVEEDOR' && (
                              <div className="col-span-2 pt-1 border-t border-[#E5E8EE]">
                                <OrigenProveedorNota
                                  origenEquipo={u.origenEquipo}
                                  proveedorNombre={u.proveedorNombre}
                                  precioProveedor={u.precioProveedor}
                                  disponibleParaRenta={u.disponibleParaRenta}
                                />
                              </div>
                            )}
                          </div>

                          <div className="pt-2 border-t border-[#E5E8EE] flex items-center justify-between text-[11px] font-semibold text-[#1D2B4E]">
                            <span>Ver ficha técnica</span>
                            <ChevronRight className="w-3.5 h-3.5 text-[#686B76]" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="p-8 text-center text-[#686B76] bg-white rounded-xl border border-[#DCE2EC]">
                  No se encontraron unidades con los filtros seleccionados.
                </div>
              )}
            </section>
          ) : (
            /* 2. ARTÍCULOS POR CANTIDAD (LOTES) */
            <div className="space-y-5">
              {/* KPIs compactos de existencias */}
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[#1D2B4E]">Desglose de Stock del Lote</h3>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white border border-emerald-200 px-3.5 py-3 rounded-xl">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 block">
                      En Bodega
                    </span>
                    <span className="text-lg font-bold font-mono text-emerald-700 tabular-nums block mt-0.5">
                      {(product.porEstado.DISPONIBLE || 0).toLocaleString('es-NI')}
                    </span>
                    <span className="text-[11px] text-[#686B76] block">Listos para despachar</span>
                  </div>

                  <div className="bg-white border border-[#DCE2EC] px-3.5 py-3 rounded-xl">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E] block">
                      En Obra
                    </span>
                    <span className="text-lg font-bold font-mono text-[#1D2B4E] tabular-nums block mt-0.5">
                      {(product.porEstado.ALQUILADO || 0).toLocaleString('es-NI')}
                    </span>
                    <span className="text-[11px] text-[#686B76] block">Alquilados en obra</span>
                  </div>

                  <div className="bg-white border border-amber-200 px-3.5 py-3 rounded-xl">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 block">
                      Reservados
                    </span>
                    <span className="text-lg font-bold font-mono text-amber-700 tabular-nums block mt-0.5">
                      {(product.porEstado.RESERVADO || 0).toLocaleString('es-NI')}
                    </span>
                    <span className="text-[11px] text-[#686B76] block">Cotización o contrato</span>
                  </div>

                  <div className="bg-white border border-red-200 px-3.5 py-3 rounded-xl">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-red-700 block">
                      Mantenimiento
                    </span>
                    <span className="text-lg font-bold font-mono text-red-700 tabular-nums block mt-0.5">
                      {(product.porEstado.EN_REPARACION || 0).toLocaleString('es-NI')}
                    </span>
                    <span className="text-[11px] text-[#686B76] block">Revisión o limpieza</span>
                  </div>
                </div>
              </section>

              {/* Origen del lote */}
              {unitsData?.tipoControl === 'POR_CANTIDAD' &&
                unitsData.desglose.lotes &&
                unitsData.desglose.lotes.length > 0 && (
                  <section className="space-y-2">
                    <h3 className="text-sm font-semibold text-[#1D2B4E]">Origen del Lote</h3>
                    <div className="space-y-2">
                      {unitsData.desglose.lotes.map((lote) => (
                        <div
                          key={lote.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-[#DCE2EC] rounded-xl px-3.5 py-2.5"
                        >
                          <div>
                            <span className="font-mono font-semibold text-[#1D2B4E] text-xs tabular-nums">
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
                                marca: product.marca,
                                modelo: product.nombre,
                                serie: 'S/N',
                                estado: 'DISPONIBLE',
                                categoriaId: lote.categoriaId ?? product.categoriaId,
                                familia: lote.familia ?? product.familia,
                                subcategoriaId: lote.subcategoriaId,
                                modalidadRenta: lote.modalidadRenta ?? product.modalidadRenta,
                                precioRentaDia: lote.precioRentaDia ?? product.precioDiaA,
                                precioDiaB: lote.precioDiaB ?? product.precioDiaB,
                                precioDiaC: lote.precioDiaC ?? product.precioDiaC,
                                precioRentaHora: lote.precioRentaHora ?? product.precioHoraA,
                                precioHoraB: lote.precioHoraB ?? product.precioHoraB,
                                precioHoraC: lote.precioHoraC ?? product.precioHoraC,
                                minimoHoras: lote.minimoHoras ?? product.minimoHoras,
                                origenEquipo: lote.origenEquipo,
                                proveedorNombre: lote.proveedorNombre,
                                precioProveedor: lote.precioProveedor,
                                disponibleParaRenta: lote.disponibleParaRenta,
                              })
                            }
                            className="inline-flex items-center justify-center px-3 py-1.5 text-[11px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] hover:bg-[#DCE2EC]/70 rounded-lg border border-[#DCE2EC] transition-colors self-start sm:self-center"
                          >
                            Editar unidad (precios / familia / origen)
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

              {/* Asignaciones activas por cliente */}
              <section className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-[#E5E8EE] pb-2">
                  <h3 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2 tabular-nums">
                    <Building2 className="w-4 h-4 text-[#1D2B4E]" />
                    <span>
                      Asignaciones Activas por Cliente (
                      {unitsData?.tipoControl === 'POR_CANTIDAD'
                        ? unitsData.desglose.porCliente.length
                        : 0}
                      )
                    </span>
                  </h3>
                  <span className="text-[11px] text-[#686B76]">
                    Cotizaciones y contratos con este artículo asignado
                  </span>
                </div>

                {unitsData &&
                unitsData.tipoControl === 'POR_CANTIDAD' &&
                unitsData.desglose.porCliente.length > 0 ? (
                  <>
                    {/* Tabla escritorio */}
                    <div className="hidden md:block bg-white rounded-xl border border-[#DCE2EC] overflow-hidden shadow-2xs">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold text-[#686B76] uppercase tracking-wider">
                            <th scope="col" className="py-2.5 px-3.5">Cliente</th>
                            <th scope="col" className="py-2.5 px-3.5">Documento</th>
                            <th scope="col" className="py-2.5 px-3.5 text-center">Estado</th>
                            <th scope="col" className="py-2.5 px-3.5">F. Devolución</th>
                            <th scope="col" className="py-2.5 px-3.5 text-right">Cantidad</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E8EE]">
                          {unitsData.desglose.porCliente.map((c, idx) => {
                            const isReservado =
                              c.estado === 'RESERVADO' ||
                              c.contratoNumero?.includes('Cotización') ||
                              c.contratoNumero?.includes('Reservado') ||
                              c.contratoNumero?.startsWith('COT-');
                            return (
                              <tr key={idx} className="hover:bg-[#F8FAFC] transition-colors">
                                <td className="py-2.5 px-3.5 font-semibold text-[#1D2B4E]">
                                  {c.clienteNombre}
                                </td>
                                <td className="py-2.5 px-3.5 font-mono text-[11px] font-semibold text-[#4A5568] tabular-nums">
                                  {c.contratoNumero?.startsWith('COT-')
                                    ? `Cotización ${c.contratoNumero}`
                                    : `Contrato #${c.contratoNumero}`}
                                </td>
                                <td className="py-2.5 px-3.5 text-center">
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                      isReservado
                                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                                        : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                                    }`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${
                                        isReservado ? 'bg-amber-500' : 'bg-[#1D2B4E]'
                                      }`}
                                    />
                                    {isReservado ? 'Reservado' : 'En obra'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3.5 font-mono text-[11px] text-[#686B76] tabular-nums">
                                  {c.fechaDevolucion || 'Indefinido'}
                                </td>
                                <td className="py-2.5 px-3.5 text-right font-mono font-bold text-[#1D2B4E] tabular-nums">
                                  {c.cantidad.toLocaleString('es-NI')} u.
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Tarjetas móvil */}
                    <div className="md:hidden space-y-2.5">
                      {unitsData.desglose.porCliente.map((c, idx) => {
                        const isReservado =
                          c.estado === 'RESERVADO' ||
                          c.contratoNumero?.includes('Cotización') ||
                          c.contratoNumero?.includes('Reservado') ||
                          c.contratoNumero?.startsWith('COT-');
                        return (
                          <div
                            key={idx}
                            className={`p-3.5 rounded-xl border space-y-2 ${
                              isReservado
                                ? 'bg-amber-50/40 border-amber-200'
                                : 'bg-white border-[#DCE2EC]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span
                                  className="font-semibold text-[#1D2B4E] text-xs block truncate"
                                  title={c.clienteNombre}
                                >
                                  {c.clienteNombre}
                                </span>
                                <span className="text-[11px] font-mono font-semibold text-[#4A5568] tabular-nums">
                                  {c.contratoNumero?.startsWith('COT-')
                                    ? `Cotización ${c.contratoNumero}`
                                    : `Contrato #${c.contratoNumero}`}
                                </span>
                              </div>
                              <span className="px-2 py-0.5 rounded-md font-mono font-bold text-xs tabular-nums bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] shrink-0">
                                {c.cantidad.toLocaleString('es-NI')} u.
                              </span>
                            </div>

                            <div className="pt-2 border-t border-[#E5E8EE] flex items-center justify-between text-[11px] text-[#686B76]">
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Calendar className="w-3 h-3" />
                                Dev: {c.fechaDevolucion || 'Indefinido'}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                  isReservado
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                                }`}
                              >
                                {isReservado ? 'Reservado' : 'En obra'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3 text-emerald-800">
                    <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-xs block">Todo el stock disponible en bodega</span>
                      <span className="text-[11px] text-emerald-700">
                        Actualmente no hay contratos activos con unidades retenidas. Todas las{' '}
                        <strong className="tabular-nums">{product.total.toLocaleString('es-NI')}</strong> unidades
                        están listas para entrega inmediata.
                      </span>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>

        {/* PIE DEL MODAL */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="text-[11px] text-[#686B76] text-center sm:text-left truncate">
            <span>BM Construcciones · Inventario</span>
            <span className="mx-1.5 text-[#DCE2EC]">|</span>
            <span>
              ID: <code className="font-mono text-[#1D2B4E]">{product.productoId}</code>
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {!isSerialized && onAdjustQuantity && (
              <button
                type="button"
                onClick={() => onAdjustQuantity(product)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#FDC62B] hover:bg-[#EAB308] text-[#1D2B4E] font-bold text-xs rounded-lg transition-colors"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Ajustar Cantidad</span>
              </button>
            )}

            {isSerialized && onAddSerialUnit && (
              <button
                type="button"
                onClick={() => onAddSerialUnit(product)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#1D2B4E] hover:bg-[#14203C] text-white font-semibold text-xs rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar Unidad</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white hover:bg-[#F4F6F9] text-[#1D2B4E] border border-[#DCE2EC] font-semibold text-xs rounded-lg transition-colors"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
