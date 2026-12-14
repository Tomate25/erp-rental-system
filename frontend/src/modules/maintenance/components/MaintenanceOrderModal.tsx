import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Gauge,
  Search,
  Wrench,
  X,
  Info,
  Loader2,
} from 'lucide-react';
import type { Maintenance } from '../types/maintenance.types';
import { createMaintenance, updateMaintenance } from '../services/maintenance.api';
import { getEquipments } from '../../inventory/services/inventory.api';
import type { Equipment } from '../../inventory/types/inventory.types';
import { getEquipmentStateLabel, isOcupado } from '../../inventory/constants/equipment-status';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { serverErrorMessage } from '../../../shared/utils/errors';

interface MaintenanceOrderModalProps {
  isOpen: boolean;
  order?: Maintenance | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const toDateInputValue = (value?: string | null): string => {
  if (!value) return new Date().toISOString().slice(0, 10);
  const str = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString().slice(0, 10);
  return parsed.toISOString().slice(0, 10);
};

export const MaintenanceOrderModal: React.FC<MaintenanceOrderModalProps> = ({
  isOpen,
  order,
  onClose,
  onSaved,
}) => {
  const isEditing = Boolean(order?.id);
  const isLinkedToReturn = Boolean(order?.detalleDevolucionId);

  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [loadingEquipments, setLoadingEquipments] = useState(false);
  const [equipmentSearch, setEquipmentSearch] = useState('');

  const [equipoId, setEquipoId] = useState('');
  const [tipo, setTipo] = useState<'PREVENTIVO' | 'CORRECTIVO'>('PREVENTIVO');
  const [estado, setEstado] = useState<Maintenance['estado']>('PROGRAMADO');
  const [fechaProgramacion, setFechaProgramacion] = useState(() => toDateInputValue());
  const [fechaEjecucion, setFechaEjecucion] = useState('');
  const [horometroServicio, setHorometroServicio] = useState<string>('0');
  const [costo, setCosto] = useState<string>('0');
  const [descripcion, setDescripcion] = useState('');
  const [insumosUtilizados, setInsumosUtilizados] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    setError(null);
    setEquipmentSearch('');

    if (order) {
      setEquipoId(order.equipoId);
      setTipo(order.tipo);
      setEstado(order.estado);
      setFechaProgramacion(toDateInputValue(order.fechaProgramacion));
      setFechaEjecucion(order.fechaEjecucion ? toDateInputValue(order.fechaEjecucion) : '');
      setHorometroServicio(String(Number(order.horometroServicio ?? 0)));
      setCosto(String(Number(order.costo ?? 0)));
      setDescripcion(order.descripcion || '');
      setInsumosUtilizados(order.insumosUtilizados || '');
    } else {
      setEquipoId('');
      setTipo('PREVENTIVO');
      setEstado('PROGRAMADO');
      setFechaProgramacion(toDateInputValue());
      setFechaEjecucion('');
      setHorometroServicio('0');
      setCosto('0');
      setDescripcion('');
      setInsumosUtilizados('');
    }
  }, [isOpen, order]);

  useEffect(() => {
    if (!isOpen || isEditing) return;

    let cancelled = false;
    setLoadingEquipments(true);
    getEquipments()
      .then((list) => {
        if (!cancelled) setEquipments(list.filter((e) => e.estado !== 'BAJA'));
      })
      .catch(() => {
        if (!cancelled) setEquipments([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingEquipments(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, isEditing]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, saving, onClose]);

  const filteredEquipments = useMemo(() => {
    const q = equipmentSearch.trim().toLowerCase();
    if (!q) return equipments;
    return equipments.filter((eq) => {
      const fullName = formatEquipmentFullName(eq).toLowerCase();
      return (
        fullName.includes(q) ||
        (eq.codigo || '').toLowerCase().includes(q) ||
        (eq.numeroSerie || '').toLowerCase().includes(q) ||
        (eq.marca?.nombre || '').toLowerCase().includes(q) ||
        (eq.sucursal?.nombre || '').toLowerCase().includes(q)
      );
    });
  }, [equipments, equipmentSearch]);

  const selectedEquipment = useMemo(
    () => equipments.find((e) => e.id === equipoId) || null,
    [equipments, equipoId],
  );

  const activeEquipmentState = isEditing
    ? order?.equipo?.estado
    : selectedEquipment?.estado;

  const activeEquipmentHorometer = isEditing
    ? order?.equipo?.horometro
    : selectedEquipment?.horometro;

  const occupiedWarning =
    estado === 'EN_PROCESO' &&
    (!isEditing || order?.estado !== 'EN_PROCESO') &&
    isOcupado(activeEquipmentState);

  const handleSelectEquipment = (nextId: string) => {
    setEquipoId(nextId);
    const eq = equipments.find((e) => e.id === nextId);
    if (eq) {
      setHorometroServicio(String(Number(eq.horometro || 0)));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!isEditing && !equipoId) {
      setError('Seleccione un equipo de la flota para la orden de taller.');
      return;
    }
    if (!descripcion.trim()) {
      setError('Ingrese la descripción de los trabajos de mantenimiento.');
      return;
    }
    if (!fechaProgramacion) {
      setError('Indique la fecha de programación.');
      return;
    }
    if (occupiedWarning) {
      setError(
        'El equipo está despachado o reservado. Programe la orden en estado "Programado" hasta que retorne.',
      );
      return;
    }

    const horometroNum = Number(horometroServicio);
    if (!Number.isFinite(horometroNum) || horometroNum < 0) {
      setError('El horómetro de servicio debe ser un número mayor o igual a 0.');
      return;
    }

    const costoNum = Number(costo || 0);
    if (!isLinkedToReturn && (!Number.isFinite(costoNum) || costoNum < 0)) {
      setError('El costo estimado debe ser un monto válido mayor o igual a 0.');
      return;
    }

    setSaving(true);
    try {
      const normalizedHorometro = Math.round(horometroNum * 100) / 100;
      const normalizedCosto = Math.round(costoNum * 100) / 100;

      if (isEditing && order) {
        const payload: Partial<Maintenance> = {
          tipo,
          estado,
          fechaProgramacion,
          horometroServicio: normalizedHorometro,
          descripcion: descripcion.trim(),
          insumosUtilizados: insumosUtilizados.trim() || undefined,
        };
        if (estado === 'COMPLETADO' && fechaEjecucion) {
          payload.fechaEjecucion = fechaEjecucion;
        }
        if (!isLinkedToReturn) {
          payload.costo = normalizedCosto;
        }
        await updateMaintenance(order.id, payload);
        onSaved(
          `Orden ${order.codigo || `OT-${order.id.slice(0, 8).toUpperCase()}`} actualizada correctamente.`,
        );
      } else {
        const payload: Partial<Maintenance> = {
          equipoId,
          tipo,
          estado,
          fechaProgramacion,
          horometroServicio: normalizedHorometro,
          descripcion: descripcion.trim(),
          costo: normalizedCosto,
          insumosUtilizados: insumosUtilizados.trim() || undefined,
        };
        if (estado === 'COMPLETADO' && fechaEjecucion) {
          payload.fechaEjecucion = fechaEjecucion;
        }
        const created = await createMaintenance(payload);
        onSaved(
          `Orden ${created.codigo || `OT-${created.id.slice(0, 8).toUpperCase()}`} creada correctamente.`,
        );
      }
      onClose();
    } catch (err) {
      setError(
        serverErrorMessage(
          err,
          isEditing
            ? 'No se pudo actualizar la orden de taller.'
            : 'No se pudo crear la orden de taller.',
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="maintenance-order-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#F8FAFC] border-b border-[#E5E8EE] px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="maintenance-order-modal-title"
                className="text-sm font-semibold text-[#1D2B4E] truncate"
              >
                {isEditing
                  ? `Editar Orden ${order?.codigo || `OT-${order?.id.slice(0, 8).toUpperCase()}`}`
                  : 'Nueva Orden de Taller'}
              </h2>
              <p className="text-xs text-[#686B76] truncate">
                {isEditing
                  ? 'Actualice programación, alcance o estado operativo de la orden.'
                  : 'Programe o registre un mantenimiento preventivo o correctivo de flota.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar modal"
            className="p-2 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form id="maintenance-order-form" onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Equipo */}
          <div className="space-y-2">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
              Equipo de Flota {!isEditing && <span className="text-red-600">*</span>}
            </label>

            {isEditing && order ? (
              <div className="rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] px-3.5 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1D2B4E] truncate">
                    {formatEquipmentFullName(order.equipo)}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-[#686B76]">
                    {order.equipo?.codigo && (
                      <span className="font-mono font-semibold text-[#1D2B4E] bg-white border border-[#DCE2EC] px-1.5 py-0.5 rounded">
                        {order.equipo.codigo}
                      </span>
                    )}
                    {order.equipo?.sucursal?.nombre && (
                      <span>Sucursal: {order.equipo.sucursal.nombre}</span>
                    )}
                    {order.equipo?.horometro !== undefined && (
                      <span className="tabular-nums">
                        Horómetro actual: {Number(order.equipo.horometro).toLocaleString('es-NI')} h
                      </span>
                    )}
                  </div>
                </div>
                {order.equipo?.estado && (
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-[#DCE2EC] text-[#1D2B4E]">
                    {getEquipmentStateLabel(order.equipo.estado)}
                  </span>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76]" />
                  <input
                    type="text"
                    value={equipmentSearch}
                    onChange={(e) => setEquipmentSearch(e.target.value)}
                    placeholder="Filtrar por código, modelo, serie o sucursal..."
                    className="precision-input text-xs pl-9 pr-8 py-2"
                  />
                  {equipmentSearch && (
                    <button
                      type="button"
                      onClick={() => setEquipmentSearch('')}
                      aria-label="Limpiar búsqueda de equipo"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={equipoId}
                  onChange={(e) => handleSelectEquipment(e.target.value)}
                  disabled={loadingEquipments}
                  required
                  aria-label="Seleccionar equipo"
                  className="precision-input text-xs py-2.5"
                >
                  <option value="">
                    {loadingEquipments
                      ? 'Cargando flota de equipos...'
                      : `Seleccionar equipo (${filteredEquipments.length} disponibles en lista)...`}
                  </option>
                  {filteredEquipments.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.codigo ? `[${eq.codigo}] ` : ''}
                      {formatEquipmentFullName(eq)} · {getEquipmentStateLabel(eq.estado)} ·{' '}
                      {Number(eq.horometro || 0).toLocaleString('es-NI')} h
                    </option>
                  ))}
                </select>

                {selectedEquipment && (
                  <div className="rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedEquipment.codigo && (
                        <span className="font-mono text-[11px] font-semibold bg-white border border-[#DCE2EC] text-[#1D2B4E] px-2 py-0.5 rounded">
                          {selectedEquipment.codigo}
                        </span>
                      )}
                      <span className="font-semibold text-[#1D2B4E]">
                        {formatEquipmentFullName(selectedEquipment)}
                      </span>
                      {selectedEquipment.sucursal?.nombre && (
                        <span className="text-[11px] text-[#686B76]">
                          · {selectedEquipment.sucursal.nombre}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#686B76] tabular-nums">
                        <Gauge className="w-3.5 h-3.5 text-[#1D2B4E]" />
                        {Number(selectedEquipment.horometro || 0).toLocaleString('es-NI')} h
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                          isOcupado(selectedEquipment.estado)
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : selectedEquipment.estado === 'DISPONIBLE'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                        }`}
                      >
                        {getEquipmentStateLabel(selectedEquipment.estado)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Alerta de equipo ocupado al elegir EN_PROCESO */}
          {occupiedWarning && (
            <div
              role="alert"
              className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Equipo en estado {getEquipmentStateLabel(activeEquipmentState)}
                </p>
                <p className="text-[11px] text-amber-800">
                  No se puede pasar inmediatamente a <strong>En Proceso</strong> un equipo
                  despachado o reservado. Déjelo en <strong>Programado</strong> para ingresarlo a
                  taller cuando retorne.
                </p>
              </div>
            </div>
          )}

          {/* Tipo y Estado */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                Tipo de Mantenimiento
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F4F6F9] border border-[#DCE2EC]">
                {(['PREVENTIVO', 'CORRECTIVO'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setTipo(option)}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      tipo === option
                        ? 'bg-[#1D2B4E] text-white shadow-2xs'
                        : 'text-[#686B76] hover:text-[#1D2B4E]'
                    }`}
                  >
                    {option === 'PREVENTIVO' ? 'Preventivo' : 'Correctivo'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ot-estado"
                className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block"
              >
                {isEditing ? 'Estado de la Orden' : 'Estado Inicial'}
              </label>
              <select
                id="ot-estado"
                value={estado}
                onChange={(e) => {
                  const next = e.target.value as Maintenance['estado'];
                  setEstado(next);
                  if (next === 'COMPLETADO' && !fechaEjecucion) {
                    setFechaEjecucion(toDateInputValue());
                  }
                }}
                className="precision-input text-xs py-2.5"
              >
                <option value="PROGRAMADO">Programado</option>
                <option value="EN_PROCESO">En Proceso (ingresa a taller)</option>
                <option value="COMPLETADO">Completado</option>
                {isEditing && <option value="CANCELADO">Cancelado</option>}
              </select>
            </div>
          </div>

          {/* Fechas, Horómetro y Costo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="ot-fecha-prog"
                className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1"
              >
                <Calendar className="w-3.5 h-3.5" /> Programación *
              </label>
              <input
                id="ot-fecha-prog"
                type="date"
                value={fechaProgramacion}
                onChange={(e) => setFechaProgramacion(e.target.value)}
                required
                className="precision-input text-xs py-2.5 tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ot-horometro"
                className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1"
              >
                <Gauge className="w-3.5 h-3.5" /> Horómetro (h)
              </label>
              <input
                id="ot-horometro"
                type="number"
                min="0"
                step="0.1"
                value={horometroServicio}
                onChange={(e) => setHorometroServicio(e.target.value)}
                className="precision-input text-xs py-2.5 tabular-nums"
                placeholder="0"
              />
              {activeEquipmentHorometer !== undefined && (
                <p className="text-[11px] text-[#686B76] tabular-nums">
                  Actual: {Number(activeEquipmentHorometer).toLocaleString('es-NI')} h
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ot-costo"
                className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block"
              >
                Costo Estimado (C$)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#686B76]">
                  C$
                </span>
                <input
                  id="ot-costo"
                  type="number"
                  min="0"
                  step="0.01"
                  value={costo}
                  onChange={(e) => setCosto(e.target.value)}
                  disabled={isLinkedToReturn}
                  className="precision-input text-xs py-2.5 pl-9 tabular-nums"
                  placeholder="0.00"
                />
              </div>
              {isLinkedToReturn && (
                <p className="text-[11px] text-[#686B76] flex items-center gap-1">
                  <Info className="w-3 h-3 shrink-0" />
                  Costo calculado por desglose de retorno.
                </p>
              )}
            </div>
          </div>

          {estado === 'COMPLETADO' && (
            <div className="space-y-1.5">
              <label
                htmlFor="ot-fecha-ejec"
                className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block"
              >
                Fecha de Ejecución
              </label>
              <input
                id="ot-fecha-ejec"
                type="date"
                value={fechaEjecucion}
                onChange={(e) => setFechaEjecucion(e.target.value)}
                className="precision-input text-xs py-2.5 sm:max-w-xs tabular-nums"
              />
            </div>
          )}

          {/* Descripción */}
          <div className="space-y-1.5">
            <label
              htmlFor="ot-descripcion"
              className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block"
            >
              Descripción de Trabajos <span className="text-red-600">*</span>
            </label>
            <textarea
              id="ot-descripcion"
              rows={3}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              required
              placeholder="Ej. Cambio de aceite 15W-40, filtros de aire/combustible e inspección hidráulica..."
              className="precision-input text-xs py-2.5 resize-y"
            />
          </div>

          {/* Insumos / Repuestos */}
          <div className="space-y-1.5">
            <label
              htmlFor="ot-insumos"
              className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block"
            >
              Insumos / Repuestos Previstos (Notas)
            </label>
            <textarea
              id="ot-insumos"
              rows={2}
              value={insumosUtilizados}
              onChange={(e) => setInsumosUtilizados(e.target.value)}
              placeholder="Opcional: detalle de repuestos o consumibles requeridos (el descuento de bodega se aplica al completar la OT)."
              className="precision-input text-xs py-2 resize-y"
            />
          </div>
        </form>

        {/* Footer */}
        <div className="bg-[#F8FAFC] border-t border-[#E5E8EE] px-5 py-3.5 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="btn-precision-outline text-xs py-2 px-4 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="maintenance-order-form"
            disabled={saving || occupiedWarning}
            className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {saving
              ? 'Guardando...'
              : isEditing
                ? 'Guardar Cambios'
                : 'Crear Orden de Taller'}
          </button>
        </div>
      </div>
    </div>
  );
};
