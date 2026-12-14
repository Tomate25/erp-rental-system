import React, { useState, useEffect, useId } from 'react';
import type { GroupedProduct } from '../types/grouped-inventory.types';
import { X, ArrowUpRight, ArrowDownRight, AlertCircle, Calendar, FileText } from 'lucide-react';

export type MotivoAjuste = 'COMPRA' | 'REPOSICION' | 'PERDIDA' | 'BAJA';

export interface AdjustQuantityPayload {
  productoId: string;
  deltaCantidad: number; // Positivo para incremento, negativo para decremento
  motivo: MotivoAjuste;
  fecha: string;
  nota: string;
}

interface AdjustQuantityModalProps {
  product: GroupedProduct;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: AdjustQuantityPayload) => Promise<void>;
}

const labelCls = 'block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1';
const inputCls =
  'w-full text-sm sm:text-xs px-3 py-2 rounded-lg border border-[#DCE2EC] bg-white text-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] focus:outline-none';

export const AdjustQuantityModal: React.FC<AdjustQuantityModalProps> = ({
  product,
  isOpen,
  onClose,
  onSubmit,
}) => {
  const titleId = useId();
  const [tipo, setTipo] = useState<'ENTRADA' | 'SALIDA'>('ENTRADA');
  const [cantidadRaw, setCantidadRaw] = useState<string>('10');
  const [motivo, setMotivo] = useState<MotivoAjuste>('COMPRA');
  const [fecha, setFecha] = useState<string>(new Date().toISOString().split('T')[0]);
  const [nota, setNota] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTipo('ENTRADA');
      setCantidadRaw('10');
      setMotivo('COMPRA');
      setFecha(new Date().toISOString().split('T')[0]);
      setNota('');
      setSubmitError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const cantidad = Number(cantidadRaw);
  const cantidadValida = Number.isInteger(cantidad) && cantidad > 0;
  const currentTotal = product.total;
  const currentDisp = product.porEstado.DISPONIBLE;
  const delta = cantidadValida ? (tipo === 'ENTRADA' ? cantidad : -cantidad) : 0;
  const projectedTotal = currentTotal + delta;
  const projectedDisp = currentDisp + delta;

  // Mismas reglas del backend: sin negativos y disponible nunca mayor al total.
  let validationMessage: string | null = null;
  if (!cantidadValida) {
    validationMessage = 'Ingresa una cantidad entera mayor a 0.';
  } else if (projectedTotal < 0 || projectedDisp < 0) {
    validationMessage =
      projectedDisp < 0
        ? `Solo hay ${currentDisp.toLocaleString('es-NI')} unidades disponibles; no puedes descontar ${cantidad.toLocaleString('es-NI')}.`
        : 'El stock total no puede quedar negativo.';
  } else if (projectedDisp > projectedTotal) {
    validationMessage = 'La cantidad disponible no puede ser mayor que la cantidad total.';
  }
  const isInvalid = validationMessage !== null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isInvalid) {
      setSubmitError(validationMessage);
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit({
        productoId: product.productoId,
        deltaCantidad: delta,
        motivo,
        fecha,
        nota: nota.trim(),
      });
      onClose();
    } catch (err: any) {
      setSubmitError(err?.response?.data?.message || err?.message || 'Error al registrar el ajuste de cantidad.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const esEntrada = tipo === 'ENTRADA';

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
      <div className="bg-white w-full sm:max-w-lg max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-xl border border-[#DCE2EC] shadow-xl overflow-hidden">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 bg-[#1D2B4E] border-b-2 border-[#FDC62B] px-4 py-3 text-white">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#FDC62B]">
              Ajuste de Stock por Lote
            </span>
            <h3 id={titleId} className="text-sm font-semibold text-white truncate">
              {product.nombre}
            </h3>
            <p className="text-[11px] text-white/70 tabular-nums">
              Stock actual: <strong className="text-white">{currentTotal.toLocaleString('es-NI')} u.</strong> (
              {currentDisp.toLocaleString('es-NI')} disponibles)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Cerrar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1 text-xs">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {submitError && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                <span className="flex-1">{submitError}</span>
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

            {/* Tipo de movimiento */}
            <section>
              <span className={labelCls}>Tipo de Movimiento</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTipo('ENTRADA');
                    if (motivo === 'PERDIDA' || motivo === 'BAJA') setMotivo('COMPRA');
                  }}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border font-semibold text-xs transition-colors ${
                    esEntrada
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700 ring-2 ring-emerald-500/20'
                      : 'bg-white border-[#DCE2EC] text-[#686B76] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4" />
                  <span>+ Entrada (Sumar)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTipo('SALIDA');
                    if (motivo === 'COMPRA' || motivo === 'REPOSICION') setMotivo('PERDIDA');
                  }}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border font-semibold text-xs transition-colors ${
                    !esEntrada
                      ? 'bg-red-50 border-red-200 text-red-700 ring-2 ring-red-500/20'
                      : 'bg-white border-[#DCE2EC] text-[#686B76] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <ArrowDownRight className="w-4 h-4" />
                  <span>- Salida (Restar)</span>
                </button>
              </div>
            </section>

            {/* Cantidad y Motivo */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>
                  Cantidad a {esEntrada ? 'agregar' : 'descontar'} <span className="text-red-600">*</span>
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  value={cantidadRaw}
                  onChange={(e) => setCantidadRaw(e.target.value)}
                  aria-invalid={!cantidadValida || isInvalid}
                  className={`${inputCls} font-mono tabular-nums font-semibold ${
                    isInvalid ? 'border-red-400' : ''
                  }`}
                  required
                />
              </div>

              <div>
                <label className={labelCls}>
                  Motivo del Movimiento <span className="text-red-600">*</span>
                </label>
                <select
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value as MotivoAjuste)}
                  className={inputCls}
                >
                  {esEntrada ? (
                    <>
                      <option value="COMPRA"> Compra de lote nuevo</option>
                      <option value="REPOSICION"> Reposición / Retorno extraordinario</option>
                    </>
                  ) : (
                    <>
                      <option value="PERDIDA"> Pérdida / Extravío en obra</option>
                      <option value="BAJA"> Baja / Descarte por desgaste</option>
                    </>
                  )}
                </select>
              </div>
            </section>

            {/* Fecha */}
            <section>
              <label className={`${labelCls} flex items-center gap-1.5`}>
                <Calendar className="w-3.5 h-3.5 text-[#686B76]" /> Fecha del Movimiento
              </label>
              <input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className={inputCls}
                required
              />
            </section>

            {/* Nota */}
            <section>
              <label className={`${labelCls} flex items-center gap-1.5`}>
                <FileText className="w-3.5 h-3.5 text-[#686B76]" /> Justificación u Observaciones
              </label>
              <textarea
                rows={2}
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                placeholder="Ej. Factura de compra #9842 o reporte de merma en proyecto..."
                className={inputCls}
              />
            </section>

            {/* Vista previa en vivo */}
            <section
              aria-live="polite"
              className={`p-3 rounded-lg border text-xs space-y-1 transition-colors ${
                isInvalid
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-[#F8FAFC] border-[#DCE2EC] text-[#1D2B4E]'
              }`}
            >
              <div className="flex items-center justify-between font-semibold">
                <span>Disponible / Total tras el ajuste:</span>
                <span className="font-mono tabular-nums text-sm">
                  {projectedDisp.toLocaleString('es-NI')} / {projectedTotal.toLocaleString('es-NI')} u.
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#686B76] tabular-nums">
                <span>Actual:</span>
                <span className="font-mono">
                  {currentDisp.toLocaleString('es-NI')} / {currentTotal.toLocaleString('es-NI')} u.
                </span>
              </div>
              {isInvalid && (
                <p className="text-[11px] text-red-700 font-semibold pt-1 flex items-start gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {validationMessage}
                </p>
              )}
            </section>
          </div>

          {/* Acciones fijas al pie */}
          <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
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
              disabled={isSubmitting || isInvalid}
              className={`flex-1 sm:flex-none px-5 py-2 text-xs font-semibold text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                esEntrada ? 'bg-[#1D2B4E] hover:bg-[#14203C]' : 'bg-red-700 hover:bg-red-800'
              }`}
            >
              {isSubmitting
                ? 'Registrando...'
                : esEntrada
                ? '+ Registrar Entrada de Stock'
                : '- Registrar Salida de Stock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
