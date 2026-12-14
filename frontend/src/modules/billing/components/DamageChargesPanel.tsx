import { useState, useMemo, useEffect } from 'react';
import {
  AlertTriangle,
  Plus,
  Trash2,
  Receipt,
  CheckCircle2,
  Search,
  ArrowLeft,
  X,
  Package,
  ArrowRight,
  Loader2,
  Wrench,
} from 'lucide-react';
import type {
  Factura,
  GastoReparacion,
  ReparacionRetorno,
  RetornoConDanos,
} from '../types/billing.types';
import { invoiceDamageReturn, saveRepair } from '../services/billing.api';
import { getInsumos } from '../../insumos/services/insumo.api';
import type { Insumo } from '../../insumos/types/insumo.types';
import { formatCurrency } from '../../../shared/utils/formatters';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { serverErrorMessage } from '../../../shared/utils/errors';

type Props = {
  returns: RetornoConDanos[];
  invoices: Factura[];
  onRefresh: () => Promise<void>;
  onOpenInvoice: (invoice: Factura) => void;
  canEditRepair: boolean;
  canInvoice: boolean;
};

interface EditableRepairExpense extends GastoReparacion {
  unitPrice?: number;
  stockMax?: number;
  unidadMedida?: string;
}

const emptyExpense = (
  chargeable = true,
  tipo: 'REPUESTO' | 'MANO_OBRA' | 'TERCERO' = 'REPUESTO',
): EditableRepairExpense => ({
  tipo,
  descripcion: '',
  monto: 0,
  aplicaIva: tipo === 'MANO_OBRA' ? 'EXENTO' : 'INCLUIDO',
  comprobanteUrl: '',
  cobrableCliente: chargeable,
});

function computeExpenseTotalWithIva(expense: GastoReparacion): number {
  const m = Number(expense.monto || 0);
  if (expense.aplicaIva === 'MAS_IVA') {
    const sub = Math.round(m * 100) / 100;
    const iv = Math.round(sub * 0.15 * 100) / 100;
    return Math.round((sub + iv) * 100) / 100;
  }
  return Math.round(m * 100) / 100;
}

function isReturnFinalizado(retorno: RetornoConDanos): boolean {
  if (retorno.facturaCargo) return true;
  const repairs = retorno.items.flatMap((item) => item.reparaciones);
  return repairs.length > 0 && repairs.every((r) => r.estado === 'COMPLETADO');
}

function RepairEditor({
  repair,
  onRefresh,
  editable,
}: {
  repair: ReparacionRetorno;
  onRefresh: () => Promise<void>;
  editable: boolean;
}) {
  const [expenses, setExpenses] = useState<EditableRepairExpense[]>(
    repair.gastos?.length
      ? repair.gastos.map((g) => ({
          ...g,
          aplicaIva: g.aplicaIva || (g.tipo === 'MANO_OBRA' ? 'EXENTO' : 'INCLUIDO'),
          unitPrice:
            g.insumoId && g.cantidad && Number(g.cantidad) > 0
              ? Math.round((Number(g.monto) / Number(g.cantidad)) * 100) / 100
              : undefined,
        }))
      : [emptyExpense(repair.cobrableCliente)],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [catalogoInsumos, setCatalogoInsumos] = useState<Insumo[]>([]);
  const [selectedInsumoId, setSelectedInsumoId] = useState('');

  useEffect(() => {
    if (editable) {
      getInsumos({ activo: true })
        .then(setCatalogoInsumos)
        .catch(() => setCatalogoInsumos([]));
    }
  }, [editable]);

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

    setExpenses((current) => [
      ...current,
      {
        tipo: 'REPUESTO',
        descripcion: `[INSUMO] ${insumo.nombre}`,
        monto: Math.round(unitPrice * 100) / 100,
        aplicaIva: tratamientoIva,
        insumoId: insumo.id,
        cantidad: 1,
        comprobanteUrl: '',
        cobrableCliente: repair.cobrableCliente,
        unitPrice,
        stockMax,
        unidadMedida: insumo.unidadMedida,
      },
    ]);
    setSelectedInsumoId('');
  };

  const { subtotalTotal, ivaTotal, totalFacturable } = useMemo(() => {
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
        // 'INCLUIDO'
        const lineTot = Math.round(m * 100) / 100;
        const lineSub = Math.round((lineTot / 1.15) * 100) / 100;
        const lineIv = Math.round((lineTot - lineSub) * 100) / 100;
        sub += lineSub;
        iv += lineIv;
        tot += lineTot;
      }
    }
    return {
      subtotalTotal: Math.round(sub * 100) / 100,
      ivaTotal: Math.round(iv * 100) / 100,
      totalFacturable: Math.round(tot * 100) / 100,
    };
  }, [expenses]);

  const update = (
    index: number,
    field: keyof EditableRepairExpense,
    value: string | number | boolean,
  ) => {
    setExpenses((current) =>
      current.map((expense, position) => {
        if (position !== index) return expense;
        const updated: EditableRepairExpense = { ...expense, [field]: value };

        if (field === 'tipo') {
          if (value === 'MANO_OBRA' && expense.aplicaIva === 'INCLUIDO') {
            updated.aplicaIva = 'EXENTO';
          } else if (value !== 'MANO_OBRA' && expense.aplicaIva === 'EXENTO') {
            updated.aplicaIva = 'INCLUIDO';
          }
        }

        if (field === 'cantidad' && expense.insumoId) {
          const catalogItem = catalogoInsumos.find((i) => i.id === expense.insumoId);
          const availableStock =
            catalogItem !== undefined
              ? Number(catalogItem.stockActual || 0)
              : expense.stockMax;
          const unitPrice =
            expense.unitPrice ??
            (catalogItem
              ? Number(catalogItem.precioVenta || catalogItem.costoUnitario || 0)
              : expense.cantidad && Number(expense.cantidad) > 0
                ? Number(expense.monto) / Number(expense.cantidad)
                : Number(expense.monto || 0));

          const parsedQty = Number(value);
          const clampedQty =
            Number.isFinite(parsedQty) && parsedQty > 0
              ? availableStock !== undefined && availableStock > 0
                ? Math.min(parsedQty, availableStock)
                : parsedQty
              : 0;

          updated.cantidad = clampedQty;
          updated.unitPrice = unitPrice;
          updated.monto = Math.round(unitPrice * clampedQty * 100) / 100;
        }

        return updated;
      }),
    );
  };

  const submit = async () => {
    for (const expense of expenses) {
      if (
        !expense.descripcion.trim() ||
        !Number.isFinite(Number(expense.monto)) ||
        Number(expense.monto) <= 0
      ) {
        setError('Cada gasto necesita descripción y monto mayor que cero.');
        return;
      }

      if (expense.insumoId) {
        const qty = Number(expense.cantidad || 0);
        if (!Number.isFinite(qty) || qty <= 0) {
          setError(`Indique una cantidad válida para "${expense.descripcion}".`);
          return;
        }
        const catalogItem = catalogoInsumos.find((i) => i.id === expense.insumoId);
        const availableStock =
          catalogItem !== undefined ? Number(catalogItem.stockActual || 0) : expense.stockMax;
        if (availableStock !== undefined && qty > availableStock) {
          setError(
            `La cantidad de "${expense.descripcion}" (${qty}) excede el stock disponible (${availableStock}).`,
          );
          return;
        }
      }
    }

    setSaving(true);
    setError('');
    try {
      const sanitizedPayload: GastoReparacion[] = expenses.map((expense) => {
        const clean: GastoReparacion = {
          tipo: expense.tipo,
          descripcion: expense.descripcion.trim(),
          monto: Math.round(Number(expense.monto) * 100) / 100,
          aplicaIva: expense.aplicaIva || (expense.tipo === 'MANO_OBRA' ? 'EXENTO' : 'INCLUIDO'),
          cobrableCliente: expense.cobrableCliente !== false,
        };
        if (expense.comprobanteUrl?.trim()) {
          clean.comprobanteUrl = expense.comprobanteUrl.trim();
        }
        if (expense.insumoId) {
          clean.insumoId = expense.insumoId;
          clean.cantidad = Number(expense.cantidad || 1);
        }
        return clean;
      });

      await saveRepair(repair.id, sanitizedPayload);
      await onRefresh();
    } catch (reason: any) {
      setError(serverErrorMessage(reason, 'No se pudo guardar la reparación.'));
    } finally {
      setSaving(false);
    }
  };

  if (repair.estado === 'COMPLETADO') {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-emerald-900 font-semibold flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            Reparación terminada
          </span>
          <span className="text-xs font-bold text-emerald-900 tabular-nums">
            Costo real: {formatCurrency(repair.costo)}
          </span>
        </div>

        {repair.gastos && repair.gastos.length > 0 && (
          <div className="space-y-1.5 pt-2.5 border-t border-emerald-200/70">
            <span className="text-[11px] font-semibold uppercase text-emerald-800 tracking-wider block">
              Desglose de gastos registrados
            </span>
            <div className="divide-y divide-emerald-200/50 text-xs">
              {repair.gastos.map((g, idx) => {
                const ivaLabel =
                  g.aplicaIva === 'EXENTO'
                    ? 'Exento (0%)'
                    : g.aplicaIva === 'MAS_IVA'
                      ? '+15% IVA'
                      : 'IVA Incluido';
                const lineTotal = computeExpenseTotalWithIva(g);

                return (
                  <div
                    key={idx}
                    className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800">
                        {g.tipo}
                      </span>
                      <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-emerald-100/80 border border-emerald-300 text-emerald-900">
                        {ivaLabel}
                      </span>
                      {g.cantidad && Number(g.cantidad) > 0 && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-[#DCE2EC] text-[#1D2B4E] tabular-nums">
                          Cant: {Number(g.cantidad)}
                        </span>
                      )}
                      <span className="text-[#1D2B4E] font-medium">{g.descripcion}</span>
                    </div>
                    <div className="text-right whitespace-nowrap tabular-nums">
                      <span className="font-semibold text-[#1D2B4E]">
                        {formatCurrency(lineTotal)}
                      </span>
                      {g.aplicaIva === 'MAS_IVA' && (
                        <span className="text-[10px] text-[#686B76] block">
                          Base: {formatCurrency(g.monto)} + 15%
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!editable) {
    return (
      <p className="text-xs text-[#686B76] bg-[#F8FAFC] border border-[#E5E8EE] rounded-xl px-3.5 py-2.5">
        Reparación en proceso. Taller registrará los gastos reales antes de facturar.
      </p>
    );
  }

  return (
    <div className="rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] p-3.5 sm:p-4 space-y-3">
      {/* Header resumen montos */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E8EE] pb-2.5">
        <span className="text-xs font-semibold text-[#1D2B4E] uppercase tracking-wider">
          Gastos reales de reparación
        </span>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
          <span className="text-[#686B76]">
            Subtotal: <strong className="text-[#1D2B4E]">{formatCurrency(subtotalTotal)}</strong>
          </span>
          <span className="text-[#686B76]">
            IVA (15%): <strong className="text-[#1D2B4E]">{formatCurrency(ivaTotal)}</strong>
          </span>
          <span className="font-semibold text-[#1D2B4E] bg-[#FEF0C7] border border-[#FDC62B]/60 px-2.5 py-0.5 rounded-lg">
            Total Facturable: {formatCurrency(totalFacturable)}
          </span>
        </div>
      </div>

      {/* Lista de gastos: tarjetas responsivas limpias */}
      <div className="space-y-2.5">
        {expenses.map((expense, index) => {
          const catalogItem = expense.insumoId
            ? catalogoInsumos.find((i) => i.id === expense.insumoId)
            : undefined;
          const availableStock =
            catalogItem !== undefined ? Number(catalogItem.stockActual || 0) : expense.stockMax;
          const unitLabel = catalogItem?.unidadMedida || expense.unidadMedida || 'UND';
          const unitPrice =
            expense.unitPrice ??
            (catalogItem
              ? Number(catalogItem.precioVenta || catalogItem.costoUnitario || 0)
              : expense.cantidad && Number(expense.cantidad) > 0
                ? Math.round((Number(expense.monto) / Number(expense.cantidad)) * 100) / 100
                : undefined);

          return (
            <div
              key={index}
              className="rounded-xl border border-[#DCE2EC] bg-white p-3 space-y-2.5 shadow-2xs"
            >
              {/* Fila 1: Tipo + Descripción + Quitar */}
              <div className="flex items-start gap-2">
                <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-2 flex-1 min-w-0">
                  <div>
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block mb-1">
                      Tipo
                    </label>
                    <select
                      value={expense.tipo}
                      onChange={(event) => update(index, 'tipo', event.target.value)}
                      className="precision-input text-xs py-2"
                      aria-label="Tipo de gasto"
                    >
                      <option value="REPUESTO">Repuesto</option>
                      <option value="MANO_OBRA">Mano de obra</option>
                      <option value="TERCERO">Servicio externo</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block mb-1">
                      Descripción
                    </label>
                    <input
                      value={expense.descripcion}
                      onChange={(event) => update(index, 'descripcion', event.target.value)}
                      className="precision-input text-xs py-2"
                      placeholder="Descripción del repuesto o servicio"
                      aria-label="Descripción del gasto"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExpenses((current) => current.filter((_, position) => position !== index))
                  }
                  className="mt-5 p-2 rounded-lg text-red-600 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                  aria-label="Quitar gasto"
                  title="Quitar gasto"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Fila 2: Cantidad (si insumo) + Monto + IVA + Comprobante + Cobrar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
                {expense.insumoId && (
                  <div className="lg:col-span-2">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block mb-1">
                      Cantidad ({unitLabel})
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      max={availableStock && availableStock > 0 ? availableStock : undefined}
                      step="1"
                      value={expense.cantidad ?? 1}
                      onChange={(event) => update(index, 'cantidad', event.target.value)}
                      className="precision-input text-xs py-2 tabular-nums"
                      aria-label="Cantidad de insumo"
                    />
                    <div className="flex items-center justify-between gap-1 mt-1 text-[10px] text-[#686B76] tabular-nums">
                      {availableStock !== undefined && (
                        <span>
                          Disp: {availableStock} {unitLabel}
                        </span>
                      )}
                      {unitPrice !== undefined && <span>{formatCurrency(unitPrice)} c/u</span>}
                    </div>
                  </div>
                )}

                <div className={expense.insumoId ? 'lg:col-span-2' : 'lg:col-span-3'}>
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block mb-1">
                    Monto (C$)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={expense.monto || ''}
                    onChange={(event) => update(index, 'monto', event.target.value)}
                    className="precision-input text-xs py-2 tabular-nums"
                    placeholder="0.00"
                    aria-label="Monto del gasto"
                  />
                </div>

                <div className="lg:col-span-3">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block mb-1">
                    Tratamiento IVA
                  </label>
                  <select
                    value={expense.aplicaIva || (expense.tipo === 'MANO_OBRA' ? 'EXENTO' : 'INCLUIDO')}
                    onChange={(event) => update(index, 'aplicaIva', event.target.value)}
                    className="precision-input text-xs py-2"
                    aria-label="Tratamiento de IVA"
                    title="Tratamiento de IVA"
                  >
                    <option value="INCLUIDO">Ya incluye IVA (15%)</option>
                    <option value="EXENTO">Exento / Sin IVA (0%)</option>
                    <option value="MAS_IVA">+ 15% IVA adicional</option>
                  </select>
                </div>

                <div className={expense.insumoId ? 'lg:col-span-3' : 'lg:col-span-4'}>
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block mb-1">
                    Comprobante (opcional)
                  </label>
                  <input
                    value={expense.comprobanteUrl || ''}
                    onChange={(event) => update(index, 'comprobanteUrl', event.target.value)}
                    className="precision-input text-xs py-2"
                    placeholder="URL o referencia"
                    aria-label="Comprobante del gasto"
                  />
                </div>

                <div className="lg:col-span-2 flex items-center lg:justify-end pb-1.5">
                  <label className="text-xs font-medium text-[#1D2B4E] flex items-center gap-1.5 cursor-pointer whitespace-nowrap select-none">
                    <input
                      type="checkbox"
                      checked={expense.cobrableCliente !== false}
                      onChange={(event) => update(index, 'cobrableCliente', event.target.checked)}
                      className="rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B]"
                    />
                    Cobrar cliente
                  </label>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-medium text-red-700 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Barra de acciones */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2 border-t border-[#E5E8EE]">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setExpenses((current) => [...current, emptyExpense(repair.cobrableCliente)])
            }
            className="btn-precision-outline text-xs py-2 px-3 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Agregar gasto libre
          </button>

          {catalogoInsumos.length > 0 && (
            <div className="flex items-center gap-1.5 bg-white border border-[#DCE2EC] rounded-xl px-3 py-1.5 shadow-2xs">
              <Package className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0" />
              <select
                value={selectedInsumoId}
                onChange={(e) => handleAddInsumo(e.target.value)}
                aria-label="Seleccionar insumo de bodega"
                className="bg-transparent border-none focus:outline-none text-[#1D2B4E] font-medium cursor-pointer text-xs w-full sm:w-auto"
              >
                <option value="">+ Seleccionar de bodega de insumos...</option>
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

        <button
          type="button"
          onClick={submit}
          disabled={saving || !expenses.length}
          className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
        >
          {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {saving ? 'Guardando...' : 'Terminar reparación y guardar costo'}
        </button>
      </div>
    </div>
  );
}

export function DamageChargesPanel({
  returns,
  invoices,
  onRefresh,
  onOpenInvoice,
  canEditRepair,
  canInvoice,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'EN_MANTENIMIENTO' | 'FINALIZADOS' | 'TODOS'>(
    'EN_MANTENIMIENTO',
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [issuing, setIssuing] = useState(false);
  const [confirmIssueOpen, setConfirmIssueOpen] = useState(false);
  const [error, setError] = useState('');

  const selected = returns.find((retorno) => retorno.id === selectedId);

  useEffect(() => {
    if (!confirmIssueOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !issuing) {
        setConfirmIssueOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmIssueOpen, issuing]);

  const { enMantenimientoList, finalizadosList } = useMemo(() => {
    const enMantenimiento: RetornoConDanos[] = [];
    const finalizados: RetornoConDanos[] = [];

    for (const r of returns) {
      if (isReturnFinalizado(r)) {
        finalizados.push(r);
      } else {
        enMantenimiento.push(r);
      }
    }

    return { enMantenimientoList: enMantenimiento, finalizadosList: finalizados };
  }, [returns]);

  // Contadores para KPIs
  const totalEquiposEnTaller = useMemo(
    () => enMantenimientoList.reduce((acc, r) => acc + (r.items?.length || 1), 0),
    [enMantenimientoList],
  );

  const totalEquiposFinalizados = useMemo(
    () => finalizadosList.reduce((acc, r) => acc + (r.items?.length || 1), 0),
    [finalizadosList],
  );

  const totalFacturadoOrCosto = useMemo(() => {
    return finalizadosList.reduce((sum, r) => {
      if (r.facturaCargo?.total) return sum + Number(r.facturaCargo.total);
      const repairsCost = r.items
        .flatMap((i) => i.reparaciones)
        .reduce((s, rep) => s + Number(rep.costo || 0), 0);
      return sum + repairsCost;
    }, 0);
  }, [finalizadosList]);

  // Filtrado según tab y búsqueda
  const displayedReturns = useMemo(() => {
    let list =
      activeTab === 'EN_MANTENIMIENTO'
        ? enMantenimientoList
        : activeTab === 'FINALIZADOS'
          ? finalizadosList
          : returns;

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      list = list.filter((r) => {
        const matchClient = r.contrato?.cliente?.nombre?.toLowerCase().includes(q);
        const matchContract = r.contrato?.codigo?.toLowerCase().includes(q);
        const matchFolio = r.facturaCargo?.folio?.toLowerCase().includes(q);
        const matchEquipment = r.items?.some(
          (it) =>
            it.equipo?.modelo?.toLowerCase().includes(q) ||
            it.equipo?.codigo?.toLowerCase().includes(q) ||
            it.inspeccionesDanio?.some(
              (d) =>
                d.componente?.toLowerCase().includes(q) ||
                d.tipoDano?.toLowerCase().includes(q),
            ),
        );
        return matchClient || matchContract || matchFolio || matchEquipment;
      });
    }
    return list;
  }, [activeTab, enMantenimientoList, finalizadosList, returns, searchTerm]);

  const confirmAndIssueInvoice = async (id: string) => {
    setIssuing(true);
    setError('');
    try {
      const invoice = await invoiceDamageReturn(id);
      setConfirmIssueOpen(false);
      await onRefresh();
      onOpenInvoice(invoice);
    } catch (reason: any) {
      setConfirmIssueOpen(false);
      setError(serverErrorMessage(reason, 'No se pudo emitir la factura por daños.'));
    } finally {
      setIssuing(false);
    }
  };

  if (!selected) {
    return (
      <div className="space-y-4">
        {/* KPI Summary Cards (BM Compact) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
            <span className="text-[11px] font-semibold uppercase text-[#686B76] tracking-wider block">
              En mantenimiento
            </span>
            <span className="text-lg sm:text-xl font-bold tracking-tight text-amber-700 tabular-nums mt-0.5 block">
              {totalEquiposEnTaller}
            </span>
            <p className="text-[11px] text-[#686B76]">Equipos en taller activo</p>
          </div>

          <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
            <span className="text-[11px] font-semibold uppercase text-[#686B76] tracking-wider block">
              Listos para facturar
            </span>
            <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5 block">
              {finalizadosList.length}
            </span>
            <p className="text-[11px] text-[#686B76] tabular-nums">
              {totalEquiposFinalizados} equipos en retornos concluidos
            </p>
          </div>

          <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
            <span className="text-[11px] font-semibold uppercase text-[#686B76] tracking-wider block">
              Monto en reparaciones
            </span>
            <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5 block">
              {formatCurrency(totalFacturadoOrCosto)}
            </span>
            <p className="text-[11px] text-[#686B76]">Facturado o concluido</p>
          </div>
        </div>

        {/* Tab Navigation & Search Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:pb-0">
            <button
              type="button"
              onClick={() => setActiveTab('EN_MANTENIMIENTO')}
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'EN_MANTENIMIENTO'
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'bg-transparent text-[#686B76] hover:bg-[#F4F6F9] hover:text-[#1D2B4E]'
              }`}
            >
              <span>En Mantenimiento</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                  activeTab === 'EN_MANTENIMIENTO'
                    ? 'bg-white/20 text-white'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {enMantenimientoList.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('FINALIZADOS')}
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'FINALIZADOS'
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'bg-transparent text-[#686B76] hover:bg-[#F4F6F9] hover:text-[#1D2B4E]'
              }`}
            >
              <span>Finalizados y facturación</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                  activeTab === 'FINALIZADOS'
                    ? 'bg-white/20 text-white'
                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                }`}
              >
                {finalizadosList.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('TODOS')}
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'TODOS'
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'bg-transparent text-[#686B76] hover:bg-[#F4F6F9] hover:text-[#1D2B4E]'
              }`}
            >
              <span>Todos los equipos</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                  activeTab === 'TODOS'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#F4F6F9] text-[#1D2B4E] border border-[#E5E8EE]'
                }`}
              >
                {returns.length}
              </span>
            </button>
          </div>

          {/* Search box */}
          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por equipo, cliente, contrato..."
              className="precision-input text-xs pl-9 pr-8 py-2 w-full"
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
        </div>

        {/* List / Cards of Returns */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {displayedReturns.map((retorno) => {
            const repairs = retorno.items.flatMap((item) => item.reparaciones);
            const isFinalizado = isReturnFinalizado(retorno);
            const isFacturado = Boolean(retorno.facturaCargo);
            const completedRepairs = repairs.filter((r) => r.estado === 'COMPLETADO').length;
            const totalRepairsCost = repairs.reduce((sum, r) => sum + Number(r.costo || 0), 0);

            return (
              <button
                type="button"
                key={retorno.id}
                onClick={() => setSelectedId(retorno.id)}
                className={`group bg-white border rounded-xl p-4 text-left transition-all hover:shadow-sm cursor-pointer ${
                  isFacturado
                    ? 'border-emerald-200 hover:border-emerald-400'
                    : isFinalizado
                      ? 'border-[#DCE2EC] hover:border-[#1D2B4E]'
                      : 'border-[#DCE2EC] hover:border-amber-400'
                }`}
              >
                {/* Header de la tarjeta */}
                <div className="flex items-start justify-between gap-3 border-b border-[#E5E8EE] pb-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] px-2 py-0.5 rounded border border-[#DCE2EC]">
                        {retorno.contrato.codigo}
                      </span>
                      <span className="text-[11px] text-[#686B76] tabular-nums">
                        Retorno: {new Date(retorno.fechaDevolucion).toLocaleDateString('es-NI')}
                      </span>
                    </div>
                    <h3 className="font-semibold text-[#1D2B4E] text-sm line-clamp-1">
                      {retorno.contrato.cliente.nombre}
                    </h3>
                  </div>

                  <div className="shrink-0">
                    {isFacturado ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                        Facturado
                      </span>
                    ) : isFinalizado ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#1D2B4E]" />
                        Listo para facturar
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                        En taller {repairs.length > 0 ? `(${completedRepairs}/${repairs.length})` : ''}
                      </span>
                    )}
                  </div>
                </div>

                {/* Lista de Equipos y Daños */}
                <div className="space-y-2 py-3">
                  {retorno.items.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 bg-[#F8FAFC] rounded-xl border border-[#E5E8EE] space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 font-semibold text-xs text-[#1D2B4E]">
                          <span>{formatEquipmentFullName(item.equipo)}</span>
                          {item.equipo.codigo && (
                            <span className="font-mono text-[10px] font-semibold text-[#686B76] bg-white px-1.5 py-0.5 rounded border border-[#DCE2EC]">
                              {item.equipo.codigo}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-medium text-[#686B76]">
                          {item.reparaciones?.some((r) => r.estado === 'COMPLETADO')
                            ? 'Reparación concluida'
                            : 'En taller'}
                        </span>
                      </div>

                      {item.inspeccionesDanio && item.inspeccionesDanio.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {item.inspeccionesDanio.map((d) => (
                            <span
                              key={d.id}
                              className="text-[10px] font-medium text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md inline-flex items-center gap-1"
                            >
                              <AlertTriangle className="w-3 h-3 text-amber-700 shrink-0" />
                              {d.componente}: {d.tipoDano}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Footer de la tarjeta */}
                <div className="flex items-center justify-between border-t border-[#E5E8EE] pt-3 text-xs">
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                      {isFacturado ? 'Monto Facturado' : 'Costo de Reparación'}
                    </span>
                    <span className="font-bold text-sm text-[#1D2B4E] tabular-nums">
                      {formatCurrency(
                        isFacturado && retorno.facturaCargo?.total
                          ? retorno.facturaCargo.total
                          : totalRepairsCost,
                      )}
                    </span>
                    {isFacturado && retorno.facturaCargo?.folio && (
                      <span className="text-[11px] font-medium text-emerald-700 font-mono block">
                        Folio: {retorno.facturaCargo.folio}
                      </span>
                    )}
                  </div>

                  <span className="font-semibold text-[#1D2B4E] inline-flex items-center gap-1 text-xs group-hover:translate-x-0.5 transition-transform">
                    {isFinalizado ? 'Ver detalle y factura' : 'Gestionar reparación'}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            );
          })}

          {!displayedReturns.length && (
            <div className="col-span-full bg-white border border-[#DCE2EC] p-10 rounded-xl text-center space-y-2 shadow-2xs">
              <div className="w-10 h-10 rounded-xl bg-[#EEF2F8] text-[#1D2B4E] flex items-center justify-center mx-auto">
                <Wrench className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-semibold text-[#1D2B4E]">
                {searchTerm
                  ? `No se encontraron resultados para "${searchTerm}"`
                  : activeTab === 'EN_MANTENIMIENTO'
                    ? 'No hay equipos actualmente en mantenimiento en el taller'
                    : activeTab === 'FINALIZADOS'
                      ? 'No hay reparaciones finalizadas o enviadas a facturación'
                      : 'No hay retornos con daños registrados'}
              </h4>
              <p className="text-xs text-[#686B76] max-w-md mx-auto">
                {activeTab === 'EN_MANTENIMIENTO'
                  ? 'Cuando un cliente retorne un equipo con daños detectados, aparecerá en esta sección para registro de gastos.'
                  : 'Las reparaciones concluidas y transferidas a facturación se archivarán aquí.'}
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Vista de Detalle de un Retorno Seleccionado
  const chargeable = selected.items
    .flatMap((item) => item.reparaciones)
    .filter((repair) => repair.cobrableCliente);

  // Calcula total respetando aplicaIva === 'MAS_IVA' (sub + sub * 0.15) igual que el backend
  const total =
    Math.round(
      chargeable
        .flatMap((repair) => repair.gastos || [])
        .filter((expense) => expense.cobrableCliente !== false)
        .reduce((sum, expense) => sum + computeExpenseTotalWithIva(expense), 0) * 100,
    ) / 100;

  const ready =
    chargeable.length > 0 &&
    total > 0 &&
    chargeable.every((repair) => repair.estado === 'COMPLETADO' && Number(repair.costo) > 0);
  const existing = invoices.find((invoice) => invoice.id === selected.facturaCargo?.id);
  const isSelectedFinalizado = isReturnFinalizado(selected);

  return (
    <div className="space-y-4">
      {/* Navegación volver + badge estado */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setSelectedId(null);
            setError('');
            setConfirmIssueOpen(false);
          }}
          className="btn-precision-outline text-xs py-2 px-3.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Volver a equipos
        </button>

        <div>
          {selected.facturaCargo ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
              Facturado ({selected.facturaCargo.folio})
            </span>
          ) : isSelectedFinalizado ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1D2B4E]" />
              Listo para facturar
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
              En mantenimiento
            </span>
          )}
        </div>
      </div>

      {/* Cabecera Cliente / Contrato */}
      <div className="bg-white border border-[#DCE2EC] p-4 sm:p-5 rounded-xl shadow-2xs">
        <h2 className="font-semibold text-base text-[#1D2B4E]">
          {selected.contrato.cliente.nombre}
        </h2>
        <p className="text-xs text-[#686B76] mt-1">
          Contrato{' '}
          <strong className="font-mono text-[#1D2B4E] bg-[#EEF2F8] px-1.5 py-0.5 rounded border border-[#DCE2EC]">
            {selected.contrato.codigo}
          </strong>{' '}
          · Recepción de Retorno:{' '}
          <span className="tabular-nums font-medium text-[#1D2B4E]">
            {new Date(selected.fechaDevolucion).toLocaleDateString('es-NI')}
          </span>
        </p>
      </div>

      {/* Equipos y reparaciones */}
      {selected.items.map((item) => (
        <div
          key={item.id}
          className="bg-white border border-[#DCE2EC] p-4 sm:p-5 rounded-xl space-y-3 shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E8EE] pb-2.5">
            <h3 className="font-semibold text-sm text-[#1D2B4E] flex flex-wrap items-center gap-2">
              <span>{formatEquipmentFullName(item.equipo)}</span>
              <span className="font-mono text-[11px] font-semibold text-[#686B76] bg-[#F4F6F9] border border-[#DCE2EC] px-2 py-0.5 rounded">
                {item.equipo.codigo || 'Sin código'}
              </span>
            </h3>
          </div>

          {item.inspeccionesDanio.length > 0 && (
            <div className="space-y-1.5">
              {item.inspeccionesDanio.map((damage) => (
                <p
                  key={damage.id}
                  className="text-xs text-[#1D2B4E] flex items-start sm:items-center gap-2"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
                  <span>
                    <strong className="font-semibold">{damage.componente}:</strong>{' '}
                    {damage.tipoDano} ·{' '}
                    <span
                      className={
                        damage.cobrable
                          ? 'text-amber-800 font-semibold'
                          : 'text-[#686B76] font-medium'
                      }
                    >
                      {damage.cobrable ? 'Cobrable al cliente' : 'Costo interno de taller'}
                    </span>
                  </span>
                </p>
              ))}
            </div>
          )}

          {item.reparaciones.map((repair) => (
            <div key={repair.id} className="space-y-2 pt-2 border-t border-[#E5E8EE]">
              <p className="text-xs font-semibold text-[#1D2B4E]">
                {repair.descripcion} ·{' '}
                <span
                  className={
                    repair.cobrableCliente ? 'text-[#1D2B4E] underline decoration-[#FDC62B] decoration-2' : 'text-[#686B76] font-medium'
                  }
                >
                  {repair.cobrableCliente ? 'Cargo al cliente' : 'No cobrable'}
                </span>
              </p>
              <RepairEditor repair={repair} onRefresh={onRefresh} editable={canEditRepair} />
            </div>
          ))}

          {!item.reparaciones.length && (
            <p className="text-xs text-red-700 font-medium bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              Este equipo aún no tiene una orden de reparación registrada en taller.
            </p>
          )}
        </div>
      ))}

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-800 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Footer de resumen y facturación */}
      <div className="bg-white border border-[#DCE2EC] p-4 sm:p-5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Gastos cobrables terminados
          </p>
          <p className="text-lg sm:text-xl font-bold text-[#1D2B4E] tabular-nums">
            {formatCurrency(total)}
          </p>
        </div>

        {selected.facturaCargo ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold font-mono text-emerald-800 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
              Factura: {selected.facturaCargo.folio}
            </span>
            {existing && (
              <span
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                  existing.estado === 'PAGADA' ||
                  (existing.saldoPendiente !== undefined && existing.saldoPendiente <= 0)
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {existing.estado === 'PAGADA' ||
                (existing.saldoPendiente !== undefined && existing.saldoPendiente <= 0)
                  ? 'COBRADO'
                  : 'PENDIENTE DE COBRO'}
              </span>
            )}
            {existing && (
              <button
                type="button"
                onClick={() => onOpenInvoice(existing)}
                className="btn-precision-outline text-xs py-2 px-3.5 cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5" /> Ver Factura
              </button>
            )}
          </div>
        ) : canInvoice ? (
          <button
            type="button"
            disabled={!ready || issuing}
            onClick={() => setConfirmIssueOpen(true)}
            className="btn-precision-primary text-xs py-2.5 px-4 cursor-pointer"
          >
            <Receipt className="w-4 h-4 text-[#FDC62B]" />
            {issuing ? 'Emitiendo Factura...' : 'Emitir factura por daños'}
          </button>
        ) : (
          <div className="sm:text-right">
            {ready ? (
              <span className="text-xs font-semibold text-[#1D2B4E] bg-[#EEF2F8] px-3 py-1.5 rounded-xl border border-[#DCE2EC] inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                Reparación terminada · Enviada a Facturación
              </span>
            ) : (
              <span className="text-xs text-[#686B76]">
                Facturación emitirá el cargo cuando taller concluya la reparación.
              </span>
            )}
          </div>
        )}
      </div>

      {/* Modal Bottom-Sheet BM para confirmar emisión de factura por daños (sin confirm() nativo) */}
      {confirmIssueOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-damage-invoice-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !issuing) setConfirmIssueOpen(false);
          }}
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-xl overflow-hidden">
            <div className="bg-[#F8FAFC] border-b border-[#E5E8EE] px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center">
                  <Receipt className="w-4 h-4" />
                </div>
                <h3
                  id="confirm-damage-invoice-title"
                  className="text-sm font-semibold text-[#1D2B4E]"
                >
                  Confirmar Factura por Daños
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmIssueOpen(false)}
                disabled={issuing}
                aria-label="Cerrar confirmación"
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-3 text-xs text-[#686B76]">
              <p className="text-[#1D2B4E] font-medium">
                ¿Desea emitir la factura por los gastos reales cobrables de esta reparación?
              </p>

              <div className="rounded-xl bg-[#F8FAFC] border border-[#E5E8EE] p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span>Cliente</span>
                  <strong className="text-[#1D2B4E] truncate">
                    {selected.contrato.cliente.nombre}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Contrato</span>
                  <strong className="font-mono text-[#1D2B4E]">{selected.contrato.codigo}</strong>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E5E8EE]">
                  <span className="font-semibold text-[#1D2B4E]">Total a facturar</span>
                  <strong className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                    {formatCurrency(total)}
                  </strong>
                </div>
              </div>

              <p className="text-[11px] text-[#686B76]">
                Una vez emitida la factura, los costos de la reparación quedarán bloqueados para auditoría.
              </p>
            </div>

            <div className="bg-[#F8FAFC] border-t border-[#E5E8EE] px-5 py-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmIssueOpen(false)}
                disabled={issuing}
                className="btn-precision-outline text-xs py-2 px-4 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmAndIssueInvoice(selected.id)}
                disabled={issuing}
                className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
              >
                {issuing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {issuing ? 'Emitiendo...' : 'Sí, Emitir Factura'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
