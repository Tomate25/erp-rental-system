import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { getCategories } from '../../inventory/services/inventory.api';
import { getEquipmentPeriodAvailability } from '../../availability/services/availability.api';
import type { Equipment, Category } from '../../inventory/types/inventory.types';
import type { EquipmentPeriodStatus } from '../../availability/types/availability.types';
import {
  Search,
  X,
  Package,
  Calendar,
  AlertTriangle,
  Layers,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { formatCurrency } from '../../../shared/utils/formatters';

export interface QuotationLineItemLike {
  equipoId?: string | null;
  productoId?: string | null;
  cantidad?: number | string | null;
  descripcion?: string | null;
  equipo?: Equipment | null;
}

interface EquipmentSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (
    equipment: Equipment,
    cantidad?: number,
    options?: { requiereRentaExterna?: boolean },
  ) => void;
  fechaInicioRenta?: string;
  fechaFinRenta?: string;
  excludeCotizacionId?: string;
  currentItems?: QuotationLineItemLike[];
}

type AvailabilityFilter =
  | 'ALL'
  | 'AVAILABLE'
  | 'QUOTED'
  | 'IN_USE'
  | 'MAINTENANCE'
  | 'OUT_OF_STOCK';

type EnrichedEquipment = Equipment & Partial<EquipmentPeriodStatus>;

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const EquipmentSearchModal: React.FC<EquipmentSearchModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  fechaInicioRenta,
  fechaFinRenta,
  excludeCotizacionId,
  currentItems = [],
}) => {
  const [equipments, setEquipments] = useState<EnrichedEquipment[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('ALL');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [loadTrigger, setLoadTrigger] = useState(0);
  const [selectedQtys, setSelectedQtys] = useState<Record<string, number>>({});

  const hasRentalPeriod = Boolean(fechaInicioRenta && fechaFinRenta);

  const diasCalculados = useMemo(() => {
    if (!fechaInicioRenta || !fechaFinRenta) return 0;
    const start = new Date(fechaInicioRenta);
    const end = new Date(fechaFinRenta);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) return 0;
    const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : 1;
  }, [fechaInicioRenta, fechaFinRenta]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      const load = async () => {
        setIsLoading(true);
        setApiError(null);
        try {
          const catData = await getCategories();
          setCategories(catData);

          const nowDate = new Date();
          const defaultEnd = new Date(nowDate);
          defaultEnd.setDate(defaultEnd.getDate() + 30);
          const effectiveStart =
            hasRentalPeriod && fechaInicioRenta ? fechaInicioRenta : formatLocalDate(nowDate);
          const effectiveEnd =
            hasRentalPeriod && fechaFinRenta ? fechaFinRenta : formatLocalDate(defaultEnd);

          const periodData = await getEquipmentPeriodAvailability(
            effectiveStart,
            effectiveEnd,
            undefined,
            excludeCotizacionId,
          );
          // Mapear EquipmentPeriodStatus a Equipment compatible preservando el desglose real
          const mapped = periodData.map((item) => ({
            id: item.id,
            codigo: item.codigo,
            descripcion: item.descripcion,
            modelo: item.modelo,
            numeroSerie: item.numeroSerie,
            categoriaId: item.categoriaId,
            categoria: { id: item.categoriaId, nombre: item.categoriaNombre || '' } as any,
            subcategoria: item.subcategoriaNombre
              ? ({ id: '', nombre: item.subcategoriaNombre } as any)
              : undefined,
            productoId: item.productoId,
            producto: item.productoNombre
              ? ({ id: item.productoId || '', nombre: item.productoNombre } as any)
              : undefined,
            marca: item.marcaNombre ? ({ nombre: item.marcaNombre } as any) : undefined,
            tipoControl: item.tipoControl,
            cantidadTotal: item.cantidadTotal,
            cantidadDisponible: item.cantidadDisponibleActual,
            cantidadDisponiblePeriodo: item.cantidadDisponiblePeriodo,
            estado: (item.estadoEquipo ||
              (item.statusPeriodo === 'OCUPADO'
                ? 'RENTADO'
                : item.statusPeriodo === 'MANTENIMIENTO'
                  ? 'MANTENIMIENTO'
                  : 'DISPONIBLE')) as Equipment['estado'],
            estadoEquipo: item.estadoEquipo,
            precioRentaDia: item.precioRentaDia,
            precioRentaHora: item.precioRentaHora,
            precioDiaB: item.precioDiaB,
            precioDiaC: item.precioDiaC,
            precioHoraB: item.precioHoraB,
            precioHoraC: item.precioHoraC,
            modalidadRenta: item.modalidadRenta,
            isLineaAmarilla: item.isLineaAmarilla,
            statusPeriodo: item.statusPeriodo,
            isAvailable: item.isAvailable,
            fechaEstimadaLiberacion: item.fechaEstimadaLiberacion,
            motivoOcupacion: item.motivoOcupacion,
            unidadesEnUso: item.unidadesEnUso ?? 0,
            unidadesEnCotizacion: item.unidadesEnCotizacion ?? 0,
            unidadesEnMantenimiento: item.unidadesEnMantenimiento ?? 0,
            enMantenimientoProgramado: Boolean(item.enMantenimientoProgramado),
            detalleUso: item.detalleUso ?? [],
            detalleCotizaciones: item.detalleCotizaciones ?? [],
            detalleMantenimiento: item.detalleMantenimiento ?? [],
            sucursalId: '',
            empresaId: '',
            createdAt: '',
            updatedAt: '',
            origenEquipo: item.origenEquipo,
            proveedorNombre: item.proveedorNombre,
            precioProveedor: item.precioProveedor,
            disponibleParaRenta: item.disponibleParaRenta,
          })) as EnrichedEquipment[];
          setEquipments(mapped);
        } catch (e: any) {
          console.error('Error cargando inventario o disponibilidad:', e);
          // Fail-closed estricto: limpia equipos y bloquea selección
          setEquipments([]);
          setApiError(
            e?.response?.data?.message ||
              'No fue posible consultar la disponibilidad en tiempo real. Por seguridad operacional (fail-closed), la selección de equipos queda bloqueada hasta reintentar.',
          );
        } finally {
          setIsLoading(false);
        }
      };
      load();
      setSearch('');
      setSelectedCategory('ALL');
      setAvailabilityFilter('ALL');
      setSelectedQtys({});
    }
  }, [isOpen, hasRentalPeriod, fechaInicioRenta, fechaFinRenta, excludeCotizacionId, loadTrigger]);

  const computeStatus = useCallback(
    (e: EnrichedEquipment) => {
      const estadoStr = String(e.estadoEquipo || e.estado || '');
      const isMaint =
        e.statusPeriodo === 'MANTENIMIENTO' ||
        estadoStr === 'MANTENIMIENTO' ||
        estadoStr === 'EN_MANTENIMIENTO' ||
        estadoStr === 'FUERA_DE_SERVICIO' ||
        estadoStr === 'BAJA';

      const stockPeriodo =
        e.cantidadDisponiblePeriodo !== undefined
          ? Math.max(0, Number(e.cantidadDisponiblePeriodo) || 0)
          : Math.max(0, Number(e.cantidadDisponible) || 0);

      const cantEnCotizacion = (currentItems || [])
        .filter((it) => it.equipoId === e.id || (e.productoId && it.productoId === e.productoId))
        .reduce((sum, it) => sum + (Number(it.cantidad) || 0), 0);

      const quedan = Math.max(0, stockPeriodo - cantEnCotizacion);
      const isSerial = e.tipoControl
        ? e.tipoControl === 'SERIALIZADO'
        : Boolean(e.numeroSerie && (e.cantidadTotal ?? 1) <= 1);
      const yaEnCotizacion = cantEnCotizacion > 0;
      const isAgotado = stockPeriodo <= 0 || quedan <= 0;

      const unidadesEnUso = Number(e.unidadesEnUso) || 0;
      const unidadesEnOtrasCotizaciones = Number(e.unidadesEnCotizacion) || 0;
      const unidadesEnMantenimiento = Number(e.unidadesEnMantenimiento) || 0;
      const enMantenimientoProgramado = Boolean(e.enMantenimientoProgramado);
      const isPhysicallyInUse = [
        'RENTADO',
        'DESPACHADO',
        'EN_ALQUILER',
        'RESERVADO',
        'RETORNO',
        'EN_RETORNO',
      ].includes(estadoStr);
      const hasUsage = unidadesEnUso > 0 || (isPhysicallyInUse && !isMaint);
      const hasOtherQuotes = unidadesEnOtrasCotizaciones > 0;
      const hasPartialCommitments =
        !isMaint &&
        !isAgotado &&
        (hasUsage || hasOtherQuotes || unidadesEnMantenimiento > 0 || enMantenimientoProgramado);

      return {
        estadoStr,
        isMaint,
        stockPeriodo,
        cantEnCotizacion,
        quedan,
        isSerial,
        yaEnCotizacion,
        isAgotado,
        unidadesEnUso,
        unidadesEnOtrasCotizaciones,
        unidadesEnMantenimiento,
        enMantenimientoProgramado,
        isPhysicallyInUse,
        hasUsage,
        hasOtherQuotes,
        hasPartialCommitments,
      };
    },
    [currentItems],
  );

  const rentableEquipments = useMemo(
    () => equipments.filter((e) => e.disponibleParaRenta !== false),
    [equipments],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const eq of rentableEquipments) {
      const catId = eq.categoria?.id || eq.categoriaId;
      if (catId) {
        counts[catId] = (counts[catId] || 0) + 1;
      }
    }
    return counts;
  }, [rentableEquipments]);

  const visibleCategories = useMemo(
    () => categories.filter((cat) => (categoryCounts[cat.id] || 0) > 0),
    [categories, categoryCounts],
  );

  const baseFiltered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return rentableEquipments.filter((e) => {
      const catId = e.categoria?.id || e.categoriaId;
      const matchesCategory = selectedCategory === 'ALL' || catId === selectedCategory;
      if (!matchesCategory) return false;
      if (!q) return true;
      const catName = (e.categoria?.nombre || (e as any).categoriaNombre || '').toLowerCase();
      const prodName = (e.producto?.nombre || (e as any).productoNombre || '').toLowerCase();
      const subcatName = (e.subcategoria?.nombre || (e as any).subcategoriaNombre || '').toLowerCase();
      return (
        (e.descripcion && e.descripcion.toLowerCase().includes(q)) ||
        (e.modelo && e.modelo.toLowerCase().includes(q)) ||
        (e.codigo && e.codigo.toLowerCase().includes(q)) ||
        (e.numeroSerie && e.numeroSerie.toLowerCase().includes(q)) ||
        (e.marca?.nombre && e.marca.nombre.toLowerCase().includes(q)) ||
        catName.includes(q) ||
        prodName.includes(q) ||
        subcatName.includes(q)
      );
    });
  }, [rentableEquipments, selectedCategory, search]);

  const {
    availableInBase,
    quotedInBase,
    inUseInBase,
    maintInBase,
    outOfStockInBase,
  } = useMemo(() => {
    let available = 0;
    let quoted = 0;
    let inUse = 0;
    let maint = 0;
    let outOfStock = 0;
    for (const item of baseFiltered) {
      const s = computeStatus(item);
      if (!s.isMaint && !s.isAgotado) available += 1;
      if (s.yaEnCotizacion || s.hasOtherQuotes) quoted += 1;
      if (s.hasUsage) inUse += 1;
      if (s.isMaint || s.unidadesEnMantenimiento > 0 || s.enMantenimientoProgramado) maint += 1;
      if (s.isMaint || s.isAgotado) outOfStock += 1;
    }
    return {
      availableInBase: available,
      quotedInBase: quoted,
      inUseInBase: inUse,
      maintInBase: maint,
      outOfStockInBase: outOfStock,
    };
  }, [baseFiltered, computeStatus]);

  const filtered = useMemo(() => {
    if (availabilityFilter === 'ALL') return baseFiltered;
    return baseFiltered.filter((item) => {
      const s = computeStatus(item);
      switch (availabilityFilter) {
        case 'AVAILABLE':
          return !s.isMaint && !s.isAgotado;
        case 'QUOTED':
          return s.yaEnCotizacion || s.hasOtherQuotes;
        case 'IN_USE':
          return s.hasUsage;
        case 'MAINTENANCE':
          return s.isMaint || s.unidadesEnMantenimiento > 0 || s.enMantenimientoProgramado;
        case 'OUT_OF_STOCK':
          return s.isMaint || s.isAgotado;
        default:
          return true;
      }
    });
  }, [baseFiltered, availabilityFilter, computeStatus]);

  const availableInFiltered = useMemo(() => {
    return filtered.reduce((acc, item) => {
      const { isMaint, isAgotado } = computeStatus(item);
      return acc + (!isMaint && !isAgotado ? 1 : 0);
    }, 0);
  }, [filtered, computeStatus]);

  if (!isOpen) return null;

  const handleEquipmentClick = (
    item: EnrichedEquipment,
    cantidad = 1,
    asExternalRental = false,
  ) => {
    const estadoStr = String(item.estado || '');
    const isMaint =
      item.statusPeriodo === 'MANTENIMIENTO' ||
      estadoStr === 'MANTENIMIENTO' ||
      estadoStr === 'EN_MANTENIMIENTO' ||
      estadoStr === 'FUERA_DE_SERVICIO' ||
      estadoStr === 'BAJA';

    if (isMaint) {
      return;
    }

    const stockPeriodo =
      item.cantidadDisponiblePeriodo !== undefined
        ? item.cantidadDisponiblePeriodo
        : item.cantidadDisponible;

    const cantEnCotizacion = (currentItems || [])
      .filter((it) => it.equipoId === item.id || (item.productoId && it.productoId === item.productoId))
      .reduce((sum, it) => sum + (Number(it.cantidad) || 0), 0);

    const quedan = Math.max(0, stockPeriodo - cantEnCotizacion);

    if (asExternalRental) {
      const isSerial = item.tipoControl
        ? item.tipoControl === 'SERIALIZADO'
        : Boolean(item.numeroSerie && (item.cantidadTotal ?? 1) <= 1);
      if (isSerial && cantEnCotizacion >= 1) return;
      onSelect(item as Equipment, isSerial ? 1 : Math.max(1, cantidad), {
        requiereRentaExterna: true,
      });
      onClose();
      return;
    }

    // Sin marcar renta externa: bloquea si no quedan unidades en el período
    if (quedan <= 0) {
      return;
    }

    // Disponible: seleccionar con la cantidad indicada
    onSelect(item as Equipment, Math.min(cantidad, quedan));
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="equipment-search-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="bg-white w-full max-w-5xl rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-2xl overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[88vh] relative">
        {/* Header Unificado */}
        <div className="bg-[#F8FAFC] border-b border-[#E5E8EE] px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
              <Package className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="equipment-search-modal-title"
                className="text-base sm:text-lg font-bold text-[#1D2B4E] tracking-tight truncate"
              >
                Agregar Equipo o Servicio
              </h3>
              <p className="text-xs text-[#686B76] mt-0.5">
                Consulta disponibilidad en tiempo real y tarifas de catálogo para la cotización
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador de equipos"
            title="Cerrar (Esc)"
            className="p-1.5 rounded-xl text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Período de Renta Activo */}
        <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-[#E5E8EE] shrink-0">
          {hasRentalPeriod ? (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#EEF2F8] border border-[#DCE2EC] rounded-xl px-3.5 py-2 text-xs text-[#1D2B4E]">
              <div className="flex items-center gap-2 font-medium">
                <Calendar className="w-4 h-4 text-[#1D2B4E] shrink-0" />
                <span>
                  Disponibilidad calculada del{' '}
                  <span className="font-mono font-semibold text-[#1D2B4E]">{fechaInicioRenta}</span> al{' '}
                  <span className="font-mono font-semibold text-[#1D2B4E]">{fechaFinRenta}</span>
                </span>
              </div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#1D2B4E] text-[#FDC62B] text-[11px] font-semibold tabular-nums">
                {diasCalculados} {diasCalculados === 1 ? 'día' : 'días'} de renta
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 bg-[#EEF2F8] border border-[#DCE2EC] rounded-xl px-3.5 py-2 text-xs text-[#1D2B4E] font-medium">
              <Package className="w-4 h-4 text-[#1D2B4E] shrink-0" />
              <span>
                Sin fechas de renta seleccionadas: mostrando disponibilidad en tiempo real de los próximos 30 días (cotizaciones activas, equipos en uso y mantenimiento).
              </span>
            </div>
          )}
        </div>

        {/* Controles de Búsqueda y Filtros en 2 Filas Compactas */}
        <div className="px-4 sm:px-6 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE] space-y-2.5 shrink-0">
          {/* Fila 1: Buscador + Filtro Rápido de Disponibilidad */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#686B76] pointer-events-none" />
              <input
                type="text"
                autoFocus
                placeholder="Buscar por código, descripción, categoría, modelo, serie o marca..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-9 py-2 bg-white border border-[#DCE2EC] rounded-xl text-xs sm:text-sm text-[#1D2B4E] placeholder-[#686B76] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpiar búsqueda"
                  title="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Filtro rápido segmentado de disponibilidad */}
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white border border-[#DCE2EC] shrink-0">
              {(
                [
                  { id: 'ALL', label: 'Todos', count: baseFiltered.length, dot: null, pillCls: 'bg-[#EEF2F8] text-[#1D2B4E]' },
                  { id: 'AVAILABLE', label: 'Disponibles', count: availableInBase, dot: 'bg-emerald-500', pillCls: 'bg-emerald-50 text-emerald-700' },
                  { id: 'QUOTED', label: 'En cotización', count: quotedInBase, dot: 'bg-amber-500', pillCls: 'bg-amber-50 text-amber-700' },
                  { id: 'IN_USE', label: 'En uso', count: inUseInBase, dot: 'bg-rose-500', pillCls: 'bg-rose-50 text-rose-700' },
                  { id: 'MAINTENANCE', label: 'Mantenimiento', count: maintInBase, dot: 'bg-orange-500', pillCls: 'bg-orange-50 text-orange-700' },
                  { id: 'OUT_OF_STOCK', label: 'Sin stock', count: outOfStockInBase, dot: 'bg-red-500', pillCls: 'bg-red-50 text-red-700' },
                ] as const
              ).map((opt) => {
                const active = availabilityFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAvailabilityFilter(opt.id)}
                    className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? 'bg-[#1D2B4E] text-white'
                        : 'text-[#686B76] hover:text-[#1D2B4E]'
                    }`}
                  >
                    {opt.dot && <span className={`w-1.5 h-1.5 rounded-full ${opt.dot} shrink-0`} />}
                    <span>{opt.label}</span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums ${
                        active ? 'bg-white/15 text-[#FDC62B]' : opt.pillCls
                      }`}
                    >
                      {opt.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fila 2: Pills de Categorías con scroll horizontal limpio */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-hide">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer tabular-nums ${
                selectedCategory === 'ALL'
                  ? 'bg-[#1D2B4E] text-white border-[#1D2B4E]'
                  : 'bg-white text-[#4A5568] border-[#DCE2EC] hover:border-[#1D2B4E]/50 hover:text-[#1D2B4E]'
              }`}
            >
              <span>Todas las categorías</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                  selectedCategory === 'ALL'
                    ? 'bg-white/15 text-[#FDC62B]'
                    : 'bg-[#EEF2F8] text-[#1D2B4E]'
                }`}
              >
                {rentableEquipments.length}
              </span>
            </button>
            {visibleCategories.map((cat) => {
              const count = categoryCounts[cat.id] || 0;
              const isActive = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer tabular-nums ${
                    isActive
                      ? 'bg-[#1D2B4E] text-white border-[#1D2B4E]'
                      : 'bg-white text-[#4A5568] border-[#DCE2EC] hover:border-[#1D2B4E]/50 hover:text-[#1D2B4E]'
                  }`}
                >
                  <span>{cat.nombre}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      isActive ? 'bg-white/15 text-[#FDC62B]' : 'bg-[#EEF2F8] text-[#1D2B4E]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Listado de Equipos */}
        <div className="overflow-y-auto flex-1 p-3 sm:p-5 bg-[#F4F6F9]">
          {apiError ? (
            <div className="p-10 text-center rounded-xl border border-red-200 bg-white space-y-3 max-w-lg mx-auto my-4">
              <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-200 text-red-600 mx-auto flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[#1D2B4E]">
                  Error de Consulta de Disponibilidad
                </h4>
                <p className="text-xs text-red-700 mt-1 leading-relaxed">{apiError}</p>
              </div>
              <button
                type="button"
                onClick={() => setLoadTrigger((prev) => prev + 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reintentar Consulta</span>
              </button>
            </div>
          ) : isLoading ? (
            <div className="p-12 text-center flex flex-col items-center justify-center gap-2.5 text-xs text-[#686B76]">
              <Loader2 className="w-5 h-5 text-[#1D2B4E] animate-spin" />
              <span>Consultando inventario y disponibilidad en tiempo real...</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center rounded-xl border border-dashed border-[#DCE2EC] bg-white space-y-2.5">
              <div className="w-10 h-10 mx-auto rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] flex items-center justify-center text-[#1D2B4E]">
                <Package className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#1D2B4E]">
                  No se encontraron equipos para el criterio seleccionado
                </p>
                <p className="text-xs text-[#686B76] mt-0.5">
                  Prueba limpiando el texto de búsqueda o cambiando el filtro de disponibilidad o categoría.
                </p>
              </div>
              {(search || selectedCategory !== 'ALL' || availabilityFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setSelectedCategory('ALL');
                    setAvailabilityFilter('ALL');
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-[#1D2B4E] bg-[#EEF2F8] hover:bg-[#DCE2EC] transition-colors cursor-pointer"
                >
                  Restablecer filtros
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filtered.map((e) => {
                const {
                  estadoStr,
                  isMaint,
                  stockPeriodo,
                  cantEnCotizacion,
                  quedan,
                  isSerial,
                  yaEnCotizacion,
                  isAgotado,
                  unidadesEnUso,
                  unidadesEnOtrasCotizaciones,
                  unidadesEnMantenimiento,
                  enMantenimientoProgramado,
                  hasUsage,
                  hasOtherQuotes,
                  hasPartialCommitments,
                } = computeStatus(e);

                const detalleUso = e.detalleUso || [];
                const detalleCotizaciones = e.detalleCotizaciones || [];
                const detalleMantenimiento = e.detalleMantenimiento || [];

                const pDia = Number(e.precioRentaDia) || 0;
                const pHora =
                  Number(e.precioRentaHora) || (pDia > 0 ? Math.round((pDia / 8) * 100) / 100 : 0);
                const isYellow =
                  e.isLineaAmarilla === true ||
                  e.categoria?.isLineaAmarilla === true ||
                  (typeof e.codigo === 'string' && e.codigo.startsWith('08-')) ||
                  e.modalidadRenta === 'SOLO_HORA';

                const isSerialAlreadyInQuote = isSerial && cantEnCotizacion >= 1;
                const tooltipExplanation = isSerialAlreadyInQuote
                  ? 'Este equipo con número de serie ya está incluido en la cotización'
                  : stockPeriodo <= 0
                    ? 'No hay stock disponible para las fechas seleccionadas'
                    : `Ya agregaste la totalidad del stock disponible para este período (${stockPeriodo} u.)`;

                const buttonText =
                  isSerialAlreadyInQuote || cantEnCotizacion >= stockPeriodo
                    ? 'Ya agregado'
                    : 'Sin stock';

                const grupoNombre =
                  e.producto?.nombre || e.categoria?.nombre || (e as any).categoriaNombre;
                const subgrupoNombre = e.subcategoria?.nombre || (e as any).subcategoriaNombre;

                const currentQty = selectedQtys[e.id] || 1;

                return (
                  <div
                    key={e.id}
                    className={`w-full text-left p-3.5 sm:p-4 rounded-xl transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 border ${
                      isMaint
                        ? 'bg-[#F8FAFC] border-[#E5E8EE] opacity-75'
                        : isAgotado
                          ? 'bg-white border-red-200/80'
                          : yaEnCotizacion
                            ? 'bg-amber-50/25 border-amber-200 hover:border-amber-300'
                            : 'bg-white border-[#DCE2EC] hover:border-[#1D2B4E]/60 hover:shadow-2xs'
                    }`}
                  >
                    {/* Columna Izquierda: Identidad + Metadatos + Disponibilidad */}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      {/* Fila superior compacta: Código + Nombre + Estado */}
                      <div className="flex flex-wrap items-center gap-2">
                        {e.codigo && (
                          <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] shrink-0">
                            {e.codigo}
                          </span>
                        )}

                        <span className="font-semibold text-sm text-[#1D2B4E] leading-snug">
                          {e.descripcion || `${e.marca?.nombre || ''} ${e.modelo}`}
                        </span>

                        {isMaint ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-50 text-orange-800 border border-orange-200 shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                            {estadoStr === 'BAJA'
                              ? 'Dado de baja'
                              : estadoStr === 'FUERA_DE_SERVICIO'
                                ? 'Fuera de servicio'
                                : 'Mantenimiento'}
                          </span>
                        ) : isAgotado ? (
                          yaEnCotizacion && stockPeriodo > 0 && cantEnCotizacion >= stockPeriodo ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              En esta cotización
                            </span>
                          ) : hasOtherQuotes && !hasUsage ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                              En otra cotización
                            </span>
                          ) : hasUsage ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                              En uso / Rentado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                              Sin stock
                            </span>
                          )
                        ) : hasPartialCommitments ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0 tabular-nums">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            Parcial ({quedan} disp.)
                          </span>
                        ) : yaEnCotizacion ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 shrink-0 tabular-nums">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            En esta cotización ({quedan} disp.)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                            Disponible
                          </span>
                        )}

                        {!isMaint && hasUsage && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 shrink-0 tabular-nums">
                            En uso: {unidadesEnUso || 1}
                          </span>
                        )}

                        {hasOtherQuotes && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0 tabular-nums">
                            Otras cotiz.: {unidadesEnOtrasCotizaciones}
                          </span>
                        )}

                        {!isMaint && (unidadesEnMantenimiento > 0 || enMantenimientoProgramado) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-50 text-orange-700 border border-orange-200 shrink-0 tabular-nums">
                            {unidadesEnMantenimiento > 0
                              ? `En taller: ${unidadesEnMantenimiento}`
                              : 'Mant. programado'}
                          </span>
                        )}
                      </div>

                      {/* Fila media: Metadatos limpios */}
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#686B76]">
                        {grupoNombre && (
                          <span className="inline-flex items-center gap-1 text-[#1D2B4E] font-medium">
                            <Layers className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                            <span>
                              {grupoNombre}
                              {subgrupoNombre ? ` · ${subgrupoNombre}` : ''}
                            </span>
                          </span>
                        )}

                        {e.marca?.nombre && (
                          <span className="inline-flex items-center gap-1">
                            <span className="text-[#DCE2EC]">•</span>
                            <span className="font-medium text-[#4A5568]">{e.marca.nombre}</span>
                          </span>
                        )}

                        {e.modelo && e.modelo !== 'S/M' && (
                          <span className="inline-flex items-center gap-1">
                            <span className="text-[#DCE2EC]">•</span>
                            <span>Modelo: {e.modelo}</span>
                          </span>
                        )}

                        {e.numeroSerie && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#4A5568]">
                            <span className="text-[#DCE2EC] font-sans">•</span>
                            <span>
                              {e.tipoControl === 'POR_CANTIDAD'
                                ? e.numeroSerie
                                : `Serie: ${e.numeroSerie}`}
                            </span>
                          </span>
                        )}

                        {e.origenEquipo === 'PROVEEDOR' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#E5E8EE] text-[11px] text-[#4A5568] tabular-nums">
                            Proveedor: {e.proveedorNombre || 'Sin nombre'}
                            {e.precioProveedor != null
                              ? ` · ${formatCurrency(Number(e.precioProveedor))}`
                              : ''}
                          </span>
                        )}

                        {isYellow ? (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-medium">
                            Por Hora · Línea Amarilla
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#F8FAFC] text-[#686B76] border border-[#E5E8EE] text-[11px] font-medium">
                            Por Día
                          </span>
                        )}
                      </div>

                      {/* Fila inferior: Stock, compromisos activos y fecha estimada de liberación */}
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#686B76] tabular-nums">
                        <span>
                          Total:{' '}
                          <span className="font-semibold text-[#1D2B4E]">{e.cantidadTotal ?? stockPeriodo}</span>
                          {' · '}Stock período:{' '}
                          <span className="font-semibold text-[#1D2B4E]">{stockPeriodo}</span>
                          {' · '}En esta cotiz.:{' '}
                          <span className="font-semibold text-[#1D2B4E]">{cantEnCotizacion}</span>
                          {' · '}Quedan:{' '}
                          <span
                            className={`font-semibold ${
                              isAgotado
                                ? 'text-red-700'
                                : yaEnCotizacion || hasPartialCommitments
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {quedan}
                          </span>
                        </span>

                        {detalleUso.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-medium">
                            En uso: {detalleUso.slice(0, 2).join(', ')}
                            {detalleUso.length > 2 ? ` (+${detalleUso.length - 2} más)` : ''}
                          </span>
                        )}

                        {detalleCotizaciones.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-medium">
                            En cotización: {detalleCotizaciones.slice(0, 2).join(', ')}
                            {detalleCotizaciones.length > 2
                              ? ` (+${detalleCotizaciones.length - 2} más)`
                              : ''}
                          </span>
                        )}

                        {detalleMantenimiento.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-50 border border-orange-200 text-orange-800 text-[11px] font-medium">
                            Mantenimiento: {detalleMantenimiento.slice(0, 2).join(', ')}
                            {detalleMantenimiento.length > 2
                              ? ` (+${detalleMantenimiento.length - 2} más)`
                              : ''}
                          </span>
                        )}

                        {(isAgotado || hasUsage || hasOtherQuotes) && e.fechaEstimadaLiberacion && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-[11px] font-medium">
                            <Calendar className="w-3 h-3 text-red-600 shrink-0" />
                            <span>
                              Liberación est.:{' '}
                              {new Date(e.fechaEstimadaLiberacion).toLocaleDateString('es-NI', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}{' '}
                              <span className="text-[10px] text-red-600/90">(sujeta a retorno)</span>
                            </span>
                          </span>
                        )}

                        {isAgotado &&
                          detalleUso.length === 0 &&
                          detalleCotizaciones.length === 0 &&
                          detalleMantenimiento.length === 0 &&
                          e.motivoOcupacion && (
                            <span className="text-[11px] text-[#686B76] italic">
                              ({e.motivoOcupacion})
                            </span>
                          )}
                      </div>
                    </div>

                    {/* Columna Derecha: Tarifas C$ + Controles de Cantidad y Acción */}
                    <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-3 pt-2.5 sm:pt-0 border-t sm:border-t-0 sm:border-l border-[#E5E8EE] sm:pl-4 shrink-0 sm:min-w-[230px]">
                      {/* Bloque de Tarifa */}
                      <div className="text-left sm:text-right">
                        {pDia <= 0 && pHora <= 0 ? (
                          <div className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold tabular-nums">
                            Sin tarifa en catálogo (C$ 0.00)
                          </div>
                        ) : isYellow ? (
                          <>
                            <div className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                              {formatCurrency(pHora)}{' '}
                              <span className="text-[11px] font-normal text-[#686B76]">/ hr</span>
                            </div>
                            <div className="text-[11px] text-[#686B76] tabular-nums mt-0.5">
                              <span className="font-semibold text-[#1D2B4E]">A:</span>{' '}
                              {formatCurrency(pHora)} ·{' '}
                              <span className="font-semibold text-emerald-700">B:</span>{' '}
                              {formatCurrency(Number(e.precioHoraB) || Math.round(pHora * 0.85))} ·{' '}
                              <span className="font-semibold text-amber-700">C:</span>{' '}
                              {formatCurrency(Number(e.precioHoraC) || Math.round(pHora * 0.75))}
                            </div>
                          </>
                        ) : (
                          <>
                            {pDia > 0 && (
                              <div className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                                {formatCurrency(pDia)}{' '}
                                <span className="text-[11px] font-normal text-[#686B76]">/ día</span>
                              </div>
                            )}
                            <div className="text-[11px] text-[#686B76] tabular-nums mt-0.5">
                              <span className="font-semibold text-[#1D2B4E]">A:</span>{' '}
                              {formatCurrency(pDia)} ·{' '}
                              <span className="font-semibold text-emerald-700">B:</span>{' '}
                              {formatCurrency(Number(e.precioDiaB) || Math.round(pDia * 0.85))} ·{' '}
                              <span className="font-semibold text-amber-700">C:</span>{' '}
                              {formatCurrency(Number(e.precioDiaC) || Math.round(pDia * 0.75))}
                            </div>
                          </>
                        )}
                      </div>

                      {/* Bloque de Acción + Cantidad */}
                      <div className="flex items-center justify-end gap-1.5 shrink-0">
                        {isMaint ? (
                          <button
                            type="button"
                            disabled
                            aria-disabled="true"
                            title="Equipo en mantenimiento o fuera de servicio"
                            className="inline-flex items-center justify-center rounded-lg bg-[#EEF2F8] border border-[#DCE2EC] px-3 py-1.5 text-xs font-semibold text-[#686B76] cursor-not-allowed"
                          >
                            En Mantenimiento
                          </button>
                        ) : isAgotado ? (
                          <div className="flex items-center gap-1.5">
                            {isSerialAlreadyInQuote ||
                            (cantEnCotizacion >= stockPeriodo && stockPeriodo > 0) ? (
                              <button
                                type="button"
                                disabled
                                aria-disabled="true"
                                title={tooltipExplanation}
                                className="inline-flex items-center justify-center rounded-lg bg-[#EEF2F8] border border-[#DCE2EC] px-3 py-1.5 text-xs font-semibold text-[#686B76] cursor-not-allowed"
                              >
                                {buttonText}
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled
                                  aria-disabled="true"
                                  title={tooltipExplanation}
                                  className="hidden sm:inline-flex items-center justify-center rounded-lg bg-[#EEF2F8] border border-[#DCE2EC] px-2.5 py-1.5 text-[11px] font-semibold text-[#686B76] cursor-not-allowed"
                                >
                                  Sin stock
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleEquipmentClick(e, currentQty, true)}
                                  title="Sin existencia propia en este período. Cotizar como Renta Externa a Proveedor (quedará pendiente de confirmar disponibilidad antes de generar el contrato)."
                                  className="inline-flex items-center justify-center rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                                >
                                  + Renta Externa
                                </button>
                              </>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            {!isSerial && quedan > 1 && (
                              <div className="flex items-center border border-[#DCE2EC] rounded-lg bg-[#F8FAFC] overflow-hidden">
                                <button
                                  type="button"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setSelectedQtys((prev) => ({
                                      ...prev,
                                      [e.id]: Math.max(1, (prev[e.id] || 1) - 1),
                                    }));
                                  }}
                                  disabled={currentQty <= 1}
                                  className="px-2 py-1 text-[#1D2B4E] hover:bg-[#EEF2F8] disabled:opacity-35 cursor-pointer font-semibold text-xs transition-colors"
                                  title="Disminuir cantidad"
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  max={quedan}
                                  value={currentQty}
                                  onClick={(ev) => ev.stopPropagation()}
                                  onChange={(ev) => {
                                    const val = parseInt(ev.target.value, 10);
                                    setSelectedQtys((prev) => ({
                                      ...prev,
                                      [e.id]: isNaN(val) ? 1 : Math.min(quedan, Math.max(1, val)),
                                    }));
                                  }}
                                  className="w-10 text-center text-xs font-semibold text-[#1D2B4E] bg-transparent outline-none py-0.5 tabular-nums"
                                  title="Unidades a cotizar"
                                />
                                <button
                                  type="button"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setSelectedQtys((prev) => ({
                                      ...prev,
                                      [e.id]: Math.min(quedan, (prev[e.id] || 1) + 1),
                                    }));
                                  }}
                                  disabled={currentQty >= quedan}
                                  className="px-2 py-1 text-[#1D2B4E] hover:bg-[#EEF2F8] disabled:opacity-35 cursor-pointer font-semibold text-xs transition-colors"
                                  title="Aumentar cantidad"
                                >
                                  +
                                </button>
                              </div>
                            )}

                            {yaEnCotizacion ? (
                              <button
                                type="button"
                                onClick={() => handleEquipmentClick(e, currentQty)}
                                title={`Sumar ${currentQty} unidad(es) a la línea de la cotización (quedan ${quedan} disponibles)`}
                                className="inline-flex items-center justify-center rounded-lg bg-[#FDC62B] hover:bg-[#EAB308] text-[#1D2B4E] px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer tabular-nums"
                              >
                                + Sumar {currentQty > 1 ? `(${currentQty})` : '1'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleEquipmentClick(e, currentQty)}
                                title={`Agregar a la cotización (disponibles: ${quedan})`}
                                className="inline-flex items-center justify-center rounded-lg bg-[#1D2B4E] hover:bg-[#14203C] text-white px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer tabular-nums"
                              >
                                + Agregar {currentQty > 1 ? `(${currentQty})` : ''}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Discreto */}
        <div className="px-4 sm:px-6 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#686B76] tabular-nums">
            <span>
              Mostrando <span className="font-semibold text-[#1D2B4E]">{filtered.length}</span> de{' '}
              <span className="font-semibold text-[#1D2B4E]">{rentableEquipments.length}</span> equipos
            </span>
            <span className="text-[#DCE2EC]">•</span>
            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
              {availableInFiltered} {availableInFiltered === 1 ? 'disponible' : 'disponibles'} en esta vista
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-precision-outline !py-2 !px-4 !text-xs cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
