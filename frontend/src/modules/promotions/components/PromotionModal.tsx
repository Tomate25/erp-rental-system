import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Trash2,
  Tag,
  Calendar,
  Layers,
  AlertCircle,
  AlertTriangle,
  Sparkles,
  TrendingDown,
  Search,
} from 'lucide-react';
import type { Promocion, CreatePromocionPayload } from '../types/promotion.types';
import { MachineryPickerModal } from './MachineryPickerModal';
import { getEquipments } from '../../inventory/services/inventory.api';
import type { Equipment } from '../../inventory/types/inventory.types';

interface PromotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (payload: CreatePromocionPayload) => Promise<void>;
  promotionToEdit?: Promocion | null;
}

interface FormItem {
  machineryId: string;
  type: 'EQUIPO' | 'PRODUCTO';
  codigo?: string | null;
  nombre?: string;
  cantidad: number | '';
  precioUnitarioSugerido: number;
  precioRentaDia: number;
  precioRentaHora: number;
  notas: string;
}

const formatCordobas = (value: number | string | null | undefined): string => {
  const num = Number(value) || 0;
  return `C$ ${num.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

export const PromotionModal: React.FC<PromotionModalProps> = ({
  isOpen,
  onClose,
  onSave,
  promotionToEdit,
}) => {
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [precioCombo, setPrecioCombo] = useState<number | string>('');
  const [tipoCobro, setTipoCobro] = useState<'POR_DIA' | 'POR_HORA'>('POR_DIA');
  const [diasMinimos, setDiasMinimos] = useState<number | string>(1);
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [activo, setActivo] = useState(true);

  const [items, setItems] = useState<FormItem[]>([]);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [allEquipments, setAllEquipments] = useState<Equipment[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      getEquipments()
        .then((eqs) => setAllEquipments(eqs || []))
        .catch(() => {});
    }
  }, [isOpen]);

  useEffect(() => {
    if (promotionToEdit) {
      setCodigo(promotionToEdit.codigo || '');
      setNombre(promotionToEdit.nombre || '');
      setDescripcion(promotionToEdit.descripcion || '');
      setPrecioCombo(Number(promotionToEdit.precioCombo) || 0);
      setTipoCobro(promotionToEdit.tipoCobro || 'POR_DIA');
      setDiasMinimos(promotionToEdit.diasMinimos || 1);
      setFechaInicio(
        promotionToEdit.fechaInicio
          ? String(promotionToEdit.fechaInicio).split('T')[0]
          : '',
      );
      setFechaFin(
        promotionToEdit.fechaFin
          ? String(promotionToEdit.fechaFin).split('T')[0]
          : '',
      );
      setActivo(promotionToEdit.activo ?? true);

      if (promotionToEdit.items && promotionToEdit.items.length > 0) {
        setItems(
          promotionToEdit.items.map((i) => {
            const isEquipo = Boolean(i.equipoId || (i.equipo && !i.productoId));
            const eq = i.equipo;
            const prod = i.producto;
            const diaRate =
              Number(eq?.precioRentaDia) ||
              Number(prod?.precioRentaDia) ||
              Number(i.precioUnitarioSugerido) ||
              0;
            const horaRate = Number(eq?.precioRentaHora) || 0;
            return {
              machineryId:
                i.equipoId || i.productoId || eq?.id || prod?.id || '',
              type: isEquipo ? 'EQUIPO' : 'PRODUCTO',
              codigo: eq?.codigo || prod?.codigo || null,
              nombre: eq?.descripcion || eq?.modelo || prod?.nombre || 'Maquinaria',
              cantidad: i.cantidad || 1,
              precioUnitarioSugerido:
                Number(i.precioUnitarioSugerido) || diaRate,
              precioRentaDia: diaRate,
              precioRentaHora: horaRate,
              notas: i.notas || '',
            };
          }),
        );
      } else {
        setItems([]);
      }
    } else {
      setCodigo('');
      setNombre('');
      setDescripcion('');
      setPrecioCombo('');
      setTipoCobro('POR_DIA');
      setDiasMinimos(1);
      setFechaInicio('');
      setFechaFin('');
      setActivo(true);
      setItems([]);
    }
    setError(null);
  }, [promotionToEdit, isOpen]);

  const getCatalogUnitRate = (item: FormItem): number => {
    const eq = allEquipments.find((e) => e.id === item.machineryId);
    const diaRate =
      (eq ? Number(eq.precioRentaDia) || 0 : 0) ||
      Number(item.precioRentaDia) ||
      Number(item.precioUnitarioSugerido) ||
      0;

    if (tipoCobro === 'POR_HORA') {
      const horaRate =
        (eq ? Number(eq.precioRentaHora) || 0 : 0) ||
        Number(item.precioRentaHora) ||
        0;
      return horaRate > 0 ? horaRate : diaRate / 8;
    }

    return diaRate;
  };

  const alreadySelectedItems = useMemo(
    () =>
      items
        .filter((i) => i.type === 'EQUIPO' && i.machineryId)
        .map((i) => ({
          equipmentId: i.machineryId,
          cantidad: Math.max(1, Number(i.cantidad) || 1),
        })),
    [items],
  );

  const alreadySelectedEquipmentIds = useMemo(
    () => alreadySelectedItems.map((i) => i.equipmentId),
    [alreadySelectedItems],
  );

  if (!isOpen) return null;

  const isEditingExisting = Boolean(promotionToEdit && promotionToEdit.id);

  const handlePickerConfirm = (
    selected: Array<{ equipo: Equipment; cantidad: number }>,
  ) => {
    const existingByMachineryId = new Map(
      items.map((it) => [it.machineryId, it]),
    );
    const legacyProductoItems = items.filter((it) => it.type === 'PRODUCTO');

    const syncedEquipos: FormItem[] = selected.map(({ equipo, cantidad }) => {
      const existing = existingByMachineryId.get(equipo.id);
      const diaRate = Number(equipo.precioRentaDia) || 0;
      const horaRate = Number(equipo.precioRentaHora) || 0;
      return {
        machineryId: equipo.id,
        type: 'EQUIPO',
        codigo: equipo.codigo,
        nombre: equipo.descripcion || equipo.modelo || 'Maquinaria',
        cantidad: Math.max(1, cantidad),
        precioUnitarioSugerido: diaRate,
        precioRentaDia: diaRate,
        precioRentaHora: horaRate,
        notas: existing?.notas || '',
      };
    });

    setItems([...legacyProductoItems, ...syncedEquipos]);
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: keyof FormItem, value: any) => {
    setItems((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  // Cálculo de valor estándar de catálogo según tipoCobro (POR_DIA o POR_HORA)
  const precioEstandarTotal = items.reduce((sum, item) => {
    const unitRate = getCatalogUnitRate(item);
    return sum + unitRate * (Number(item.cantidad) || 0);
  }, 0);

  const precioComboNum = Number(precioCombo) || 0;
  const ahorroEstimado = Math.max(0, precioEstandarTotal - precioComboNum);
  const porcentajeAhorro =
    precioEstandarTotal > 0 && ahorroEstimado > 0
      ? Math.round((ahorroEstimado / precioEstandarTotal) * 100)
      : 0;

  const unitLabel = tipoCobro === 'POR_HORA' ? 'hora' : 'día';

  const hasZeroStockItem = items.some((it) => {
    const eq = allEquipments.find((e) => e.id === it.machineryId);
    return eq && ((Number(eq.cantidadDisponible) || 0) <= 0 || eq.estado !== 'DISPONIBLE');
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codigo.trim() || !nombre.trim()) {
      setError('El código y el nombre del combo son requeridos.');
      return;
    }

    if (precioComboNum <= 0) {
      setError('El precio del combo debe ser mayor a C$ 0.00.');
      return;
    }

    if (fechaInicio && fechaFin && fechaFin < fechaInicio) {
      setError('La fecha de fin no puede ser anterior a la fecha de inicio.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const payload: CreatePromocionPayload = {
        codigo: codigo.trim().toUpperCase(),
        nombre: nombre.trim(),
        descripcion: descripcion.trim() || undefined,
        precioCombo: precioComboNum,
        tipoCobro,
        diasMinimos: Number(diasMinimos) > 0 ? Number(diasMinimos) : 1,
        fechaInicio: fechaInicio || undefined,
        fechaFin: fechaFin || undefined,
        activo,
        items: items.map((i) => ({
          equipoId: i.type === 'EQUIPO' ? i.machineryId : undefined,
          productoId: i.type === 'PRODUCTO' ? i.machineryId : undefined,
          cantidad: Math.max(1, Number(i.cantidad) || 1),
          precioUnitarioSugerido:
            Number(getCatalogUnitRate(i).toFixed(2)) ||
            Number(i.precioUnitarioSugerido) ||
            undefined,
          notas: i.notas?.trim() || undefined,
        })),
      };

      await onSave(payload);
      onClose();
    } catch (err: any) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Error al guardar la promoción.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F182E]/60 backdrop-blur-xs animate-fadeIn overflow-y-auto">
        <div className="relative w-full max-w-4xl my-6 bg-white border border-[#DCE2EC] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E8EE] bg-[#F8FAFC] shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#1D2B4E] tracking-tight">
                  {isEditingExisting
                    ? 'Editar Promoción / Combo'
                    : 'Nueva Promoción / Combo de Maquinaria'}
                </h2>
                <p className="text-xs text-[#686B76] mt-0.5 truncate">
                  Configura paquetes de equipos con tarifas especiales aplicables en cotizaciones.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer shrink-0"
              title="Cerrar modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form Container con Body Scrollable + Footer Fijo */}
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 bg-white">
              {error && (
                <div className="flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              {/* Sección 1: Identificación */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                    Código Promo *
                  </label>
                  <div className="relative">
                    <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#686B76] pointer-events-none" />
                    <input
                      type="text"
                      required
                      placeholder="Ej. COMBO-CIMIENTO"
                      value={codigo}
                      onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                      className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 font-mono font-semibold uppercase transition-all"
                    />
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                    Nombre del Combo / Promoción *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Combo Cimentación: 2 Bailarinas + 1 Cortadora"
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 font-medium transition-all"
                  />
                </div>
              </div>

              {/* Sección 2: Tarifa y Condiciones */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 p-4 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                <div>
                  <label className="block text-[11px] font-semibold text-[#1D2B4E] uppercase tracking-wider mb-1.5">
                    Precio Combo (C$) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#1D2B4E] pointer-events-none select-none">
                      C$
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={precioCombo}
                      onChange={(e) => setPrecioCombo(e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#1D2B4E]/40 rounded-xl text-[#1D2B4E] font-bold tabular-nums focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/40 transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                    Tipo Cobro
                  </label>
                  <select
                    value={tipoCobro}
                    onChange={(e) => setTipoCobro(e.target.value as 'POR_DIA' | 'POR_HORA')}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DCE2EC] rounded-xl text-[#1D2B4E] font-semibold focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 cursor-pointer transition-all"
                  >
                    <option value="POR_DIA">Por Día</option>
                    <option value="POR_HORA">Por Hora</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                    Días Mínimos
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={diasMinimos}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '') {
                        setDiasMinimos('');
                      } else {
                        const n = parseInt(val, 10);
                        setDiasMinimos(Number.isNaN(n) ? '' : n);
                      }
                    }}
                    onBlur={() => {
                      if (diasMinimos === '' || Number(diasMinimos) < 1) {
                        setDiasMinimos(1);
                      }
                    }}
                    placeholder="1"
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DCE2EC] rounded-xl text-[#1D2B4E] font-semibold tabular-nums focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                    Estado
                  </label>
                  <label className="flex items-center gap-2.5 mt-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={activo}
                      onChange={(e) => setActivo(e.target.checked)}
                      className="w-4 h-4 rounded border-[#DCE2EC] accent-[#1D2B4E] cursor-pointer"
                    />
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                        activo
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-[#F4F6F9] text-[#686B76] border-[#DCE2EC]'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          activo ? 'bg-emerald-600' : 'bg-[#686B76]'
                        }`}
                      />
                      {activo ? 'Activa' : 'Pausada'}
                    </span>
                  </label>
                </div>
              </div>

              {/* Sección 3: Vigencia y Notas */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                    Vigencia (Desde / Hasta)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="relative">
                      <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#686B76] pointer-events-none" />
                      <input
                        type="date"
                        value={fechaInicio}
                        onChange={(e) => setFechaInicio(e.target.value)}
                        className="w-full pl-8 pr-2 py-2 text-xs bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-[#1D2B4E] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 tabular-nums transition-all"
                      />
                    </div>
                    <div className="relative">
                      <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#686B76] pointer-events-none" />
                      <input
                        type="date"
                        value={fechaFin}
                        onChange={(e) => setFechaFin(e.target.value)}
                        className="w-full pl-8 pr-2 py-2 text-xs bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-[#1D2B4E] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 tabular-nums transition-all"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                    Condiciones o Notas del Combo
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Válido contratando al menos 3 días"
                    value={descripcion}
                    onChange={(e) => setDescripcion(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
                  />
                </div>
              </div>

              {/* Sección 4: Máquinas / Equipos del Combo */}
              <div className="space-y-3 pt-4 border-t border-[#E5E8EE]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#1D2B4E]" />
                    <h3 className="text-xs font-semibold text-[#1D2B4E] uppercase tracking-wider tabular-nums">
                      Máquinas / Equipos del Combo ({items.length})
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsPickerOpen(true)}
                    className="btn-precision-primary !py-2 !px-3.5 !text-xs w-fit cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5 text-[#FDC62B]" />
                    <span>Agregar Máquina al Combo</span>
                  </button>
                </div>

                {items.length === 0 ? (
                  <div
                    onClick={() => setIsPickerOpen(true)}
                    className="p-7 text-center rounded-xl border border-dashed border-[#DCE2EC] bg-[#F8FAFC] hover:bg-[#EEF2F8]/60 hover:border-[#1D2B4E] transition-all cursor-pointer group"
                  >
                    <div className="w-9 h-9 mx-auto mb-2 rounded-xl bg-white border border-[#DCE2EC] flex items-center justify-center group-hover:border-[#1D2B4E] transition-colors">
                      <Search className="w-4 h-4 text-[#686B76] group-hover:text-[#1D2B4E]" />
                    </div>
                    <p className="text-xs font-semibold text-[#1D2B4E]">
                      No has agregado maquinarias a este combo
                    </p>
                    <p className="text-xs text-[#686B76] mt-0.5">
                      Haz clic aquí para abrir el catálogo de equipos y seleccionar uno o varios modelos.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {items.map((item, index) => {
                      const eqInfo = allEquipments.find((e) => e.id === item.machineryId);
                      const disp = eqInfo ? Number(eqInfo.cantidadDisponible) || 0 : undefined;
                      const hasStock =
                        disp !== undefined ? disp > 0 && eqInfo?.estado === 'DISPONIBLE' : true;
                      const catalogRate = getCatalogUnitRate(item);

                      return (
                        <div
                          key={`${item.machineryId}-${index}`}
                          className={`flex flex-col sm:flex-row sm:items-center gap-3 px-3.5 py-2.5 rounded-xl border text-xs transition-colors ${
                            !hasStock
                              ? 'bg-amber-50/60 border-amber-200'
                              : 'bg-[#F8FAFC] border-[#E5E8EE]'
                          }`}
                        >
                          {/* Código, Nombre y Stock */}
                          <div className="w-full sm:flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {item.codigo && (
                                <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                                  {item.codigo}
                                </span>
                              )}
                              <span className="font-semibold text-[#1D2B4E] text-xs truncate">
                                {item.nombre || 'Maquinaria seleccionada'}
                              </span>

                              {eqInfo && (
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border tabular-nums ${
                                    hasStock
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-red-50 text-red-700 border-red-200'
                                  }`}
                                >
                                  {hasStock ? (
                                    <>
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                                      <span>{disp} disp.</span>
                                    </>
                                  ) : (
                                    <>
                                      <AlertTriangle className="w-3 h-3 text-red-600" />
                                      <span>0 disp. ({eqInfo.estado})</span>
                                    </>
                                  )}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#686B76] mt-1 tabular-nums">
                              Tarifa catálogo:{' '}
                              <span className="font-semibold text-[#1D2B4E]">
                                {formatCordobas(catalogRate)}/{unitLabel}
                              </span>
                            </div>
                          </div>

                          {/* Cantidad con botones +/- */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[#686B76] text-[11px] font-semibold">Cant:</span>
                            <div className="flex items-center bg-white border border-[#DCE2EC] rounded-lg p-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleItemChange(
                                    index,
                                    'cantidad',
                                    Math.max(1, (Number(item.cantidad) || 1) - 1),
                                  )
                                }
                                className="w-6 h-6 flex items-center justify-center text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-md text-xs font-semibold cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min="1"
                                value={item.cantidad}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  handleItemChange(
                                    index,
                                    'cantidad',
                                    val === '' ? '' : parseInt(val, 10) || 1,
                                  );
                                }}
                                onBlur={() => {
                                  if (!item.cantidad || Number(item.cantidad) < 1) {
                                    handleItemChange(index, 'cantidad', 1);
                                  }
                                }}
                                className="w-10 text-center font-semibold text-xs text-[#1D2B4E] tabular-nums focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  handleItemChange(
                                    index,
                                    'cantidad',
                                    (Number(item.cantidad) || 1) + 1,
                                  )
                                }
                                className="w-6 h-6 flex items-center justify-center text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-md text-xs font-semibold cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          {/* Nota por equipo */}
                          <div className="w-full sm:w-48">
                            <input
                              type="text"
                              placeholder="Nota (ej. Con operador)"
                              value={item.notas}
                              onChange={(e) => handleItemChange(index, 'notas', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-white border border-[#DCE2EC] rounded-lg text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 text-xs transition-all"
                            />
                          </div>

                          {/* Eliminar línea */}
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(index)}
                            className="p-1.5 text-[#686B76] hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0 self-end sm:self-center"
                            title="Quitar equipo del combo"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}

                    {/* Banner si hay equipos con stock 0 */}
                    {hasZeroStockItem && (
                      <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          <strong className="font-semibold">Aviso de inventario:</strong> Uno o más equipos seleccionados tienen 0 unidades disponibles hoy. Puedes guardar el combo en catálogo, pero al cotizarlo se validará disponibilidad para las fechas del cliente.
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Resumen de Tarifa vs Catálogo */}
                {items.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] text-xs">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                      <div>
                        <span className="text-[#686B76]">Catálogo individual ({unitLabel}): </span>
                        <span className="font-semibold text-[#1D2B4E] tabular-nums">
                          {formatCordobas(precioEstandarTotal)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#686B76]">Tarifa combo ({unitLabel}): </span>
                        <span className="font-bold text-[#1D2B4E] text-sm tabular-nums">
                          {formatCordobas(precioComboNum)}
                        </span>
                      </div>
                    </div>

                    {ahorroEstimado > 0 ? (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold tabular-nums">
                        <TrendingDown className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          Ahorro cliente: {formatCordobas(ahorroEstimado)} ({porcentajeAhorro}%)
                        </span>
                      </div>
                    ) : precioComboNum > 0 &&
                      precioEstandarTotal > 0 &&
                      precioComboNum > precioEstandarTotal ? (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>Tarifa superior al catálogo</span>
                      </div>
                    ) : (
                      <div className="text-[#686B76] italic">
                        Sin descuento respecto a catálogo
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Footer Fijo */}
            <div className="flex items-center justify-end gap-2.5 px-6 py-3.5 border-t border-[#E5E8EE] bg-[#F8FAFC] shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="btn-precision-outline !py-2 !px-4 !text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-precision-primary !py-2 !px-5 !text-xs cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#FDC62B]" />
                <span>
                  {isSubmitting
                    ? 'Guardando...'
                    : isEditingExisting
                    ? 'Actualizar Promoción'
                    : 'Guardar Promoción'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Modal Selector Múltiple de Maquinaria */}
      <MachineryPickerModal
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        onConfirmSelection={handlePickerConfirm}
        alreadySelectedEquipmentIds={alreadySelectedEquipmentIds}
        alreadySelectedItems={alreadySelectedItems}
      />
    </>
  );
};
