import React, { useState, useEffect } from 'react';
import { getEquipments, getCategories } from '../../inventory/services/inventory.api';
import { getEquipmentPeriodAvailability } from '../../availability/services/availability.api';
import type { Equipment, Category } from '../../inventory/types/inventory.types';
import type { EquipmentPeriodStatus } from '../../availability/types/availability.types';
import { Search, X, Package, Calendar, AlertTriangle, Layers } from 'lucide-react';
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
  currentItems?: QuotationLineItemLike[];
}

export const EquipmentSearchModal: React.FC<EquipmentSearchModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  fechaInicioRenta,
  fechaFinRenta,
  currentItems = [],
}) => {
  const [equipments, setEquipments] = useState<(Equipment & Partial<EquipmentPeriodStatus>)[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [loadTrigger, setLoadTrigger] = useState(0);
  const [selectedQtys, setSelectedQtys] = useState<Record<string, number>>({});

  const hasRentalPeriod = Boolean(fechaInicioRenta && fechaFinRenta);

  const diasCalculados = React.useMemo(() => {
    if (!fechaInicioRenta || !fechaFinRenta) return 0;
    const start = new Date(fechaInicioRenta);
    const end = new Date(fechaFinRenta);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) return 0;
    const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : 1;
  }, [fechaInicioRenta, fechaFinRenta]);

  useEffect(() => {
    if (isOpen) {
      const load = async () => {
        setIsLoading(true);
        setApiError(null);
        try {
          const catData = await getCategories();
          setCategories(catData);

          if (hasRentalPeriod && fechaInicioRenta && fechaFinRenta) {
            const periodData = await getEquipmentPeriodAvailability(
              fechaInicioRenta,
              fechaFinRenta,
            );
            // Mapear EquipmentPeriodStatus a Equipment compatible
            const mapped = periodData.map((item) => ({
              id: item.id,
              codigo: item.codigo,
              descripcion: item.descripcion,
              modelo: item.modelo,
              numeroSerie: item.numeroSerie,
              categoriaId: item.categoriaId,
              categoria: { id: item.categoriaId, nombre: item.categoriaNombre || '' } as any,
              subcategoria: item.subcategoriaNombre ? ({ id: '', nombre: item.subcategoriaNombre } as any) : undefined,
              productoId: item.productoId,
              producto: item.productoNombre ? ({ id: item.productoId || '', nombre: item.productoNombre } as any) : undefined,
              marca: item.marcaNombre ? ({ nombre: item.marcaNombre } as any) : undefined,
              tipoControl: item.tipoControl,
              cantidadTotal: item.cantidadTotal,
              cantidadDisponible: item.cantidadDisponibleActual,
              cantidadDisponiblePeriodo: item.cantidadDisponiblePeriodo,
              estado: (item.estadoEquipo || (item.statusPeriodo === 'OCUPADO' ? 'RENTADO' : item.statusPeriodo === 'MANTENIMIENTO' ? 'MANTENIMIENTO' : 'DISPONIBLE')) as Equipment['estado'],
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
              sucursalId: '',
              empresaId: '',
              createdAt: '',
              updatedAt: '',
              origenEquipo: item.origenEquipo,
              proveedorNombre: item.proveedorNombre,
              precioProveedor: item.precioProveedor,
              disponibleParaRenta: item.disponibleParaRenta,
            })) as (Equipment & Partial<EquipmentPeriodStatus>)[];
            setEquipments(mapped);
          } else {
            const eqData = await getEquipments();
            setEquipments(eqData as (Equipment & Partial<EquipmentPeriodStatus>)[]);
          }
        } catch (e: any) {
          console.error('Error cargando inventario o disponibilidad:', e);
          // Fail-closed estricto: limpia equipos y bloquea selección
          setEquipments([]);
          setApiError(
            e?.response?.data?.message ||
            'No fue posible consultar la disponibilidad en tiempo real. Por seguridad operacional (fail-closed), la selección de equipos queda bloqueada hasta reintentar.'
          );
        } finally {
          setIsLoading(false);
        }
      };
      load();
      setSearch('');
      setSelectedCategory('ALL');
      setSelectedQtys({});
    }
  }, [isOpen, hasRentalPeriod, fechaInicioRenta, fechaFinRenta, loadTrigger]);

  if (!isOpen) return null;

  const filtered = equipments.filter((e) => {
    if (e.disponibleParaRenta === false) return false;
    const matchesCategory = selectedCategory === 'ALL' || e.categoria?.id === selectedCategory;
    if (!matchesCategory) return false;
    const q = search.toLowerCase().trim();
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

  const handleEquipmentClick = (
    item: Equipment & Partial<EquipmentPeriodStatus>,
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
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[85vh] relative">
        {/* Cabecera del modal */}
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h3 className="font-black text-slate-800 text-lg">Agregar Equipo o Servicio</h3>
            <p className="text-xs text-slate-500 font-medium">
              Consulta disponibilidad y tarifas de catálogo para la cotización
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Período de Renta Activo */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
          {hasRentalPeriod ? (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-blue-50/80 border border-blue-200/90 rounded-xl px-3 py-2 text-xs">
              <div className="flex items-center gap-2 text-blue-900 font-bold">
                <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  Disponibilidad calculada del{' '}
                  <span className="font-mono text-blue-800 font-black">{fechaInicioRenta}</span> al{' '}
                  <span className="font-mono text-blue-800 font-black">{fechaFinRenta}</span>
                </span>
              </div>
              <span className="text-[11px] font-black bg-blue-100 text-blue-800 px-2.5 py-0.5 rounded-full border border-blue-200">
                {diasCalculados} días de renta
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 bg-blue-50/70 border border-blue-200/80 rounded-xl px-3 py-1.5 text-xs text-blue-900 font-medium">
              <Package className="w-4 h-4 text-blue-600 shrink-0" />
              <span>
                Mostrando catálogo y disponibilidad de inventario en tiempo real.
              </span>
            </div>
          )}
        </div>

        {/* Filtros de Categorías y Buscador */}
        <div className="p-4 border-b border-slate-100 space-y-3">
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
            <button
              onClick={() => setSelectedCategory('ALL')}
              className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors ${
                selectedCategory === 'ALL'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Todos ({equipments.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors ${
                  selectedCategory === cat.id
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat.nombre}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por código, descripción, modelo, serie o marca..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all"
            />
          </div>
        </div>

        {/* Listado de Equipos */}
        <div className="overflow-y-auto flex-1 p-2">
          {apiError ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-red-100 border border-red-200 text-red-600 mx-auto flex items-center justify-center">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="max-w-md mx-auto">
                <h4 className="text-sm font-black text-slate-800">
                  Error de Consulta de Disponibilidad
                </h4>
                <p className="text-xs text-red-600 mt-1 font-medium leading-relaxed">
                  {apiError}
                </p>
                <button
                  type="button"
                  onClick={() => setLoadTrigger((prev) => prev + 1)}
                  className="mt-3 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-colors shadow-xs"
                >
                  Reintentar Consulta
                </button>
              </div>
            </div>
          ) : isLoading ? (
            <div className="p-8 text-center text-slate-500 text-sm">
              Consultando inventario y disponibilidad en tiempo real...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-sm">
              No se encontraron equipos para el criterio seleccionado.
            </div>
          ) : (
            <div className="space-y-1">
              {filtered.map((e) => {
                const estadoStr = String(e.estado || '');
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

                const buttonText = isSerialAlreadyInQuote || cantEnCotizacion >= stockPeriodo
                  ? 'Ya agregado'
                  : 'Sin stock';

                const grupoNombre = e.producto?.nombre || e.categoria?.nombre || (e as any).categoriaNombre;
                const subgrupoNombre = e.subcategoria?.nombre || (e as any).subcategoriaNombre;

                return (
                  <div
                    key={e.id}
                    className={`w-full text-left p-3.5 rounded-2xl transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 border ${
                      isMaint
                        ? 'bg-slate-50 border-slate-200 opacity-60'
                        : isAgotado
                          ? 'bg-red-50/30 border-red-200/80'
                          : yaEnCotizacion
                            ? 'bg-amber-50/20 border-amber-200/80 hover:bg-amber-50/40'
                            : 'bg-white border-slate-100 hover:border-blue-200 hover:bg-blue-50/30'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 pr-2">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                          isMaint
                            ? 'bg-slate-200 border-slate-300 text-slate-500'
                            : isAgotado
                              ? 'bg-red-100 border-red-200 text-red-600'
                              : yaEnCotizacion
                                ? 'bg-amber-100 border-amber-200 text-amber-700'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-600'
                        }`}
                      >
                        <Package className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {e.codigo && (
                            <span className="text-blue-700 font-mono bg-blue-100/80 px-1.5 py-0.5 rounded text-[10px] font-black">
                              {e.codigo}
                            </span>
                          )}

                          {/* BADGE DESTACADO DEL GRUPO / FAMILIA */}
                          {grupoNombre && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-900 font-black text-[10px] border border-indigo-200 shadow-2xs">
                              <Layers className="w-3 h-3 text-indigo-600 shrink-0" />
                              <span>{grupoNombre}</span>
                            </span>
                          )}

                          <span className="font-bold text-slate-800 text-sm truncate">
                            {e.descripcion || `${e.marca?.nombre || ''} ${e.modelo}`}
                          </span>

                          {/* Badge Línea Amarilla vs Cobro Día */}
                          {isYellow ? (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-black text-[9px] border border-amber-300 flex items-center gap-0.5">
                               Línea Amarilla (Por Hora)
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-black text-[9px] border border-slate-200 flex items-center gap-0.5">
                               Por Día
                            </span>
                          )}

                          {/* Insignias de Estado de Disponibilidad */}
                          {isMaint ? (
                            <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-black text-[9px] uppercase border border-slate-300">
                              {estadoStr === 'EN_MANTENIMIENTO' || estadoStr === 'MANTENIMIENTO' ? 'En reparación' : estadoStr === 'BAJA' ? 'Dado de baja' : 'Fuera de servicio'}
                            </span>
                          ) : isAgotado ? (
                            <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-black text-[9px] uppercase border border-red-200">
                               AGOTADO EN PERÍODO
                            </span>
                          ) : yaEnCotizacion ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-black text-[9px] uppercase border border-amber-200">
                               En cotización ({quedan} disponibles)
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-black text-[9px] uppercase border border-emerald-200">
                               {hasRentalPeriod ? 'DISPONIBLE EN PERÍODO' : 'DISPONIBLE'}
                            </span>
                          )}
                        </div>

                        {/* Detalles del equipo y fechas: Stock período · En esta cotización · Quedan */}
                        <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                          {e.marca?.nombre && (
                            <span className="font-semibold text-slate-700">
                              {e.marca.nombre}
                            </span>
                          )}
                          {e.modelo && e.modelo !== 'S/M' && (
                            <span className="font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 text-[11px]">
                              Medida / Modelo: {e.modelo}
                            </span>
                          )}
                          {subgrupoNombre && (
                            <span className="text-indigo-700 text-[10px] font-semibold bg-indigo-50/60 px-1.5 py-0.5 rounded border border-indigo-150">
                              Subgrupo: {subgrupoNombre}
                            </span>
                          )}
                          {e.origenEquipo === 'PROVEEDOR' && (
                            <span className="text-[10px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                              Proveedor: {e.proveedorNombre || 'Sin nombre'}
                              {e.precioProveedor != null ? ` · C$ ${Number(e.precioProveedor).toLocaleString('es-NI')}` : ''}
                            </span>
                          )}
                          {e.numeroSerie && (
                            <span className="font-mono text-[10px] bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 text-slate-600">
                              {e.tipoControl === 'POR_CANTIDAD' ? e.numeroSerie : `Serie: ${e.numeroSerie}`}
                            </span>
                          )}
                          <span className="text-slate-400">|</span>
                          <span className="font-medium text-slate-600">
                            Stock período: <span className="font-black text-slate-800">{stockPeriodo} u.</span>
                            {' · '}En esta cotización: <span className="font-black text-blue-700">{cantEnCotizacion}</span>
                            {' · '}Quedan:{' '}
                            <span
                              className={`font-black ${
                                isAgotado ? 'text-red-600' : yaEnCotizacion ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              {quedan}
                            </span>
                          </span>

                          {/* Fecha estimada de liberación si está ocupado */}
                          {isAgotado && e.fechaEstimadaLiberacion && (
                            <span className="inline-flex items-center gap-1 font-bold text-red-700 bg-red-100/70 px-2 py-0.5 rounded-md text-[10px] border border-red-200">
                              <Calendar className="w-3 h-3 text-red-600" />
                              Liberación est.:{' '}
                              {new Date(e.fechaEstimadaLiberacion).toLocaleDateString('es-NI', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}{' '}
                              <span className="text-[9px] font-normal text-red-600">(sujeta a retorno)</span>
                            </span>
                          )}

                          {/* Motivo de ocupación */}
                          {isAgotado && e.motivoOcupacion && (
                            <span className="text-[10px] text-slate-500 italic">
                              ({e.motivoOcupacion})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex flex-col items-end justify-center">
                      {pDia <= 0 && pHora <= 0 ? (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                          Sin tarifa en catálogo (C$ 0.00)
                        </div>
                      ) : isYellow ? (
                        <>
                          <div className="text-xs sm:text-sm font-black text-amber-900 font-mono">
                            {formatCurrency(pHora)} <span className="text-[10px] text-amber-700 font-medium">/ hr</span>
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                            <span className="font-bold text-slate-700">A:</span> {formatCurrency(pHora)} · <span className="font-bold text-emerald-700">B:</span> {formatCurrency(Number(e.precioHoraB) || Math.round(pHora * 0.85))} · <span className="font-bold text-amber-700">C:</span> {formatCurrency(Number(e.precioHoraC) || Math.round(pHora * 0.75))}
                          </div>
                        </>
                      ) : (
                        <>
                          {pDia > 0 && (
                            <div className="text-xs sm:text-sm font-black text-slate-900 font-mono">
                              {formatCurrency(pDia)} <span className="text-[10px] text-slate-500 font-medium">/ día</span>
                            </div>
                          )}
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                            <span className="font-bold text-slate-700">A:</span> {formatCurrency(pDia)} · <span className="font-bold text-emerald-700">B:</span> {formatCurrency(Number(e.precioDiaB) || Math.round(pDia * 0.85))} · <span className="font-bold text-amber-700">C:</span> {formatCurrency(Number(e.precioDiaC) || Math.round(pDia * 0.75))}
                          </div>
                        </>
                      )}

                      {/* Botones de Acción y Selector de Stock */}
                      <div className="mt-2 flex items-center justify-end gap-2">
                        {isMaint ? (
                          <button
                            type="button"
                            disabled
                            aria-disabled="true"
                            title="Equipo en mantenimiento o fuera de servicio"
                            className="inline-flex items-center justify-center rounded-lg bg-slate-100 border border-slate-200 px-3 py-1.5 text-xs font-black text-slate-400 cursor-not-allowed"
                          >
                            En Mantenimiento
                          </button>
                        ) : isAgotado ? (
                          <div className="flex items-center gap-1.5">
                            {isSerialAlreadyInQuote || (cantEnCotizacion >= stockPeriodo && stockPeriodo > 0) ? (
                              <button
                                type="button"
                                disabled
                                aria-disabled="true"
                                title={tooltipExplanation}
                                className="inline-flex items-center justify-center rounded-lg bg-slate-100 border border-slate-200 px-3 py-1.5 text-xs font-black text-slate-400 cursor-not-allowed"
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
                                  className="inline-flex items-center justify-center rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-400 cursor-not-allowed"
                                >
                                  Sin stock
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleEquipmentClick(e, selectedQtys[e.id] || 1, true)}
                                  title="Sin existencia propia en este período. Cotizar como Renta Externa a Proveedor (quedará pendiente de confirmar disponibilidad antes de generar el contrato)."
                                  className="inline-flex items-center justify-center rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 text-xs font-black shadow-xs transition-colors cursor-pointer"
                                >
                                  + Renta Externa
                                </button>
                              </>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            {!isSerial && quedan > 1 && (
                              <div className="flex items-center border border-slate-200 rounded-lg bg-slate-50 overflow-hidden shadow-2xs">
                                <button
                                  type="button"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setSelectedQtys((prev) => ({
                                      ...prev,
                                      [e.id]: Math.max(1, (prev[e.id] || 1) - 1),
                                    }));
                                  }}
                                  disabled={(selectedQtys[e.id] || 1) <= 1}
                                  className="px-2 py-1 text-slate-600 hover:bg-slate-200 disabled:opacity-30 cursor-pointer font-bold text-xs"
                                  title="Disminuir cantidad"
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  max={quedan}
                                  value={selectedQtys[e.id] || 1}
                                  onClick={(ev) => ev.stopPropagation()}
                                  onChange={(ev) => {
                                    const val = parseInt(ev.target.value, 10);
                                    setSelectedQtys((prev) => ({
                                      ...prev,
                                      [e.id]: isNaN(val) ? 1 : Math.min(quedan, Math.max(1, val)),
                                    }));
                                  }}
                                  className="w-10 text-center text-xs font-mono font-bold bg-transparent outline-none py-0.5"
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
                                  disabled={(selectedQtys[e.id] || 1) >= quedan}
                                  className="px-2 py-1 text-slate-600 hover:bg-slate-200 disabled:opacity-30 cursor-pointer font-bold text-xs"
                                  title="Aumentar cantidad"
                                >
                                  +
                                </button>
                              </div>
                            )}

                            {yaEnCotizacion ? (
                              <button
                                type="button"
                                onClick={() => handleEquipmentClick(e, selectedQtys[e.id] || 1)}
                                title={`Sumar ${selectedQtys[e.id] || 1} unidad(es) a la línea de la cotización (quedan ${quedan} disponibles)`}
                                className="inline-flex items-center justify-center rounded-lg bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white px-3 py-1.5 text-xs font-black shadow-xs transition-colors cursor-pointer"
                              >
                                + Sumar {(selectedQtys[e.id] || 1) > 1 ? `(${selectedQtys[e.id]})` : '1'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleEquipmentClick(e, selectedQtys[e.id] || 1)}
                                title={`Agregar a la cotización (disponibles: ${quedan})`}
                                className="inline-flex items-center justify-center rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white px-3 py-1.5 text-xs font-black shadow-xs transition-colors cursor-pointer"
                              >
                                + Agregar {(selectedQtys[e.id] || 1) > 1 ? `(${selectedQtys[e.id]})` : ''}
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
      </div>
    </div>
  );
};
