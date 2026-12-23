import React, { useEffect, useState } from 'react';
import { X, Mail, Send, Copy, Check } from 'lucide-react';
import type { Cotizacion } from '../types/quotation.types';

interface SendQuotationModalProps {
  isOpen: boolean;
  quotation: Cotizacion | null;
  onClose: () => void;
  onConfirm: (emailDestino: string) => Promise<void>;
  isLoading?: boolean;
}

export const SendQuotationModal: React.FC<SendQuotationModalProps> = ({
  isOpen,
  quotation,
  onClose,
  onConfirm,
  isLoading = false,
}) => {
  const [emailDestino, setEmailDestino] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen || !quotation) return;
    setError(null);
    setCopied(false);
    setEmailDestino(quotation.email || quotation.cliente?.emailFacturacion || '');
  }, [isOpen, quotation]);

  if (!isOpen || !quotation) return null;

  const publicUrl = quotation.tokenPublico
    ? `${window.location.origin}/cotizacion/${quotation.tokenPublico}`
    : '';

  const handleCopy = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copia el enlace de la cotización:', publicUrl);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = emailDestino.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Ingresa un correo electrónico válido del cliente.');
      return;
    }
    try {
      await onConfirm(trimmed);
      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'No se pudo enviar la cotización al cliente.',
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md max-h-[92dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-2xl shadow-xl overflow-hidden flex flex-col">
        <div className="shrink-0 p-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#1A73E8] flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-black text-slate-900 text-sm">
                Enviar Cotización al Cliente
              </h3>
              <p className="text-[11px] text-slate-500 font-medium truncate">
                {quotation.numeroCotizacion} (v{quotation.version}) · {quotation.cliente?.nombre}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/70 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
            {error && (
              <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                {error}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-1.5">
                Correo electrónico del cliente *
              </label>
              <input
                type="email"
                required
                value={emailDestino}
                onChange={(e) => setEmailDestino(e.target.value)}
                placeholder="cliente@empresa.com"
                className="w-full px-3 py-2.5 sm:py-2 text-xs bg-white border border-slate-300 rounded-xl font-bold text-slate-800 focus:outline-none focus:border-[#1A73E8]"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                El cliente recibirá la cotización aprobada con el enlace seguro para visualizarla, aceptarla o rechazarla.
              </p>
            </div>

            {publicUrl && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <span className="text-[10px] font-extrabold text-slate-500 uppercase block">
                  O compartir enlace directo (WhatsApp / Correo)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={publicUrl}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] font-mono bg-white border border-slate-200 rounded-lg text-slate-600"
                  />
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="w-full sm:w-auto px-3.5 py-2.5 sm:py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="w-full sm:w-auto justify-center px-4 py-2.5 sm:py-2 rounded-xl bg-[#1A73E8] hover:bg-blue-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              {isLoading ? 'Enviando...' : 'Enviar al Cliente'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
