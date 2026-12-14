import React, { useState } from 'react';
import { ArrowUpDown, TrendingDown, RefreshCw, AlertTriangle, X } from 'lucide-react';
import type { Insumo, AjustarStockPayload } from '../types/insumo.types';
import { ajustarStockInsumo } from '../services/insumo.api';
import { formatCurrency } from '../../../shared/utils/formatters';
import { ModalShell, inputCls, labelCls, btnOutlineCls, btnPrimaryCls } from './ModalShell';

interface AjustarStockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  insumo: Insumo;
}

export const AjustarStockModal: React.FC<AjustarStockModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  insumo,
}) => {
  const [tipoAjuste, setTipoAjuste] = useState<'SALIDA' | 'AJUSTE_DIRECTO'>('AJUSTE_DIRECTO');
  const [cantidad, setCantidad] = useState<number | ''>('');
  const [motivo, setMotivo] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const stockActual = Number(insumo.stockActual);
  const costo = Number(insumo.costoUnitario) || 0;
  const cantNum = Number(cantidad) || 0;
  const hasQty = cantidad !== '' && cantNum > 0;

  const exceedsStock = tipoAjuste === 'SALIDA' && cantNum > stockActual;
  const projectedStock =
    tipoAjuste === 'SALIDA' ? stockActual - cantNum : hasQty ? cantNum : stockActual;
  const diferencia = projectedStock - stockActual;
  const valorDiferencia = diferencia * costo;
  const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '-' : '');
  const blocked = !hasQty || exceedsStock;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cantidad || Number(cantidad) <= 0) {
      setError('La cantidad debe ser mayor a cero.');
      return;
    }
    if (exceedsStock) {
      setError(`Stock insuficiente. Stock actual en bodega: ${stockActual} ${insumo.unidadMedida}.`);
      return;
    }
    if (!motivo.trim()) {
      setError('El motivo del ajuste es requerido.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const payload: AjustarStockPayload = {
        cantidad: Number(cantidad),
        tipoAjuste,
        motivo: motivo.trim(),
      };

      await ajustarStockInsumo(insumo.id, payload);
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Error al ajustar el stock.');
    } finally {
      setSaving(false);
    }
  };

  const tipoBtn = (active: boolean) =>
    `p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
      active
        ? 'border-[#1D2B4E] bg-[#1D2B4E] text-white'
        : 'border-[#DCE2EC] bg-white text-[#1D2B4E] hover:bg-[#F8FAFC]'
    }`;

  return (
    <ModalShell
      title="Movimiento de Bodega"
      subtitle={`${insumo.nombre} (${insumo.unidadMedida})`}
      icon={<ArrowUpDown className="w-4 h-4" />}
      onClose={onClose}
    >
      {error && (
        <div className="mx-4 sm:mx-5 mt-4 p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-lg flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Descartar error"
            className="text-red-500 hover:text-red-800 ml-2 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTipoAjuste('AJUSTE_DIRECTO')}
              className={tipoBtn(tipoAjuste === 'AJUSTE_DIRECTO')}
            >
              <RefreshCw className="w-4 h-4" />
              <span>Conteo Físico</span>
            </button>
            <button
              type="button"
              onClick={() => setTipoAjuste('SALIDA')}
              className={tipoBtn(tipoAjuste === 'SALIDA')}
            >
              <TrendingDown className="w-4 h-4" />
              <span>Salida</span>
            </button>
          </div>

          {/* Vista previa en vivo */}
          <div className="rounded-lg border border-[#DCE2EC] bg-[#F8FAFC] divide-y divide-[#E5E8EE] text-xs">
            <div className="grid grid-cols-2">
              <div className="p-3">
                <span className="text-[11px] uppercase tracking-wider font-semibold text-[#686B76] block">
                  Stock actual
                </span>
                <span className="font-bold text-[#1D2B4E] text-sm tabular-nums">
                  {stockActual} {insumo.unidadMedida}
                </span>
              </div>
              <div className="p-3 text-right">
                <span className="text-[11px] uppercase tracking-wider font-semibold text-[#686B76] block">
                  Stock resultante
                </span>
                <span
                  className={`font-bold text-sm tabular-nums ${
                    exceedsStock ? 'text-red-700' : 'text-[#1D2B4E]'
                  }`}
                >
                  {projectedStock} {insumo.unidadMedida}
                </span>
              </div>
            </div>
            {hasQty && (
              <div className="flex items-center justify-between p-3">
                <span className="text-[#686B76]">
                  Diferencia vs. stock actual
                  <span
                    className={`ml-2 font-semibold tabular-nums ${
                      diferencia > 0
                        ? 'text-emerald-700'
                        : diferencia < 0
                        ? 'text-red-700'
                        : 'text-[#686B76]'
                    }`}
                  >
                    {sign(diferencia)}
                    {Math.abs(diferencia)} {insumo.unidadMedida}
                  </span>
                </span>
                <span
                  className={`font-semibold tabular-nums ${
                    diferencia > 0
                      ? 'text-emerald-700'
                      : diferencia < 0
                      ? 'text-red-700'
                      : 'text-[#686B76]'
                  }`}
                >
                  {sign(valorDiferencia)}
                  {formatCurrency(Math.abs(valorDiferencia))}
                </span>
              </div>
            )}
          </div>

          {exceedsStock && (
            <div className="flex items-center gap-2 p-2.5 bg-red-50 border border-red-200 text-red-800 text-xs rounded-lg">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>
                La salida excede el stock disponible ({stockActual} {insumo.unidadMedida}).
              </span>
            </div>
          )}

          <div className="space-y-1">
            <label className={labelCls}>
              {tipoAjuste === 'AJUSTE_DIRECTO'
                ? `Nuevo Stock Físico (${insumo.unidadMedida})`
                : `Cantidad a Retirar (${insumo.unidadMedida})`}{' '}
              <span className="text-red-600">*</span>
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="0.00"
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value === '' ? '' : Number(e.target.value))}
              className={`${inputCls} tabular-nums`}
            />
          </div>

          <div className="space-y-1">
            <label className={labelCls}>
              Motivo o Referencia del Movimiento <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="Ej. Conteo físico mensual / Mantenimiento preventivo lote 3"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-4 sm:px-5 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] shrink-0">
          <button type="button" onClick={onClose} disabled={saving} className={btnOutlineCls}>
            Cancelar
          </button>
          <button type="submit" disabled={saving || blocked} className={btnPrimaryCls}>
            {saving ? 'Registrando...' : 'Confirmar Movimiento'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
