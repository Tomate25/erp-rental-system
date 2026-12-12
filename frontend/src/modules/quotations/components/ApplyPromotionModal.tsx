import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  X,
  Sparkles,
  Tag,
  Layers,
  Clock,
  Calendar,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Trash2,
  TrendingDown,
  Loader2,
} from 'lucide-react';
import type { Promocion, PromocionItem } from '../../promotions/types/promotion.types';
import { getPromotions } from '../../promotions/services/promotions.api';
import type { StockDisponibilidadReferencia } from '../validators/quotation.validator';

interface ApplyPromotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPromotion: (promotion: Promocion) => void;
  onRemovePromotion?: () => void;
  selectedPromotionId?: string;
  diasRenta?: number;
  periodAvailability?: Record<string, StockDisponibilidadReferencia>;
}

type VigenciaStatus = 'VIGENTE' | 'PROGRAMADA' | 'VENCIDA';

const formatCordobas = (value: number | string | null | undefined): string => {
  const num = Number(value) || 0;
  return `C$ ${num.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const parseDateOnly = (dateStr?: string | null): Date | null => {
  if (!dateStr) return null;
  const isoPart = String(dateStr).split('T')[0];
  const parts = isoPart.split('-').map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};

const getVigenciaStatus = (
  fechaInicio?: string | null,
  fechaFin?: string | null,
): VigenciaStatus => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = parseDateOnly(fechaInicio);
  const end = parseDateOnly(fechaFin);

  if (end && end < today) return 'VENCIDA';
  if (start && start > today) return 'PROGRAMADA';
  return 'VIGENTE';
};

const formatDateShort = (dateStr?: string | null): string => {
  const d = parseDateOnly(dateStr);
  if (!d) return '';
  return d.toLocaleDateString('es-NI', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const getItemCatalogRate = (
  item: PromocionItem,
  tipoCobro: 'POR_DIA' | 'POR_HORA',
): number => {
  if (tipoCobro === 'POR_HORA') {
    const horaEq = Number(item.equipo?.precioRentaHora) || 0;
    if (horaEq > 0) return horaEq;
    const diaBase =
      Number(item.equipo?.precioRentaDia) ||
      Number(item.producto?.precioRentaDia) ||
      0;
    if (diaBase > 0) return diaBase / 8;
    return Number(item.precioUnitarioSugerido) || 0;
  }

  return (
    Number(item.equipo?.precioRentaDia) ||
    Number(item.producto?.precioRentaDia) ||
    Number(item.precioUnitarioSugerido) ||
    0
  );
};

export const ApplyPromotionModal: React.FC<ApplyPromotionModalProps> = ({
  isOpen,
  onClose,
  onSelectPromotion,
  onRemovePromotion,
  selectedPromotionId,
  diasRenta = 1,
  periodAvailability = {},
}) => {
  const [promotions, setPromotions] = useState<Promocion[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmConflictPromoId, setConfirmConflictPromoId] = useState<string | null>(null);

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
      setIsLoading(true);
      setConfirmConflictPromoId(null);
      setSearch('');
      getPromotions({ activo: true })
        .then((data) => {
          setPromotions(data || []);
          setError(null);
        })
        .catch((err) => {
          setError(err.message || 'Error al cargar promociones');
        })
        .finally(() => setIsLoading(false));
    }
  }, [isOpen]);

  const filteredPromotions = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return promotions;
    return promotions.filter((promo) => {
      const matchesMeta =
        promo.codigo.toLowerCase().includes(q) ||
        promo.nombre.toLowerCase().includes(q) ||
        (promo.descripcion && promo.descripcion.toLowerCase().includes(q));
      if (matchesMeta) return true;
      return (promo.items || []).some((item) => {
        const eqDesc = (item.equipo?.descripcion || '').toLowerCase();
        const eqMod = (item.equipo?.modelo || '').toLowerCase();
        const prodName = (item.producto?.nombre || '').toLowerCase();
        const notes = (item.notas || '').toLowerCase();
        return (
          eqDesc.includes(q) ||
          eqMod.includes(q) ||
          prodName.includes(q) ||
          notes.includes(q)
        );
      });
    });
  }, [promotions, search]);

  const vigentesCount = useMemo(
    () =>
      promotions.filter(
        (promo) => getVigenciaStatus(promo.fechaInicio, promo.fechaFin) === 'VIGENTE',
      ).length,
    [promotions],
  );

  if (!isOpen) return null;

  const currentPromo = promotions.find((p) => p.id === selectedPromotionId);
  const hasAvailabilityData = Boolean(
    periodAvailability && Object.keys(periodAvailability).length > 0,
  );

  const handleApplyPromo = (promo: Promocion, hasConflict: boolean) => {
    if (hasConflict && confirmConflictPromoId !== promo.id) {
      setConfirmConflictPromoId(promo.id);
      return;
    }
    setConfirmConflictPromoId(null);
    onSelectPromotion(promo);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-promotion-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="relative w-full max-w-4xl bg-white border border-[#DCE2EC] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[88vh]">
        {/* Header Unificado */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-[#E5E8EE] bg-[#F8FAFC] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="apply-promotion-modal-title"
                className="text-base sm:text-lg font-bold text-[#1D2B4E] tracking-tight truncate"
              >
                Promociones y Combos Disponibles
              </h2>
              <p className="text-xs text-[#686B76] mt-0.5">
                Selecciona un combo para aplicar automáticamente los equipos y su tarifa preferencial, o retira la promoción activa.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar diálogo de promociones"
            className="p-1.5 rounded-xl text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer shrink-0"
            title="Cerrar (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Buscador Rápido de Combos */}
        <div className="px-4 sm:px-6 py-3 border-b border-[#E5E8EE] bg-white shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#686B76] pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar combo por código, nombre o equipo incluido..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-9 py-2 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-xs sm:text-sm text-[#1D2B4E] placeholder-[#686B76] focus:bg-white focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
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
        </div>

        {/* Banner de Promoción Activa */}
        {selectedPromotionId && (
          <div className="mx-4 sm:mx-6 mt-3.5 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="text-xs">
                <span className="font-medium text-emerald-800">Combo actualmente aplicado: </span>
                <span className="font-semibold text-[#1D2B4E]">
                  {currentPromo?.nombre || 'Promoción activa'}
                </span>
              </div>
            </div>
            {onRemovePromotion && (
              <button
                type="button"
                onClick={() => {
                  onRemovePromotion();
                  onClose();
                }}
                className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Quitar Promoción</span>
              </button>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-[#F4F6F9]">
          {error && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {isLoading ? (
            <div className="p-12 text-center flex flex-col items-center justify-center gap-2.5 text-xs text-[#686B76]">
              <Loader2 className="w-5 h-5 text-[#1D2B4E] animate-spin" />
              <span>Cargando paquetes y promociones vigentes...</span>
            </div>
          ) : promotions.length === 0 ? (
            <div className="p-12 text-center rounded-xl border border-dashed border-[#DCE2EC] bg-white">
              <div className="w-10 h-10 mx-auto mb-2.5 rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-[#1D2B4E]" />
              </div>
              <p className="text-sm font-semibold text-[#1D2B4E]">
                No hay promociones activas registradas
              </p>
              <p className="text-xs text-[#686B76] mt-1">
                Puedes registrar nuevos combos desde el módulo de Promociones en el menú principal.
              </p>
            </div>
          ) : filteredPromotions.length === 0 ? (
            <div className="p-10 text-center rounded-xl border border-dashed border-[#DCE2EC] bg-white space-y-2.5">
              <div className="w-10 h-10 mx-auto rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] flex items-center justify-center text-[#1D2B4E]">
                <Search className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#1D2B4E]">
                  No se encontraron combos coincidentes
                </p>
                <p className="text-xs text-[#686B76] mt-0.5">
                  Sin resultados para &ldquo;{search.trim()}&rdquo;.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSearch('')}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#1D2B4E] bg-[#EEF2F8] hover:bg-[#DCE2EC] transition-colors cursor-pointer"
              >
                Limpiar búsqueda
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredPromotions.map((promo) => {
                const isSelected = selectedPromotionId === promo.id;
                const precioComboNum = Number(promo.precioCombo) || 0;
                const tipoCobro = promo.tipoCobro || 'POR_DIA';
                const unitLabel = tipoCobro === 'POR_HORA' ? 'hora' : 'día';
                const meetsMinDays = diasRenta >= (promo.diasMinimos || 1);

                const vigencia = getVigenciaStatus(promo.fechaInicio, promo.fechaFin);
                const isUnavailableByDate = vigencia === 'VENCIDA' || vigencia === 'PROGRAMADA';

                // Cálculo tarifa catálogo individual vs tarifa combo
                const precioCatalogo = (promo.items || []).reduce((acc, it) => {
                  const tarifa = getItemCatalogRate(it, tipoCobro);
                  return acc + tarifa * (Number(it.cantidad) || 1);
                }, 0);
                const ahorro = Math.max(0, precioCatalogo - precioComboNum);
                const porcentajeAhorro =
                  precioCatalogo > 0 && ahorro > 0
                    ? Math.round((ahorro / precioCatalogo) * 100)
                    : 0;

                // Evaluar disponibilidad de cada equipo para las fechas de la cotización
                const itemsWithAvailability = (promo.items || []).map((it) => {
                  const eqId = it.equipoId || it.equipo?.id;
                  const requested = Number(it.cantidad) || 1;
                  const ref = eqId && periodAvailability ? periodAvailability[eqId] : undefined;
                  const disp = ref !== undefined ? ref.disponible : undefined;
                  const isConflict = disp !== undefined && requested > disp;

                  return {
                    ...it,
                    disp,
                    isConflict,
                    ref,
                  };
                });

                const hasConflict = itemsWithAvailability.some((it) => it.isConflict);
                const isConfirmingConflict = confirmConflictPromoId === promo.id;

                return (
                  <div
                    key={promo.id}
                    className={`flex flex-col justify-between p-4 rounded-xl border transition-all ${
                      isUnavailableByDate
                        ? 'border-[#E5E8EE] bg-white/75 opacity-80'
                        : isSelected
                        ? 'border-[#1D2B4E] bg-[#EEF2F8]/45 ring-1 ring-[#1D2B4E] shadow-xs'
                        : hasConflict
                        ? 'border-amber-300 bg-white hover:border-amber-400'
                        : 'border-[#DCE2EC] bg-white hover:border-[#1D2B4E]/50'
                    }`}
                  >
                    <div>
                      {/* Top Bar: Código + Badges de Vigencia / Selección */}
                      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                          <Tag className="w-3 h-3 text-[#686B76]" />
                          {promo.codigo}
                        </span>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {vigencia === 'VENCIDA' && (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                              Vencida
                            </span>
                          )}
                          {vigencia === 'PROGRAMADA' && (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              Programada
                            </span>
                          )}
                          {isSelected && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              Aplicada
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Estado de Disponibilidad en el Período */}
                      {hasAvailabilityData && !isUnavailableByDate && (
                        <div className="mb-2">
                          {hasConflict ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                              <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                              Stock insuficiente para tus fechas
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                              Disponible en tu período
                            </span>
                          )}
                        </div>
                      )}

                      {/* Nombre y Descripción */}
                      <h3 className="text-sm font-semibold text-[#1D2B4E] leading-snug">
                        {promo.nombre}
                      </h3>
                      {promo.descripcion && (
                        <p className="text-xs text-[#686B76] mt-0.5 line-clamp-2">
                          {promo.descripcion}
                        </p>
                      )}

                      {/* Fechas de Vigencia si aplica */}
                      {(promo.fechaInicio || promo.fechaFin) && (
                        <div className="mt-1.5 flex items-center gap-1 text-[11px] text-[#686B76] tabular-nums">
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span>
                            {promo.fechaInicio ? formatDateShort(promo.fechaInicio) : 'Siempre'}
                            {' – '}
                            {promo.fechaFin ? formatDateShort(promo.fechaFin) : 'Indefinida'}
                          </span>
                        </div>
                      )}

                      {/* Lista de Equipos */}
                      <div className="mt-3 pt-2.5 border-t border-[#E5E8EE] space-y-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1 tabular-nums">
                          <Layers className="w-3 h-3" />
                          <span>Equipos incluidos ({promo.items?.length || 0})</span>
                        </div>
                        <div className="space-y-1">
                          {itemsWithAvailability.map((item, idx) => (
                            <div
                              key={item.id || idx}
                              className={`flex flex-col gap-0.5 text-xs px-2.5 py-1.5 rounded-lg border ${
                                item.isConflict
                                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                                  : 'bg-[#F8FAFC] border-[#E5E8EE] text-[#1D2B4E]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium truncate">
                                  {item.equipo?.descripcion ||
                                    item.equipo?.modelo ||
                                    item.producto?.nombre ||
                                    item.notas ||
                                    'Equipo del combo'}
                                </span>
                                <span className="text-[11px] font-semibold text-[#1D2B4E] px-1.5 py-0.5 rounded bg-white border border-[#DCE2EC] tabular-nums shrink-0">
                                  x{item.cantidad}
                                </span>
                              </div>

                              {item.isConflict && (
                                <div className="text-[10px] font-semibold text-red-700 flex items-center gap-1 mt-0.5 tabular-nums">
                                  <AlertTriangle className="w-3 h-3 text-red-600 shrink-0" />
                                  <span>
                                    Disponible en período: {item.disp ?? 0} (solicitado: {item.cantidad})
                                  </span>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Footer de Tarjeta: Precios, Ahorro, Mín. Días y CTA */}
                    <div className="mt-3.5 pt-3 border-t border-[#E5E8EE] space-y-2.5">
                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <span className="text-[10px] text-[#686B76] font-semibold uppercase tracking-wider block">
                            Tarifa Paquete ({tipoCobro === 'POR_HORA' ? 'Hora' : 'Día'})
                          </span>

                          {precioCatalogo > precioComboNum && (
                            <div className="text-[11px] text-[#686B76] line-through tabular-nums mt-0.5">
                              {formatCordobas(precioCatalogo)}/{unitLabel}
                            </div>
                          )}

                          <div className="text-base font-bold text-[#1D2B4E] tabular-nums">
                            {formatCordobas(precioComboNum)}
                            <span className="text-[11px] font-normal text-[#686B76] ml-0.5">
                              /{unitLabel}
                            </span>
                          </div>

                          {ahorro > 0 && (
                            <div className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold tabular-nums">
                              <TrendingDown className="w-3 h-3 text-emerald-600 shrink-0" />
                              <span>
                                Ahorro: {formatCordobas(ahorro)} ({porcentajeAhorro}%)
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isSelected && onRemovePromotion && (
                            <button
                              type="button"
                              onClick={() => {
                                onRemovePromotion();
                                onClose();
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Quitar</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isUnavailableByDate}
                            onClick={() => handleApplyPromo(promo, hasConflict)}
                            title={
                              vigencia === 'VENCIDA'
                                ? 'Esta promoción ya venció y no puede aplicarse'
                                : vigencia === 'PROGRAMADA'
                                ? `Esta promoción inicia el ${formatDateShort(promo.fechaInicio)}`
                                : undefined
                            }
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl transition-all ${
                              isUnavailableByDate
                                ? 'bg-[#EEF2F8] text-[#686B76] border border-[#DCE2EC] cursor-not-allowed'
                                : isSelected
                                ? 'bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer'
                                : hasConflict
                                ? 'bg-amber-600 hover:bg-amber-700 text-white cursor-pointer'
                                : 'bg-[#1D2B4E] hover:bg-[#14203C] text-white cursor-pointer'
                            }`}
                          >
                            <Sparkles
                              className={`w-3.5 h-3.5 ${
                                isUnavailableByDate ? 'text-[#686B76]' : 'text-[#FDC62B]'
                              }`}
                            />
                            <span>
                              {vigencia === 'VENCIDA'
                                ? 'Vencida'
                                : vigencia === 'PROGRAMADA'
                                ? 'Programada'
                                : isSelected
                                ? 'Reaplicar'
                                : hasConflict
                                ? 'Aplicar con Alerta'
                                : 'Aplicar Combo'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Aviso de Días Mínimos */}
                      {promo.diasMinimos > 1 && (
                        <div
                          className={`text-[11px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border tabular-nums ${
                            meetsMinDays
                              ? 'bg-[#F8FAFC] border-[#E5E8EE] text-[#686B76]'
                              : 'bg-amber-50 border-amber-200 text-amber-800 font-medium'
                          }`}
                        >
                          <Clock
                            className={`w-3.5 h-3.5 shrink-0 ${
                              meetsMinDays ? 'text-[#686B76]' : 'text-amber-600'
                            }`}
                          />
                          <span>
                            {meetsMinDays
                              ? `Mín. ${promo.diasMinimos} días (cotización actual: ${diasRenta}d)`
                              : `Requiere mín. ${promo.diasMinimos} días (deberás ajustar el período)`}
                          </span>
                        </div>
                      )}

                      {/* Confirmación Inline para Conflicto de Stock (sin window.confirm) */}
                      {isConfirmingConflict && !isUnavailableByDate && (
                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 text-amber-900 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>¿Aplicar pese al stock insuficiente en estas fechas?</span>
                          </div>
                          <div className="flex items-center gap-1.5 ml-auto">
                            <button
                              type="button"
                              onClick={() => handleApplyPromo(promo, true)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md cursor-pointer transition-colors"
                            >
                              Sí, aplicar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmConflictPromoId(null)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-[#1D2B4E] bg-white border border-[#DCE2EC] hover:bg-[#F4F6F9] rounded-md cursor-pointer transition-colors"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Discreto */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] shrink-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-xs text-[#686B76] tabular-nums">
              Mostrando{' '}
              <span className="font-semibold text-[#1D2B4E]">{filteredPromotions.length}</span> de{' '}
              <span className="font-semibold text-[#1D2B4E]">{promotions.length}</span> combos
              {promotions.length > 0 && (
                <>
                  {' · '}
                  <span className="font-medium text-emerald-700">
                    {vigentesCount} {vigentesCount === 1 ? 'vigente' : 'vigentes'}
                  </span>
                </>
              )}
            </p>
            {selectedPromotionId && onRemovePromotion && (
              <button
                type="button"
                onClick={() => {
                  onRemovePromotion();
                  onClose();
                }}
                className="text-xs font-semibold text-red-700 hover:text-red-800 underline underline-offset-2 cursor-pointer"
              >
                Quitar promoción actual y dejar equipos a tarifa normal
              </button>
            )}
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
