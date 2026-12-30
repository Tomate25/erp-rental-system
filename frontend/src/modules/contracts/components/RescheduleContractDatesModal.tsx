import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  X,
} from 'lucide-react';
import type { Contract } from '../../operations/services/operations.api';
import { rescheduleContractDates } from '../../operations/services/operations.api';
import { serverErrorMessage } from '../../../shared/utils/errors';
import {
  analyzeContractReschedule,
  countBilledCortes,
  diffIsoDays,
  shiftIsoDate,
} from '../utils/contractReschedule';
import { getContractEffectiveEndDate, toIsoDateInput } from '../utils/contractExtension';

interface RescheduleContractDatesModalProps {
  contract: Contract;
  onClose: () => void;
  onSuccess: (updated: Contract) => void;
  onSwitchToExtend?: () => void;
}

export const RescheduleContractDatesModal: React.FC<RescheduleContractDatesModalProps> = ({
  contract,
  onClose,
  onSuccess,
  onSwitchToExtend,
}) => {
  const initialStart = useMemo(() => toIsoDateInput(contract.fechaInicio), [contract.fechaInicio]);
  const initialEnd = useMemo(
    () => toIsoDateInput(getContractEffectiveEndDate(contract)),
    [contract],
  );
  const billedCount = useMemo(() => countBilledCortes(contract), [contract]);
  const hasBilledCortes = billedCount > 0;
  const initialDuration = useMemo(
    () => Math.max(1, diffIsoDays(initialStart, initialEnd)),
    [initialStart, initialEnd],
  );

  const [fechaInicio, setFechaInicio] = useState(initialStart);
  const [fechaFin, setFechaFin] = useState(initialEnd);
  const [keepDuration, setKeepDuration] = useState(hasBilledCortes);
  const [motivo, setMotivo] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const analysis = useMemo(
    () => analyzeContractReschedule(contract, fechaInicio, fechaFin),
    [contract, fechaInicio, fechaFin],
  );

  const handleStartChange = (nextStart: string) => {
    if (keepDuration && nextStart) {
      const targetDays = hasBilledCortes
        ? initialDuration
        : Math.max(1, diffIsoDays(fechaInicio, fechaFin) || initialDuration);
      const nextEnd = shiftIsoDate(nextStart, targetDays);
      if (nextEnd) setFechaFin(nextEnd);
    }
    setFechaInicio(nextStart);
    setError(null);
  };

  const handleEndChange = (nextEnd: string) => {
    setFechaFin(nextEnd);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!analysis.canSubmit) {
      setError(analysis.message);
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const updated = await rescheduleContractDates(contract.id, {
        fechaInicio,
        fechaFin,
        ...(motivo.trim() ? { motivo: motivo.trim() } : {}),
      });
      onSuccess(updated);
    } catch (err: any) {
      setError(serverErrorMessage(err, 'No se pudieron actualizar las fechas del contrato.'));
      setIsSubmitting(false);
    }
  };

  const formatShort = (iso: string) => {
    if (!iso) return '—';
    const d = new Date(`${iso}T12:00:00`);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('es-NI', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  const bannerStyles =
    analysis.status === 'BLOCKED_BILLED_EXTEND' || analysis.status === 'BLOCKED_BILLED_SHORTEN'
      ? 'bg-amber-50 border-amber-300 text-amber-900'
      : analysis.status === 'INVALID_RANGE'
        ? 'bg-red-50 border-red-200 text-red-800'
        : analysis.status === 'SHIFT_BILLED'
          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
          : analysis.status === 'UNCHANGED'
            ? 'bg-neutral-50 border-neutral-200 text-neutral-600'
            : 'bg-blue-50 border-blue-200 text-[#1D2B4E]';

  return (
    <div className="fixed inset-0 bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn font-sans">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-neutral-300 shadow-xl max-w-xl w-full overflow-hidden flex flex-col"
      >
        <div className="px-6 py-4 bg-white border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-[#EEF2F8] border border-[#1D2B4E]/15 text-[#1D2B4E]">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-neutral-950 tracking-tight">
                Ajustar / Reprogramar Fechas
              </h3>
              <p className="text-xs text-neutral-600 font-medium">
                {contract.codigo} · {contract.cliente?.nombre || 'Cliente'}
                {hasBilledCortes && (
                  <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                    {billedCount} corte(s) facturado(s)
                  </span>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer"
            title="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-800 text-xs font-bold rounded-xl flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Resumen de fechas actuales vs nuevas */}
          <div className="grid grid-cols-2 gap-3 text-xs bg-neutral-50 p-3.5 rounded-xl border border-neutral-200">
            <div>
              <span className="text-[10px] font-extrabold text-neutral-500 uppercase block">
                Período actual ({analysis.oldDays}d)
              </span>
              <span className="font-bold text-neutral-900 font-mono">
                {formatShort(analysis.oldStartIso)} → {formatShort(analysis.oldEndIso)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-extrabold text-neutral-500 uppercase block">
                Nuevo período ({analysis.newDays > 0 ? `${analysis.newDays}d` : '—'})
              </span>
              <span className="font-bold text-[#1D2B4E] font-mono">
                {formatShort(fechaInicio)} → {formatShort(fechaFin)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[11px] font-bold text-neutral-900 uppercase tracking-wide block mb-1">
                Fecha de Inicio
              </label>
              <input
                type="date"
                value={fechaInicio}
                onChange={(e) => handleStartChange(e.target.value)}
                required
                className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs font-bold text-neutral-950 focus:outline-none focus:border-[#1D2B4E]"
              />
              <span className="text-[10px] text-neutral-500 block mt-1">
                Permite fechas hacia atrás (ej. ayer).
              </span>
            </div>
            <div>
              <label className="text-[11px] font-bold text-neutral-900 uppercase tracking-wide block mb-1">
                Fecha de Finalización
              </label>
              <input
                type="date"
                value={fechaFin}
                onChange={(e) => handleEndChange(e.target.value)}
                required
                className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs font-bold text-neutral-950 focus:outline-none focus:border-[#1D2B4E]"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={keepDuration}
              onChange={(e) => setKeepDuration(e.target.checked)}
              className="rounded border-neutral-400"
            />
            Mantener duración actual ({initialDuration} día{initialDuration === 1 ? '' : 's'}) al cambiar la fecha de inicio
          </label>

          <div>
            <label className="text-[11px] font-bold text-neutral-900 uppercase tracking-wide block mb-1">
              Motivo del ajuste (opcional)
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ej. Cliente retiró equipo el 29 dic / llegó 3 días después de lo cotizado"
              className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-neutral-900 focus:outline-none focus:border-[#1D2B4E]"
            />
          </div>

          <div className={`p-3 rounded-xl border text-xs font-medium flex flex-col gap-2 ${bannerStyles}`}>
            <div className="flex items-start gap-2">
              {analysis.status === 'BLOCKED_BILLED_EXTEND' ||
              analysis.status === 'BLOCKED_BILLED_SHORTEN' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : analysis.status === 'INVALID_RANGE' ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{analysis.message}</span>
            </div>
            {analysis.status === 'BLOCKED_BILLED_EXTEND' && onSwitchToExtend && (
              <button
                type="button"
                onClick={onSwitchToExtend}
                className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDF5] border border-[#D99B00] text-[#1D2B4E] text-[11px] font-bold hover:bg-[#FFF5D6] cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5 text-[#D99B00]" />
                Ir a Ampliar plazo
              </button>
            )}
          </div>
        </div>

        <div className="px-6 py-4 bg-neutral-50 border-t border-neutral-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-lg text-xs font-bold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isSubmitting || !analysis.canSubmit}
            className="px-4 py-2 rounded-lg text-xs font-black text-white bg-[#1D2B4E] hover:bg-[#15203A] cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
          >
            <CalendarClock className="w-4 h-4" />
            {isSubmitting ? 'Guardando fechas...' : 'Guardar nuevas fechas'}
          </button>
        </div>
      </form>
    </div>
  );
};
