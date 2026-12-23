import React, { useId, useState } from 'react';
import { X, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Modal } from '../../../shared/components/Modal';
import type { Cotizacion } from '../types/quotation.types';
import { formatCurrency } from '../../../shared/utils/formatters';
import { isContractContado } from '../../contracts/utils/contractCondition';

interface AcceptOnBehalfModalProps {
  isOpen: boolean;
  onClose: () => void;
  quotation: Cotizacion | null;
  onConfirm: (data: { medioConfirmacion: string; notas: string }) => Promise<void>;
  isLoading?: boolean;
}

const MEDIOS_CONFIRMACION = [
  { value: 'LLAMADA_TELEFONICA', label: 'Llamada telefónica' },
  { value: 'WHATSAPP', label: 'WhatsApp / Mensajería' },
  { value: 'PRESENCIAL', label: 'Acuerdo presencial / En obra' },
  { value: 'CORREO_DIRECTO', label: 'Correo electrónico directo' },
  { value: 'OTRO', label: 'Otro medio de confirmación' },
];

export const AcceptOnBehalfModal: React.FC<AcceptOnBehalfModalProps> = ({
  isOpen,
  onClose,
  quotation,
  onConfirm,
  isLoading = false,
}) => {
  const [medioConfirmacion, setMedioConfirmacion] = useState('LLAMADA_TELEFONICA');
  const [notas, setNotas] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const termsCheckboxId = useId();
  const medioId = useId();
  const notasId = useId();

  if (!quotation) return null;

  const handleClose = () => {
    setAcceptedTerms(false);
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      setError('Debes confirmar que el cliente aprobó los términos y condiciones mostrados en la cotización.');
      return;
    }
    setError(null);
    const termsNote = '[Cliente aprobó mediante términos y condiciones de la cotización]';
    const combinedNotes = notas.trim() ? `${termsNote} ${notas.trim()}` : termsNote;
    try {
      await onConfirm({
        medioConfirmacion,
        notas: combinedNotes,
      });
      setNotas('');
      setAcceptedTerms(false);
      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Error al procesar la aceptación de la cotización.',
      );
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      labelledBy={titleId}
      overlayClassName="fixed inset-0 z-50 bg-[#1D2B4E]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 font-sans"
      className="bg-white w-full sm:max-w-xl max-h-[92dvh] sm:max-h-[90dvh] rounded-t-3xl sm:rounded-2xl border border-[#DCE2EC] shadow-2xl overflow-hidden flex flex-col animate-fadeIn"
    >
      <div className="shrink-0 px-4 py-3.5 sm:px-5 sm:py-4 border-t-[3px] border-t-emerald-600 border-b border-[#E5E8EE] bg-gradient-to-r from-emerald-50/80 via-white to-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="p-2 sm:p-2.5 rounded-xl bg-emerald-600 text-white shadow-xs shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 id={titleId} className="font-black text-[#1D2B4E] text-sm sm:text-base leading-snug">
              Aceptar Cotización en Nombre del Cliente
            </h3>
            <p className="text-[11px] sm:text-xs text-[#686B76] font-medium truncate mt-0.5">
              {quotation.numeroCotizacion} (v{quotation.version}) · {quotation.cliente?.nombre}
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Cerrar"
          onClick={handleClose}
          className="p-2 text-[#686B76] hover:text-[#1D2B4E] hover:bg-slate-100 rounded-xl transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4 space-y-3.5">
          {error && (
            <div role="alert" className="p-3 bg-red-50 text-red-700 text-xs font-bold rounded-xl border border-red-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            <div className="col-span-2 sm:col-span-1 bg-[#F8FAFC] border border-[#DCE2EC] px-3 py-2.5 rounded-xl">
              <span className="text-[10px] font-extrabold text-[#686B76] uppercase tracking-wide block">
                Total a Formalizar
              </span>
              <span className="font-mono font-black text-sm text-[#1D2B4E] tabular-nums">
                {formatCurrency(quotation.total)}
              </span>
            </div>
            <div className="bg-[#F8FAFC] border border-[#DCE2EC] px-3 py-2.5 rounded-xl">
              <span className="text-[10px] font-extrabold text-[#686B76] uppercase tracking-wide block">
                Condición
              </span>
              <span className="font-bold text-[#1D2B4E]">
                {isContractContado(quotation) ? 'Contado' : 'Crédito'}
              </span>
            </div>
            <div className="bg-[#F8FAFC] border border-[#DCE2EC] px-3 py-2.5 rounded-xl">
              <span className="text-[10px] font-extrabold text-[#686B76] uppercase tracking-wide block">
                Equipos / Líneas
              </span>
              <span className="font-bold text-[#1D2B4E] tabular-nums">
                {quotation.items?.length || 0} ítems
              </span>
            </div>
          </div>

          <div className="bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl p-3 space-y-1.5 text-[11px] text-slate-600">
            <span className="block text-[10px] font-extrabold text-[#1D2B4E] uppercase tracking-wider">
              Términos y Condiciones de la Cotización
            </span>
            <p className="leading-relaxed">1. Precios estipulados en USD o su equivalente al tipo de cambio oficial.</p>
            <p className="leading-relaxed">2. El combustible, lubricantes y operadores no están incluidos salvo especificación expresa.</p>
            <p className="leading-relaxed">3. El cliente asume la responsabilidad y resguardo de los equipos durante el periodo de renta.</p>
            {Number(quotation.depositoGarantia || 0) > 0 && (
              <p className="font-bold text-slate-800 pt-0.5">
                Depósito en garantía: {formatCurrency(quotation.depositoGarantia!)}
              </p>
            )}
            {quotation.condiciones && (
              <div className="mt-1.5 rounded-lg bg-white border border-[#DCE2EC] px-2.5 py-1.5 text-[11px] font-medium text-slate-700 break-words">
                {quotation.condiciones}
              </div>
            )}
          </div>

          <div>
            <label htmlFor={medioId} className="block text-[11px] font-extrabold text-[#686B76] uppercase mb-1.5">
              Medio de Confirmación del Cliente *
            </label>
            <select
              id={medioId}
              value={medioConfirmacion}
              onChange={(e) => setMedioConfirmacion(e.target.value)}
              className="precision-input text-xs py-2.5"
            >
              {MEDIOS_CONFIRMACION.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={notasId} className="block text-[11px] font-extrabold text-[#686B76] uppercase mb-1.5">
              Observaciones o Notas de Aceptación (Opcional)
            </label>
            <textarea
              id={notasId}
              rows={2}
              value={notas}
              maxLength={900}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Ej. Confirmado por el Ing. Carlos para iniciar alquiler el lunes a primera hora..."
              className="precision-input text-xs resize-none py-2"
            />
          </div>

          <label
            htmlFor={termsCheckboxId}
            className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer select-none transition-colors ${
              acceptedTerms
                ? 'border-emerald-300 bg-emerald-50/70'
                : 'border-[#DCE2EC] bg-[#F8FAFC] hover:bg-slate-50'
            }`}
          >
            <input
              id={termsCheckboxId}
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => {
                setAcceptedTerms(e.target.checked);
                if (e.target.checked && error) setError(null);
              }}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span className="text-[11px] font-bold text-[#1D2B4E] leading-relaxed">
              El cliente aprobó mediante los términos y condiciones mostrados en la cotización.
            </span>
          </label>

          <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <p className="text-[11px] font-medium leading-relaxed">
              Al formalizar, el sistema registrará la cotización como <strong>ACEPTADA</strong>, creará automáticamente el <strong>Contrato de Arrendamiento Oficial</strong> y reservará los equipos en inventario.
            </p>
          </div>
        </div>

        <div className="shrink-0 border-t border-[#E5E8EE] bg-[#F8FAFC] px-4 py-3 sm:px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            disabled={isLoading}
            className="btn-precision-outline text-xs py-2.5 px-4 w-full sm:w-auto justify-center"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isLoading || !acceptedTerms}
            className="btn-precision-primary text-xs py-2.5 px-5 w-full sm:w-auto justify-center flex items-center gap-1.5 disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{isLoading ? 'Formalizando...' : 'Aceptar y Generar Contrato'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
