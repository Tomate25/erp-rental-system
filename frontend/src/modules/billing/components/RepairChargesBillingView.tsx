import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Printer,
  Receipt,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import type { Factura, GastoReparacion, RetornoConDanos } from '../types/billing.types';
import { invoiceDamageReturn } from '../services/billing.api';
import { formatCurrency } from '../../../shared/utils/formatters';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { serverErrorMessage } from '../../../shared/utils/errors';
import { EmptyState } from '../../../shared/components/EmptyState';

interface Props {
  returns: RetornoConDanos[];
  onRefresh: () => Promise<void>;
  onOpenInvoice: (invoice: Factura) => void;
  canInvoice: boolean;
}

const roundMoney = (val: number): number =>
  Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;

const getGastoGrossAmount = (g: GastoReparacion): number => {
  if (g.aplicaIva === 'MAS_IVA') {
    const sub = Number(g.subtotal || 0);
    const iva = Number(g.iva || 0);
    if (sub > 0 && iva > 0) {
      return roundMoney(sub + iva);
    }
    return roundMoney(Number(g.monto || 0) * 1.15);
  }
  return roundMoney(Number(g.monto || 0));
};

export const RepairChargesBillingView: React.FC<Props> = ({
  returns,
  onRefresh,
  onOpenInvoice,
  canInvoice,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [issuingId, setIssuingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [filterState, setFilterState] = useState<'ALL' | 'PENDING' | 'BILLED'>('ALL');
  const [confirmingReturn, setConfirmingReturn] = useState<RetornoConDanos | null>(null);

  // Cálculo de totales y costos por retorno alineado con backend (invoiceDamageReturn)
  const returnRows = useMemo(() => {
    return returns.map((r) => {
      let inWorkshopCount = 0;

      const itemBreakdowns = r.items.map((item) => {
        let itemRepairTotal = 0;
        let itemInWorkshop = 0;

        for (const rep of item.reparaciones || []) {
          if (rep.estado === 'CANCELADO' || rep.cobrableCliente === false) {
            continue;
          }
          if (rep.estado === 'PROGRAMADO' || rep.estado === 'EN_PROCESO') {
            inWorkshopCount++;
            itemInWorkshop++;
          }

          const cobrableGastos = (rep.gastos || []).filter((g) => g.cobrableCliente !== false);
          const gastosSum = roundMoney(
            cobrableGastos.reduce((gSum, g) => gSum + getGastoGrossAmount(g), 0),
          );

          if (gastosSum > 0) {
            itemRepairTotal = roundMoney(itemRepairTotal + gastosSum);
          } else if (Number(rep.costo || 0) > 0) {
            itemRepairTotal = roundMoney(itemRepairTotal + Number(rep.costo || 0));
          }
        }

        return {
          item,
          itemRepairTotal,
          itemInWorkshop,
        };
      });

      const totalReparaciones = roundMoney(
        itemBreakdowns.reduce((sum, entry) => sum + entry.itemRepairTotal, 0),
      );
      const isBilled = Boolean(r.facturaCargo);
      const invoiceTotal = r.facturaCargo ? Number(r.facturaCargo.total || 0) : 0;
      const finalAmount = isBilled ? invoiceTotal : totalReparaciones;

      return {
        retorno: r,
        itemBreakdowns,
        totalAmount: finalAmount,
        isBilled,
        inWorkshopCount,
        hasRepairsReady: totalReparaciones > 0 || isBilled,
      };
    });
  }, [returns]);

  const confirmingRow = useMemo(() => {
    if (!confirmingReturn) return null;
    return returnRows.find((row) => row.retorno.id === confirmingReturn.id) ?? null;
  }, [confirmingReturn, returnRows]);

  // Cierre con tecla Escape en el modal de confirmación
  useEffect(() => {
    if (!confirmingReturn) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !issuingId) {
        setConfirmingReturn(null);
        setModalError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmingReturn, issuingId]);

  // KPIs
  const stats = useMemo(() => {
    let pendingCount = 0;
    let pendingAmount = 0;
    let billedCount = 0;
    let billedAmount = 0;
    let inWorkshopReturns = 0;
    let readyToBillCount = 0;

    for (const row of returnRows) {
      if (row.isBilled) {
        billedCount++;
        billedAmount = roundMoney(billedAmount + row.totalAmount);
      } else {
        pendingCount++;
        pendingAmount = roundMoney(pendingAmount + row.totalAmount);
        if (row.inWorkshopCount > 0) {
          inWorkshopReturns++;
        } else {
          readyToBillCount++;
        }
      }
    }

    return {
      pendingCount,
      pendingAmount,
      billedCount,
      billedAmount,
      inWorkshopReturns,
      readyToBillCount,
      totalCount: returnRows.length,
      totalAmount: roundMoney(pendingAmount + billedAmount),
    };
  }, [returnRows]);

  // Filtrado
  const filteredRows = useMemo(() => {
    return returnRows.filter((row) => {
      if (filterState === 'PENDING' && row.isBilled) return false;
      if (filterState === 'BILLED' && !row.isBilled) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const client = row.retorno.contrato?.cliente?.nombre?.toLowerCase() || '';
        const contract = row.retorno.contrato?.codigo?.toLowerCase() || '';
        const folio = row.retorno.facturaCargo?.folio?.toLowerCase() || '';
        const hasEq = row.retorno.items.some(
          (it) =>
            it.equipo?.modelo?.toLowerCase().includes(q) ||
            it.equipo?.codigo?.toLowerCase().includes(q),
        );
        return client.includes(q) || contract.includes(q) || folio.includes(q) || hasEq;
      }

      return true;
    });
  }, [returnRows, filterState, searchTerm]);

  const openConfirmModal = (retorno: RetornoConDanos) => {
    setModalError(null);
    setConfirmingReturn(retorno);
  };

  const handleConfirmInvoice = async () => {
    if (!confirmingReturn) return;
    const returnId = confirmingReturn.id;
    setIssuingId(returnId);
    setError(null);
    setModalError(null);
    try {
      const invoice = await invoiceDamageReturn(returnId);
      setConfirmingReturn(null);
      await onRefresh();
      onOpenInvoice(invoice);
    } catch (err: unknown) {
      const msg = serverErrorMessage(err, 'No se pudo generar la factura por daños.');
      setModalError(msg);
      setError(msg);
    } finally {
      setIssuingId(null);
    }
  };

  const formatDate = (val?: string) => {
    if (!val) return '—';
    try {
      return new Intl.DateTimeFormat('es-NI', {
        timeZone: 'America/Managua',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(new Date(val));
    } catch {
      return val;
    }
  };

  return (
    <div className="w-full space-y-4">
      {/* 1. KPIs Compactos BM (4 columnas) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            Por Facturar
          </span>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5">
            {formatCurrency(stats.pendingAmount)}
          </div>
          <p className="text-[11px] text-[#686B76] tabular-nums">
            {stats.pendingCount} retorno(s) pendiente(s) de cobro
          </p>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Cargos Facturados
          </span>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-emerald-700 tabular-nums mt-0.5">
            {formatCurrency(stats.billedAmount)}
          </div>
          <p className="text-[11px] text-[#686B76] tabular-nums">
            {stats.billedCount} factura(s) por daños emitida(s)
          </p>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#1D2B4E]" />
            Total Cargos Daños
          </span>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5">
            {formatCurrency(stats.totalAmount)}
          </div>
          <p className="text-[11px] text-[#686B76] tabular-nums">
            {stats.totalCount} evento(s) de retorno con daños
          </p>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#FDC62B]" />
            En Taller
          </span>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5">
            {stats.inWorkshopReturns}
          </div>
          <p className="text-[11px] text-[#686B76] tabular-nums">
            {stats.readyToBillCount} retorno(s) listo(s) para facturar
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-red-700 text-xs font-medium"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-1 rounded-lg hover:bg-red-100 cursor-pointer shrink-0"
            aria-label="Cerrar error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. Barra de Filtros y Búsqueda */}
      <div className="bg-white p-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap bg-[#F4F6F9] p-1 rounded-xl border border-[#E5E8EE] gap-1">
          {[
            { id: 'ALL' as const, label: `Todos (${stats.totalCount})` },
            { id: 'PENDING' as const, label: `Pendientes (${stats.pendingCount})` },
            { id: 'BILLED' as const, label: `Facturados (${stats.billedCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterState(tab.id)}
              className={`flex-1 sm:flex-initial px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer tabular-nums ${
                filterState === tab.id
                  ? 'bg-white text-[#1D2B4E] shadow-2xs border border-[#DCE2EC]'
                  : 'text-[#686B76] hover:text-[#1D2B4E]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76] pointer-events-none" />
          <input
            type="text"
            placeholder="Buscar por cliente, contrato, folio o equipo..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="precision-input pl-9 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* 3. Listado de Cargos por Reparaciones */}
      {filteredRows.length === 0 ? (
        <EmptyState
          icon={Wrench}
          tone="neutral"
          title="No hay reparaciones por cobrar registradas"
          description="Los retornos con equipos dañados y reparaciones evaluadas se listarán aquí para emitir factura."
        />
      ) : (
        <div className="space-y-3">
          {filteredRows.map(({ retorno, itemBreakdowns, totalAmount, isBilled, inWorkshopCount }) => {
            const clientName = retorno.contrato?.cliente?.nombre || 'Cliente General';
            const contractCode = retorno.contrato?.codigo || 'CONTRATO';
            const returnDate = formatDate(retorno.fechaDevolucion);

            return (
              <article
                key={retorno.id}
                className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs hover:border-[#1D2B4E]/30 transition-colors overflow-hidden"
              >
                {/* Encabezado de tarjeta */}
                <div className="px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] px-2 py-0.5 rounded-md border border-[#DCE2EC]">
                        {contractCode}
                      </span>
                      <h4 className="font-semibold text-[#1D2B4E] text-sm truncate">{clientName}</h4>

                      {isBilled ? (
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Facturado · {retorno.facturaCargo?.folio}
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Pendiente de Facturar
                        </span>
                      )}

                      {!isBilled && inWorkshopCount > 0 && (
                        <span
                          title="Existen reparaciones aún en estado Programado o En Proceso en taller"
                          className="text-[11px] font-semibold text-[#4A5568] bg-[#F4F6F9] px-2 py-0.5 rounded-full border border-[#DCE2EC] inline-flex items-center gap-1 tabular-nums"
                        >
                          <Wrench className="w-3 h-3 text-amber-600" />
                          En taller ({inWorkshopCount})
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#686B76] mt-1">
                      Fecha Retorno: <strong className="font-semibold text-[#1D2B4E]">{returnDate}</strong> ·{' '}
                      <span className="tabular-nums">{retorno.items.length} equipo(s) afectado(s)</span>
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between md:justify-end gap-3 pt-2.5 md:pt-0 border-t md:border-t-0 border-[#E5E8EE] shrink-0">
                    <div className="sm:text-right">
                      <div className="text-[11px] text-[#686B76] uppercase font-semibold tracking-wider">
                        Monto por Daños
                      </div>
                      <div className="font-mono font-bold text-[#1D2B4E] text-base tabular-nums">
                        {formatCurrency(totalAmount)}
                      </div>
                    </div>

                    {isBilled && retorno.facturaCargo ? (
                      <button
                        type="button"
                        onClick={() => onOpenInvoice(retorno.facturaCargo as Factura)}
                        className="btn-precision-outline text-xs py-2 px-3.5 cursor-pointer w-full sm:w-auto"
                      >
                        <Printer className="w-3.5 h-3.5" /> Ver Factura
                      </button>
                    ) : (
                      canInvoice && (
                        <button
                          type="button"
                          disabled={issuingId === retorno.id}
                          onClick={() => openConfirmModal(retorno)}
                          className="btn-precision-primary text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
                        >
                          <Receipt className="w-3.5 h-3.5 text-[#FDC62B]" />
                          {issuingId === retorno.id ? 'Facturando...' : 'Emitir Factura por Daños'}
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Detalle de Equipos Afectados y Daños */}
                <div className="bg-[#F8FAFC] border-t border-[#E5E8EE] px-4 py-3 space-y-2 text-xs">
                  <span className="text-[11px] font-semibold uppercase text-[#686B76] tracking-wider block">
                    Equipos con Daños Reportados
                  </span>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {itemBreakdowns.map(({ item: it, itemRepairTotal, itemInWorkshop }, idx) => (
                      <div
                        key={it.id || idx}
                        className="bg-white px-3 py-2.5 rounded-lg border border-[#E5E8EE] flex items-start gap-2.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-[#1D2B4E] flex items-center justify-between gap-2">
                            <span className="truncate">{formatEquipmentFullName(it.equipo)}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {it.equipo?.codigo && (
                                <span className="font-mono text-[11px] font-semibold text-[#686B76]">
                                  {it.equipo.codigo}
                                </span>
                              )}
                              {!isBilled && itemRepairTotal > 0 && (
                                <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] px-1.5 py-0.5 rounded tabular-nums">
                                  {formatCurrency(itemRepairTotal)}
                                </span>
                              )}
                            </div>
                          </div>
                          <p className="text-[11px] text-[#686B76] mt-0.5 leading-relaxed">
                            {it.descripcionDanios ||
                              it.inspeccionesDanio?.map((d) => `${d.componente}: ${d.tipoDano}`).join(', ') ||
                              'Daños evaluados en inspección física'}
                          </p>
                          {!isBilled && itemInWorkshop > 0 && (
                            <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-semibold text-amber-700">
                              <Wrench className="w-2.5 h-2.5" />
                              Reparación aún en taller
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Interno BM de Confirmación para Emitir Factura por Daños */}
      {confirmingReturn && confirmingRow && (
        <div
          className="fixed inset-0 z-50 bg-[#0F182E]/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => {
            if (!issuingId) {
              setConfirmingReturn(null);
              setModalError(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-confirm-damage-invoice-title"
            className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 id="modal-confirm-damage-invoice-title" className="text-sm font-semibold text-[#1D2B4E]">
                  Confirmar Factura por Daños y Reparaciones
                </h3>
                <p className="text-[11px] text-[#686B76] truncate">
                  <span className="font-mono font-semibold text-[#1D2B4E]">
                    {confirmingReturn.contrato?.codigo || 'CONTRATO'}
                  </span>{' '}
                  · {confirmingReturn.contrato?.cliente?.nombre || 'Cliente General'}
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(issuingId)}
                onClick={() => {
                  setConfirmingReturn(null);
                  setModalError(null);
                }}
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer shrink-0"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs overflow-y-auto">
              {modalError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-red-700 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Resumen del cliente, contrato y monto */}
              <div className="border border-[#DCE2EC] rounded-xl overflow-hidden divide-y divide-[#E5E8EE]">
                <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#F8FAFC]">
                  <span className="text-[#686B76]">Cliente</span>
                  <strong className="font-semibold text-[#1D2B4E] text-right">
                    {confirmingReturn.contrato?.cliente?.nombre || 'Cliente General'}
                  </strong>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="text-[#686B76]">Contrato / Retorno</span>
                  <strong className="font-mono font-semibold text-[#1D2B4E]">
                    {confirmingReturn.contrato?.codigo || '—'} · {formatDate(confirmingReturn.fechaDevolucion)}
                  </strong>
                </div>
                <div className="flex items-center justify-between px-3.5 py-3 bg-[#FFFDF5]">
                  <span className="font-semibold text-[#1D2B4E]">Monto total a facturar</span>
                  <strong className="font-mono font-bold text-base text-[#1D2B4E] tabular-nums">
                    {formatCurrency(confirmingRow.totalAmount)}
                  </strong>
                </div>
              </div>

              {/* Equipos afectados */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                  Equipos afectados ({confirmingRow.itemBreakdowns.length})
                </span>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {confirmingRow.itemBreakdowns.map(({ item: it, itemRepairTotal }, idx) => (
                    <div
                      key={it.id || idx}
                      className="px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE] flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#1D2B4E] truncate">
                          {formatEquipmentFullName(it.equipo)}
                          {it.equipo?.codigo && (
                            <span className="font-mono text-[11px] font-normal text-[#686B76] ml-1.5">
                              ({it.equipo.codigo})
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#686B76] truncate">
                          {it.descripcionDanios ||
                            it.inspeccionesDanio?.map((d) => `${d.componente}: ${d.tipoDano}`).join(', ') ||
                            'Daños evaluados en inspección física'}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums shrink-0">
                        {formatCurrency(itemRepairTotal)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {confirmingRow.inWorkshopCount > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-start gap-2 leading-relaxed">
                  <Wrench className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <p>
                    Este retorno tiene{' '}
                    <strong className="font-semibold tabular-nums">
                      {confirmingRow.inWorkshopCount} reparación(es) aún en taller
                    </strong>
                    . Todas las reparaciones cobrables deben estar concluidas para que el sistema autorice la emisión.
                  </p>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={Boolean(issuingId)}
                onClick={() => {
                  setConfirmingReturn(null);
                  setModalError(null);
                }}
                className="btn-precision-outline text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={issuingId === confirmingReturn.id}
                onClick={handleConfirmInvoice}
                className="btn-precision-primary text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
              >
                <Receipt className="w-3.5 h-3.5 text-[#FDC62B]" />
                {issuingId === confirmingReturn.id ? 'Facturando...' : 'Confirmar y Emitir Factura'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
