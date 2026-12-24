import React, { useEffect, useState } from 'react';
import type { ModalidadRentaType, UnitDetail } from '../types/grouped-inventory.types';
import type { Category } from '../types/inventory.types';
import {
  origenEquipoFormFromUnit,
  origenEquipoFormHasErrors,
  toOrigenEquipoWrite,
  validateOrigenEquipoForm,
  type OrigenEquipoFormState,
  type OrigenEquipoWrite,
} from '../utils/origen-equipo-form';
import { OrigenEquipoFields, OrigenProveedorNota } from './OrigenEquipoFields';
import {
  X,
  Calendar,
  User,
  FileText,
  Wrench,
  Clock,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  FolderTree,
  Pencil,
  Save,
} from 'lucide-react';

export interface UnitConfigWrite {
  categoriaId?: string;
  modalidadRenta: ModalidadRentaType;
  precioRentaDia: number;
  precioDiaB: number | null;
  precioDiaC: number | null;
  precioRentaHora: number | null;
  precioHoraB: number | null;
  precioHoraC: number | null;
  minimoHoras: number | null;
}

interface UnitDetailDrawerProps {
  unit: UnitDetail | null;
  categories?: Category[];
  isOpen: boolean;
  onClose: () => void;
  isLoading?: boolean;
  canEdit?: boolean;
  onSaveOrigen?: (payload: OrigenEquipoWrite) => Promise<void>;
  onSaveUnitConfig?: (payload: UnitConfigWrite) => Promise<void>;
  onEditFullUnit?: (unitId: string) => void;
}

const MODALIDAD_LABELS: Record<ModalidadRentaType, string> = {
  SOLO_DIA: 'Por Día',
  SOLO_HORA: 'Por Hora',
  DIA_Y_HORA: 'Día y Hora',
};

const parseOptNum = (raw: string): number | null => {
  if (raw.trim() === '') return null;
  const n = parseFloat(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const unitInputCls =
  'w-full px-2.5 py-1.5 bg-white border border-[#DCE2EC] rounded-lg text-xs font-mono font-semibold tabular-nums text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] transition-colors';

const formatCordobas = (amount: number): string => {
  const val = Number.isNaN(Number(amount)) ? 0 : Number(amount);
  return `C$ ${val.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const getStatusBadgeStyle = (estado: string): { badge: string; dot: string; label: string } => {
  switch (estado) {
    case 'DISPONIBLE':
      return {
        badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dot: 'bg-emerald-600',
        label: 'Disponible',
      };
    case 'ALQUILADO':
      return {
        badge: 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]',
        dot: 'bg-[#1D2B4E]',
        label: 'Alquilado',
      };
    case 'RESERVADO':
      return {
        badge: 'bg-amber-50 text-amber-700 border-amber-200',
        dot: 'bg-amber-500',
        label: 'Reservado',
      };
    case 'EN_REPARACION':
      return {
        badge: 'bg-amber-50 text-amber-700 border-amber-200',
        dot: 'bg-amber-600',
        label: 'En reparación',
      };
    case 'BAJA':
      return {
        badge: 'bg-red-50 text-red-700 border-red-200',
        dot: 'bg-red-600',
        label: 'Baja',
      };
    default:
      return {
        badge: 'bg-[#F4F6F9] text-[#686B76] border-[#DCE2EC]',
        dot: 'bg-[#686B76]',
        label: estado,
      };
  }
};

export const UnitDetailDrawer: React.FC<UnitDetailDrawerProps> = ({
  unit,
  categories = [],
  isOpen,
  onClose,
  isLoading = false,
  canEdit = false,
  onSaveOrigen,
  onSaveUnitConfig,
  onEditFullUnit,
}) => {
  const [origen, setOrigen] = useState<OrigenEquipoFormState>(origenEquipoFormFromUnit({}));
  const [origenErrors, setOrigenErrors] = useState(validateOrigenEquipoForm(origenEquipoFormFromUnit({})));
  const [isSavingOrigen, setIsSavingOrigen] = useState(false);
  const [origenSaveError, setOrigenSaveError] = useState<string | null>(null);
  const [origenSaveSuccess, setOrigenSaveSuccess] = useState<string | null>(null);

  const [cfgCategoriaId, setCfgCategoriaId] = useState('');
  const [cfgModalidad, setCfgModalidad] = useState<ModalidadRentaType>('SOLO_DIA');
  const [cfgMinHoras, setCfgMinHoras] = useState('');
  const [cfgDiaA, setCfgDiaA] = useState('0');
  const [cfgDiaB, setCfgDiaB] = useState('');
  const [cfgDiaC, setCfgDiaC] = useState('');
  const [cfgHoraA, setCfgHoraA] = useState('');
  const [cfgHoraB, setCfgHoraB] = useState('');
  const [cfgHoraC, setCfgHoraC] = useState('');
  const [isSavingCfg, setIsSavingCfg] = useState(false);
  const [cfgSaveError, setCfgSaveError] = useState<string | null>(null);
  const [cfgSaveSuccess, setCfgSaveSuccess] = useState<string | null>(null);

  useEffect(() => {
    const next = origenEquipoFormFromUnit(unit ?? {});
    setOrigen(next);
    setOrigenErrors({});
    setOrigenSaveError(null);
    setOrigenSaveSuccess(null);

    if (unit) {
      const matchedCat =
        (unit.categoriaId && categories.some((c) => c.id === unit.categoriaId)
          ? unit.categoriaId
          : unit.familia
            ? categories.find(
                (c) => c.nombre.trim().toUpperCase() === unit.familia!.trim().toUpperCase(),
              )?.id
            : undefined) || unit.categoriaId || '';
      setCfgCategoriaId(matchedCat);
      setCfgModalidad(unit.modalidadRenta || 'SOLO_DIA');
      setCfgMinHoras(unit.minimoHoras != null ? String(unit.minimoHoras) : '');
      setCfgDiaA(unit.precioRentaDia != null ? String(unit.precioRentaDia) : '0');
      setCfgDiaB(unit.precioDiaB != null ? String(unit.precioDiaB) : '');
      setCfgDiaC(unit.precioDiaC != null ? String(unit.precioDiaC) : '');
      setCfgHoraA(unit.precioRentaHora != null ? String(unit.precioRentaHora) : '');
      setCfgHoraB(unit.precioHoraB != null ? String(unit.precioHoraB) : '');
      setCfgHoraC(unit.precioHoraC != null ? String(unit.precioHoraC) : '');
    } else {
      setCfgCategoriaId('');
      setCfgModalidad('SOLO_DIA');
      setCfgMinHoras('');
      setCfgDiaA('0');
      setCfgDiaB('');
      setCfgDiaC('');
      setCfgHoraA('');
      setCfgHoraB('');
      setCfgHoraC('');
    }
    setCfgSaveError(null);
    setCfgSaveSuccess(null);
  }, [unit, categories]);

  // Manejo de tecla Escape y bloqueo de scroll del body
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !isSavingOrigen && !isSavingCfg) {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, isSavingOrigen, isSavingCfg, onClose]);

  if (!isOpen) return null;

  const statusInfo = unit ? getStatusBadgeStyle(unit.estado) : null;
  const isBusy = isSavingOrigen || isSavingCfg;

  const handleSaveUnitConfig = async () => {
    if (!onSaveUnitConfig) return;
    const diaAVal = parseOptNum(cfgDiaA);
    if (diaAVal === null || diaAVal < 0) {
      setCfgSaveError('Ingresa un Precio A por Día válido (mayor o igual a 0).');
      return;
    }
    const minHorasVal = parseOptNum(cfgMinHoras);

    setIsSavingCfg(true);
    setCfgSaveError(null);
    setCfgSaveSuccess(null);
    try {
      await onSaveUnitConfig({
        categoriaId: cfgCategoriaId || undefined,
        modalidadRenta: cfgModalidad,
        precioRentaDia: diaAVal,
        precioDiaB: parseOptNum(cfgDiaB),
        precioDiaC: parseOptNum(cfgDiaC),
        precioRentaHora: parseOptNum(cfgHoraA),
        precioHoraB: parseOptNum(cfgHoraB),
        precioHoraC: parseOptNum(cfgHoraC),
        minimoHoras: minHorasVal !== null ? Math.max(0, Math.round(minHorasVal)) : null,
      });
      setCfgSaveSuccess('Familia y tarifas de esta unidad actualizadas correctamente.');
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'response' in err
          ? (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message
          : null;
      const msgText = Array.isArray(message) ? message[0] : message;
      setCfgSaveError(
        msgText || (err instanceof Error ? err.message : 'No se pudieron guardar los cambios de la unidad.'),
      );
    } finally {
      setIsSavingCfg(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] overflow-hidden font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#1D2B4E]/50 backdrop-blur-xs transition-opacity duration-200"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !isBusy) onClose();
        }}
        aria-hidden="true"
      />

      {/* Drawer Panel: full-width en móvil, max-w-md en escritorio */}
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-0 sm:pl-10 pointer-events-none">
        <div className="pointer-events-auto w-screen sm:max-w-md bg-white shadow-2xl border-l border-[#DCE2EC] flex flex-col justify-between">
          {/* Header BM Navy + Borde Gold */}
          <div className="px-4 sm:px-5 py-4 bg-[#1D2B4E] border-b-2 border-[#FDC62B] flex items-start justify-between gap-3 text-white">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="px-2 py-0.5 rounded bg-white/15 border border-white/20 text-[11px] font-mono font-semibold text-white">
                  {unit?.codigo || '---'}
                </span>
                {statusInfo && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${statusInfo.badge}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusInfo.dot}`} />
                    {statusInfo.label}
                  </span>
                )}
              </div>
              <h2 id="drawer-title" className="text-base font-bold text-white leading-snug truncate">
                {unit?.productoNombre || 'Detalle de Unidad'}
              </h2>
              <p className="text-xs text-white/75 truncate mt-0.5">
                {unit?.marca} {unit?.modelo ? `· Mod. ${unit.modelo}` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDC62B]"
              aria-label="Cerrar detalle"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 bg-[#F4F6F9] text-[#1D2B4E] text-xs">
            {isLoading ? (
              <div className="bg-white border border-[#DCE2EC] rounded-xl p-10 text-center text-[#686B76] animate-pulse">
                Cargando historial y ficha técnica...
              </div>
            ) : !unit ? (
              <div className="bg-white border border-[#DCE2EC] rounded-xl p-10 text-center text-[#686B76]">
                No se encontró información de la unidad.
              </div>
            ) : (
              <>
                {/* 1. Datos Técnicos Básicos */}
                <section className="bg-white p-4 rounded-xl border border-[#DCE2EC] shadow-2xs space-y-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block pb-2 border-b border-[#E5E8EE]">
                    Ficha Técnica de la Unidad
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[11px] text-[#686B76] block">Número de Serie</span>
                      <span className="font-mono font-semibold text-[#1D2B4E] break-all">
                        {unit.serie || 'Sin Serie (Lote)'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-[#686B76] block">Tipo de Control</span>
                      <span className="font-semibold text-[#1D2B4E]">
                        {unit.tipoControl === 'SERIALIZADO' ? 'Serializado (1 u.)' : 'Por Cantidad'}
                      </span>
                    </div>
                    {unit.horometro !== null && unit.horometro !== undefined && (
                      <div className="sm:col-span-2 bg-[#F8FAFC] border border-[#E5E8EE] rounded-lg px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-medium text-[#686B76]">Horómetro Actual</span>
                        <span className="font-mono tabular-nums font-bold text-amber-700">
                          {Number(unit.horometro).toLocaleString('es-NI')} hrs
                        </span>
                      </div>
                    )}
                    <div className="sm:col-span-2 pt-2 border-t border-[#E5E8EE] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <span className="text-[11px] text-[#686B76] block">Familia / Categoría</span>
                        <span className="font-semibold text-[#1D2B4E]">{unit.familia || 'Sin asignar'}</span>
                      </div>
                      <div>
                        <span className="text-[11px] text-[#686B76] block">Modalidad</span>
                        <span className="font-semibold text-[#1D2B4E]">
                          {MODALIDAD_LABELS[unit.modalidadRenta || 'SOLO_DIA']}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-[#686B76] block">Tarifas por Día</span>
                        <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] tabular-nums">
                          A: {formatCordobas(unit.precioRentaDia ?? 0)}
                          {unit.precioDiaB != null ? ` · B: ${formatCordobas(unit.precioDiaB)}` : ''}
                          {unit.precioDiaC != null ? ` · C: ${formatCordobas(unit.precioDiaC)}` : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-[#686B76] block">Tarifas por Hora</span>
                        <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] tabular-nums">
                          {unit.precioRentaHora != null && unit.precioRentaHora > 0
                            ? `A: ${formatCordobas(unit.precioRentaHora)}${
                                unit.precioHoraB != null ? ` · B: ${formatCordobas(unit.precioHoraB)}` : ''
                              }${unit.precioHoraC != null ? ` · C: ${formatCordobas(unit.precioHoraC)}` : ''}`
                            : 'Sin tarifa por hora'}
                        </span>
                      </div>
                    </div>

                    <div className="sm:col-span-2 pt-1 border-t border-[#E5E8EE]">
                      <span className="text-[11px] text-[#686B76] block mb-1">Origen</span>
                      {unit.origenEquipo === 'PROVEEDOR' ? (
                        <OrigenProveedorNota
                          origenEquipo={unit.origenEquipo}
                          proveedorNombre={unit.proveedorNombre}
                          precioProveedor={unit.precioProveedor}
                          disponibleParaRenta={unit.disponibleParaRenta}
                          className="flex flex-col gap-1 text-xs leading-tight text-[#1D2B4E]"
                        />
                      ) : (
                        <span className="font-semibold text-[#1D2B4E]">Propio (flota BM)</span>
                      )}
                      {unit.origenEquipo !== 'PROVEEDOR' && unit.disponibleParaRenta === false && (
                        <span className="block text-[11px] font-semibold text-red-700 mt-1">
                          No disponible para rentar
                        </span>
                      )}
                    </div>
                  </div>
                </section>

                {/* Edición de Familia y Tarifas por Día / Hora de esta unidad */}
                {canEdit && onSaveUnitConfig && (
                  <section className="bg-white p-4 rounded-xl border border-[#DCE2EC] shadow-2xs space-y-3">
                    <div className="flex items-center gap-2 pb-2 border-b border-[#E5E8EE]">
                      <FolderTree className="w-4 h-4 text-[#1D2B4E]" />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E]">
                        Familia y Tarifas de esta Unidad (Día / Hora)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {categories.length > 0 && (
                        <div className="sm:col-span-2">
                          <label htmlFor="unit-cfg-familia" className="block text-[10px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                            Familia / Categoría
                          </label>
                          <select
                            id="unit-cfg-familia"
                            value={cfgCategoriaId}
                            onChange={(e) => {
                              setCfgCategoriaId(e.target.value);
                              setCfgSaveSuccess(null);
                            }}
                            className="w-full px-2.5 py-1.5 bg-white border border-[#DCE2EC] rounded-lg text-xs font-semibold text-[#1D2B4E] focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E]"
                          >
                            <option value="">Selecciona familia...</option>
                            {categories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.nombre}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label htmlFor="unit-cfg-modalidad" className="block text-[10px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                          Modalidad de Renta
                        </label>
                        <select
                          id="unit-cfg-modalidad"
                          value={cfgModalidad}
                          onChange={(e) => {
                            setCfgModalidad(e.target.value as ModalidadRentaType);
                            setCfgSaveSuccess(null);
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border border-[#DCE2EC] rounded-lg text-xs font-semibold text-[#1D2B4E] focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E]"
                        >
                          <option value="SOLO_DIA">Por Día</option>
                          <option value="SOLO_HORA">Por Hora</option>
                          <option value="DIA_Y_HORA">Día y Hora</option>
                        </select>
                      </div>

                      <div>
                        <label htmlFor="unit-cfg-min-horas" className="block text-[10px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                          Mínimo Horas
                        </label>
                        <input
                          id="unit-cfg-min-horas"
                          type="number"
                          min="0"
                          step="1"
                          value={cfgMinHoras}
                          onChange={(e) => {
                            setCfgMinHoras(e.target.value);
                            setCfgSaveSuccess(null);
                          }}
                          placeholder="Ej. 4 u 8"
                          className={unitInputCls}
                        />
                      </div>
                    </div>

                    {/* Tarifas Día */}
                    <div className="space-y-1.5 pt-1 border-t border-[#E5E8EE]">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#1D2B4E]">
                          Precios por Día (C$)
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const a = parseOptNum(cfgDiaA);
                              if (a && a > 0) setCfgDiaB(String(Math.round(a * 0.85 * 100) / 100));
                            }}
                            className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-800"
                          >
                            B -15%
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const a = parseOptNum(cfgDiaA);
                              if (a && a > 0) setCfgDiaC(String(Math.round(a * 0.75 * 100) / 100));
                            }}
                            className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-800"
                          >
                            C -25%
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label htmlFor="unit-dia-a" className="text-[10px] text-[#686B76] block mb-0.5">Día A</label>
                          <input id="unit-dia-a" type="number" step="0.01" min="0" value={cfgDiaA} onChange={(e) => { setCfgDiaA(e.target.value); setCfgSaveSuccess(null); }} className={unitInputCls} />
                        </div>
                        <div>
                          <label htmlFor="unit-dia-b" className="text-[10px] text-emerald-700 block mb-0.5">Día B</label>
                          <input id="unit-dia-b" type="number" step="0.01" min="0" value={cfgDiaB} onChange={(e) => { setCfgDiaB(e.target.value); setCfgSaveSuccess(null); }} placeholder="Opcional" className={unitInputCls} />
                        </div>
                        <div>
                          <label htmlFor="unit-dia-c" className="text-[10px] text-amber-700 block mb-0.5">Día C</label>
                          <input id="unit-dia-c" type="number" step="0.01" min="0" value={cfgDiaC} onChange={(e) => { setCfgDiaC(e.target.value); setCfgSaveSuccess(null); }} placeholder="Opcional" className={unitInputCls} />
                        </div>
                      </div>
                    </div>

                    {/* Tarifas Hora */}
                    <div className="space-y-1.5 pt-1 border-t border-[#E5E8EE]">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#1D2B4E]">
                          Precios por Hora (C$)
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const a = parseOptNum(cfgHoraA);
                              if (a && a > 0) setCfgHoraB(String(Math.round(a * 0.85 * 100) / 100));
                            }}
                            className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-800"
                          >
                            B -15%
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const a = parseOptNum(cfgHoraA);
                              if (a && a > 0) setCfgHoraC(String(Math.round(a * 0.75 * 100) / 100));
                            }}
                            className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-800"
                          >
                            C -25%
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label htmlFor="unit-hora-a" className="text-[10px] text-[#686B76] block mb-0.5">Hora A</label>
                          <input id="unit-hora-a" type="number" step="0.01" min="0" value={cfgHoraA} onChange={(e) => { setCfgHoraA(e.target.value); setCfgSaveSuccess(null); }} placeholder="Opcional" className={unitInputCls} />
                        </div>
                        <div>
                          <label htmlFor="unit-hora-b" className="text-[10px] text-emerald-700 block mb-0.5">Hora B</label>
                          <input id="unit-hora-b" type="number" step="0.01" min="0" value={cfgHoraB} onChange={(e) => { setCfgHoraB(e.target.value); setCfgSaveSuccess(null); }} placeholder="Opcional" className={unitInputCls} />
                        </div>
                        <div>
                          <label htmlFor="unit-hora-c" className="text-[10px] text-amber-700 block mb-0.5">Hora C</label>
                          <input id="unit-hora-c" type="number" step="0.01" min="0" value={cfgHoraC} onChange={(e) => { setCfgHoraC(e.target.value); setCfgSaveSuccess(null); }} placeholder="Opcional" className={unitInputCls} />
                        </div>
                      </div>
                    </div>

                    {cfgSaveError && (
                      <div
                        role="alert"
                        className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-px text-red-600" />
                        <span className="flex-1 font-medium">{cfgSaveError}</span>
                        <button
                          type="button"
                          onClick={() => setCfgSaveError(null)}
                          aria-label="Cerrar error"
                          className="text-red-600 hover:text-red-800"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {cfgSaveSuccess && (
                      <div
                        role="status"
                        className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-start gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-px text-emerald-600" />
                        <span className="flex-1 font-medium">{cfgSaveSuccess}</span>
                        <button
                          type="button"
                          onClick={() => setCfgSaveSuccess(null)}
                          aria-label="Cerrar aviso"
                          className="text-emerald-600 hover:text-emerald-800"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isSavingCfg}
                      onClick={() => void handleSaveUnitConfig()}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D2B4E] hover:bg-[#14203C] disabled:opacity-50 rounded-lg transition-colors"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSavingCfg ? 'Guardando...' : 'Guardar Familia y Tarifas'}</span>
                    </button>
                  </section>
                )}

                {/* Edición de Origen (si tiene permisos) */}
                {canEdit && onSaveOrigen && (
                  <section className="space-y-2.5">
                    <OrigenEquipoFields
                      value={origen}
                      onChange={(next) => {
                        setOrigen(next);
                        setOrigenSaveSuccess(null);
                        setOrigenErrors((prev) =>
                          origenEquipoFormHasErrors(prev) ? validateOrigenEquipoForm(next) : {},
                        );
                      }}
                      errors={origenErrors}
                    />

                    {origenSaveError && (
                      <div
                        role="alert"
                        className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-px text-red-600" />
                        <span className="flex-1 font-medium">{origenSaveError}</span>
                        <button
                          type="button"
                          onClick={() => setOrigenSaveError(null)}
                          aria-label="Cerrar error"
                          className="text-red-600 hover:text-red-800"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {origenSaveSuccess && (
                      <div
                        role="status"
                        className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-start gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-px text-emerald-600" />
                        <span className="flex-1 font-medium">{origenSaveSuccess}</span>
                        <button
                          type="button"
                          onClick={() => setOrigenSaveSuccess(null)}
                          aria-label="Cerrar aviso"
                          className="text-emerald-600 hover:text-emerald-800"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isSavingOrigen}
                      onClick={async () => {
                        const errores = validateOrigenEquipoForm(origen);
                        setOrigenErrors(errores);
                        if (origenEquipoFormHasErrors(errores)) return;
                        setIsSavingOrigen(true);
                        setOrigenSaveError(null);
                        setOrigenSaveSuccess(null);
                        try {
                          await onSaveOrigen(toOrigenEquipoWrite(origen));
                          setOrigenSaveSuccess('Origen actualizado correctamente.');
                        } catch (err: unknown) {
                          const message =
                            err && typeof err === 'object' && 'response' in err
                              ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
                              : null;
                          setOrigenSaveError(
                            message || (err instanceof Error ? err.message : 'No se pudo guardar el origen.'),
                          );
                        } finally {
                          setIsSavingOrigen(false);
                        }
                      }}
                      className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-white bg-[#1D2B4E] hover:bg-[#14203C] disabled:opacity-50 rounded-lg transition-colors"
                    >
                      {isSavingOrigen ? 'Guardando...' : 'Guardar origen'}
                    </button>
                  </section>
                )}

                {/* 2. Asignación Actual / Cliente */}
                <section className="space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                    Asignación y Ubicación Actual
                  </span>

                  {unit.clienteActual ? (
                    <div className="bg-white border border-[#DCE2EC] rounded-xl p-4 shadow-2xs space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="p-2 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] shrink-0">
                          <User className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] text-[#686B76] font-semibold uppercase tracking-wider block">
                            Arrendatario / Cliente
                          </span>
                          <span className="text-sm font-semibold text-[#1D2B4E] block truncate">
                            {unit.clienteActual.nombre}
                          </span>
                          {unit.clienteActual.telefono && (
                            <span className="text-[#686B76] text-[11px] font-mono tabular-nums">
                              Tel: {unit.clienteActual.telefono}
                            </span>
                          )}
                        </div>
                      </div>

                      {unit.contratoActual && (
                        <div className="border-t border-[#E5E8EE] pt-3 grid grid-cols-2 gap-2.5 text-[11px]">
                          <div>
                            <span className="text-[#686B76] flex items-center gap-1">
                              <FileText className="w-3 h-3 text-[#686B76]" /> Contrato
                            </span>
                            <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums block mt-0.5">
                              #{unit.contratoActual.numero}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#686B76] flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-[#686B76]" /> Fecha inicio
                            </span>
                            <span className="font-mono font-medium text-[#1D2B4E] tabular-nums block mt-0.5">
                              {unit.contratoActual.fechaInicio}
                            </span>
                          </div>
                          <div className="col-span-2 bg-amber-50 p-2.5 rounded-lg border border-amber-200 flex items-center justify-between gap-2">
                            <span className="text-amber-700 font-medium flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              Devolución prevista
                            </span>
                            <span className="font-mono font-semibold text-amber-700 tabular-nums">
                              {unit.contratoActual.fechaDevolucionPrevista}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-center gap-3 text-emerald-700">
                      <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                      <div>
                        <span className="font-semibold block">Disponible en Bodega Central</span>
                        <span className="text-[11px] text-emerald-700/90">
                          No cuenta con contrato activo ni bloqueo por reserva.
                        </span>
                      </div>
                    </div>
                  )}
                </section>

                {/* 3. Historial de Mantenimiento y Reparaciones */}
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] tabular-nums">
                      Historial de Mantenimiento ({unit.historialMantenimiento?.length || 0})
                    </span>
                    <Wrench className="w-3.5 h-3.5 text-[#686B76]" />
                  </div>

                  {unit.historialMantenimiento && unit.historialMantenimiento.length > 0 ? (
                    <div className="space-y-2.5">
                      {unit.historialMantenimiento.map((m) => (
                        <div
                          key={m.id}
                          className="bg-white p-3.5 rounded-xl border border-[#DCE2EC] shadow-2xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded border uppercase tracking-wider ${
                                m.tipo === 'CORRECTIVO'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                              }`}
                            >
                              {m.tipo}
                            </span>
                            <span className="text-[11px] text-[#686B76] font-mono tabular-nums">{m.fecha}</span>
                          </div>
                          <p className="text-xs text-[#1D2B4E] font-medium leading-relaxed">{m.descripcion}</p>
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#686B76]">
                            <span>{m.tecnicoResponsable ? `Técnico: ${m.tecnicoResponsable}` : ''}</span>
                            {m.costo !== null && m.costo !== undefined && (
                              <span className="font-mono tabular-nums font-semibold text-[#1D2B4E]">
                                {formatCordobas(m.costo)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="bg-white p-4 rounded-xl border border-[#DCE2EC] text-center text-[#686B76]">
                      Sin registros de averías o mantenimiento preventivo.
                    </div>
                  )}
                </section>
              </>
            )}
          </div>

          {/* Footer sticky */}
          <div className="px-4 sm:px-5 py-3 border-t border-[#E5E8EE] bg-white flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {canEdit && onEditFullUnit && unit ? (
              <button
                type="button"
                onClick={() => onEditFullUnit(unit.id)}
                disabled={isBusy}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#EEF2F8] hover:bg-[#DCE2EC]/80 text-[#1D2B4E] border border-[#DCE2EC] font-semibold text-xs rounded-lg transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Editar ficha completa</span>
              </button>
            ) : (
              <div />
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="w-full sm:w-auto px-4 py-2 bg-white hover:bg-[#F4F6F9] text-[#1D2B4E] border border-[#DCE2EC] font-semibold text-xs rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDC62B]"
            >
              Cerrar Panel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
