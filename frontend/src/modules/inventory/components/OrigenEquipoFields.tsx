import React, { useState, useEffect } from 'react';
import type { OrigenEquipoFieldErrors, OrigenEquipoFormState } from '../utils/origen-equipo-form';
import { getProviders } from '../../providers/services/providers.api';

interface OrigenEquipoFieldsProps {
  value: OrigenEquipoFormState;
  onChange: (next: OrigenEquipoFormState) => void;
  errors?: OrigenEquipoFieldErrors;
}

/** Campos densos de origen. Proveedor y precio solo se muestran en subalquiler. */
export const OrigenEquipoFields: React.FC<OrigenEquipoFieldsProps> = ({ value, onChange, errors }) => {
  const esProveedor = value.origenEquipo === 'PROVEEDOR';
  const [providers, setProviders] = useState<Array<{ id: string; nombre: string }>>([]);

  useEffect(() => {
    let active = true;
    getProviders({ activo: true })
      .then((data) => {
        if (active) {
          setProviders(data.map((p) => ({ id: p.id, nombre: p.nombre })));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="p-3 sm:p-4 bg-[#F8FAFC] rounded-xl border border-[#DCE2EC] space-y-3">
      <div>
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E] block">Origen del equipo</span>
        <p className="text-[11px] text-[#686B76] mt-0.5">
          Proveedor: préstamo o subalquiler. El precio es lo que el proveedor cobra a BM, en córdobas. No es la tarifa A, B o C al cliente.
        </p>
      </div>

      <div className={`grid grid-cols-1 ${esProveedor ? 'sm:grid-cols-2' : ''} gap-3`}>
        <div className={esProveedor ? 'sm:col-span-2' : undefined}>
          <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">Origen</label>
          <select
            value={value.origenEquipo}
            onChange={(e) => {
              const origenEquipo = e.target.value === 'PROVEEDOR' ? 'PROVEEDOR' : 'PROPIO';
              onChange({
                ...value,
                origenEquipo,
                proveedorNombre: origenEquipo === 'PROPIO' ? '' : value.proveedorNombre,
                precioProveedor: origenEquipo === 'PROPIO' ? '' : value.precioProveedor,
              });
            }}
            className="w-full text-sm sm:text-xs px-2.5 py-2 rounded-xl border border-[#DCE2EC] bg-white focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] focus:outline-none"
          >
            <option value="PROPIO">Propio (flota BM)</option>
            <option value="PROVEEDOR">Proveedor (préstamo / subalquiler)</option>
          </select>
        </div>

        {esProveedor && (
          <>
            <div>
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                Proveedor <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                list="proveedores-sugeridos"
                value={value.proveedorNombre}
                onChange={(e) => {
                  const val = e.target.value;
                  const matched = providers.find(
                    (p) => p.nombre.toLowerCase() === val.trim().toLowerCase(),
                  );
                  onChange({
                    ...value,
                    proveedorNombre: val,
                    proveedorId: matched ? matched.id : value.proveedorId,
                  });
                }}
                placeholder="Nombre del proveedor"
                className={`w-full text-sm sm:text-xs px-3 py-2 rounded-xl border bg-white focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] focus:outline-none ${
                  errors?.proveedorNombre ? 'border-red-400' : 'border-[#DCE2EC]'
                }`}
              />
              <datalist id="proveedores-sugeridos">
                {providers.map((p) => (
                  <option key={p.id} value={p.nombre} />
                ))}
              </datalist>
              {errors?.proveedorNombre && (
                <p className="text-[10px] text-red-700 mt-1">{errors.proveedorNombre}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                Precio del proveedor (C$) <span className="text-red-600">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={value.precioProveedor}
                onChange={(e) => onChange({ ...value, precioProveedor: e.target.value })}
                placeholder="0.00"
                className={`w-full font-mono tabular-nums text-sm sm:text-xs px-3 py-2 rounded-xl border bg-white focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] focus:outline-none ${
                  errors?.precioProveedor ? 'border-red-400' : 'border-[#DCE2EC]'
                }`}
              />
              {errors?.precioProveedor && (
                <p className="text-[10px] text-red-700 mt-1">{errors.precioProveedor}</p>
              )}
            </div>

          </>
        )}

        <div className={esProveedor ? 'sm:col-span-2' : undefined}>
          <label className="flex items-center gap-2 text-xs font-semibold text-[#1D2B4E]">
            <input
              type="checkbox"
              checked={value.disponibleParaRenta}
              onChange={(e) => onChange({ ...value, disponibleParaRenta: e.target.checked })}
              className="rounded border-[#DCE2EC] accent-[#1D2B4E] w-4 h-4"
            />
            Disponible para rentar
          </label>
          <p className="text-[11px] text-[#686B76] mt-1">
            Si se desmarca, el equipo queda en inventario pero no entra a cotización ni contrato.
          </p>
        </div>
      </div>
    </div>
  );
};

interface OrigenProveedorNotaProps {
  origenEquipo?: 'PROPIO' | 'PROVEEDOR' | null;
  proveedorNombre?: string | null;
  precioProveedor?: number | null;
  disponibleParaRenta?: boolean | null;
  className?: string;
}

/** Línea densa y distintiva para el expandido y la ficha. Solo cuando el origen es de proveedor. */
export const OrigenProveedorNota: React.FC<OrigenProveedorNotaProps> = ({
  origenEquipo,
  proveedorNombre,
  precioProveedor,
  disponibleParaRenta,
  className,
}) => {
  if (origenEquipo !== 'PROVEEDOR') return null;
  const precio =
    precioProveedor != null && Number.isFinite(Number(precioProveedor))
      ? `C$ ${Number(precioProveedor).toLocaleString('es-NI')}`
      : 'Sin precio';
  const renta = disponibleParaRenta === false ? 'No disponible para rentar' : 'Disponible para rentar';
  const nombre = proveedorNombre?.trim() || 'Sin nombre';

  return (
    <div className={className ?? 'mt-1 flex flex-col gap-0.5'}>
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 w-fit shadow-2xs">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block shrink-0" />
        <span>Proveedor · {nombre}</span>
        <span className="font-mono tabular-nums text-amber-700 font-semibold">({precio})</span>
      </span>
      <span className={`text-[11px] font-medium ${disponibleParaRenta === false ? 'text-red-700 uppercase' : 'text-[#686B76]'}`}>
        {renta}
      </span>
    </div>
  );
};

