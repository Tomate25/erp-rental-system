import React, { useId, useState } from 'react';
import { X, Send, AlertTriangle } from 'lucide-react';
import { LIMITS } from '../../../shared/validation/limits';
import { notasRevisionSchema } from '../validators/quotation.validator';
import { Modal } from '../../../shared/components/Modal';

interface RevisionNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (nota: string) => void;
  isLoading?: boolean;
}

export const RevisionNoteModal: React.FC<RevisionNoteModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  isLoading = false,
}) => {
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = notasRevisionSchema.safeParse(nota);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setError(null);
    onSubmit(parsed.data);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      labelledBy={titleId}
      overlayClassName="fixed inset-0 z-50 bg-[#1B1D22]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 font-sans"
      className="bg-white w-full sm:max-w-lg max-h-[92dvh] sm:max-h-[90dvh] rounded-t-3xl sm:rounded-2xl border border-[#E5E8EE] shadow-2xl overflow-hidden flex flex-col animate-fadeIn"
    >
        <div className="shrink-0 px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[#E5E8EE] flex items-center justify-between gap-3 bg-[#FDF2E9]">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="p-2 sm:p-2.5 rounded-xl bg-[#C55500] text-white shadow-xs shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 id={titleId} className="font-black text-[#1B1D22] text-sm sm:text-base leading-snug">
                Devolver Cotización con Observaciones
              </h3>
              <p className="text-[11px] sm:text-xs text-[#747780] font-medium">
                Especifica las razones por las cuales se requiere modificar esta cotización.
              </p>
            </div>
          </div>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="p-2 text-[#747780] hover:text-[#1B1D22] rounded-xl transition-colors shrink-0 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 sm:px-5 space-y-4">
            {error && (
              <div role="alert" className="p-3 bg-red-50 text-red-700 text-xs font-bold rounded-xl border border-red-200">
                {error}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-extrabold text-[#747780] uppercase mb-1.5">
                Motivo u Observación de Devolución *
              </label>
              <textarea
                rows={4}
                value={nota}
                maxLength={LIMITS.cotizacion.notasRevision}
                onChange={(e) => setNota(e.target.value)}
                placeholder="Ej. El precio del equipo X está por debajo del margen autorizado. Por favor ajustar a C$ 150..."
                className="precision-input text-xs resize-none"
                autoFocus
              />
            </div>
          </div>

          <div className="shrink-0 border-t border-[#E5E8EE] bg-[#F8FAFC] px-4 py-3 sm:px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-precision-outline text-xs py-2.5 sm:py-2 px-4 w-full sm:w-auto justify-center"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="w-full sm:w-auto justify-center px-4 py-2.5 sm:py-2 bg-[#C55500] text-white hover:bg-[#A34500] font-extrabold text-xs rounded-xl shadow-md shadow-[#C55500]/20 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Devolver con Observaciones</span>
            </button>
          </div>
        </form>
    </Modal>
  );
};
