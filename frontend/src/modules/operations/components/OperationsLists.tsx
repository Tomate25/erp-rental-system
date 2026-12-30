import { useMemo, useState } from 'react';
import { ArrowLeftRight, Ban, CheckCircle2, Clock, Printer, RotateCcw, Search, Truck } from 'lucide-react';
import { EmptyState } from '../../../shared/components/EmptyState';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';

const dateText = (value?: string) => value ? new Date(value).toLocaleDateString('es-NI', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const dateTimeText = (value?: string) => value ? new Date(value).toLocaleString('es-NI', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }) : '—';
const contractId = (record: any) => record.contratoId || record.contrato?.id || '';
const contractCode = (record: any) => record.contrato?.codigo || 'Sin código';
const money = (value: unknown) => `C$ ${Number(value || 0).toLocaleString('es-NI', { minimumFractionDigits: 2 })}`;

function grouped(records: any[]) {
  const map = new Map<string, any[]>();
  for (const record of records) {
    const key = contractId(record) || record.id;
    map.set(key, [...(map.get(key) || []), record]);
  }
  return [...map.entries()].map(([id, trips]) => ({ id, trips: trips.sort((a, b) => new Date(b.fechaDespacho || b.fechaDevolucion).getTime() - new Date(a.fechaDespacho || a.fechaDevolucion).getTime()) }));
}

function EquipmentSummary({ items, mode }: { items?: any[]; mode: 'dispatch' | 'return' }) {
  if (!items?.length) return <span className="text-xs text-precision-neutral">Sin detalle de equipos</span>;
  return <div className="flex flex-wrap gap-1">
    {items.map((item, index) => <span key={item.id || index} className="rounded-full bg-precision-neutral-light px-2 py-0.5 text-xs text-precision-secondary">
      {formatEquipmentFullName(item.equipo, { includeCode: true })} · {item.numeroSerie || `${mode === 'dispatch' ? item.cantidad : item.cantidadRetornada} u.`}
      {(item.equipo?.tieneHorometro || Number(item.horometroInicial || item.horometroFinal) > 0) && <span className="ml-1 text-precision-neutral">· {mode === 'dispatch' ? item.horometroInicial : item.horometroFinal} h</span>}
    </span>)}
  </div>;
}

export function DispatchHistory({ despachos, pendingUnitsByContract, openingRetornoId, onOpenRetorno, onOpenSwap, onConfirmDelivery, onPrint, onVoid }: {
  despachos: any[]; pendingUnitsByContract: Map<string, number>; openingRetornoId: string | null;
  onOpenRetorno: (id: string) => void; onOpenSwap?: (id: string) => void; onConfirmDelivery?: (despacho: any) => void; onPrint: (despacho: any) => void; onVoid?: (despacho: any) => void;
}) {
  const [query, setQuery] = useState('');
  const groups = useMemo(() => grouped(despachos).filter(({ trips }) => {
    const haystack = trips.map(d => `${d.codigo || d.actaEntregaData?.folio || ''} ${contractCode(d)} ${d.contrato?.cliente?.nombre || ''} ${d.operadorNombre || ''} ${d.vehiculoEnvio || ''}`).join(' ').toLowerCase();
    return haystack.includes(query.toLowerCase());
  }), [despachos, query]);
  return <div className="space-y-3">
    <label className="relative block max-w-sm"><Search aria-hidden="true" className="absolute left-3 top-2.5 h-4 w-4 text-precision-neutral" />
      <input aria-label="Buscar despachos" placeholder="Buscar contrato, cliente u operador" value={query} onChange={e => setQuery(e.target.value)} className="precision-input w-full pl-9 text-sm" />
    </label>
    {!groups.length ? <EmptyState icon={Truck} title={query ? 'Sin despachos para esta búsqueda' : 'No hay despachos registrados'} tone="neutral" /> :
      groups.map(({ id, trips }) => {
        const latest = trips[0];
        const pending = pendingUnitsByContract.get(id) || 0;
        return <details key={id} open className="rounded-2xl border border-precision-neutral-border bg-white">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-4 text-sm font-semibold text-precision-neutral-dark">
            <span>{contractCode(latest)} · {latest.contrato?.cliente?.nombre || 'Cliente'} <span className="ml-2 text-xs text-precision-neutral">({trips.length} viaje(s))</span></span>
            <StatusBadge tone={pending ? 'tertiary' : 'success'}>{pending ? `${pending} u. en obra` : 'Retornado'}</StatusBadge>
          </summary>
          <div className="border-t border-precision-neutral-border px-4 pb-4">
            {pending > 0 && (
              <div className="my-3 flex flex-wrap items-center gap-2">
                <button type="button" disabled={openingRetornoId === id} onClick={() => onOpenRetorno(id)} className="btn-precision-outline inline-flex items-center gap-1 text-xs">
                  <RotateCcw className="h-4 w-4" />{openingRetornoId === id ? 'Cargando…' : 'Registrar retorno'}
                </button>
                {onOpenSwap && (
                  <button type="button" onClick={() => onOpenSwap(id)} className="btn-precision-outline inline-flex items-center gap-1 text-xs border-[#1D2B4E]/30 text-[#1D2B4E] hover:bg-[#EEF2F8]">
                    <ArrowLeftRight className="h-3.5 w-3.5 text-[#D99B00]" />Cambiar equipo
                  </button>
                )}
              </div>
            )}
            <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-xs">
              <thead className="text-precision-neutral"><tr><th className="py-2 font-medium">Folio / Acta</th><th className="py-2 font-medium">Salida / Entrega en obra</th><th className="font-medium">Operador / vehículo</th><th className="font-medium">Equipos</th><th className="text-right font-medium">Acciones</th></tr></thead>
              <tbody className="divide-y divide-precision-neutral-border">{trips.map(d => {
                const isSwap = d.actaEntregaData?.tipoActa === 'SUSTITUCION';
                const inTransit = d.estadoEntrega === 'EN_TRANSITO' && !d.fechaEntregaObra;
                return <tr key={d.id}>
                  <td className="py-2 pr-3 font-mono font-semibold text-slate-700 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span>{d.codigo || d.actaEntregaData?.folio || '—'}</span>
                      {isSwap && <span className="rounded-full bg-[#FFF8E1] border border-[#FDC62B] px-2 py-0.5 text-[10px] font-bold text-[#8A6100]">Sustitución</span>}
                    </div>
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    <div>Salida: {dateTimeText(d.fechaDespacho)}</div>
                    {inTransit ? (
                      <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        <Clock className="w-3 h-3" /> En tránsito · Cobro pausado
                      </span>
                    ) : (
                      <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3 h-3" /> En obra: {dateTimeText(d.fechaEntregaObra || d.fechaDespacho)}
                      </span>
                    )}
                  </td>
                  <td className="pr-3">{d.operadorNombre || '—'}<span className="block text-precision-neutral">{d.vehiculoEnvio || '—'}</span></td>
                  <td className="pr-3"><EquipmentSummary items={d.items} mode="dispatch" /></td>
                  <td className="text-right whitespace-nowrap space-x-1.5">
                    {inTransit && onConfirmDelivery && (
                      <button
                        type="button"
                        onClick={() => onConfirmDelivery(d)}
                        className="btn-precision-primary inline-flex items-center gap-1 text-xs py-1.5 px-2.5"
                        title="Confirmar entrega física en obra para iniciar el cobro"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#FDC62B]" />Confirmar en obra
                      </button>
                    )}
                    <button type="button" onClick={() => onPrint(d)} className="btn-precision-outline inline-flex items-center gap-1 text-xs"><Printer className="h-3.5 w-3.5" />Acta</button>
                    {onVoid && !isSwap && (
                      <button
                        type="button"
                        onClick={() => onVoid(d)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                        title="Anular acta de despacho y revertir salida"
                      >
                        <Ban className="h-3.5 w-3.5" />Anular
                      </button>
                    )}
                  </td>
                </tr>;
              })}</tbody>
            </table></div>
          </div>
        </details>;
      })}
  </div>;
}

export function ReturnHistory({ retornos, onPrint, onVoid }: {
  retornos: any[];
  onPrint: (retorno: any) => void;
  onVoid?: (retorno: any) => void;
}) {
  const [query, setQuery] = useState('');
  const groups = useMemo(() => grouped(retornos).filter(({ trips }) =>
    trips.some(r => `${r.codigo || r.actaRetornoData?.folio || ''} ${contractCode(r)} ${r.contrato?.cliente?.nombre || ''} ${r.recibidoPor || ''}`.toLowerCase().includes(query.toLowerCase()))
  ), [retornos, query]);
  return <div className="space-y-3">
    <label className="relative block max-w-sm"><Search aria-hidden="true" className="absolute left-3 top-2.5 h-4 w-4 text-precision-neutral" />
      <input aria-label="Buscar retornos" placeholder="Buscar contrato, cliente o receptor" value={query} onChange={e => setQuery(e.target.value)} className="precision-input w-full pl-9 text-sm" />
    </label>
    {!groups.length ? <EmptyState icon={RotateCcw} title={query ? 'Sin retornos para esta búsqueda' : 'No hay retornos registrados'} tone="neutral" /> :
      groups.map(({ id, trips }) => <details key={id} open className="rounded-2xl border border-precision-neutral-border bg-white">
        <summary className="cursor-pointer p-4 text-sm font-semibold text-precision-neutral-dark">{contractCode(trips[0])} · {trips[0].contrato?.cliente?.nombre || 'Cliente'} <span className="text-xs text-precision-neutral">({trips.length} retorno(s))</span></summary>
        <div className="overflow-x-auto border-t border-precision-neutral-border px-4 pb-4">
          <table className="w-full min-w-[850px] text-left text-xs">
            <thead className="text-precision-neutral"><tr><th className="py-2 font-medium">Folio / Acta</th><th className="py-2 font-medium">Fecha</th><th className="font-medium">Recibido por</th><th className="font-medium">Equipos</th><th className="font-medium">Estado / Liquidación</th><th className="text-right font-medium">Acciones</th></tr></thead>
            <tbody className="divide-y divide-precision-neutral-border">{trips.map(r => {
              const settlement = r.liquidacionRetorno;
              const isSwapReturn = r.actaRetornoData?.tipoRetorno === 'SUSTITUCION';
              const resolucion = settlement?.detalle?.resolucionCredito;
              return <tr key={r.id}>
                <td className="py-3 pr-3 font-mono font-semibold text-slate-700 whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <span>{r.codigo || r.actaRetornoData?.folio || '—'}</span>
                    {isSwapReturn && <span className="rounded-full bg-[#FFF8E1] border border-[#FDC62B] px-2 py-0.5 text-[10px] font-bold text-[#8A6100]">Retiro por cambio</span>}
                  </div>
                </td>
                <td className="py-3 pr-3 whitespace-nowrap">{dateText(r.fechaDevolucion)}</td>
                <td className="pr-3">{r.recibidoPor || '—'}</td>
                <td className="pr-3"><EquipmentSummary items={r.items} mode="return" /></td>
                <td className="pr-3">
                  {settlement ? (
                    <div className="space-y-1">
                      <StatusBadge tone={settlement.estado === 'APROBADA' ? 'success' : 'warning'}>
                        {settlement.estado === 'PENDIENTE_APROBACION'
                          ? 'Retorno anticipado · Pendiente en Caja'
                          : settlement.destinoCredito === 'SALDO_FAVOR'
                            ? `Saldo a favor${resolucion?.numeroNotaCredito ? ` (${resolucion.numeroNotaCredito})` : ''}`
                            : settlement.destinoCredito === 'REEMBOLSO'
                              ? 'Reembolso registrado en Caja'
                              : Number(settlement.creditoCliente) > 0
                                ? 'Aprobada · Definir crédito en Caja'
                                : 'Liquidación aprobada'}
                      </StatusBadge>
                      <p className="text-[11px] text-precision-neutral">
                        {settlement.diasCobrados} de {settlement.diasPactados} días · {money(settlement.montoDevengado)}
                        {Number(settlement.creditoCliente) > 0 && ` · Excedente: ${money(settlement.creditoCliente)}`}
                      </p>
                    </div>
                  ) : isSwapReturn ? (
                    <span className="text-[11px] text-precision-neutral">Enviado a taller por sustitución</span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="space-x-1 py-2 text-right whitespace-nowrap">
                  <button type="button" onClick={() => onPrint(r)} className="btn-precision-outline text-xs">Acta</button>
                  {onVoid && !isSwapReturn && (
                    <button
                      type="button"
                      onClick={() => onVoid(r)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                      title="Anular acta de retorno y devolver equipos a obra"
                    >
                      <Ban className="h-3.5 w-3.5" />Anular
                    </button>
                  )}
                </td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </details>)}
  </div>;
}
