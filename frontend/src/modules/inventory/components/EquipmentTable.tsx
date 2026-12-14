import React, { useState } from 'react';
import { EmptyState } from '../../../shared/components/EmptyState';
import type { Equipment } from '../types/inventory.types';
import { getEquipmentStateLabel, isEnTaller } from '../constants/equipment-status';
import {
  Edit2,
  Trash2,
  Wrench,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Package,
  Fuel,
  Clock,
  Tag,
} from 'lucide-react';

interface EquipmentTableProps {
  equipments: Equipment[];
  viewMode?: 'table' | 'grid';
  onEdit: (equipment: Equipment) => void;
  onDelete: (id: string) => void;
}

type SortField = 'codigo' | 'modelo' | 'categoria' | 'subcategoria' | 'marca' | 'cantidad' | 'precio' | 'estado';
type SortDirection = 'asc' | 'desc';

const SORT_LABELS: Record<SortField, string> = {
  codigo: 'Código',
  modelo: 'Equipo / Modelo',
  categoria: 'Categoría',
  subcategoria: 'Subcategoría',
  marca: 'Marca',
  cantidad: 'Stock disponible',
  precio: 'Tarifa (C$)',
  estado: 'Estado',
};

const formatCurrency = (amount: number): string => {
  const val = Number.isNaN(Number(amount)) ? 0 : Number(amount);
  return `C$ ${val.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const getStatusStyle = (estado: string): { badge: string; dot: string } => {
  switch (estado) {
    case 'DISPONIBLE':
      return {
        badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dot: 'bg-emerald-600',
      };
    case 'RESERVADO':
    case 'EN_MANTENIMIENTO':
    case 'MANTENIMIENTO':
    case 'EN_INSPECCION':
    case 'RETORNO':
    case 'EN_RETORNO':
      return {
        badge: 'bg-amber-50 text-amber-700 border-amber-200',
        dot: 'bg-amber-500',
      };
    case 'DESPACHADO':
    case 'RENTADO':
    case 'EN_ALQUILER':
      return {
        badge: 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]',
        dot: 'bg-[#1D2B4E]',
      };
    case 'BAJA':
      return {
        badge: 'bg-red-50 text-red-700 border-red-200',
        dot: 'bg-red-600',
      };
    case 'FUERA_DE_SERVICIO':
    default:
      return {
        badge: 'bg-[#F4F6F9] text-[#686B76] border-[#DCE2EC]',
        dot: 'bg-[#686B76]',
      };
  }
};

const getModalidadLabel = (modalidad?: Equipment['modalidadRenta']): string | null => {
  if (!modalidad) return null;
  if (modalidad === 'SOLO_DIA') return 'Solo Día';
  if (modalidad === 'SOLO_HORA') return 'Solo Hora';
  return 'Día y Hora';
};

const getCombustibleLabel = (tipo?: Equipment['tipoMedicionCombustible']): string | null => {
  if (!tipo) return null;
  if (tipo === 'BARRAS') return 'Barras';
  if (tipo === 'PORCENTAJE') return 'Porcentaje';
  return 'Pulgadas';
};

const isHourlyEquipment = (eq: Equipment): boolean =>
  eq.modalidadRenta === 'SOLO_HORA' || Boolean(eq.codigo && eq.codigo.startsWith('08-'));

const getTariffs = (eq: Equipment) => {
  const hourly = isHourlyEquipment(eq);
  if (hourly) {
    const base = Number(eq.precioRentaHora || 0);
    return {
      hourly: true,
      unit: '/hr',
      tag: 'HORA',
      tarifaA: base,
      tarifaB: eq.precioHoraB != null ? Number(eq.precioHoraB) : base * 0.85,
      tarifaC: eq.precioHoraC != null ? Number(eq.precioHoraC) : base * 0.75,
    };
  }
  const base = Number(eq.precioRentaDia || 0);
  return {
    hourly: false,
    unit: '/día',
    tag: 'DÍA',
    tarifaA: base,
    tarifaB: eq.precioDiaB != null ? Number(eq.precioDiaB) : base * 0.85,
    tarifaC: eq.precioDiaC != null ? Number(eq.precioDiaC) : base * 0.75,
  };
};

export const EquipmentTable: React.FC<EquipmentTableProps> = ({
  equipments,
  viewMode = 'table',
  onEdit,
  onDelete,
}) => {
  const [sortField, setSortField] = useState<SortField>('codigo');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const getStatusLabel = (estado: string) => getEquipmentStateLabel(estado);
  const isRepairing = (estado: string) => isEnTaller(estado);

  const sortedEquipments = [...equipments].sort((a, b) => {
    let aVal: string | number = '';
    let bVal: string | number = '';

    switch (sortField) {
      case 'codigo':
        aVal = (a.codigo || '').toLowerCase();
        bVal = (b.codigo || '').toLowerCase();
        break;
      case 'modelo':
        aVal = a.modelo.toLowerCase();
        bVal = b.modelo.toLowerCase();
        break;
      case 'categoria':
        aVal = (a.categoria?.nombre || '').toLowerCase();
        bVal = (b.categoria?.nombre || '').toLowerCase();
        break;
      case 'subcategoria':
        aVal = (a.subcategoria?.nombre || '').toLowerCase();
        bVal = (b.subcategoria?.nombre || '').toLowerCase();
        break;
      case 'marca':
        aVal = (a.marca?.nombre || '').toLowerCase();
        bVal = (b.marca?.nombre || '').toLowerCase();
        break;
      case 'cantidad':
        aVal = a.cantidadDisponible;
        bVal = b.cantidadDisponible;
        break;
      case 'precio':
        aVal = isHourlyEquipment(a) ? Number(a.precioRentaHora || 0) : Number(a.precioRentaDia || 0);
        bVal = isHourlyEquipment(b) ? Number(b.precioRentaHora || 0) : Number(b.precioRentaDia || 0);
        break;
      case 'estado':
        aVal = a.estado;
        bVal = b.estado;
        break;
      default:
        aVal = a.modelo.toLowerCase();
        bVal = b.modelo.toLowerCase();
    }

    if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1;
    if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1;
    return 0;
  });

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3 h-3 text-[#686B76]/60 group-hover:text-[#1D2B4E] transition-colors shrink-0" />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0" />
    );
  };

  if (equipments.length === 0) {
    return (
      <EmptyState
        icon={Wrench}
        title="No hay maquinaria registrada"
        description="Comienza registrando tus productos y equipos organizados en Categorías y Subcategorías."
      />
    );
  }

  const renderEquipmentCard = (eq: Equipment) => {
    const statusStyle = getStatusStyle(eq.estado);
    const tariffs = getTariffs(eq);
    const modalidadLabel = getModalidadLabel(eq.modalidadRenta);
    const combustibleLabel = getCombustibleLabel(eq.tipoMedicionCombustible);
    const repairing = isRepairing(eq.estado);
    const inUse =
      !repairing &&
      (eq.cantidadTotal - eq.cantidadDisponible > 0 ||
        (eq.estado as string) === 'DESPACHADO' ||
        (eq.estado as string) === 'RENTADO');

    return (
      <article
        key={eq.id}
        className="bg-white border border-[#DCE2EC] hover:border-[#1D2B4E]/35 rounded-xl p-4 shadow-2xs transition-colors flex flex-col justify-between gap-3"
      >
        <div className="space-y-3">
          {/* Cabecera tarjeta */}
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[#EEF2F8] border border-[#DCE2EC] flex items-center justify-center text-[#1D2B4E] shrink-0 mt-0.5">
                <Package className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-[#686B76] uppercase tracking-wider block truncate">
                  {eq.categoria?.nombre || 'General'}
                </span>
                <h4 className="font-semibold text-[#1D2B4E] text-sm leading-snug line-clamp-2">
                  {eq.descripcion || eq.modelo}
                </h4>
                {eq.modelo && eq.modelo !== eq.descripcion && (
                  <span className="text-[11px] text-[#686B76] block truncate">Mod: {eq.modelo}</span>
                )}
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase tracking-wider shrink-0 ${statusStyle.badge}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusStyle.dot}`} />
              {getStatusLabel(eq.estado)}
            </span>
          </div>

          {/* Etiquetas de metadatos */}
          <div className="flex flex-wrap items-center gap-1.5">
            {eq.codigo && (
              <span className="px-2 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-[11px] font-mono font-semibold">
                #{eq.codigo}
              </span>
            )}
            {eq.subcategoria?.nombre && (
              <span className="px-2 py-0.5 rounded-md bg-[#F8FAFC] text-[#1D2B4E] border border-[#E5E8EE] text-[11px] font-medium">
                {eq.subcategoria.nombre}
              </span>
            )}
            {eq.marca?.nombre && (
              <span className="px-2 py-0.5 rounded-md bg-[#F8FAFC] text-[#686B76] border border-[#E5E8EE] text-[11px] font-medium">
                {eq.marca.nombre}
              </span>
            )}
            {modalidadLabel && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-[10px] font-semibold">
                <Clock className="w-3 h-3" />
                {modalidadLabel}
              </span>
            )}
            {combustibleLabel && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold">
                <Fuel className="w-3 h-3" />
                {combustibleLabel}
              </span>
            )}
          </div>

          {/* Bloque Stock + Serie/Horómetro */}
          <div className="grid grid-cols-2 gap-2.5 bg-[#F8FAFC] border border-[#E5E8EE] rounded-lg p-2.5 text-xs">
            <div>
              <span className="text-[10px] font-semibold text-[#686B76] uppercase tracking-wider block">
                Stock (Disp / Tot)
              </span>
              <div className="mt-0.5 font-mono tabular-nums text-xs font-semibold text-[#1D2B4E]">
                <span>{repairing ? 0 : eq.cantidadDisponible}</span>
                <span className="text-[#686B76] font-normal"> / {eq.cantidadTotal}</span>
              </div>
              {repairing ? (
                <span className="text-[11px] font-semibold text-amber-700 block mt-0.5">
                  En reparación
                </span>
              ) : inUse ? (
                <span className="text-[11px] font-semibold text-red-700 block mt-0.5 tabular-nums">
                  {Math.max(1, eq.cantidadTotal - eq.cantidadDisponible)} en uso
                </span>
              ) : (
                <span className="text-[11px] font-semibold text-emerald-700 block mt-0.5">
                  100% disponible
                </span>
              )}
            </div>

            <div className="min-w-0">
              <span className="text-[10px] font-semibold text-[#686B76] uppercase tracking-wider block">
                Serie / Horómetro
              </span>
              <span className="mt-0.5 font-mono text-xs font-semibold text-[#1D2B4E] block truncate flex items-center gap-1">
                <Tag className="w-3 h-3 text-[#686B76] shrink-0" />
                <span className="truncate">{eq.numeroSerie || 'S/N'}</span>
              </span>
              <span className="text-[11px] text-[#686B76] font-mono tabular-nums block mt-0.5">
                {Number(eq.horometro || 0).toLocaleString('es-NI')} hrs uso
              </span>
            </div>
          </div>
        </div>

        {/* Tarifas + Acciones */}
        <div className="border-t border-[#E5E8EE] pt-3 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Tarifas A / B / C
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                    tariffs.hourly
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {tariffs.tag}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 font-mono tabular-nums">
                <span className="text-xs font-bold text-[#1D2B4E]">
                  <span className="font-sans text-[10px] font-semibold text-[#686B76] mr-0.5">A:</span>
                  {formatCurrency(tariffs.tarifaA)}
                  {tariffs.unit}
                </span>
                <span className="text-[11px] font-semibold text-emerald-700">
                  <span className="font-sans text-[10px] mr-0.5">B:</span>
                  {formatCurrency(tariffs.tarifaB)}
                </span>
                <span className="text-[11px] font-medium text-amber-700">
                  <span className="font-sans text-[10px] mr-0.5">C:</span>
                  {formatCurrency(tariffs.tarifaC)}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onEdit(eq)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCE2EC] bg-white hover:bg-[#EEF2F8] hover:border-[#1D2B4E]/30 text-[#1D2B4E] text-xs font-semibold transition-colors"
              title="Editar ficha del equipo"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              onClick={() => onDelete(eq.id)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCE2EC] bg-white hover:bg-red-50 hover:border-red-200 text-[#686B76] hover:text-red-700 text-xs font-semibold transition-colors"
              title="Eliminar activo"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Eliminar</span>
            </button>
          </div>
        </div>
      </article>
    );
  };

  // --- MODO CUADRÍCULA (GRID TARJETAS) ---
  if (viewMode === 'grid') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 font-sans animate-fadeIn">
        {sortedEquipments.map((eq) => renderEquipmentCard(eq))}
      </div>
    );
  }

  // --- MODO TABLA DUAL RESPONSIVA (TABLA ESCRITORIO + TARJETAS MÓVIL) ---
  return (
    <div className="space-y-3 font-sans animate-fadeIn">
      {/* Vista Móvil: Barra de ordenamiento + Tarjetas apiladas */}
      <div className="md:hidden space-y-3">
        <div className="flex items-center gap-2 bg-white border border-[#DCE2EC] rounded-xl px-3 py-2 shadow-2xs">
          <label htmlFor="equipment-mobile-sort" className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] shrink-0">
            Ordenar:
          </label>
          <select
            id="equipment-mobile-sort"
            value={sortField}
            onChange={(e) => setSortField(e.target.value as SortField)}
            className="flex-1 min-w-0 text-xs font-semibold text-[#1D2B4E] bg-[#F8FAFC] border border-[#DCE2EC] rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
          >
            {(Object.keys(SORT_LABELS) as SortField[]).map((field) => (
              <option key={field} value={field}>
                {SORT_LABELS[field]}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
            className="inline-flex items-center justify-center p-1.5 rounded-lg border border-[#DCE2EC] bg-[#F8FAFC] hover:bg-[#EEF2F8] text-[#1D2B4E] transition-colors"
            title={sortDirection === 'asc' ? 'Orden ascendente' : 'Orden descendente'}
            aria-label={sortDirection === 'asc' ? 'Cambiar a orden descendente' : 'Cambiar a orden ascendente'}
          >
            {sortDirection === 'asc' ? <ArrowUp className="w-4 h-4" /> : <ArrowDown className="w-4 h-4" />}
          </button>
        </div>

        <div className="space-y-3">{sortedEquipments.map((eq) => renderEquipmentCard(eq))}</div>
      </div>

      {/* Vista Escritorio: Tabla de alta densidad BM Construcciones */}
      <div className="hidden md:block bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[#686B76] uppercase tracking-wider text-[11px] font-semibold select-none">
                <th
                  onClick={() => handleSort('categoria')}
                  className="py-2.5 px-3.5 cursor-pointer hover:bg-[#EEF2F8] transition-colors group"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Categoría</span>
                    {renderSortIcon('categoria')}
                  </div>
                </th>

                <th
                  onClick={() => handleSort('subcategoria')}
                  className="py-2.5 px-3.5 cursor-pointer hover:bg-[#EEF2F8] transition-colors group"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Subcategoría</span>
                    {renderSortIcon('subcategoria')}
                  </div>
                </th>

                <th
                  onClick={() => handleSort('codigo')}
                  className="py-2.5 px-3.5 cursor-pointer hover:bg-[#EEF2F8] transition-colors group"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Código / Equipo / Modelo</span>
                    {renderSortIcon('codigo')}
                  </div>
                </th>

                <th
                  onClick={() => handleSort('marca')}
                  className="py-2.5 px-3.5 cursor-pointer hover:bg-[#EEF2F8] transition-colors group"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Marca</span>
                    {renderSortIcon('marca')}
                  </div>
                </th>

                <th className="py-2.5 px-3.5">
                  <span>Serie</span>
                </th>

                <th
                  onClick={() => handleSort('cantidad')}
                  className="py-2.5 px-3.5 text-center cursor-pointer hover:bg-[#EEF2F8] transition-colors group"
                >
                  <div className="flex items-center justify-center gap-1.5">
                    <span>Stock (Disp / Tot)</span>
                    {renderSortIcon('cantidad')}
                  </div>
                </th>

                <th
                  onClick={() => handleSort('precio')}
                  className="py-2.5 px-3.5 text-right cursor-pointer hover:bg-[#EEF2F8] transition-colors group"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>Tarifas (C$)</span>
                    {renderSortIcon('precio')}
                  </div>
                </th>

                <th
                  onClick={() => handleSort('estado')}
                  className="py-2.5 px-3.5 text-center cursor-pointer hover:bg-[#EEF2F8] transition-colors group"
                >
                  <div className="flex items-center justify-center gap-1.5">
                    <span>Estado</span>
                    {renderSortIcon('estado')}
                  </div>
                </th>

                <th className="py-2.5 px-3.5 text-right">
                  <span>Acciones</span>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#E5E8EE] text-[#1D2B4E]">
              {sortedEquipments.map((eq) => {
                const statusStyle = getStatusStyle(eq.estado);
                const tariffs = getTariffs(eq);
                const modalidadLabel = getModalidadLabel(eq.modalidadRenta);
                const combustibleLabel = getCombustibleLabel(eq.tipoMedicionCombustible);
                const repairing = isRepairing(eq.estado);
                const inUse =
                  !repairing &&
                  (eq.cantidadTotal - eq.cantidadDisponible > 0 ||
                    (eq.estado as string) === 'DESPACHADO' ||
                    (eq.estado as string) === 'RENTADO');

                return (
                  <tr key={eq.id} className="hover:bg-[#F8FAFC] transition-colors">
                    {/* Categoría */}
                    <td className="py-2.5 px-3.5 font-semibold text-[#1D2B4E]">
                      {eq.categoria?.nombre || '-'}
                    </td>

                    {/* Subcategoría */}
                    <td className="py-2.5 px-3.5">
                      {eq.subcategoria?.nombre ? (
                        <span className="inline-block px-2 py-0.5 rounded-md bg-[#F8FAFC] border border-[#E5E8EE] text-[#1D2B4E] font-medium text-[11px]">
                          {eq.subcategoria.nombre}
                        </span>
                      ) : (
                        <span className="text-[#686B76] text-[11px]">General</span>
                      )}
                    </td>

                    {/* Producto / Modelo */}
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-2">
                        {eq.codigo && (
                          <span className="px-1.5 py-0.5 rounded bg-[#EEF2F8] border border-[#DCE2EC] text-[#1D2B4E] text-[11px] font-semibold font-mono shrink-0">
                            #{eq.codigo}
                          </span>
                        )}
                        <div className="font-semibold text-[#1D2B4E] text-xs">
                          {eq.descripcion || eq.modelo}
                        </div>
                      </div>
                      {eq.modelo && eq.modelo !== eq.descripcion && (
                        <div className="text-[11px] text-[#686B76] mt-0.5">
                          Modelo: <span className="text-[#1D2B4E] font-medium">{eq.modelo}</span>
                        </div>
                      )}
                      {(modalidadLabel || combustibleLabel) && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {modalidadLabel && (
                            <span className="px-1.5 py-0.5 rounded bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-[10px] font-semibold">
                              {modalidadLabel}
                            </span>
                          )}
                          {combustibleLabel && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold">
                              {combustibleLabel}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Marca */}
                    <td className="py-2.5 px-3.5 font-medium text-[#1D2B4E]">
                      {eq.marca?.nombre || '-'}
                    </td>

                    {/* Serie */}
                    <td className="py-2.5 px-3.5 font-mono text-[11px] text-[#686B76]">
                      <div>{eq.numeroSerie || '-'}</div>
                      {Number(eq.horometro || 0) > 0 && (
                        <div className="text-[10px] tabular-nums text-[#686B76]">
                          {Number(eq.horometro).toLocaleString('es-NI')} hrs
                        </div>
                      )}
                    </td>

                    {/* Stock */}
                    <td className="py-2.5 px-3.5 text-center">
                      <div className="flex flex-col items-center">
                        <div className="flex items-center gap-1 text-xs font-mono tabular-nums">
                          <span className="text-[#1D2B4E] font-bold">
                            {repairing ? 0 : eq.cantidadDisponible}
                          </span>
                          <span className="text-[#686B76]">/ {eq.cantidadTotal}</span>
                        </div>
                        {repairing ? (
                          <span className="mt-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold border border-amber-200">
                            En reparación
                          </span>
                        ) : inUse ? (
                          <span className="mt-0.5 px-1.5 py-0.5 rounded bg-red-50 text-red-700 text-[10px] font-semibold border border-red-200 tabular-nums">
                            {Math.max(1, eq.cantidadTotal - eq.cantidadDisponible)} en uso
                          </span>
                        ) : (
                          <span className="mt-0.5 text-[10px] text-emerald-700 font-semibold">
                            100% disponible
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Tarifas A / B / C */}
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums">
                      <div className="flex flex-col items-end gap-0.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border font-sans ${
                              tariffs.hourly
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {tariffs.tag}
                          </span>
                          <span className="text-xs font-bold text-[#1D2B4E]">
                            A: {formatCurrency(tariffs.tarifaA)}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-emerald-700">
                          B: {formatCurrency(tariffs.tarifaB)}
                        </div>
                        <div className="text-[10px] font-medium text-amber-700">
                          C: {formatCurrency(tariffs.tarifaC)}
                        </div>
                      </div>
                    </td>

                    {/* Estado */}
                    <td className="py-2.5 px-3.5 text-center">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-semibold uppercase tracking-wider ${statusStyle.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusStyle.dot}`} />
                        {getStatusLabel(eq.estado)}
                      </span>
                    </td>

                    {/* Acciones */}
                    <td className="py-2.5 px-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEdit(eq)}
                          className="p-1.5 rounded-lg border border-[#DCE2EC] bg-white text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] hover:border-[#1D2B4E]/30 transition-colors"
                          title="Editar activo"
                          aria-label={`Editar ${eq.modelo}`}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(eq.id)}
                          className="p-1.5 rounded-lg border border-[#DCE2EC] bg-white text-[#686B76] hover:text-red-700 hover:bg-red-50 hover:border-red-200 transition-colors"
                          title="Eliminar activo"
                          aria-label={`Eliminar ${eq.modelo}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
