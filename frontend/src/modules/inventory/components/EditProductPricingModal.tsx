import React, { useState, useEffect, useMemo, useId } from 'react';
import type { GroupedProduct, ModalidadRentaType } from '../types/grouped-inventory.types';
import type { Category } from '../types/inventory.types';
import { updateInventoryPricing } from '../services/inventory.api';
import { formatCurrency } from '../../../shared/utils/formatters';
import {
  X,
  Tag,
  Clock,
  Layers,
  Save,
  AlertCircle,
  CheckCircle2,
  Info,
  Calculator,
  FolderTree,
} from 'lucide-react';
import { getStoredUser } from '../../../shared/utils/auth-storage';
import { canWriteInventory } from '../utils/inventory-access';

interface EditProductPricingModalProps {
  product: GroupedProduct | null;
  categories?: Category[];
  isOpen: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

const inputCls =
  'w-full pl-9 pr-3 py-2 bg-white border border-[#DCE2EC] rounded-lg text-sm sm:text-xs font-mono font-semibold tabular-nums text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] transition-colors';

const parseOptionalNumber = (raw: number | string): number | null => {
  if (raw === '' || raw === null || raw === undefined) return null;
  const parsed = parseFloat(String(raw));
  return Number.isFinite(parsed) ? parsed : null;
};

const calcDiscountPct = (base: number, target: number | null): number | null => {
  if (base <= 0 || target === null) return null;
  return Math.round(((target - base) / base) * 1000) / 10;
};

export const EditProductPricingModal: React.FC<EditProductPricingModalProps> = ({
  product,
  categories = [],
  isOpen,
  onClose,
  onUpdated,
}) => {
  const titleId = useId();
  const [categoriaId, setCategoriaId] = useState<string>('');
  const [modalidadRenta, setModalidadRenta] = useState<ModalidadRentaType>('SOLO_DIA');
  const [minimoHoras, setMinimoHoras] = useState<number | string>('');

  const [precioDiaA, setPrecioDiaA] = useState<number>(0);
  const [precioDiaB, setPrecioDiaB] = useState<number | string>('');
  const [precioDiaC, setPrecioDiaC] = useState<number | string>('');

  const [precioHoraA, setPrecioHoraA] = useState<number | string>('');
  const [precioHoraB, setPrecioHoraB] = useState<number | string>('');
  const [precioHoraC, setPrecioHoraC] = useState<number | string>('');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const user = useMemo(() => getStoredUser<any>() || {}, []);

  const canWrite = useMemo(() => canWriteInventory(user), [user]);

  useEffect(() => {
    if (product) {
      const matchedCat =
        (product.categoriaId && categories.some((c) => c.id === product.categoriaId)
          ? product.categoriaId
          : categories.find(
              (c) => c.nombre.trim().toUpperCase() === product.familia.trim().toUpperCase(),
            )?.id) || '';
      setCategoriaId(matchedCat);
      setModalidadRenta(
        product.modalidadRenta ?? (product.tarifa === 'HORA' ? 'SOLO_HORA' : 'SOLO_DIA'),
      );
      setMinimoHoras(
        product.minimoHoras !== null && product.minimoHoras !== undefined
          ? product.minimoHoras
          : '',
      );

      const diaA = product.precioDiaA ?? 0;
      setPrecioDiaA(diaA);
      setPrecioDiaB(
        product.precioDiaB !== null && product.precioDiaB !== undefined ? product.precioDiaB : ''
      );
      setPrecioDiaC(
        product.precioDiaC !== null && product.precioDiaC !== undefined ? product.precioDiaC : ''
      );

      setPrecioHoraA(
        product.precioHoraA !== null && product.precioHoraA !== undefined ? product.precioHoraA : ''
      );
      setPrecioHoraB(
        product.precioHoraB !== null && product.precioHoraB !== undefined ? product.precioHoraB : ''
      );
      setPrecioHoraC(
        product.precioHoraC !== null && product.precioHoraC !== undefined ? product.precioHoraC : ''
      );

      setError(null);
      setSuccessMsg(null);
    }
  }, [product, isOpen, categories]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isLoading, onClose]);

  if (!isOpen || !product) return null;

  const isHourly = modalidadRenta === 'SOLO_HORA' || modalidadRenta === 'DIA_Y_HORA';

  const handleSuggestDiaB = () => {
    if (precioDiaA > 0) {
      setPrecioDiaB(Math.round(precioDiaA * 0.85 * 100) / 100);
    }
  };

  const handleSuggestDiaC = () => {
    if (precioDiaA > 0) {
      setPrecioDiaC(Math.round(precioDiaA * 0.75 * 100) / 100);
    }
  };

  const handleSuggestHoraB = () => {
    const valA = parseFloat(String(precioHoraA)) || 0;
    if (valA > 0) {
      setPrecioHoraB(Math.round(valA * 0.85 * 100) / 100);
    }
  };

  const handleSuggestHoraC = () => {
    const valA = parseFloat(String(precioHoraA)) || 0;
    if (valA > 0) {
      setPrecioHoraC(Math.round(valA * 0.75 * 100) / 100);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      setError('Solo los usuarios con permiso de escritura en Inventario pueden modificar las tarifas oficiales.');
      return;
    }
    if (precioDiaA < 0) {
      setError('El Precio A no puede ser menor a 0.');
      return;
    }

    setIsLoading(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const numDiaB = parseOptionalNumber(precioDiaB);
      const numDiaC = parseOptionalNumber(precioDiaC);
      const numHoraA = parseOptionalNumber(precioHoraA);
      const numHoraB = parseOptionalNumber(precioHoraB);
      const numHoraC = parseOptionalNumber(precioHoraC);
      const numMinHoras = parseOptionalNumber(minimoHoras);

      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        product.productoId
      );

      await updateInventoryPricing({
        productoId: isUuid ? product.productoId : undefined,
        equipoIds:
          product.equipoIds && product.equipoIds.length > 0
            ? product.equipoIds
            : !isUuid
            ? [product.productoId]
            : undefined,
        categoriaId: categoriaId || undefined,
        modalidadRenta,
        minimoHoras: numMinHoras !== null ? Math.max(0, Math.round(numMinHoras)) : null,
        precioRentaDia: Number(precioDiaA),
        precioDiaB: numDiaB,
        precioDiaC: numDiaC,
        precioRentaHora: numHoraA,
        precioHoraB: numHoraB,
        precioHoraC: numHoraC,
      });

      setSuccessMsg('Tarifas (Día / Hora) y familia actualizadas correctamente.');
      setTimeout(() => {
        onUpdated();
        onClose();
      }, 700);
    } catch (err: any) {
      console.error('Error al actualizar precios:', err);
      setError(err?.response?.data?.message || err?.message || 'Error al guardar precios.');
    } finally {
      setIsLoading(false);
    }
  };

  // Valores calculados para la vista previa derivada
  const numDiaB = parseOptionalNumber(precioDiaB);
  const numDiaC = parseOptionalNumber(precioDiaC);
  const numHoraA = parseOptionalNumber(precioHoraA);
  const numHoraB = parseOptionalNumber(precioHoraB);
  const numHoraC = parseOptionalNumber(precioHoraC);

  const discDiaB = calcDiscountPct(precioDiaA, numDiaB);
  const discDiaC = calcDiscountPct(precioDiaA, numDiaC);
  const discHoraB = calcDiscountPct(numHoraA || 0, numHoraB);
  const discHoraC = calcDiscountPct(numHoraA || 0, numHoraC);

  const effectiveDiaB = numDiaB ?? precioDiaA;
  const est7Dias = precioDiaA * 7;
  const est15Dias = effectiveDiaB * 15;
  const est30Dias = effectiveDiaB * 30;
  const estJornada8h = (numHoraA ?? 0) * 8;

  const renderDeltaBadge = (pct: number | null) => {
    if (pct === null) {
      return <span className="text-[10px] text-[#686B76]">Sin definir</span>;
    }
    const isDiscount = pct <= 0;
    return (
      <span
        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold tabular-nums border ${
          isDiscount
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-amber-50 text-amber-700 border-amber-200'
        }`}
      >
        {pct > 0 ? `+${pct}%` : `${pct}%`} vs A
      </span>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1D2B4E]/55 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isLoading) onClose();
      }}
    >
      <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl border border-[#DCE2EC] w-full sm:max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* ENCABEZADO BM NAVY + BORDE GOLD */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#1D2B4E] border-b-2 border-[#FDC62B] text-white flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 text-[#FDC62B] flex items-center justify-center shrink-0 mt-0.5">
              <Tag className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#FDC62B] block">
                Tarifas (Día / Hora) y Familia ·{' '}
                {modalidadRenta === 'DIA_Y_HORA'
                  ? 'Día y Hora'
                  : modalidadRenta === 'SOLO_HORA'
                  ? 'Por Hora'
                  : 'Por Día'}
              </span>
              <h2 id={titleId} className="text-sm sm:text-base font-bold text-white truncate">
                Precios de Renta (A, B y C) y Familia
              </h2>
              <p className="text-[11px] text-white/75 truncate">
                {product.nombre} · <span className="text-white/95 font-medium">{product.familia}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Cerrar modal de precios"
            className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* FORMULARIO CON CUERPO SCROLLABLE Y PIE FIJO */}
        <form onSubmit={handleSave} className="flex flex-col min-h-0 flex-1 text-xs">
          <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1 bg-[#F4F6F9]/40">
            {error && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-px" />
                <span className="flex-1">{error}</span>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  aria-label="Descartar error"
                  className="text-red-600 hover:text-red-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-semibold flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-px" />
                <span className="flex-1">{successMsg}</span>
                <button
                  type="button"
                  onClick={() => setSuccessMsg(null)}
                  aria-label="Descartar confirmación"
                  className="text-emerald-600 hover:text-emerald-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* REGLAS DE NEGOCIO */}
            <div className="p-3.5 bg-[#EEF2F8]/80 border border-[#DCE2EC] rounded-xl space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-[#1D2B4E] text-xs">
                <Info className="w-4 h-4 text-[#1D2B4E] shrink-0" />
                <span>Criterio de Aplicación de Tarifas en Cotizaciones</span>
              </div>
              <ul className="text-[11px] text-[#4A5568] space-y-1 pl-5 list-disc">
                <li>
                  <strong className="text-[#1D2B4E]">Precio A:</strong> Aplica automáticamente en rentas de hasta 8 días.
                </li>
                <li>
                  <strong className="text-[#1D2B4E]">Precio B:</strong> Aplica automáticamente cuando la renta supera los 8 días.
                </li>
                <li>
                  <strong className="text-[#1D2B4E]">Precio C:</strong> Tarifa especial negociada; requiere autorización de Gerencia.
                </li>
              </ul>
            </div>

            {/* SECCIÓN 0: FAMILIA Y MODALIDAD DE RENTA */}
            <section className="bg-white border border-[#DCE2EC] rounded-xl p-4 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between border-b border-[#E5E8EE] pb-2">
                <div className="flex items-center gap-2">
                  <FolderTree className="w-4 h-4 text-[#1D2B4E]" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    Familia y Modalidad de Renta
                  </h3>
                </div>
                <span className="text-[11px] text-[#686B76]">Aplica a todas las unidades del grupo</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {categories.length > 0 && (
                  <div className="space-y-1">
                    <label
                      htmlFor="pricing-categoria"
                      className="text-[11px] font-semibold text-[#1D2B4E] block"
                    >
                      Familia / Categoría
                    </label>
                    <select
                      id="pricing-categoria"
                      value={categoriaId}
                      onChange={(e) => setCategoriaId(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-[#DCE2EC] rounded-lg text-sm sm:text-xs font-semibold text-[#1D2B4E] focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] transition-colors"
                    >
                      <option value="">Mantener actual ({product.familia})</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <label
                    htmlFor="pricing-modalidad"
                    className="text-[11px] font-semibold text-[#1D2B4E] block"
                  >
                    Modalidad de Renta
                  </label>
                  <select
                    id="pricing-modalidad"
                    value={modalidadRenta}
                    onChange={(e) => setModalidadRenta(e.target.value as ModalidadRentaType)}
                    className="w-full px-3 py-2 bg-white border border-[#DCE2EC] rounded-lg text-sm sm:text-xs font-semibold text-[#1D2B4E] focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] transition-colors"
                  >
                    <option value="SOLO_DIA">Por Día (SOLO_DIA)</option>
                    <option value="SOLO_HORA">Por Hora (SOLO_HORA)</option>
                    <option value="DIA_Y_HORA">Día y Hora (DIA_Y_HORA)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="pricing-min-horas"
                    className="text-[11px] font-semibold text-[#1D2B4E] block"
                  >
                    Mínimo Horas / Jornada
                  </label>
                  <input
                    id="pricing-min-horas"
                    type="number"
                    min="0"
                    step="1"
                    value={minimoHoras}
                    onChange={(e) => setMinimoHoras(e.target.value)}
                    placeholder="Ej. 4 u 8"
                    className="w-full px-3 py-2 bg-white border border-[#DCE2EC] rounded-lg text-sm sm:text-xs font-mono font-semibold tabular-nums text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] transition-colors"
                  />
                </div>
              </div>
            </section>

            {/* SECCIÓN 1: PRECIOS POR DÍA */}
            <section className="bg-white border border-[#DCE2EC] rounded-xl p-4 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between border-b border-[#E5E8EE] pb-2">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#1D2B4E]" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    Precios por Día (C$/día)
                  </h3>
                </div>
                <span className="text-[11px] font-medium text-[#686B76]">
                  {!isHourly ? 'Modalidad principal' : 'Referencia diaria'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Precio A Día */}
                <div className="p-3 rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="dia-a" className="text-[11px] font-semibold text-[#1D2B4E]">
                      Precio A <span className="text-red-600">*</span>
                    </label>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#1D2B4E] text-white">
                      Base
                    </span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                      C$
                    </span>
                    <input
                      id="dia-a"
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={precioDiaA}
                      onChange={(e) => setPrecioDiaA(parseFloat(e.target.value) || 0)}
                      className={inputCls}
                      placeholder="0.00"
                    />
                  </div>
                  <span className="text-[10px] text-[#686B76] block">Catálogo regular (≤ 8 días)</span>
                </div>

                {/* Precio B Día */}
                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/30 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="dia-b" className="text-[11px] font-semibold text-emerald-800">
                      Precio B
                    </label>
                    <button
                      type="button"
                      onClick={handleSuggestDiaB}
                      disabled={precioDiaA <= 0}
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-800 transition-colors disabled:opacity-40"
                      title="Calcular 15% de descuento sobre Precio A"
                    >
                      Aplicar -15%
                    </button>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                      C$
                    </span>
                    <input
                      id="dia-b"
                      type="number"
                      step="0.01"
                      min="0"
                      value={precioDiaB}
                      onChange={(e) => setPrecioDiaB(e.target.value)}
                      className={inputCls}
                      placeholder="Opcional"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] text-[#686B76]">&gt; 8 días</span>
                    {renderDeltaBadge(discDiaB)}
                  </div>
                </div>

                {/* Precio C Día */}
                <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/30 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="dia-c" className="text-[11px] font-semibold text-amber-800">
                      Precio C
                    </label>
                    <button
                      type="button"
                      onClick={handleSuggestDiaC}
                      disabled={precioDiaA <= 0}
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-800 transition-colors disabled:opacity-40"
                      title="Calcular 25% de descuento sobre Precio A"
                    >
                      Aplicar -25%
                    </button>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                      C$
                    </span>
                    <input
                      id="dia-c"
                      type="number"
                      step="0.01"
                      min="0"
                      value={precioDiaC}
                      onChange={(e) => setPrecioDiaC(e.target.value)}
                      className={inputCls}
                      placeholder="Opcional"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] text-[#686B76]">Gerencia</span>
                    {renderDeltaBadge(discDiaC)}
                  </div>
                </div>
              </div>
            </section>

            {/* SECCIÓN 2: PRECIOS POR HORA */}
            <section
              className={`bg-white border rounded-xl p-4 space-y-3 shadow-2xs ${
                isHourly ? 'border-[#FDC62B]' : 'border-[#DCE2EC]'
              }`}
            >
              <div className="flex items-center justify-between border-b border-[#E5E8EE] pb-2">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#1D2B4E]" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    Precios por Hora (C$/hr)
                  </h3>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                    isHourly
                      ? 'bg-[#FEF0C7] text-[#1D2B4E] border border-[#FDC62B]'
                      : 'text-[#686B76]'
                  }`}
                >
                  {isHourly ? 'Modalidad principal' : 'Opcional / Por demanda'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Precio A Hora */}
                <div className="p-3 rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] space-y-2">
                  <label htmlFor="hora-a" className="text-[11px] font-semibold text-[#1D2B4E] block">
                    Precio A Hora
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                      C$
                    </span>
                    <input
                      id="hora-a"
                      type="number"
                      step="0.01"
                      min="0"
                      value={precioHoraA}
                      onChange={(e) => setPrecioHoraA(e.target.value)}
                      className={inputCls}
                      placeholder="0.00"
                    />
                  </div>
                  <span className="text-[10px] text-[#686B76] block">Tarifa base por hora</span>
                </div>

                {/* Precio B Hora */}
                <div className="p-3 rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="hora-b" className="text-[11px] font-semibold text-[#1D2B4E]">
                      Precio B Hora
                    </label>
                    <button
                      type="button"
                      onClick={handleSuggestHoraB}
                      disabled={(numHoraA || 0) <= 0}
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-800 transition-colors disabled:opacity-40"
                      title="Calcular 15% de descuento sobre Precio A Hora"
                    >
                      Aplicar -15%
                    </button>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                      C$
                    </span>
                    <input
                      id="hora-b"
                      type="number"
                      step="0.01"
                      min="0"
                      value={precioHoraB}
                      onChange={(e) => setPrecioHoraB(e.target.value)}
                      className={inputCls}
                      placeholder="Opcional"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] text-[#686B76]">&gt; 8 días</span>
                    {renderDeltaBadge(discHoraB)}
                  </div>
                </div>

                {/* Precio C Hora */}
                <div className="p-3 rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="hora-c" className="text-[11px] font-semibold text-[#1D2B4E]">
                      Precio C Hora
                    </label>
                    <button
                      type="button"
                      onClick={handleSuggestHoraC}
                      disabled={(numHoraA || 0) <= 0}
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-800 transition-colors disabled:opacity-40"
                      title="Calcular 25% de descuento sobre Precio A Hora"
                    >
                      Aplicar -25%
                    </button>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                      C$
                    </span>
                    <input
                      id="hora-c"
                      type="number"
                      step="0.01"
                      min="0"
                      value={precioHoraC}
                      onChange={(e) => setPrecioHoraC(e.target.value)}
                      className={inputCls}
                      placeholder="Opcional"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] text-[#686B76]">Gerencia</span>
                    {renderDeltaBadge(discHoraC)}
                  </div>
                </div>
              </div>
            </section>

            {/* VISTA PREVIA DE TARIFAS DERIVADAS */}
            <section className="bg-white border border-[#DCE2EC] rounded-xl p-4 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between border-b border-[#E5E8EE] pb-2">
                <div className="flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-[#1D2B4E]" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    Vista Previa de Tarifas Derivadas
                  </h3>
                </div>
                <span className="text-[11px] text-[#686B76]">Estimación referencial sin IVA</span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="px-3 py-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE]">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                    Semana (7 días · A)
                  </span>
                  <span className="text-sm font-bold font-mono text-[#1D2B4E] tabular-nums block mt-0.5">
                    {formatCurrency(est7Dias)}
                  </span>
                </div>

                <div className="px-3 py-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE]">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                    Quincena (15 días · {numDiaB !== null ? 'B' : 'A'})
                  </span>
                  <span className="text-sm font-bold font-mono text-emerald-700 tabular-nums block mt-0.5">
                    {formatCurrency(est15Dias)}
                  </span>
                </div>

                <div className="px-3 py-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE]">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                    Mes (30 días · {numDiaB !== null ? 'B' : 'A'})
                  </span>
                  <span className="text-sm font-bold font-mono text-emerald-700 tabular-nums block mt-0.5">
                    {formatCurrency(est30Dias)}
                  </span>
                </div>

                <div className="px-3 py-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE]">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                    Jornada (8 hrs · A)
                  </span>
                  <span className="text-sm font-bold font-mono text-[#1D2B4E] tabular-nums block mt-0.5">
                    {numHoraA !== null && numHoraA > 0 ? formatCurrency(estJornada8h) : 'Sin tarifa/hr'}
                  </span>
                </div>
              </div>
            </section>
          </div>

          {/* PIE FIJO CON ACCIONES */}
          <div className="px-4 sm:px-5 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
            <span className="text-[11px] text-[#686B76] text-center sm:text-left">
              {!canWrite
                ? 'Requiere permiso de escritura en Inventario para guardar cambios.'
                : 'Los cambios se aplicarán a todas las unidades del grupo.'}
            </span>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isLoading}
                className="px-4 py-2 rounded-lg border border-[#DCE2EC] bg-white hover:bg-[#F4F6F9] text-xs font-semibold text-[#1D2B4E] transition-colors disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isLoading || !canWrite}
                className="px-4 py-2 rounded-lg bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {isLoading
                    ? 'Guardando precios...'
                    : !canWrite
                    ? 'Sin permiso de escritura'
                    : 'Guardar Precios A, B y C'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
