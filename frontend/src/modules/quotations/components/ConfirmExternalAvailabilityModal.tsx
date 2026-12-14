import React, { useEffect, useState } from 'react';
import { X, Truck, CheckCircle2, AlertTriangle, Building2 } from 'lucide-react';
import type { Cotizacion } from '../types/quotation.types';
import { getProviders } from '../../providers/services/providers.api';
import type { Provider } from '../../providers/types/provider.types';
import type { ConfirmExternalItemPayload } from '../services/quotations.api';

interface ConfirmExternalAvailabilityModalProps {
  isOpen: boolean;
  quotation: Cotizacion | null;
  onClose: () => void;
  onConfirm: (payload: { items: ConfirmExternalItemPayload[] }) => Promise<void>;
  isLoading?: boolean;
}

interface ItemFormState {
  itemId: string;
  descripcion: string;
  cantidad: number;
  modo: 'PROVEEDOR' | 'STOCK_PROPIO';
  proveedorId: string;
  proveedorNombre: string;
  costoRentaExterna: string;
  notas: string;
}

export const ConfirmExternalAvailabilityModal: React.FC<
  ConfirmExternalAvailabilityModalProps
> = ({ isOpen, quotation, onClose, onConfirm, isLoading = false }) => {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [rows, setRows] = useState<ItemFormState[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !quotation) return;
    setError(null);
    const pendingItems = (quotation.items || []).filter(
      (it) => it.requiereRentaExterna && !it.disponibilidadExternaConfirmada && it.id,
    );
    setRows(
      pendingItems.map((it) => ({
        itemId: it.id!,
        descripcion: it.descripcion,
        cantidad: Number(it.cantidad) || 1,
        modo: 'PROVEEDOR',
        proveedorId: '',
        proveedorNombre: it.proveedorExternoNombre || '',
        costoRentaExterna: it.costoRentaExterna ? String(it.costoRentaExterna) : '',
        notas: it.notasRentaExterna || '',
      })),
    );
    getProviders({ activo: true })
      .then((list) => setProviders(Array.isArray(list) ? list : []))
      .catch(() => setProviders([]));
  }, [isOpen, quotation]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isLoading, onClose]);

  if (!isOpen || !quotation) return null;

  const updateRow = (idx: number, patch: Partial<ItemFormState>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const payloadItems: ConfirmExternalItemPayload[] = [];
    for (const row of rows) {
      if (row.modo === 'PROVEEDOR' && !row.proveedorId && !row.proveedorNombre.trim()) {
        setError(
          `Indica el proveedor de renta externa para "${row.descripcion}" (o cambia a "Existencia propia liberada").`,
        );
        return;
      }
      const costoNum = row.costoRentaExterna.trim()
        ? parseFloat(row.costoRentaExterna)
        : undefined;
      if (costoNum !== undefined && (!Number.isFinite(costoNum) || costoNum < 0)) {
        setError(`El costo de renta externa para "${row.descripcion}" debe ser un número válido.`);
        return;
      }

      payloadItems.push({
        itemId: row.itemId,
        proveedorId: row.modo === 'PROVEEDOR' && row.proveedorId ? row.proveedorId : undefined,
        proveedorNombre:
          row.modo === 'PROVEEDOR' ? row.proveedorNombre.trim() || undefined : undefined,
        costoRentaExterna: row.modo === 'PROVEEDOR' ? costoNum : undefined,
        crearEquipoProveedor: row.modo === 'PROVEEDOR',
        notas: row.notas.trim() || undefined,
      });
    }

    try {
      await onConfirm({ items: payloadItems });
      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'No se pudo confirmar la disponibilidad de los equipos.',
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-external-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLoading) onClose();
      }}
    >
      <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#DCE2EC] overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-4 border-b border-[#E5E8EE] flex items-center justify-between gap-3 bg-[#F8FAFC] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="confirm-external-modal-title"
                className="font-bold text-[#1D2B4E] text-sm sm:text-base leading-tight"
              >
                Confirmar Disponibilidad / Renta Externa
              </h3>
              <p className="text-xs text-[#686B76] font-medium truncate mt-0.5">
                {quotation.numeroCotizacion} · {quotation.cliente?.nombre}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Cerrar modal"
            className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] rounded-lg hover:bg-[#EEF2F8] transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="overflow-y-auto p-5 space-y-4 flex-1">
            <div className="p-3.5 rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] text-xs text-[#1D2B4E] font-medium flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <span>
                Esta cotización tiene equipos sin existencia propia en el período. Al confirmar la renta externa con un proveedor (o validar que la existencia propia ya fue liberada), se habilitará la generación del contrato.
              </span>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                {error}
              </div>
            )}

            {rows.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#686B76]">
                No hay equipos pendientes por confirmar en esta cotización.
              </div>
            ) : (
              <div className="space-y-3">
                {rows.map((row, idx) => (
                  <div
                    key={row.itemId}
                    className="p-4 rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-bold text-xs sm:text-sm text-[#1D2B4E]">
                        {row.descripcion}
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#FEF0C7] text-[#1D2B4E] border border-[#FDC62B]/70 text-[11px] font-semibold tabular-nums shrink-0">
                        Cant: {row.cantidad} u.
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => updateRow(idx, { modo: 'PROVEEDOR' })}
                        className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                          row.modo === 'PROVEEDOR'
                            ? 'bg-[#1D2B4E] text-white border-[#1D2B4E] shadow-xs'
                            : 'bg-white text-[#4A5568] border-[#DCE2EC] hover:bg-[#EEF2F8]'
                        }`}
                      >
                        <Building2 className={`w-3.5 h-3.5 ${row.modo === 'PROVEEDOR' ? 'text-[#FDC62B]' : ''}`} />
                        Renta Externa a Proveedor
                      </button>
                      <button
                        type="button"
                        onClick={() => updateRow(idx, { modo: 'STOCK_PROPIO' })}
                        className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                          row.modo === 'STOCK_PROPIO'
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'bg-white text-[#4A5568] border-[#DCE2EC] hover:bg-[#EEF2F8]'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Existencia Propia Liberada
                      </button>
                    </div>

                    {row.modo === 'PROVEEDOR' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                            Proveedor registrado
                          </label>
                          <select
                            value={row.proveedorId}
                            onChange={(e) => {
                              const selected = providers.find((p) => p.id === e.target.value);
                              updateRow(idx, {
                                proveedorId: e.target.value,
                                proveedorNombre: selected ? selected.nombre : row.proveedorNombre,
                              });
                            }}
                            className="w-full px-3 py-2 text-xs bg-white border border-[#DCE2EC] rounded-xl font-medium text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                          >
                            <option value="">-- Escribir manualmente o seleccionar --</option>
                            {providers.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nombre}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                            Nombre del Proveedor *
                          </label>
                          <input
                            type="text"
                            value={row.proveedorNombre}
                            onChange={(e) =>
                              updateRow(idx, { proveedorNombre: e.target.value })
                            }
                            placeholder="Ej. Maquinaria Externa S.A."
                            className="w-full px-3 py-2 text-xs bg-white border border-[#DCE2EC] rounded-xl font-medium text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                            Costo Proveedor (C$, opcional)
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#686B76] pointer-events-none">
                              C$
                            </span>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={row.costoRentaExterna}
                              onChange={(e) =>
                                updateRow(idx, { costoRentaExterna: e.target.value })
                              }
                              placeholder="0.00"
                              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#DCE2EC] rounded-xl font-semibold text-right tabular-nums text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                            Notas / Referencia (opcional)
                          </label>
                          <input
                            type="text"
                            value={row.notas}
                            onChange={(e) => updateRow(idx, { notas: e.target.value })}
                            placeholder="Ej. Confirmado con entrega mañana 8am"
                            className="w-full px-3 py-2 text-xs bg-white border border-[#DCE2EC] rounded-xl font-medium text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                          />
                        </div>
                      </div>
                    )}

                    {row.modo === 'STOCK_PROPIO' && (
                      <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3 font-medium">
                        El sistema validará en tiempo real que el equipo original ya tenga existencia disponible en flota propia antes de confirmar.
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 px-5 py-3.5 border-t border-[#E5E8EE] bg-[#F8FAFC] shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="w-full sm:w-auto px-4 py-2 rounded-xl border border-[#DCE2EC] bg-white text-xs font-semibold text-[#4A5568] hover:bg-[#EEF2F8] cursor-pointer transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isLoading || rows.length === 0}
              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4 text-[#FDC62B]" />
              {isLoading ? 'Confirmando...' : 'Confirmar Existencia / Disponibilidad'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
