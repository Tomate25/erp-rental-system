import React, { useState, useEffect } from 'react';
import { Search, Filter, X, Truck } from 'lucide-react';
import { getProviders } from '../../providers/services/providers.api';
import type { Provider } from '../../providers/types/provider.types';

export interface InventoryFilterValues {
  query: string;
  familia: string;
  estado: string;
  marca: string;
  origen: string;
  proveedorId?: string;
}

interface InventoryFiltersProps {
  values: InventoryFilterValues;
  onChange: (newValues: InventoryFilterValues) => void;
  familias: string[];
  marcas: string[];
  estados?: Array<{ value: string; label: string }>;
  className?: string;
}

const DEFAULT_ESTADOS = [
  { value: '', label: 'Todos los estados' },
  { value: 'DISPONIBLE', label: 'Disponibles' },
  { value: 'ALQUILADO', label: 'Alquilados' },
  { value: 'RESERVADO', label: 'Reservados' },
  { value: 'EN_REPARACION', label: 'En reparación' },
  { value: 'BAJA', label: 'Dados de baja' },
];

const ORIGENES = [
  { value: '', label: 'Todo origen' },
  { value: 'PROPIO', label: 'Propios' },
  { value: 'PROVEEDOR', label: 'De proveedor' },
  { value: 'NO_RENTA', label: 'No promovibles' },
];

export const InventoryFilters: React.FC<InventoryFiltersProps> = ({
  values,
  onChange,
  familias,
  marcas,
  estados = DEFAULT_ESTADOS,
  className = '',
}) => {
  // Estado local para input de búsqueda con debounce de 300ms
  const [localSearch, setLocalSearch] = useState(values.query);
  const [providers, setProviders] = useState<Provider[]>([]);

  useEffect(() => {
    getProviders({ activo: true })
      .then(setProviders)
      .catch(() => setProviders([]));
  }, []);

  useEffect(() => {
    setLocalSearch(values.query);
  }, [values.query]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (localSearch !== values.query) {
        onChange({ ...values, query: localSearch });
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [localSearch, values, onChange]);

  const handleClearSearch = () => {
    setLocalSearch('');
    onChange({ ...values, query: '' });
  };

  const handleSelectChange = (field: keyof Omit<InventoryFilterValues, 'query'>, val: string) => {
    onChange({ ...values, [field]: val });
  };

  const hasActiveFilters = Boolean(
    values.query || values.familia || values.estado || values.marca || values.origen || values.proveedorId
  );

  const handleResetAll = () => {
    setLocalSearch('');
    onChange({
      query: '',
      familia: '',
      estado: '',
      marca: '',
      origen: '',
      proveedorId: '',
    });
  };

  return (
    <div
      className={`bg-white p-3 sm:p-3.5 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col xl:flex-row gap-2.5 xl:items-center xl:justify-between ${className}`}
    >
      {/* Buscador con debounce de 300ms */}
      <div className="relative w-full xl:max-w-sm">
        <label htmlFor="inventory-search-input" className="sr-only">
          Buscar por código, descripción o serie
        </label>
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#686B76]">
          <Search className="w-4 h-4" aria-hidden="true" />
        </div>
        <input
          id="inventory-search-input"
          type="text"
          value={localSearch}
          onChange={(e) => setLocalSearch(e.target.value)}
          placeholder="Buscar por código, descripción o serie..."
          className="w-full pl-9 pr-8 py-2 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-xs font-medium text-[#1D2B4E] placeholder:text-[#686B76] focus:bg-white focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
        />
        {localSearch && (
          <button
            type="button"
            onClick={handleClearSearch}
            className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-[#686B76] hover:text-[#1D2B4E] focus:outline-none cursor-pointer"
            aria-label="Limpiar búsqueda"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Selectores de Filtro: grilla 2 cols en móvil, fila fluida en escritorio */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
        {/* Familia */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs transition-colors ${
            values.familia
              ? 'bg-[#EEF2F8] border-[#1D2B4E]/35'
              : 'bg-[#F8FAFC] border-[#DCE2EC] hover:border-[#1D2B4E]/30'
          }`}
        >
          <Filter className="w-3.5 h-3.5 text-[#686B76] shrink-0" aria-hidden="true" />
          <label htmlFor="filter-familia" className="sr-only">
            Filtrar por familia
          </label>
          <select
            id="filter-familia"
            value={values.familia}
            onChange={(e) => handleSelectChange('familia', e.target.value)}
            className="w-full sm:w-auto bg-transparent focus:outline-none font-semibold text-[#1D2B4E] cursor-pointer pr-1 truncate"
          >
            <option value="">Todas las familias</option>
            {familias.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>

        {/* Marca */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs transition-colors ${
            values.marca
              ? 'bg-[#EEF2F8] border-[#1D2B4E]/35'
              : 'bg-[#F8FAFC] border-[#DCE2EC] hover:border-[#1D2B4E]/30'
          }`}
        >
          <label htmlFor="filter-marca" className="sr-only">
            Filtrar por marca
          </label>
          <select
            id="filter-marca"
            value={values.marca}
            onChange={(e) => handleSelectChange('marca', e.target.value)}
            className="w-full sm:w-auto bg-transparent focus:outline-none font-semibold text-[#1D2B4E] cursor-pointer pr-1 truncate"
          >
            <option value="">Todas las marcas</option>
            {marcas.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        {/* Origen */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs transition-colors ${
            values.origen
              ? 'bg-[#EEF2F8] border-[#1D2B4E]/35'
              : 'bg-[#F8FAFC] border-[#DCE2EC] hover:border-[#1D2B4E]/30'
          }`}
        >
          <label htmlFor="filter-origen" className="sr-only">
            Filtrar por origen
          </label>
          <select
            id="filter-origen"
            value={values.origen || ''}
            onChange={(e) => {
              const val = e.target.value;
              onChange({
                ...values,
                origen: val,
                proveedorId: val === 'PROVEEDOR' ? values.proveedorId : '',
              });
            }}
            className="w-full sm:w-auto bg-transparent focus:outline-none font-semibold text-[#1D2B4E] cursor-pointer pr-1 truncate"
          >
            {ORIGENES.map((item) => (
              <option key={item.value || 'todos'} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        {/* Proveedor específico */}
        {values.origen === 'PROVEEDOR' && providers.length > 0 && (
          <div className="col-span-2 sm:col-span-1 flex items-center gap-1.5 bg-amber-50 border border-amber-200 px-2.5 py-2 rounded-xl text-xs">
            <Truck className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
            <label htmlFor="filter-proveedor" className="sr-only">
              Filtrar por proveedor específico
            </label>
            <select
              id="filter-proveedor"
              value={values.proveedorId || ''}
              onChange={(e) => handleSelectChange('proveedorId', e.target.value)}
              className="w-full sm:w-auto bg-transparent focus:outline-none font-semibold text-amber-800 cursor-pointer pr-1 truncate"
            >
              <option value="">Todos los proveedores</option>
              {providers.map((p) => (
                <option key={p.id} value={p.nombre}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Estado */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs transition-colors ${
            values.estado
              ? 'bg-[#EEF2F8] border-[#1D2B4E]/35'
              : 'bg-[#F8FAFC] border-[#DCE2EC] hover:border-[#1D2B4E]/30'
          }`}
        >
          <label htmlFor="filter-estado" className="sr-only">
            Filtrar por estado
          </label>
          <select
            id="filter-estado"
            value={values.estado}
            onChange={(e) => handleSelectChange('estado', e.target.value)}
            className="w-full sm:w-auto bg-transparent focus:outline-none font-semibold text-[#1D2B4E] cursor-pointer pr-1 truncate"
          >
            {estados.map((st) => (
              <option key={st.value} value={st.value}>
                {st.label}
              </option>
            ))}
          </select>
        </div>

        {/* Botón Reset si hay filtros aplicados */}
        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetAll}
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50/70 hover:bg-red-50 border border-red-200 rounded-xl transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDC62B]"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Limpiar filtros</span>
          </button>
        )}
      </div>
    </div>
  );
};
