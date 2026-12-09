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
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-amber-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-base">
                Confirmar Disponibilidad / Renta Externa
              </h3>
              <p className="text-xs text-slate-600 font-medium">
                {quotation.numeroCotizacion} · {quotation.cliente?.nombre}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4">
          <div className="p-3 rounded-xl bg-blue-50/80 border border-blue-200 text-xs text-blue-900 font-medium flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <span>
              Esta cotización tiene equipos sin existencia propia en el período. Al confirmar la renta externa con un proveedor (o validar que la existencia propia ya fue liberada), se habilitará la generación del contrato.
            </span>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
              {error}
            </div>
          )}

          {rows.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No hay equipos pendientes por confirmar en esta cotización.
            </div>
          ) : (
            <div className="space-y-3">
              {rows.map((row, idx) => (
                <div
                  key={row.itemId}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-black text-xs text-slate-900">
                      {row.descripcion}
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-black">
                      Cant: {row.cantidad} u.
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => updateRow(idx, { modo: 'PROVEEDOR' })}
                      className={`p-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        row.modo === 'PROVEEDOR'
                          ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      Renta Externa a Proveedor
                    </button>
                    <button
                      type="button"
                      onClick={() => updateRow(idx, { modo: 'STOCK_PROPIO' })}
                      className={`p-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        row.modo === 'STOCK_PROPIO'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Existencia Propia Liberada
                    </button>
                  </div>

                  {row.modo === 'PROVEEDOR' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">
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
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl font-bold text-slate-800"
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
                        <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">
                          Nombre del Proveedor *
                        </label>
                        <input
                          type="text"
                          value={row.proveedorNombre}
                          onChange={(e) =>
                            updateRow(idx, { proveedorNombre: e.target.value })
                          }
                          placeholder="Ej. Maquinaria Externa S.A."
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl font-bold text-slate-800"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">
                          Costo Proveedor (C$, opcional)
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={row.costoRentaExterna}
                          onChange={(e) =>
                            updateRow(idx, { costoRentaExterna: e.target.value })
                          }
                          placeholder="0.00"
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl font-mono font-bold text-slate-800"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">
                          Notas / Referencia (opcional)
                        </label>
                        <input
                          type="text"
                          value={row.notas}
                          onChange={(e) => updateRow(idx, { notas: e.target.value })}
                          placeholder="Ej. Confirmado con entrega mañana 8am"
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl font-medium text-slate-800"
                        />
                      </div>
                    </div>
                  )}

                  {row.modo === 'STOCK_PROPIO' && (
                    <div className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 font-medium">
                      El sistema validará en tiempo real que el equipo original ya tenga existencia disponible en flota propia antes de confirmar.
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isLoading || rows.length === 0}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {isLoading ? 'Confirmando...' : 'Confirmar Existencia / Disponibilidad'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
