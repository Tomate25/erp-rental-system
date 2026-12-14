import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Edit2,
  Gauge,
  Loader2,
  Package,
  Play,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import type { Maintenance, MaintenanceExpense } from '../types/maintenance.types';
import { deleteMaintenance, updateMaintenance } from '../services/maintenance.api';
import { getInsumos } from '../../insumos/services/insumo.api';
import type { Insumo } from '../../insumos/types/insumo.types';
import { formatCurrency } from '../../../shared/utils/formatters';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { serverErrorMessage } from '../../../shared/utils/errors';
import { MaintenanceOrderModal } from './MaintenanceOrderModal';

interface MaintenanceOrdersTabProps {
  orders: Maintenance[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onCreateNew: () => void;
}

type StatusFilter = 'TODOS' | Maintenance['estado'];
type TypeFilter = 'TODOS' | Maintenance['tipo'];

interface EditableCompletionExpense extends MaintenanceExpense {
  unitPrice?: number;
  stockMax?: number;
  unidadMedida?: string;
}

const formatShortDate = (value?: string | null): string => {
  if (!value) return '—';
  const raw = String(value);
  const datePart = raw.includes('T') ? raw.split('T')[0] : raw;
  const parts = datePart.split('-').map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('es-NI', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('es-NI', { day: '2-digit', month: 'short', year: 'numeric' });
};

const getOrderCode = (order: Maintenance): string =>
  order.codigo || `OT-${order.id.slice(0, 8).toUpperCase()}`;

const getStatusMeta = (estado: Maintenance['estado']) => {
  switch (estado) {
    case 'PROGRAMADO':
      return {
        label: 'Programado',
        badge: 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]',
        dot: 'bg-[#1D2B4E]',
      };
    case 'EN_PROCESO':
      return {
        label: 'En Proceso',
        badge: 'bg-amber-50 text-amber-800 border-amber-200',
        dot: 'bg-amber-600',
      };
    case 'COMPLETADO':
      return {
        label: 'Completado',
        badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        dot: 'bg-emerald-600',
      };
    case 'CANCELADO':
      return {
        label: 'Cancelado',
        badge: 'bg-red-50 text-red-700 border-red-200',
        dot: 'bg-red-600',
      };
  }
};

const computeExpensesTotals = (expenses: EditableCompletionExpense[]) => {
  let sub = 0;
  let iv = 0;
  let tot = 0;
  for (const exp of expenses) {
    const m = Number(exp.monto || 0);
    const treatment = exp.aplicaIva || (exp.tipo === 'MANO_OBRA' ? 'EXENTO' : 'INCLUIDO');
    if (treatment === 'EXENTO') {
      sub += m;
      tot += m;
    } else if (treatment === 'MAS_IVA') {
      const lineSub = Math.round(m * 100) / 100;
      const lineIv = Math.round(lineSub * 0.15 * 100) / 100;
      sub += lineSub;
      iv += lineIv;
      tot += lineSub + lineIv;
    } else {
      const lineTot = Math.round(m * 100) / 100;
      const lineSub = Math.round((lineTot / 1.15) * 100) / 100;
      const lineIv = Math.round((lineTot - lineSub) * 100) / 100;
      sub += lineSub;
      iv += lineIv;
      tot += lineTot;
    }
  }
  return {
    subtotal: Math.round(sub * 100) / 100,
    iva: Math.round(iv * 100) / 100,
    total: Math.round(tot * 100) / 100,
  };
};

interface CompleteOrderModalProps {
  order: Maintenance | null;
  onClose: () => void;
  onCompleted: (message: string) => void;
}

const CompleteOrderModal: React.FC<CompleteOrderModalProps> = ({
  order,
  onClose,
  onCompleted,
}) => {
  const [horometroServicio, setHorometroServicio] = useState('0');
  const [fechaEjecucion, setFechaEjecucion] = useState(() => new Date().toISOString().slice(0, 10));
  const [costoDirecto, setCostoDirecto] = useState('0');
  const [insumosUtilizados, setInsumosUtilizados] = useState('');
  const [expenses, setExpenses] = useState<EditableCompletionExpense[]>([]);
  const [catalogoInsumos, setCatalogoInsumos] = useState<Insumo[]>([]);
  const [selectedInsumoId, setSelectedInsumoId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    setError(null);
    setSelectedInsumoId('');
    setHorometroServicio(String(Number(order.horometroServicio ?? order.equipo?.horometro ?? 0)));
    setFechaEjecucion(new Date().toISOString().slice(0, 10));
    setCostoDirecto(String(Number(order.costo || 0)));
    setInsumosUtilizados(order.insumosUtilizados || '');
    setExpenses(
      order.gastos?.length
        ? order.gastos.map((g) => ({
            ...g,
            aplicaIva: g.aplicaIva || (g.tipo === 'MANO_OBRA' ? 'EXENTO' : 'INCLUIDO'),
            unitPrice:
              g.insumoId && g.cantidad && Number(g.cantidad) > 0
                ? Math.round((Number(g.monto) / Number(g.cantidad)) * 100) / 100
                : undefined,
          }))
        : [],
    );

    let cancelled = false;
    getInsumos({ activo: true })
      .then((list) => {
        if (!cancelled) setCatalogoInsumos(list);
      })
      .catch(() => {
        if (!cancelled) setCatalogoInsumos([]);
      });
    return () => {
      cancelled = true;
    };
  }, [order]);

  useEffect(() => {
    if (!order) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [order, saving, onClose]);

  const totals = useMemo(() => computeExpensesTotals(expenses), [expenses]);

  const handleAddInsumo = (insumoId: string) => {
    if (!insumoId) return;
    const insumo = catalogoInsumos.find((i) => i.id === insumoId);
    if (!insumo) return;

    const unitPrice = Number(insumo.precioVenta || insumo.costoUnitario || 0);
    const stockMax = Number(insumo.stockActual || 0);
    const tratamientoIva: 'INCLUIDO' | 'EXENTO' | 'MAS_IVA' = !insumo.aplicaIva
      ? 'EXENTO'
      : insumo.costoIncluyeIva
        ? 'INCLUIDO'
        : 'MAS_IVA';

    setExpenses((curr) => [
      ...curr,
      {
        tipo: 'REPUESTO',
        descripcion: `[INSUMO] ${insumo.nombre}`,
        monto: Math.round(unitPrice * 100) / 100,
        aplicaIva: tratamientoIva,
        insumoId: insumo.id,
        cantidad: 1,
        cobrableCliente: Boolean(order?.cobrableCliente),
        unitPrice,
        stockMax,
        unidadMedida: insumo.unidadMedida,
      },
    ]);
    setSelectedInsumoId('');
  };

  const handleAddFreeExpense = () => {
    setExpenses((curr) => [
      ...curr,
      {
        tipo: 'REPUESTO',
        descripcion: '',
        monto: 0,
        aplicaIva: 'INCLUIDO',
        cobrableCliente: Boolean(order?.cobrableCliente),
      },
    ]);
  };

  const updateExpense = (
    index: number,
    field: keyof EditableCompletionExpense,
    value: string | number | boolean,
  ) => {
    setExpenses((curr) =>
      curr.map((item, idx) => {
        if (idx !== index) return item;
        const next: EditableCompletionExpense = { ...item, [field]: value };

        if (field === 'tipo') {
          if (value === 'MANO_OBRA' && item.aplicaIva === 'INCLUIDO') {
            next.aplicaIva = 'EXENTO';
          } else if (value !== 'MANO_OBRA' && item.aplicaIva === 'EXENTO') {
            next.aplicaIva = 'INCLUIDO';
          }
        }

        if (field === 'cantidad' && item.insumoId) {
          const parsedQty = Number(value);
          const catalogItem = catalogoInsumos.find((i) => i.id === item.insumoId);
          const maxStock =
            item.stockMax ?? (catalogItem ? Number(catalogItem.stockActual || 0) : undefined);
          const unitPrice =
            item.unitPrice ??
            (catalogItem
              ? Number(catalogItem.precioVenta || catalogItem.costoUnitario || 0)
              : item.cantidad && Number(item.cantidad) > 0
                ? Number(item.monto) / Number(item.cantidad)
                : Number(item.monto || 0));

          const safeQty =
            Number.isFinite(parsedQty) && parsedQty > 0
              ? maxStock !== undefined && maxStock > 0
                ? Math.min(parsedQty, maxStock)
                : parsedQty
              : 0;

          next.cantidad = safeQty;
          next.unitPrice = unitPrice;
          next.monto = Math.round(unitPrice * safeQty * 100) / 100;
        }

        return next;
      }),
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    setError(null);

    const horometroNum = Number(horometroServicio);
    if (!Number.isFinite(horometroNum) || horometroNum < 0) {
      setError('Ingrese un horómetro de servicio válido (>= 0).');
      return;
    }

    if (order.detalleDevolucionId && expenses.length === 0) {
      setError(
        'Esta orden proviene de un retorno con daños. Agregue al menos un gasto desglosado antes de completarla.',
      );
      return;
    }

    if (expenses.length > 0) {
      for (const exp of expenses) {
        if (!exp.descripcion.trim() || !Number.isFinite(Number(exp.monto)) || Number(exp.monto) <= 0) {
          setError('Cada gasto desglosado debe incluir descripción y monto mayor a cero.');
          return;
        }
        if (exp.insumoId) {
          const qty = Number(exp.cantidad || 0);
          if (qty <= 0) {
            setError(`Indique una cantidad válida para "${exp.descripcion}".`);
            return;
          }
          const catalogItem = catalogoInsumos.find((i) => i.id === exp.insumoId);
          const availableStock = catalogItem ? Number(catalogItem.stockActual || 0) : exp.stockMax;
          if (availableStock !== undefined && qty > availableStock) {
            setError(
              `La cantidad de "${exp.descripcion}" (${qty}) supera el stock disponible (${availableStock}).`,
            );
            return;
          }
        }
      }
    }

    setSaving(true);
    try {
      const payload: Partial<Maintenance> = {
        estado: 'COMPLETADO',
        horometroServicio: Math.round(horometroNum * 100) / 100,
        fechaEjecucion: fechaEjecucion || new Date().toISOString().slice(0, 10),
        insumosUtilizados: insumosUtilizados.trim() || undefined,
      };

      if (expenses.length > 0) {
        payload.gastos = expenses.map((exp) => {
          const sanitized: MaintenanceExpense = {
            tipo: exp.tipo,
            descripcion: exp.descripcion.trim(),
            monto: Math.round(Number(exp.monto) * 100) / 100,
            aplicaIva: exp.aplicaIva || (exp.tipo === 'MANO_OBRA' ? 'EXENTO' : 'INCLUIDO'),
            cobrableCliente: exp.cobrableCliente ?? Boolean(order.cobrableCliente),
          };
          if (exp.comprobanteUrl?.trim()) sanitized.comprobanteUrl = exp.comprobanteUrl.trim();
          if (exp.insumoId) {
            sanitized.insumoId = exp.insumoId;
            sanitized.cantidad = Number(exp.cantidad || 1);
          }
          return sanitized;
        });
      } else {
        const directCostNum = Number(costoDirecto || 0);
        if (!Number.isFinite(directCostNum) || directCostNum < 0) {
          setError('El costo final debe ser un número mayor o igual a 0.');
          setSaving(false);
          return;
        }
        payload.costo = Math.round(directCostNum * 100) / 100;
      }

      await updateMaintenance(order.id, payload);
      onCompleted(`Orden ${getOrderCode(order)} completada y equipo liberado correctamente.`);
      onClose();
    } catch (err) {
      setError(serverErrorMessage(err, 'No se pudo completar la orden de taller.'));
    } finally {
      setSaving(false);
    }
  };

  if (!order) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-ot-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="bg-white w-full sm:max-w-3xl rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#F8FAFC] border-b border-[#E5E8EE] px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="complete-ot-title" className="text-sm font-semibold text-[#1D2B4E] truncate">
                Completar Orden {getOrderCode(order)}
              </h2>
              <p className="text-xs text-[#686B76] truncate">
                {formatEquipmentFullName(order.equipo)}
                {order.equipo?.codigo ? ` · ${order.equipo.codigo}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar modal de cierre"
            className="p-2 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form id="complete-ot-form" onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Parámetros de cierre */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="complete-fecha"
                className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1"
              >
                <Calendar className="w-3.5 h-3.5" /> Fecha de Ejecución *
              </label>
              <input
                id="complete-fecha"
                type="date"
                required
                value={fechaEjecucion}
                onChange={(e) => setFechaEjecucion(e.target.value)}
                className="precision-input text-xs py-2.5 tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="complete-horometro"
                className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1"
              >
                <Gauge className="w-3.5 h-3.5" /> Horómetro de Servicio (h) *
              </label>
              <input
                id="complete-horometro"
                type="number"
                min="0"
                step="0.1"
                required
                value={horometroServicio}
                onChange={(e) => setHorometroServicio(e.target.value)}
                className="precision-input text-xs py-2.5 tabular-nums"
              />
            </div>
          </div>

          {/* Desglose de gastos / insumos de bodega */}
          <div className="rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E8EE] pb-2.5">
              <div>
                <h3 className="text-xs font-semibold text-[#1D2B4E]">
                  Insumos de Bodega y Gastos de Taller
                </h3>
                <p className="text-[11px] text-[#686B76]">
                  Los insumos seleccionados se descontarán automáticamente del inventario de bodega al cerrar.
                </p>
              </div>
              {expenses.length > 0 && (
                <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                  <span className="text-[#686B76]">
                    Sub: <strong className="text-[#1D2B4E]">{formatCurrency(totals.subtotal)}</strong>
                  </span>
                  <span className="text-[#686B76]">
                    IVA: <strong className="text-[#1D2B4E]">{formatCurrency(totals.iva)}</strong>
                  </span>
                  <span className="font-semibold text-[#1D2B4E] bg-[#FEF0C7] border border-[#FDC62B]/60 px-2.5 py-0.5 rounded-lg">
                    Total: {formatCurrency(totals.total)}
                  </span>
                </div>
              )}
            </div>

            {expenses.length > 0 && (
              <div className="space-y-2.5">
                {expenses.map((exp, index) => {
                  const catalogItem = exp.insumoId
                    ? catalogoInsumos.find((i) => i.id === exp.insumoId)
                    : undefined;
                  const maxStock =
                    catalogItem !== undefined
                      ? Number(catalogItem.stockActual || 0)
                      : exp.stockMax;
                  const unitLabel = catalogItem?.unidadMedida || exp.unidadMedida || 'UND';

                  return (
                    <div
                      key={index}
                      className="rounded-xl border border-[#DCE2EC] bg-white p-3 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="grid grid-cols-1 sm:grid-cols-[135px_1fr] gap-2 flex-1">
                          <select
                            value={exp.tipo}
                            onChange={(e) => updateExpense(index, 'tipo', e.target.value)}
                            aria-label="Tipo de gasto"
                            className="precision-input text-xs py-2"
                          >
                            <option value="REPUESTO">Repuesto</option>
                            <option value="MANO_OBRA">Mano de obra</option>
                            <option value="TERCERO">Servicio externo</option>
                          </select>
                          <input
                            type="text"
                            value={exp.descripcion}
                            onChange={(e) => updateExpense(index, 'descripcion', e.target.value)}
                            placeholder="Descripción del repuesto o servicio"
                            aria-label="Descripción del gasto"
                            className="precision-input text-xs py-2"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpenses((curr) => curr.filter((_, pos) => pos !== index))
                          }
                          aria-label="Quitar línea"
                          title="Quitar línea"
                          className="p-2 rounded-lg text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 items-end">
                        {exp.insumoId && (
                          <div className="space-y-1">
                            <label className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                              Cantidad ({unitLabel})
                            </label>
                            <input
                              type="number"
                              min="0.01"
                              max={maxStock && maxStock > 0 ? maxStock : undefined}
                              step="1"
                              value={exp.cantidad ?? 1}
                              onChange={(e) => updateExpense(index, 'cantidad', e.target.value)}
                              aria-label="Cantidad de insumo"
                              className="precision-input text-xs py-2 tabular-nums"
                            />
                            {maxStock !== undefined && (
                              <span className="text-[10px] text-[#686B76] tabular-nums block">
                                Stock disp: {maxStock} {unitLabel}
                              </span>
                            )}
                          </div>
                        )}

                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                            Monto (C$)
                          </label>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={exp.monto || ''}
                            onChange={(e) => updateExpense(index, 'monto', e.target.value)}
                            placeholder="0.00"
                            aria-label="Monto del gasto"
                            className="precision-input text-xs py-2 tabular-nums"
                          />
                        </div>

                        <div className="space-y-1 col-span-2 sm:col-span-1">
                          <label className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                            Tratamiento IVA
                          </label>
                          <select
                            value={exp.aplicaIva || (exp.tipo === 'MANO_OBRA' ? 'EXENTO' : 'INCLUIDO')}
                            onChange={(e) => updateExpense(index, 'aplicaIva', e.target.value)}
                            aria-label="Tratamiento de IVA"
                            className="precision-input text-xs py-2"
                          >
                            <option value="INCLUIDO">IVA Incluido (15%)</option>
                            <option value="EXENTO">Exento (0%)</option>
                            <option value="MAS_IVA">+ 15% IVA adicional</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleAddFreeExpense}
                className="btn-precision-outline text-xs py-2 px-3 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Agregar gasto libre
              </button>

              {catalogoInsumos.length > 0 && (
                <div className="flex items-center gap-1.5 bg-white border border-[#DCE2EC] rounded-xl px-3 py-1.5 flex-1 min-w-[220px]">
                  <Package className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0" />
                  <select
                    value={selectedInsumoId}
                    onChange={(e) => handleAddInsumo(e.target.value)}
                    aria-label="Agregar insumo de bodega"
                    className="bg-transparent border-none focus:outline-none text-xs font-medium text-[#1D2B4E] cursor-pointer w-full"
                  >
                    <option value="">+ Agregar insumo desde bodega...</option>
                    {catalogoInsumos.map((i) => (
                      <option key={i.id} value={i.id} disabled={Number(i.stockActual) <= 0}>
                        {i.nombre} (Stock: {Number(i.stockActual)} {i.unidadMedida}) ·{' '}
                        {formatCurrency(Number(i.precioVenta || i.costoUnitario || 0))}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Costo directo solo si no hay desglose y no está vinculada a retorno */}
          {expenses.length === 0 && !order.detalleDevolucionId && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="complete-costo-directo"
                  className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block"
                >
                  Costo Total Directo (C$)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#686B76]">
                    C$
                  </span>
                  <input
                    id="complete-costo-directo"
                    type="number"
                    min="0"
                    step="0.01"
                    value={costoDirecto}
                    onChange={(e) => setCostoDirecto(e.target.value)}
                    className="precision-input text-xs py-2.5 pl-9 tabular-nums"
                  />
                </div>
                <p className="text-[11px] text-[#686B76]">
                  Deje en 0 si fue inspección preventiva sin costo adicional.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="complete-notas-insumos"
                  className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block"
                >
                  Observaciones / Insumos Utilizados
                </label>
                <input
                  id="complete-notas-insumos"
                  type="text"
                  value={insumosUtilizados}
                  onChange={(e) => setInsumosUtilizados(e.target.value)}
                  placeholder="Ej. Lubricación general y revisión de frenos"
                  className="precision-input text-xs py-2.5"
                />
              </div>
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="bg-[#F8FAFC] border-t border-[#E5E8EE] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-[#686B76] tabular-nums">
            Costo final a registrar:{' '}
            <strong className="text-sm text-[#1D2B4E]">
              {formatCurrency(expenses.length > 0 ? totals.total : Number(costoDirecto || 0))}
            </strong>
          </div>
          <div className="flex items-center gap-2">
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
              form="complete-ot-form"
              disabled={saving}
              className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {saving ? 'Finalizando...' : 'Confirmar y Completar OT'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const MaintenanceOrdersTab: React.FC<MaintenanceOrdersTabProps> = ({
  orders,
  loading,
  onRefresh,
  onCreateNew,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('TODOS');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('TODOS');

  const [editingOrder, setEditingOrder] = useState<Maintenance | null>(null);
  const [completingOrder, setCompletingOrder] = useState<Maintenance | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    type: 'cancel' | 'delete';
    order: Maintenance;
  } | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!confirmAction) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyId) setConfirmAction(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [confirmAction, busyId]);

  // KPI metrics
  const kpis = useMemo(() => {
    let programadas = 0;
    let enProceso = 0;
    let completadas = 0;
    let canceladas = 0;
    let costoAcumulado = 0;

    for (const o of orders) {
      if (o.estado === 'PROGRAMADO') programadas++;
      else if (o.estado === 'EN_PROCESO') enProceso++;
      else if (o.estado === 'COMPLETADO') completadas++;
      else if (o.estado === 'CANCELADO') canceladas++;

      if (o.estado !== 'CANCELADO') {
        costoAcumulado += Number(o.costo || 0);
      }
    }

    return {
      programadas,
      enProceso,
      completadas,
      canceladas,
      costoAcumulado: Math.round(costoAcumulado * 100) / 100,
    };
  }, [orders]);

  // Filtered orders
  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'TODOS' && order.estado !== statusFilter) return false;
      if (typeFilter !== 'TODOS' && order.tipo !== typeFilter) return false;

      if (q) {
        const code = getOrderCode(order).toLowerCase();
        const eqName = formatEquipmentFullName(order.equipo).toLowerCase();
        const eqCode = (order.equipo?.codigo || '').toLowerCase();
        const eqSerial = (order.equipo?.numeroSerie || '').toLowerCase();
        const desc = (order.descripcion || '').toLowerCase();
        const brand = (order.equipo?.marca?.nombre || '').toLowerCase();
        const branch = (order.equipo?.sucursal?.nombre || '').toLowerCase();
        return (
          code.includes(q) ||
          eqName.includes(q) ||
          eqCode.includes(q) ||
          eqSerial.includes(q) ||
          desc.includes(q) ||
          brand.includes(q) ||
          branch.includes(q)
        );
      }
      return true;
    });
  }, [orders, searchTerm, statusFilter, typeFilter]);

  const hasActiveFilters = Boolean(searchTerm.trim() || statusFilter !== 'TODOS' || typeFilter !== 'TODOS');

  const handleStartOrder = async (order: Maintenance) => {
    setBusyId(order.id);
    setFeedback(null);
    try {
      await updateMaintenance(order.id, { estado: 'EN_PROCESO' });
      await onRefresh();
      setFeedback({
        type: 'success',
        message: `Orden ${getOrderCode(order)} iniciada en taller. El equipo pasó a En Mantenimiento.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: serverErrorMessage(err, 'No se pudo iniciar la orden en taller.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    const { type, order } = confirmAction;
    setBusyId(order.id);
    setFeedback(null);
    try {
      if (type === 'cancel') {
        await updateMaintenance(order.id, { estado: 'CANCELADO' });
        await onRefresh();
        setFeedback({
          type: 'success',
          message: `Orden ${getOrderCode(order)} marcada como cancelada.`,
        });
      } else {
        await deleteMaintenance(order.id);
        await onRefresh();
        setFeedback({
          type: 'success',
          message: `Orden ${getOrderCode(order)} eliminada del registro.`,
        });
      }
      setConfirmAction(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: serverErrorMessage(
          err,
          type === 'cancel'
            ? 'No se pudo cancelar la orden de taller.'
            : 'No se pudo eliminar la orden de taller.',
        ),
      });
    } finally {
      setBusyId(null);
    }
  };

  const statusTabs: Array<{ value: StatusFilter; label: string; count: number }> = [
    { value: 'TODOS', label: 'Todas', count: orders.length },
    { value: 'PROGRAMADO', label: 'Programadas', count: kpis.programadas },
    { value: 'EN_PROCESO', label: 'En Proceso', count: kpis.enProceso },
    { value: 'COMPLETADO', label: 'Completadas', count: kpis.completadas },
    { value: 'CANCELADO', label: 'Canceladas', count: kpis.canceladas },
  ];

  return (
    <div className="space-y-4">
      {/* KPIs Compactos 4 columnas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Programadas
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5 block">
            {kpis.programadas}
          </span>
          <p className="text-[11px] text-[#686B76] truncate">Pendientes de ingreso a taller</p>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            En Proceso
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-amber-700 tabular-nums mt-0.5 block">
            {kpis.enProceso}
          </span>
          <p className="text-[11px] text-[#686B76] truncate">Unidades activas en taller</p>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Completadas
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-emerald-700 tabular-nums mt-0.5 block">
            {kpis.completadas}
          </span>
          <p className="text-[11px] text-[#686B76] truncate">Órdenes cerradas y liberadas</p>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Costo Total Acumulado
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5 block">
            {formatCurrency(kpis.costoAcumulado)}
          </span>
          <p className="text-[11px] text-[#686B76] truncate">Preventivo y correctivo vigente</p>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span className="truncate">{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Cerrar mensaje"
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Barra de Filtros Responsiva */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl p-3 space-y-3 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Buscador */}
          <div className="relative flex-1 lg:max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por código OT, equipo, serie o descripción..."
              className="precision-input text-xs pl-9 pr-8 py-2"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filtro por tipo + reset */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F6F9] border border-[#DCE2EC]">
              {(
                [
                  { value: 'TODOS', label: 'Todos los tipos' },
                  { value: 'PREVENTIVO', label: 'Preventivo' },
                  { value: 'CORRECTIVO', label: 'Correctivo' },
                ] as const
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setTypeFilter(item.value)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    typeFilter === item.value
                      ? 'bg-[#1D2B4E] text-white shadow-2xs'
                      : 'text-[#686B76] hover:text-[#1D2B4E]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setStatusFilter('TODOS');
                  setTypeFilter('TODOS');
                }}
                className="text-xs font-semibold text-[#1D2B4E] hover:underline px-2 py-1 cursor-pointer"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        </div>

        {/* Pills de Estado */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 border-t border-[#E5E8EE] pt-2.5">
          {statusTabs.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#1D2B4E] text-white shadow-2xs'
                    : 'bg-[#F8FAFC] text-[#686B76] border border-[#E5E8EE] hover:bg-[#EEF2F8] hover:text-[#1D2B4E]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-[#1D2B4E] border border-[#E5E8EE]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Contenido: Loading / Empty / Tabla Desktop + Cards Móvil */}
      {loading ? (
        <div className="bg-white border border-[#DCE2EC] rounded-xl p-10 text-center text-xs font-medium text-[#686B76] flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#1D2B4E]" />
          Cargando órdenes de taller...
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white border border-[#DCE2EC] rounded-xl p-10 text-center space-y-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#EEF2F8] text-[#1D2B4E] flex items-center justify-center mx-auto">
            <Wrench className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-[#1D2B4E]">
            {hasActiveFilters
              ? 'No se encontraron órdenes con los filtros aplicados'
              : 'Aún no hay órdenes de taller registradas'}
          </h3>
          <p className="text-xs text-[#686B76] max-w-md mx-auto">
            {hasActiveFilters
              ? 'Pruebe ajustando el estado, tipo o término de búsqueda.'
              : 'Programe mantenimientos preventivos por horómetro o registre reparaciones correctivas para controlar el costo de su flota.'}
          </p>
          {!hasActiveFilters && (
            <div className="pt-1">
              <button
                type="button"
                onClick={onCreateNew}
                className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Nueva Orden de Taller
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Vista Desktop: Tabla B2B Densa */}
          <div className="hidden lg:block bg-white border border-[#DCE2EC] rounded-xl overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE]">
                    <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                      Código OT
                    </th>
                    <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                      Equipo
                    </th>
                    <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                      Tipo y Alcance
                    </th>
                    <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                      Programación / Horómetro
                    </th>
                    <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-[#686B76] text-center">
                      Estado
                    </th>
                    <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-[#686B76] text-right">
                      Costo
                    </th>
                    <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-[#686B76] text-right">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EE]">
                  {filteredOrders.map((order) => {
                    const statusMeta = getStatusMeta(order.estado);
                    const isBusy = busyId === order.id;
                    const isLinkedReturn = Boolean(order.detalleDevolucionId);
                    const canStart = order.estado === 'PROGRAMADO';
                    const canComplete =
                      order.estado === 'PROGRAMADO' || order.estado === 'EN_PROCESO';
                    const canEdit =
                      order.estado === 'PROGRAMADO' || order.estado === 'EN_PROCESO';
                    const canCancel =
                      order.estado === 'PROGRAMADO' || order.estado === 'EN_PROCESO';

                    return (
                      <tr
                        key={order.id}
                        className="hover:bg-[#F8FAFC] transition-colors align-top"
                      >
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                            {getOrderCode(order)}
                          </div>
                          {isLinkedReturn && (
                            <span className="inline-block mt-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              Daño retorno
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-4 max-w-[260px]">
                          <div className="text-xs font-semibold text-[#1D2B4E] truncate">
                            {formatEquipmentFullName(order.equipo)}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-[#686B76]">
                            {order.equipo?.codigo && (
                              <span className="font-mono text-[10px] font-semibold text-[#1D2B4E] bg-[#F4F6F9] border border-[#DCE2EC] px-1.5 py-0.5 rounded">
                                {order.equipo.codigo}
                              </span>
                            )}
                            {order.equipo?.sucursal?.nombre && (
                              <span className="truncate">{order.equipo.sucursal.nombre}</span>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-4 max-w-[300px]">
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <span
                              className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${
                                order.tipo === 'PREVENTIVO'
                                  ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {order.tipo}
                            </span>
                            {order.gastos && order.gastos.length > 0 && (
                              <span className="text-[10px] font-medium text-[#686B76] tabular-nums">
                                {order.gastos.length} gasto{order.gastos.length === 1 ? '' : 's'}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#1D2B4E] line-clamp-2">{order.descripcion}</p>
                        </td>

                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="text-xs text-[#1D2B4E] tabular-nums">
                            {formatShortDate(order.fechaProgramacion)}
                          </div>
                          <div className="text-[11px] text-[#686B76] tabular-nums mt-0.5">
                            {order.fechaEjecucion
                              ? `Ejec: ${formatShortDate(order.fechaEjecucion)}`
                              : `Horóm: ${Number(order.horometroServicio || 0).toLocaleString('es-NI')} h`}
                          </div>
                        </td>

                        <td className="py-2.5 px-4 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${statusMeta.badge}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                            {statusMeta.label}
                          </span>
                        </td>

                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <span className="text-xs font-semibold text-[#1D2B4E] tabular-nums">
                            {formatCurrency(order.costo)}
                          </span>
                        </td>

                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            {canStart && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleStartOrder(order)}
                                title="Iniciar taller (pasar a En Proceso)"
                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-[#EEF2F8] text-[#1D2B4E] hover:bg-[#1D2B4E] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Play className="w-3.5 h-3.5" />
                                )}
                                Iniciar
                              </button>
                            )}

                            {canComplete && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setCompletingOrder(order)}
                                title="Completar OT y registrar insumos/costos"
                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Completar
                              </button>
                            )}

                            {canEdit && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setEditingOrder(order)}
                                title="Editar orden de taller"
                                aria-label={`Editar orden ${getOrderCode(order)}`}
                                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {canCancel && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmAction({ type: 'cancel', order })}
                                title="Cancelar orden de taller"
                                aria-label={`Cancelar orden ${getOrderCode(order)}`}
                                className="p-1.5 rounded-lg text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy || isLinkedReturn}
                              onClick={() => setConfirmAction({ type: 'delete', order })}
                              title={
                                isLinkedReturn
                                  ? 'No se puede eliminar: orden vinculada a un retorno con daños'
                                  : 'Eliminar orden de taller'
                              }
                              aria-label={`Eliminar orden ${getOrderCode(order)}`}
                              className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-35 disabled:hover:bg-transparent"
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

          {/* Vista Móvil / Tablet: Tarjetas Táctiles */}
          <div className="lg:hidden space-y-3">
            {filteredOrders.map((order) => {
              const statusMeta = getStatusMeta(order.estado);
              const isBusy = busyId === order.id;
              const isLinkedReturn = Boolean(order.detalleDevolucionId);
              const canStart = order.estado === 'PROGRAMADO';
              const canComplete =
                order.estado === 'PROGRAMADO' || order.estado === 'EN_PROCESO';
              const canEdit =
                order.estado === 'PROGRAMADO' || order.estado === 'EN_PROCESO';
              const canCancel =
                order.estado === 'PROGRAMADO' || order.estado === 'EN_PROCESO';

              return (
                <div
                  key={order.id}
                  className="bg-white border border-[#DCE2EC] rounded-xl p-4 space-y-3 shadow-2xs"
                >
                  {/* Top Row: OT code + Status */}
                  <div className="flex items-start justify-between gap-2 border-b border-[#E5E8EE] pb-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] border border-[#DCE2EC] px-2 py-0.5 rounded">
                        {getOrderCode(order)}
                      </span>
                      <span
                        className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${
                          order.tipo === 'PREVENTIVO'
                            ? 'bg-[#F8FAFC] text-[#1D2B4E] border-[#DCE2EC]'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {order.tipo}
                      </span>
                      {isLinkedReturn && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                          Retorno
                        </span>
                      )}
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${statusMeta.badge}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                      {statusMeta.label}
                    </span>
                  </div>

                  {/* Equipment + Description */}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-semibold text-[#1D2B4E]">
                        {formatEquipmentFullName(order.equipo)}
                      </h3>
                      {order.equipo?.codigo && (
                        <span className="font-mono text-[10px] font-semibold text-[#686B76] bg-[#F4F6F9] border border-[#DCE2EC] px-1.5 py-0.5 rounded">
                          {order.equipo.codigo}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#686B76]">{order.descripcion}</p>
                  </div>

                  {/* Metadata Grid */}
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE] p-2.5 text-xs">
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        Programación
                      </span>
                      <span className="font-medium text-[#1D2B4E] tabular-nums">
                        {formatShortDate(order.fechaProgramacion)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        Horómetro
                      </span>
                      <span className="font-medium text-[#1D2B4E] tabular-nums">
                        {Number(order.horometroServicio || 0).toLocaleString('es-NI')} h
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        Costo
                      </span>
                      <span className="font-semibold text-[#1D2B4E] tabular-nums">
                        {formatCurrency(order.costo)}
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {canStart && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStartOrder(order)}
                        className="flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1D2B4E] text-white hover:bg-[#14203C] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" /> Iniciar Taller
                      </button>
                    )}

                    {canComplete && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setCompletingOrder(order)}
                        className="flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Completar OT
                      </button>
                    )}

                    <div className="flex items-center gap-1.5 ml-auto">
                      {canEdit && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setEditingOrder(order)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-[#DCE2EC] bg-white text-[#1D2B4E] hover:bg-[#F4F6F9] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" /> Editar
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmAction({ type: 'cancel', order })}
                          aria-label={`Cancelar orden ${getOrderCode(order)}`}
                          className="min-h-[36px] px-2.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy || isLinkedReturn}
                        onClick={() => setConfirmAction({ type: 'delete', order })}
                        title={
                          isLinkedReturn
                            ? 'No se puede eliminar: vinculada a retorno'
                            : 'Eliminar orden'
                        }
                        aria-label={`Eliminar orden ${getOrderCode(order)}`}
                        className="min-h-[36px] px-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-35"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Modal Edición OT */}
      <MaintenanceOrderModal
        isOpen={Boolean(editingOrder)}
        order={editingOrder}
        onClose={() => setEditingOrder(null)}
        onSaved={async (msg) => {
          await onRefresh();
          setFeedback({ type: 'success', message: msg });
        }}
      />

      {/* Modal Completar OT */}
      <CompleteOrderModal
        order={completingOrder}
        onClose={() => setCompletingOrder(null)}
        onCompleted={async (msg) => {
          await onRefresh();
          setFeedback({ type: 'success', message: msg });
        }}
      />

      {/* Modal Bottom-Sheet de Confirmación (Cancelar / Eliminar) */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-ot-action-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busyId) setConfirmAction(null);
          }}
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-xl overflow-hidden">
            <div className="bg-[#F8FAFC] border-b border-[#E5E8EE] px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                    confirmAction.type === 'delete'
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h3 id="confirm-ot-action-title" className="text-sm font-semibold text-[#1D2B4E]">
                  {confirmAction.type === 'delete'
                    ? 'Eliminar Orden de Taller'
                    : 'Cancelar Orden de Taller'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={Boolean(busyId)}
                aria-label="Cerrar confirmación"
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-2 text-xs text-[#686B76]">
              <p className="text-[#1D2B4E] font-medium">
                {confirmAction.type === 'delete'
                  ? `¿Confirma eliminar permanentemente la orden ${getOrderCode(confirmAction.order)}?`
                  : `¿Confirma marcar como cancelada la orden ${getOrderCode(confirmAction.order)}?`}
              </p>
              <p>
                Equipo:{' '}
                <strong className="text-[#1D2B4E]">
                  {formatEquipmentFullName(confirmAction.order.equipo)}
                </strong>
                .{' '}
                {confirmAction.order.estado === 'EN_PROCESO' &&
                  'El equipo volverá automáticamente a su estado operativo disponible.'}
              </p>
            </div>

            <div className="bg-[#F8FAFC] border-t border-[#E5E8EE] px-5 py-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={Boolean(busyId)}
                className="btn-precision-outline text-xs py-2 px-4 cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                disabled={Boolean(busyId)}
                className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50 ${
                  confirmAction.type === 'delete'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {busyId && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {confirmAction.type === 'delete' ? 'Sí, Eliminar OT' : 'Sí, Cancelar OT'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
