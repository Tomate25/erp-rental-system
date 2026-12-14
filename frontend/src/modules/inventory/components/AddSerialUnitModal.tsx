import React, { useState, useEffect, useId } from 'react';
import type { GroupedProduct } from '../types/grouped-inventory.types';
import { suggestNextEquipmentCode, isSerialNumberDuplicate } from '../utils/inventory-similarity';
import {
  emptyOrigenEquipoForm,
  origenEquipoFormHasErrors,
  toOrigenEquipoWrite,
  validateOrigenEquipoForm,
  type OrigenEquipoFormState,
  type OrigenEquipoWrite,
} from '../utils/origen-equipo-form';
import { OrigenEquipoFields } from './OrigenEquipoFields';
import { X, AlertCircle, CheckCircle2, ShieldAlert, Plus } from 'lucide-react';

export interface AddSerialUnitPayload {
  productoId: string;
  codigo: string;
  numeroSerie: string;
  modelo: string;
  marcaId?: string;
  categoriaId?: string;
  sucursalId: string;
  estado: 'DISPONIBLE' | 'EN_REPARACION' | 'RESERVADO';
  precioRentaDia: number;
  precioDiaB?: number;
  precioDiaC?: number;
  precioRentaHora?: number;
  precioHoraB?: number;
  precioHoraC?: number;
  origen: OrigenEquipoWrite;
}

interface AddSerialUnitModalProps {
  product: GroupedProduct;
  existingCodes: string[];
  existingSerials: string[];
  sucursales: Array<{ id: string; nombre: string }>;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: AddSerialUnitPayload) => Promise<void>;
}

const labelCls = 'block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1';
const inputCls =
  'w-full text-sm sm:text-xs px-3 py-2 rounded-lg border border-[#DCE2EC] bg-white text-[#1D2B4E] placeholder-[#686B76] focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] focus:outline-none transition-colors';

export const AddSerialUnitModal: React.FC<AddSerialUnitModalProps> = ({
  product,
  existingCodes,
  existingSerials,
  sucursales,
  isOpen,
  onClose,
  onSubmit,
}) => {
  const titleId = useId();
  const [suggestedCode, setSuggestedCode] = useState('');
  const [codigo, setCodigo] = useState('');
  const [numeroSerie, setNumeroSerie] = useState('');
  const [modelo, setModelo] = useState(product.nombre);
  const [estado, setEstado] = useState<'DISPONIBLE' | 'EN_REPARACION' | 'RESERVADO'>('DISPONIBLE');
  const [sucursalId, setSucursalId] = useState(sucursales[0]?.id || '');
  const [precioDia, setPrecioDia] = useState<number>(product.precioDiaA ?? 0);
  const [precioHora, setPrecioHora] = useState<number | undefined>(
    product.precioHoraA !== null && product.precioHoraA !== undefined ? product.precioHoraA : undefined,
  );
  const [origen, setOrigen] = useState<OrigenEquipoFormState>(emptyOrigenEquipoForm);
  const [origenErrors, setOrigenErrors] = useState(validateOrigenEquipoForm(emptyOrigenEquipoForm()));

  const [serialError, setSerialError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Inicializar sugerencias al abrir modal (heredando tarifas oficiales del grupo)
  useEffect(() => {
    if (isOpen) {
      const suggested = suggestNextEquipmentCode(existingCodes, '01');
      setSuggestedCode(suggested);
      setCodigo(suggested);
      setNumeroSerie('');
      setModelo(product.nombre);
      setEstado('DISPONIBLE');
      setPrecioDia(product.precioDiaA ?? 0);
      setPrecioHora(
        product.precioHoraA !== null && product.precioHoraA !== undefined ? product.precioHoraA : undefined,
      );
      setSerialError(null);
      setCodeError(null);
      setPriceError(null);
      setSubmitError(null);
      setOrigen(emptyOrigenEquipoForm());
      setOrigenErrors({});
      setSucursalId(sucursales[0]?.id || '');
    }
  }, [isOpen, product, existingCodes, sucursales]);

  // Cierre con Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  // Validación de serie en tiempo real
  const handleSerialChange = (val: string) => {
    setNumeroSerie(val);
    if (!val.trim()) {
      setSerialError('El número de serie es obligatorio para equipos con serie.');
    } else if (isSerialNumberDuplicate(val, existingSerials)) {
      setSerialError(`La serie "${val}" ya está registrada en otra unidad del inventario.`);
    } else {
      setSerialError(null);
    }
  };

  // Validación de código
  const handleCodeChange = (val: string) => {
    setCodigo(val);
    if (!val.trim()) {
      setCodeError('El código de activo es obligatorio.');
    } else if (existingCodes.some((c) => c.toLowerCase() === val.trim().toLowerCase())) {
      setCodeError(`El código "${val}" ya está asignado a otro equipo.`);
    } else {
      setCodeError(null);
    }
  };

  const handlePriceChange = (raw: string) => {
    const val = raw === '' ? 0 : Number(raw);
    if (Number.isNaN(val) || val < 0) {
      setPriceError('La tarifa no puede ser negativa.');
    } else {
      setPriceError(null);
    }
    if (product.tarifa === 'HORA') {
      setPrecioHora(Number.isNaN(val) ? 0 : val);
    } else {
      setPrecioDia(Number.isNaN(val) ? 0 : val);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!codigo.trim()) {
      setCodeError('Ingresa un código de equipo válido.');
      return;
    }
    if (existingCodes.some((c) => c.toLowerCase() === codigo.trim().toLowerCase())) {
      setCodeError(`El código "${codigo.trim()}" ya está asignado a otro equipo.`);
      return;
    }
    if (!numeroSerie.trim()) {
      setSerialError('El número de serie es obligatorio.');
      return;
    }
    if (isSerialNumberDuplicate(numeroSerie, existingSerials)) {
      setSerialError(`La serie "${numeroSerie}" ya existe.`);
      return;
    }

    const activePrice = product.tarifa === 'HORA' ? (precioHora ?? 0) : precioDia;
    if (Number(activePrice) < 0 || Number.isNaN(Number(activePrice))) {
      setPriceError('La tarifa no puede ser negativa.');
      return;
    }

    const erroresOrigen = validateOrigenEquipoForm(origen);
    setOrigenErrors(erroresOrigen);
    if (origenEquipoFormHasErrors(erroresOrigen)) {
      setSubmitError('Complete el proveedor y el precio que cobra a BM.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const sameDiaBase = Number(precioDia) === Number(product.precioDiaA ?? 0);
      const sameHoraBase =
        precioHora !== undefined &&
        product.precioHoraA !== null &&
        product.precioHoraA !== undefined &&
        Number(precioHora) === Number(product.precioHoraA);

      await onSubmit({
        productoId: product.productoId,
        codigo: codigo.trim(),
        numeroSerie: numeroSerie.trim(),
        modelo: modelo.trim(),
        sucursalId,
        estado,
        precioRentaDia: Number(precioDia),
        precioDiaB: sameDiaBase && product.precioDiaB != null ? Number(product.precioDiaB) : undefined,
        precioDiaC: sameDiaBase && product.precioDiaC != null ? Number(product.precioDiaC) : undefined,
        precioRentaHora:
          precioHora !== undefined && Number(precioHora) > 0
            ? Number(precioHora)
            : product.precioHoraA != null && Number(product.precioHoraA) > 0
              ? Number(product.precioHoraA)
              : undefined,
        precioHoraB: sameHoraBase && product.precioHoraB != null ? Number(product.precioHoraB) : undefined,
        precioHoraC: sameHoraBase && product.precioHoraC != null ? Number(product.precioHoraC) : undefined,
        origen: toOrigenEquipoWrite(origen),
      });
      onClose();
    } catch (err: any) {
      setSubmitError(err?.response?.data?.message || err?.message || 'Error al guardar la nueva unidad.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const isSuggestedMatch = codigo.trim() !== '' && codigo.trim() === suggestedCode;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1D2B4E]/50 animate-fadeIn"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="bg-white w-full sm:max-w-lg max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-xl border border-[#DCE2EC] shadow-xl overflow-hidden font-sans">
        {/* Cabecera BM Navy + Borde Gold */}
        <div className="flex items-start justify-between gap-3 bg-[#1D2B4E] border-b-2 border-[#FDC62B] px-4 sm:px-5 py-3.5 text-white">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#FDC62B] block">
              Agregar Unidad Serializada
            </span>
            <h3 id={titleId} className="text-sm sm:text-base font-semibold text-white truncate mt-0.5">
              {product.nombre}
            </h3>
            <p className="text-[11px] text-white/75 truncate">
              Familia: <span className="font-medium text-white">{product.familia}</span> · Tarifa:{' '}
              <span className="font-semibold text-white">
                {product.tarifa === 'HORA' ? 'Por hora' : 'Por día'}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            aria-label="Cerrar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1 text-xs">
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {submitError && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-start gap-2"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 text-red-600 mt-px" />
                <span className="flex-1 font-medium">{submitError}</span>
                <button
                  type="button"
                  onClick={() => setSubmitError(null)}
                  aria-label="Cerrar aviso"
                  className="text-red-600 hover:text-red-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Sección 1: Identificación */}
            <section className="space-y-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E] pb-1 border-b border-[#E5E8EE]">
                Identificación de la Unidad
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>
                    Código de Equipo <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={codigo}
                      onChange={(e) => handleCodeChange(e.target.value)}
                      placeholder="Ej. 01-17"
                      aria-invalid={Boolean(codeError)}
                      className={`${inputCls} font-mono tabular-nums font-semibold ${
                        isSuggestedMatch ? 'pr-20' : ''
                      } ${codeError ? 'border-red-400' : ''}`}
                      required
                    />
                    {isSuggestedMatch && (
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[#1D2B4E] font-semibold bg-[#EEF2F8] border border-[#DCE2EC] px-1.5 py-0.5 rounded">
                        Sugerido
                      </span>
                    )}
                  </div>
                  {codeError && (
                    <p className="text-[11px] text-red-700 mt-1 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      {codeError}
                    </p>
                  )}
                </div>

                <div>
                  <label className={labelCls}>
                    Número de Serie <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={numeroSerie}
                      onChange={(e) => handleSerialChange(e.target.value)}
                      placeholder="Serie de fábrica"
                      aria-invalid={Boolean(serialError)}
                      className={`${inputCls} font-mono font-semibold pr-8 ${
                        serialError ? 'border-red-400' : ''
                      }`}
                      required
                    />
                    {!serialError && numeroSerie.trim() && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 absolute right-2.5 top-1/2 -translate-y-1/2" />
                    )}
                  </div>
                  {serialError && (
                    <p className="text-[11px] text-red-700 mt-1 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      {serialError}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Sección 2: Especificación, Sucursal y Tarifa */}
            <section className="space-y-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E] pb-1 border-b border-[#E5E8EE]">
                Operación y Tarifa (C$)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Modelo / Variante</label>
                  <input
                    type="text"
                    value={modelo}
                    onChange={(e) => setModelo(e.target.value)}
                    placeholder="Modelo o especificación"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Sucursal de Asignación</label>
                  <select
                    value={sucursalId}
                    onChange={(e) => setSucursalId(e.target.value)}
                    className={inputCls}
                  >
                    {sucursales.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombre}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Estado Inicial</label>
                  <select
                    value={estado}
                    onChange={(e) => setEstado(e.target.value as 'DISPONIBLE' | 'EN_REPARACION' | 'RESERVADO')}
                    className={inputCls}
                  >
                    <option value="DISPONIBLE">Disponible (Listo para renta)</option>
                    <option value="EN_REPARACION">En reparación (Mantenimiento)</option>
                    <option value="RESERVADO">Reservado</option>
                  </select>
                </div>

                <div>
                  <label className={labelCls}>
                    Tarifa ({product.tarifa === 'HORA' ? 'C$/hora' : 'C$/día'})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={product.tarifa === 'HORA' ? (precioHora ?? 0) : precioDia}
                    onChange={(e) => handlePriceChange(e.target.value)}
                    aria-invalid={Boolean(priceError)}
                    className={`${inputCls} font-mono tabular-nums font-semibold ${
                      priceError ? 'border-red-400' : ''
                    }`}
                  />
                  {priceError && <p className="text-[11px] text-red-700 mt-1 font-medium">{priceError}</p>}
                </div>
              </div>
            </section>

            {/* Sección 3: Origen del Equipo */}
            <OrigenEquipoFields
              value={origen}
              onChange={(next) => {
                setOrigen(next);
                setOrigenErrors((prev) => (origenEquipoFormHasErrors(prev) ? validateOrigenEquipoForm(next) : {}));
              }}
              errors={origenErrors}
            />
          </div>

          {/* Pie de acciones sticky */}
          <div className="flex items-center justify-end gap-2 px-4 sm:px-5 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 sm:flex-none px-4 py-2 text-xs font-semibold text-[#1D2B4E] bg-white border border-[#DCE2EC] hover:bg-[#F4F6F9] rounded-lg transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || Boolean(serialError) || Boolean(codeError) || Boolean(priceError)}
              className="flex-1 sm:flex-none px-5 py-2 text-xs font-semibold text-white bg-[#1D2B4E] hover:bg-[#14203C] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Guardando...' : 'Guardar Unidad'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
