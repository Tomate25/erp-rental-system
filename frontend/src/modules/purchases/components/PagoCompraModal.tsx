import React, { useState, useEffect } from 'react';
import { X, CreditCard, AlertTriangle, CheckCircle2, Banknote } from 'lucide-react';
import { CUENTAS_EGRESO } from './CompraInsumoModal';
import { formatCurrency } from '../../../shared/utils/formatters';
import type { RegistrarPagoCompraPayload } from '../types/purchases.types';

interface PagoCompraModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  saldoPendiente: number;
  onSubmitPago: (payload: RegistrarPagoCompraPayload) => Promise<void>;
}

const METODOS_PAGO = [
  { value: 'TRANSFERENCIA', label: 'Transferencia Bancaria' },
  { value: 'EFECTIVO', label: 'Efectivo' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'TARJETA', label: 'Tarjeta Corporativa' },
];

export const PagoCompraModal: React.FC<PagoCompraModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  saldoPendiente,
  onSubmitPago,
}) => {
  const [monto, setMonto] = useState('');
  const [fechaPago, setFechaPago] = useState(() => new Date().toISOString().slice(0, 10));
  const [cuentaPagoCodigo, setCuentaPagoCodigo] = useState('110201');
  const [metodoPago, setMetodoPago] = useState('TRANSFERENCIA');
  const [referencia, setReferencia] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMonto(saldoPendiente > 0 ? String(Number(saldoPendiente.toFixed(2))) : '');
      setFechaPago(new Date().toISOString().slice(0, 10));
      setCuentaPagoCodigo('110201');
      setMetodoPago('TRANSFERENCIA');
      setReferencia('');
      setObservaciones('');
      setError(null);
    }
  }, [isOpen, saldoPendiente]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  const montoNumerico = Number(monto) || 0;
  const saldoRestante = Math.max(0, Math.round((saldoPendiente - montoNumerico) * 100) / 100);
  const esPagoCompleto =
    saldoPendiente > 0 && Math.abs(montoNumerico - saldoPendiente) < 0.01;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(monto);
    if (!num || num <= 0) {
      setError('El monto del pago debe ser mayor a cero.');
      return;
    }
    if (num > saldoPendiente + 0.01) {
      setError(`El monto excede el saldo pendiente (${formatCurrency(saldoPendiente)}).`);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSubmitPago({
        monto: num,
        fechaPago,
        metodoPago,
        cuentaPagoCodigo,
        referencia: referencia.trim() || undefined,
        observaciones: observaciones.trim() || undefined,
      });
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Error al registrar el pago al proveedor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1D2B4E]/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pago-compra-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="relative w-full max-w-lg bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#DCE2EC] flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header Unificado BM */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
              <CreditCard className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3
                id="pago-compra-modal-title"
                className="text-sm sm:text-base font-bold text-[#1D2B4E] truncate"
              >
                {title}
              </h3>
              <p className="text-xs text-[#686B76] truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar modal de pago"
            className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span className="font-medium">{error}</span>
              </div>
            )}

            {/* Tarjeta Compacta de Saldo Pendiente */}
            <div className="p-3.5 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Saldo Pendiente Actual:
                </span>
                <span className="text-base sm:text-lg font-bold text-[#1D2B4E] tabular-nums">
                  {formatCurrency(saldoPendiente)}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E8EE]">
                <span className="text-[11px] text-[#686B76] tabular-nums">
                  Saldo luego del abono:{' '}
                  <strong className={saldoRestante === 0 ? 'text-emerald-700' : 'text-[#1D2B4E]'}>
                    {formatCurrency(saldoRestante)}
                  </strong>
                </span>
                {!esPagoCompleto && saldoPendiente > 0 && (
                  <button
                    type="button"
                    onClick={() => setMonto(String(Number(saldoPendiente.toFixed(2))))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#1D2B4E] bg-[#FEF0C7] hover:bg-[#FDC62B]/40 border border-[#FDC62B]/60 rounded-lg transition-colors cursor-pointer"
                  >
                    <Banknote className="w-3.5 h-3.5" />
                    <span>Pagar saldo completo</span>
                  </button>
                )}
              </div>
            </div>

            {/* Monto y Fecha */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                  Monto a Pagar (C$) <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#686B76] pointer-events-none">
                    C$
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={monto}
                    onChange={(e) => setMonto(e.target.value)}
                    placeholder="0.00"
                    className="precision-input pl-9 text-right font-semibold tabular-nums"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                  Fecha de Pago <span className="text-red-600">*</span>
                </label>
                <input
                  type="date"
                  value={fechaPago}
                  onChange={(e) => setFechaPago(e.target.value)}
                  className="precision-input tabular-nums"
                  required
                />
              </div>
            </div>

            {/* Cuenta y Método de Pago */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                  Cuenta Banco / Caja
                </label>
                <select
                  value={cuentaPagoCodigo}
                  onChange={(e) => {
                    const code = e.target.value;
                    setCuentaPagoCodigo(code);
                    setMetodoPago(code.startsWith('1101') ? 'EFECTIVO' : 'TRANSFERENCIA');
                  }}
                  className="precision-input"
                >
                  {CUENTAS_EGRESO.map((c) => (
                    <option key={c.codigo} value={c.codigo}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                  Método de Pago
                </label>
                <select
                  value={metodoPago}
                  onChange={(e) => setMetodoPago(e.target.value)}
                  className="precision-input"
                >
                  {METODOS_PAGO.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Referencia */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                Referencia / Cheque / Transferencia
              </label>
              <input
                type="text"
                placeholder="Ej. TRF-889210"
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
                className="precision-input font-mono"
              />
            </div>

            {/* Observaciones */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                Observaciones
              </label>
              <input
                type="text"
                placeholder="Opcional: notas del abono o comprobante"
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                className="precision-input"
              />
            </div>
          </div>

          {/* Footer Fijo */}
          <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="btn-precision-outline w-full sm:w-auto cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-semibold text-sm rounded-xl shadow-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#FDC62B] disabled:opacity-50 w-full sm:w-auto cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? 'Registrando...' : 'Confirmar Pago (210101)'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
