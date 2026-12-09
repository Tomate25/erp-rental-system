import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Printer,
  RotateCcw,
  Search,
  Wallet,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  aprobarLiquidacionRetorno,
  actualizarDestinoCreditoRetorno,
  facturarSobretiempoRetorno,
  exonerarSobretiempoRetorno,
  type LiquidacionRetorno,
  type OvertimeReturnRecord,
} from '../../operations/services/operations.api';
import { BANCOS_BM_OPTIONS } from '../../../shared/constants/bank-accounts';
import { formatCurrency } from '../../../shared/utils/formatters';
import { serverErrorMessage } from '../../../shared/utils/errors';
import { useCompanyProfile } from '../../../shared/hooks/useCompanyProfile';
import { EmptyState } from '../../../shared/components/EmptyState';

interface EarlyReturnSettlementsPanelProps {
  settlements: LiquidacionRetorno[];
  overtimeReturns?: OvertimeReturnRecord[];
  canManage: boolean;
  onRefresh: () => Promise<void> | void;
}

const formatDate = (value?: string | null) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-NI', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const EarlyReturnSettlementsPanel: React.FC<EarlyReturnSettlementsPanelProps> = ({
  settlements,
  overtimeReturns = [],
  canManage,
  onRefresh,
}) => {
  const company = useCompanyProfile();
  const [section, setSection] = useState<'EARLY' | 'OVERTIME'>('EARLY');
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'DONE'>('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal de facturación de Horas Extra / Sobretiempo
  const [invoicingOvertime, setInvoicingOvertime] = useState<OvertimeReturnRecord | null>(null);
  const [overtimeSubtotal, setOvertimeSubtotal] = useState('');
  const [overtimeCondicion, setOvertimeCondicion] = useState<'CONTADO' | 'CREDITO'>('CONTADO');
  const [overtimeMetodo, setOvertimeMetodo] = useState<'EFECTIVO' | 'TRANSFERENCIA' | 'CHEQUE'>('EFECTIVO');
  const [overtimeBanco, setOvertimeBanco] = useState('110101');
  const [overtimeReferencia, setOvertimeReferencia] = useState('');
  const [overtimeObs, setOvertimeObs] = useState('');

  const openInvoiceOvertimeModal = (rec: OvertimeReturnRecord) => {
    setInvoicingOvertime(rec);
    setOvertimeSubtotal(String(rec.controlHoras.subtotalExtra.toFixed(2)));
    setOvertimeCondicion('CONTADO');
    setOvertimeMetodo('EFECTIVO');
    setOvertimeBanco('110101');
    setOvertimeReferencia('');
    setOvertimeObs('');
  };

  const handleInvoiceOvertimeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoicingOvertime) return;
    setBusyId(invoicingOvertime.id);
    setNotice(null);
    try {
      const parsedSubtotal = Number(overtimeSubtotal);
      const res = await facturarSobretiempoRetorno(invoicingOvertime.id, {
        subtotalAjustado: Number.isFinite(parsedSubtotal) && parsedSubtotal > 0 ? parsedSubtotal : undefined,
        condicionPago: overtimeCondicion,
        ...(overtimeCondicion === 'CONTADO'
          ? {
              metodoPago: overtimeMetodo,
              bancoCuentaCodigo: overtimeMetodo === 'EFECTIVO' ? '110101' : overtimeBanco,
              referenciaPago: overtimeReferencia.trim() || undefined,
            }
          : {}),
        observaciones: overtimeObs.trim() || undefined,
      });
      setNotice({
        type: 'success',
        text: `Horas extra facturadas correctamente · Factura ${res.numeroFactura || ''}${res.numeroRecibo ? ` · Recibo ${res.numeroRecibo}` : ''}.`,
      });
      setInvoicingOvertime(null);
      await onRefresh();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: serverErrorMessage(err, 'No se pudo facturar el sobretiempo.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleWaiveOvertime = async (rec: OvertimeReturnRecord) => {
    const motivo = window.prompt(
      `Motivo para exonerar el sobretiempo de ${rec.contrato?.codigo || 'este contrato'} (${formatCurrency(rec.controlHoras.totalExtra)}):`,
    );
    if (!motivo || !motivo.trim()) return;
    setBusyId(rec.id);
    setNotice(null);
    try {
      await exonerarSobretiempoRetorno(rec.id, motivo.trim());
      setNotice({
        type: 'success',
        text: `Sobretiempo de ${rec.contrato?.codigo || 'el contrato'} exonerado y registrado en auditoría.`,
      });
      await onRefresh();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: serverErrorMessage(err, 'No se pudo exonerar el sobretiempo.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const overtimePendingCount = useMemo(
    () => overtimeReturns.filter((o) => o.controlHoras?.estadoSobretiempo === 'PENDIENTE').length,
    [overtimeReturns],
  );

  const filteredOvertime = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overtimeReturns.filter((o) => {
      const isPending = o.controlHoras?.estadoSobretiempo === 'PENDIENTE';
      if (filter === 'PENDING' && !isPending) return false;
      if (filter === 'DONE' && isPending) return false;
      if (!q) return true;
      return [
        o.contrato?.codigo,
        o.contrato?.cliente?.nombre,
        o.codigo,
        o.controlHoras?.numeroFactura,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [overtimeReturns, filter, search]);

  // Modal de resolución de excedente (Saldo a Favor vs Reembolso)
  const [resolving, setResolving] = useState<{
    item: LiquidacionRetorno;
    mode: 'SALDO_FAVOR' | 'REEMBOLSO';
  } | null>(null);
  const [metodoReembolso, setMetodoReembolso] = useState<'EFECTIVO' | 'TRANSFERENCIA' | 'CHEQUE'>('EFECTIVO');
  const [bancoCuentaCodigo, setBancoCuentaCodigo] = useState<string>('110101');
  const [referenciaReembolso, setReferenciaReembolso] = useState('');
  const [observaciones, setObservaciones] = useState('');

  // Vista imprimible de comprobante de liquidación / reembolso / saldo a favor
  const [printingItem, setPrintingItem] = useState<LiquidacionRetorno | null>(null);

  const isPendingAction = (s: LiquidacionRetorno) =>
    s.estado === 'PENDIENTE_APROBACION' ||
    (s.estado === 'APROBADA' && Number(s.creditoCliente || 0) > 0 && !s.destinoCredito);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return settlements.filter((s) => {
      if (filter === 'PENDING' && !isPendingAction(s)) return false;
      if (filter === 'DONE' && isPendingAction(s)) return false;
      if (!q) return true;
      const hay = [
        s.contrato?.codigo,
        s.contrato?.cliente?.nombre,
        s.devolucionCierre?.codigo,
        s.detalle?.resolucionCredito?.numeroNotaCredito,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [settlements, filter, search]);

  const pendingCount = useMemo(
    () => settlements.filter(isPendingAction).length,
    [settlements],
  );

  const handleApprove = async (item: LiquidacionRetorno) => {
    const returnId = item.devolucionCierreId || item.devolucionCierre?.id;
    if (!returnId) return;
    if (
      !window.confirm(
        `¿Aprobar la liquidación anticipada del contrato ${item.contrato?.codigo || ''}? Se ajustarán o anularán los cortes futuros pendientes.`,
      )
    ) {
      return;
    }
    setBusyId(item.id);
    setNotice(null);
    try {
      await aprobarLiquidacionRetorno(returnId);
      setNotice({
        type: 'success',
        text: `Liquidación anticipada aprobada para ${item.contrato?.codigo || 'el contrato'}. ${
          Number(item.creditoCliente || 0) > 0
            ? 'Ahora elige si el excedente se deja como Saldo a Favor o se devuelve en Reembolso.'
            : 'Ya puedes cerrar el contrato manualmente desde Contratos.'
        }`,
      });
      await onRefresh();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: serverErrorMessage(err, 'No se pudo aprobar la liquidación anticipada.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const openResolveModal = (item: LiquidacionRetorno, mode: 'SALDO_FAVOR' | 'REEMBOLSO') => {
    setResolving({ item, mode });
    setMetodoReembolso('EFECTIVO');
    setBancoCuentaCodigo('110101');
    setReferenciaReembolso('');
    setObservaciones('');
  };

  const handleConfirmResolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolving) return;
    const returnId = resolving.item.devolucionCierreId || resolving.item.devolucionCierre?.id;
    if (!returnId) return;

    setBusyId(resolving.item.id);
    setNotice(null);
    try {
      const updated = await actualizarDestinoCreditoRetorno(returnId, {
        destinoCredito: resolving.mode,
        ...(resolving.mode === 'REEMBOLSO'
          ? {
              metodoReembolso,
              bancoCuentaCodigo: metodoReembolso === 'EFECTIVO' ? '110101' : bancoCuentaCodigo,
              referenciaReembolso: referenciaReembolso.trim() || undefined,
            }
          : {}),
        observaciones: observaciones.trim() || undefined,
      });

      const resCredito = updated.detalle?.resolucionCredito;
      setNotice({
        type: 'success',
        text:
          resolving.mode === 'SALDO_FAVOR'
            ? `Saldo a favor registrado correctamente${resCredito?.numeroNotaCredito ? ` mediante Nota de Crédito ${resCredito.numeroNotaCredito}` : ''} en CxC.`
            : `Reembolso registrado correctamente en Caja/Banco${resCredito?.numeroAsiento ? ` (Asiento ${resCredito.numeroAsiento})` : ''}.`,
      });
      setResolving(null);
      await onRefresh();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: serverErrorMessage(err, 'No se pudo procesar el destino del excedente.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  if (printingItem) {
    const res = printingItem.detalle?.resolucionCredito;
    return (
      <div className="bg-white rounded-2xl border border-[#DCE2EC] p-6 max-w-2xl mx-auto space-y-5 shadow-sm">
        <div className="flex items-center justify-between border-b border-[#DCE2EC] pb-4 print:hidden">
          <button
            type="button"
            onClick={() => setPrintingItem(null)}
            className="btn-precision-outline text-xs"
          >
            Volver a Retornos Anticipados
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-precision-primary text-xs inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> Imprimir Comprobante
          </button>
        </div>

        <div className="flex items-start justify-between gap-4 border-b-2 border-[#1D2B4E] pb-4">
          <div className="flex items-center gap-3">
            <img src="/bm-logo.png" alt={company?.nombre || 'BM Construcciones'} className="h-11 w-auto object-contain" />
            <div>
              <h2 className="text-sm font-black text-[#1D2B4E] uppercase">{company?.nombre || 'BM CONSTRUCCIONES S.A.'}</h2>
              {company?.rfc && <p className="text-[11px] text-[#6E6E6E]">RUC: {company.rfc}</p>}
              {company?.direccion && <p className="text-[11px] text-[#6E6E6E]">{company.direccion}</p>}
            </div>
          </div>
          <div className="text-right">
            <span className="inline-block px-2.5 py-0.5 rounded bg-[#1D2B4E] text-[#FDC62B] text-[10px] font-black uppercase tracking-wider">
              {printingItem.destinoCredito === 'SALDO_FAVOR'
                ? 'Constancia de Saldo a Favor'
                : 'Comprobante de Reembolso'}
            </span>
            <p className="text-xs font-mono font-bold text-[#1D2B4E] mt-1">
              {res?.numeroNotaCredito || res?.numeroAsiento || printingItem.contrato?.codigo}
            </p>
            <p className="text-[11px] text-[#6E6E6E]">
              Fecha: {formatDate(res?.fechaProcesamiento || printingItem.aprobadoAt)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs bg-[#F8FAFC] p-4 rounded-xl border border-[#DCE2EC]">
          <div>
            <span className="text-[10px] font-bold uppercase text-[#6E6E6E] block">Cliente</span>
            <strong className="text-[#1D2B4E]">{printingItem.contrato?.cliente?.nombre || '—'}</strong>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-[#6E6E6E] block">Contrato / Acta Retorno</span>
            <strong className="font-mono text-[#1D2B4E]">
              {printingItem.contrato?.codigo || '—'} · {printingItem.devolucionCierre?.codigo || '—'}
            </strong>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-[#6E6E6E] block">Período usado / pactado</span>
            <strong className="text-[#1D2B4E]">
              {printingItem.diasCobrados} de {printingItem.diasPactados} días ({printingItem.diasAnticipados} días anticipados)
            </strong>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-[#6E6E6E] block">Recepción Física</span>
            <strong className="text-[#1D2B4E]">{formatDate(printingItem.fechaRecepcion)}</strong>
          </div>
        </div>

        <div className="border border-[#DCE2EC] rounded-xl overflow-hidden text-xs">
          <div className="flex justify-between px-4 py-2.5 border-b border-[#DCE2EC]">
            <span className="text-[#6E6E6E]">Total Facturado al Cliente</span>
            <span className="font-mono font-bold text-[#1D2B4E]">{formatCurrency(printingItem.montoFacturado)}</span>
          </div>
          <div className="flex justify-between px-4 py-2.5 border-b border-[#DCE2EC]">
            <span className="text-[#6E6E6E]">Renta Efectiva Devengada ({printingItem.diasCobrados} días)</span>
            <span className="font-mono font-bold text-[#1D2B4E]">{formatCurrency(printingItem.montoDevengado)}</span>
          </div>
          <div className="flex justify-between px-4 py-3 bg-[#FFFDF5]">
            <span className="font-extrabold text-[#1D2B4E]">
              {printingItem.destinoCredito === 'SALDO_FAVOR'
                ? 'Saldo a Favor Acreditado en CxC'
                : 'Monto Reembolsado al Cliente'}
            </span>
            <span className="font-mono font-black text-base text-[#1D2B4E]">
              {formatCurrency(printingItem.creditoCliente)}
            </span>
          </div>
        </div>

        {res && (
          <div className="text-xs space-y-1 bg-slate-50 p-3.5 rounded-xl border border-[#DCE2EC]">
            {res.numeroNotaCredito && (
              <p><strong>Nota de Crédito CxC:</strong> <span className="font-mono">{res.numeroNotaCredito}</span></p>
            )}
            {res.metodoReembolso && (
              <p>
                <strong>Método de Reembolso:</strong> {res.metodoReembolso}
                {res.bancoCuentaNombre ? ` · ${res.bancoCuentaNombre}` : ''}
                {res.referenciaReembolso ? ` · Ref: ${res.referenciaReembolso}` : ''}
              </p>
            )}
            {res.numeroAsiento && (
              <p><strong>Asiento Contable:</strong> <span className="font-mono">{res.numeroAsiento}</span></p>
            )}
            {res.observaciones && (
              <p><strong>Observaciones:</strong> {res.observaciones}</p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-8 pt-10 text-center text-[11px] text-[#6E6E6E]">
          <div className="border-t border-slate-400 pt-2">Autorizado por (Facturación / Caja)</div>
          <div className="border-t border-slate-400 pt-2">Recibido Conforme (Cliente)</div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {notice && (
        <div
          role="alert"
          className={`rounded-2xl border p-3.5 text-xs font-semibold flex items-center justify-between gap-3 ${
            notice.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="p-1 rounded-lg hover:bg-black/5 cursor-pointer" aria-label="Cerrar aviso">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Selector de sección: Retornos Anticipados vs Horas Extra / Sobretiempo */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white p-1 rounded-xl border border-[#DCE2EC] gap-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setSection('EARLY')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
              section === 'EARLY'
                ? 'bg-[#1D2B4E] text-white'
                : 'text-[#6E6E6E] hover:text-[#1D2B4E]'
            }`}
          >
            Retornos Anticipados ({pendingCount} pendientes)
          </button>
          <button
            type="button"
            onClick={() => setSection('OVERTIME')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
              section === 'OVERTIME'
                ? 'bg-[#1D2B4E] text-white'
                : 'text-[#6E6E6E] hover:text-[#1D2B4E]'
            }`}
          >
            Horas Extra / Sobretiempo ({overtimePendingCount} pendientes)
          </button>
        </div>
      </div>

      {/* Barra de filtros */}
      <div className="bg-white p-3.5 rounded-2xl border border-[#DCE2EC] flex flex-wrap items-center justify-between gap-3">
        <div className="flex bg-[#F4F6F9] p-1 rounded-xl border border-[#DCE2EC] gap-1">
          {[
            { id: 'ALL', label: `Todos (${section === 'EARLY' ? settlements.length : overtimeReturns.length})` },
            { id: 'PENDING', label: `Pendientes (${section === 'EARLY' ? pendingCount : overtimePendingCount})` },
            { id: 'DONE', label: `Resueltos (${section === 'EARLY' ? settlements.length - pendingCount : overtimeReturns.length - overtimePendingCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as any)}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-[#1D2B4E] shadow-xs border border-[#DCE2EC]'
                  : 'text-[#6E6E6E] hover:text-[#1D2B4E]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#6E6E6E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar contrato, cliente o folio..."
            className="precision-input pl-9 py-1.5 text-xs"
          />
        </div>
      </div>

      {section === 'OVERTIME' ? (
        filteredOvertime.length === 0 ? (
          <EmptyState
            icon={Clock}
            tone="neutral"
            title="No hay cargos por horas extra o sobretiempo"
            description="Cuando un equipo rentado por hora exceda sus horas pactadas (horómetro o reloj desde entrega en obra) o un equipo por día regrese en fecha posterior, aparecerá aquí para facturar o exonerar."
          />
        ) : (
          <div className="space-y-3.5">
            {filteredOvertime.map((rec) => {
              const ch = rec.controlHoras;
              const isBusy = busyId === rec.id;
              return (
                <article
                  key={rec.id}
                  className="bg-white rounded-2xl border border-[#DCE2EC] p-5 shadow-xs space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E9F0] pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black text-[#1D2B4E] bg-[#F4F6F9] px-2.5 py-0.5 rounded-lg border border-[#DCE2EC]">
                          {rec.contrato?.codigo || 'Contrato'}
                        </span>
                        <span className="text-xs font-bold text-[#1D2B4E]">
                          {rec.contrato?.cliente?.nombre || 'Cliente'}
                        </span>
                        {rec.codigo && (
                          <span className="text-[11px] font-mono text-[#6E6E6E]">Retorno: {rec.codigo}</span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#6E6E6E] mt-1">
                        Inicio cobro (obra): <strong>{formatDate(ch.fechaInicioCobro)}</strong> · Recepción:{' '}
                        <strong>{formatDate(ch.fechaRecepcion)}</strong> · Promedio uso:{' '}
                        <strong>{ch.promedioHorasDiaGlobal} hrs/día</strong> (jornada ref.: {ch.politica.horasPromedioJornada} hrs/día · tolerancia {ch.politica.toleranciaAtrasoMinutos} min)
                      </p>
                    </div>
                    <div>
                      {ch.estadoSobretiempo === 'PENDIENTE' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-amber-50 text-amber-800 border border-amber-300">
                          <Clock className="w-3 h-3" /> Pendiente de facturar
                        </span>
                      ) : ch.estadoSobretiempo === 'FACTURADO' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-300">
                          <CheckCircle2 className="w-3 h-3" /> Facturado ({ch.numeroFactura || 'OK'})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-slate-100 text-slate-700 border border-slate-300">
                          Exonerado
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Detalle por equipo */}
                  <div className="space-y-2">
                    {ch.items
                      .filter((it) => it.totalExtra > 0)
                      .map((it) => (
                        <div
                          key={it.equipoId}
                          className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E9F0] flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="space-y-0.5">
                            <p className="font-bold text-[#1D2B4E]">
                              {it.equipoNombre}{' '}
                              <span className="text-[10px] font-semibold text-[#6E6E6E]">
                                ({it.tipoTarifa === 'HORA' ? 'Tarifa por Hora' : 'Tarifa por Día'})
                              </span>
                            </p>
                            <p className="text-[11px] text-[#6E6E6E]">
                              Horómetro: <strong>{it.horometroSalida} → {it.horometroRetorno}</strong> ({it.horasHorometro} h) · Reloj en obra: <strong>{it.horasRelojEnObra} h</strong> · Promedio: <strong>{it.horasPromedioPorDia} h/día</strong>
                            </p>
                            <p className="text-[11px] text-[#8A6100] font-medium">{it.nota}</p>
                          </div>
                          <div className="text-right">
                            <span className="block text-[11px] font-bold text-[#1D2B4E]">
                              {it.tipoTarifa === 'HORA' ? `+${it.horasExtra} hr(s)` : `+${it.diasExtra} día(s)`} × {formatCurrency(it.tarifaAplicada)}
                            </span>
                            <span className="font-mono font-black text-sm text-[#1D2B4E]">
                              {formatCurrency(it.totalExtra)}
                            </span>
                            <span className="block text-[10px] text-[#6E6E6E]">(IVA incluido)</span>
                          </div>
                        </div>
                      ))}
                  </div>

                  {ch.motivoExoneracion && (
                    <p className="text-xs text-[#6E6E6E] bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                      <strong>Motivo de exoneración:</strong> {ch.motivoExoneracion}
                    </p>
                  )}

                  {canManage && ch.estadoSobretiempo === 'PENDIENTE' && (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E5E9F0]">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleWaiveOvertime(rec)}
                        className="btn-precision-outline text-xs py-2 px-4 cursor-pointer"
                      >
                        Exonerar
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openInvoiceOvertimeModal(rec)}
                        className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
                      >
                        <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" />
                        Facturar Horas Extra ({formatCurrency(ch.totalExtra)})
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={RotateCcw}
          tone="neutral"
          title="No hay liquidaciones por retorno anticipado"
          description="Cuando Operaciones reciba maquinaria antes de la fecha pactada del contrato, la liquidación aparecerá aquí para aprobación y decisión de Saldo a Favor o Reembolso."
        />
      ) : (
        <div className="space-y-3.5">
          {filtered.map((item) => {
            const credito = Number(item.creditoCliente || 0);
            const res = item.detalle?.resolucionCredito;
            const isBusy = busyId === item.id;

            return (
              <article
                key={item.id}
                className="bg-white rounded-2xl border border-[#DCE2EC] p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E9F0] pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-black text-[#1D2B4E] bg-[#F4F6F9] px-2.5 py-0.5 rounded-lg border border-[#DCE2EC]">
                        {item.contrato?.codigo || 'Contrato'}
                      </span>
                      <span className="text-xs font-bold text-[#1D2B4E]">
                        {item.contrato?.cliente?.nombre || 'Cliente'}
                      </span>
                      {item.devolucionCierre?.codigo && (
                        <span className="text-[11px] font-mono text-[#6E6E6E]">
                          Acta Retorno: {item.devolucionCierre.codigo}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#6E6E6E] mt-1">
                      Inicio cobro: <strong>{formatDate(item.fechaInicioCobro)}</strong> · Recepción física:{' '}
                      <strong>{formatDate(item.fechaRecepcion)}</strong> · Fin pactado:{' '}
                      <strong>{formatDate(item.fechaFinPactada)}</strong>
                    </p>
                  </div>

                  <div>
                    {item.estado === 'PENDIENTE_APROBACION' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-amber-50 text-amber-800 border border-amber-300">
                        <Clock className="w-3 h-3" /> Pendiente de aprobación
                      </span>
                    ) : credito > 0 && !item.destinoCredito ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-[#FFF8E1] text-[#8A6100] border border-[#FDC62B]">
                        <Wallet className="w-3 h-3" /> Aprobada · Definir destino del excedente
                      </span>
                    ) : item.destinoCredito === 'SALDO_FAVOR' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-300">
                        <CheckCircle2 className="w-3 h-3" /> Saldo a Favor ({res?.numeroNotaCredito || 'CxC'})
                      </span>
                    ) : item.destinoCredito === 'REEMBOLSO' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-300">
                        <CheckCircle2 className="w-3 h-3" /> Reembolso ({res?.metodoReembolso || 'Caja'})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-slate-100 text-slate-700 border border-slate-300">
                        <CheckCircle2 className="w-3 h-3" /> Aprobada (sin excedente)
                      </span>
                    )}
                  </div>
                </div>

                {/* Resumen numérico */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E9F0]">
                    <span className="text-[10px] font-bold uppercase text-[#6E6E6E] block">Días cobrados / pactados</span>
                    <strong className="text-sm font-black text-[#1D2B4E]">
                      {item.diasCobrados} de {item.diasPactados} días
                    </strong>
                    <span className="block text-[10px] text-[#9A6F00] font-semibold">
                      {item.diasAnticipados} día(s) anticipados
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E9F0]">
                    <span className="text-[10px] font-bold uppercase text-[#6E6E6E] block">Renta devengada real</span>
                    <strong className="text-sm font-mono font-black text-[#1D2B4E]">
                      {formatCurrency(item.montoDevengado)}
                    </strong>
                    <span className="block text-[10px] text-[#6E6E6E]">
                      Pactado: {formatCurrency(item.montoPactado)}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E9F0]">
                    <span className="text-[10px] font-bold uppercase text-[#6E6E6E] block">Total facturado</span>
                    <strong className="text-sm font-mono font-black text-[#1D2B4E]">
                      {formatCurrency(item.montoFacturado)}
                    </strong>
                  </div>

                  <div
                    className={`p-3 rounded-xl border ${
                      credito > 0
                        ? 'bg-[#FFFDF5] border-[#FDC62B]'
                        : 'bg-[#F8FAFC] border-[#E5E9F0]'
                    }`}
                  >
                    <span className="text-[10px] font-bold uppercase text-[#6E6E6E] block">
                      Excedente a favor del cliente
                    </span>
                    <strong className={`text-sm font-mono font-black ${credito > 0 ? 'text-[#8A6100]' : 'text-[#6E6E6E]'}`}>
                      {formatCurrency(credito)}
                    </strong>
                    {credito > 0 && (
                      <span className="block text-[10px] text-[#6E6E6E]">
                        {item.destinoCredito ? 'Procesado' : 'Requiere decisión de Caja'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Detalle de resolución si ya fue procesada */}
                {res && (
                  <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5 text-emerald-900">
                      <p className="font-bold">
                        {item.destinoCredito === 'SALDO_FAVOR'
                          ? `Acreditado como Saldo a Favor en CxC · Nota de Crédito ${res.numeroNotaCredito || ''}`
                          : `Reembolsado vía ${res.metodoReembolso || 'EFECTIVO'}${res.bancoCuentaNombre ? ` (${res.bancoCuentaNombre})` : ''}${res.referenciaReembolso ? ` · Ref: ${res.referenciaReembolso}` : ''}`}
                      </p>
                      <p className="text-[11px] text-emerald-800">
                        Asiento: <span className="font-mono font-bold">{res.numeroAsiento || '—'}</span> · Fecha:{' '}
                        {formatDate(res.fechaProcesamiento)}
                        {res.observaciones ? ` · ${res.observaciones}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintingItem(item)}
                      className="btn-precision-outline text-xs inline-flex items-center gap-1.5 bg-white"
                    >
                      <Printer className="w-3.5 h-3.5" /> Comprobante
                    </button>
                  </div>
                )}

                {/* Acciones de Facturación y Caja */}
                {canManage && (
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E5E9F0]">
                    {item.estado === 'PENDIENTE_APROBACION' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApprove(item)}
                        className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {isBusy ? 'Aprobando...' : 'Aprobar liquidación anticipada'}
                      </button>
                    )}

                    {item.estado === 'APROBADA' && credito > 0 && !item.destinoCredito && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openResolveModal(item, 'SALDO_FAVOR')}
                          className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" />
                          Dejar como Saldo a Favor (NC CxC)
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openResolveModal(item, 'REEMBOLSO')}
                          className="btn-precision-tertiary text-xs py-2 px-4 cursor-pointer"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          Devolver Dinero (Reembolso)
                        </button>
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal de Facturación de Sobretiempo / Horas Extra */}
      {invoicingOvertime && (
        <div
          className="fixed inset-0 z-50 bg-[#0F182E]/50 flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setInvoicingOvertime(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#DCE2EC] shadow-2xl max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1D2B4E] text-white border-b-2 border-[#FDC62B] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Facturar Horas Extra / Sobretiempo</h3>
                <p className="text-[11px] text-slate-300">
                  {invoicingOvertime.contrato?.codigo} · {invoicingOvertime.contrato?.cliente?.nombre}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInvoicingOvertime(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleInvoiceOvertimeSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">
                  Subtotal a facturar (sin IVA, C$) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={overtimeSubtotal}
                  onChange={(e) => setOvertimeSubtotal(e.target.value)}
                  className="precision-input text-xs font-mono font-bold"
                />
                <p className="text-[11px] text-[#6E6E6E] mt-1">
                  IVA 15%: <strong>{formatCurrency((Number(overtimeSubtotal) || 0) * 0.15)}</strong> · Total con IVA:{' '}
                  <strong className="text-[#1D2B4E]">{formatCurrency((Number(overtimeSubtotal) || 0) * 1.15)}</strong>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">Condición *</label>
                  <select
                    value={overtimeCondicion}
                    onChange={(e) => setOvertimeCondicion(e.target.value as any)}
                    className="precision-input text-xs"
                  >
                    <option value="CONTADO">Contado (cobra hoy)</option>
                    <option value="CREDITO">Crédito 30 días (CxC)</option>
                  </select>
                </div>
                {overtimeCondicion === 'CONTADO' && (
                  <div>
                    <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">Método *</label>
                    <select
                      value={overtimeMetodo}
                      onChange={(e) => {
                        const v = e.target.value as any;
                        setOvertimeMetodo(v);
                        setOvertimeBanco(v === 'EFECTIVO' ? '110101' : '110201');
                      }}
                      className="precision-input text-xs"
                    >
                      <option value="EFECTIVO">Efectivo (Caja)</option>
                      <option value="TRANSFERENCIA">Transferencia</option>
                      <option value="CHEQUE">Cheque</option>
                    </select>
                  </div>
                )}
              </div>

              {overtimeCondicion === 'CONTADO' && overtimeMetodo !== 'EFECTIVO' && (
                <div>
                  <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">Cuenta bancaria *</label>
                  <select
                    value={overtimeBanco}
                    onChange={(e) => setOvertimeBanco(e.target.value)}
                    className="precision-input text-xs"
                  >
                    {BANCOS_BM_OPTIONS.map((b) => (
                      <option key={b.codigo} value={b.codigo}>
                        {b.value}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {overtimeCondicion === 'CONTADO' && (
                <div>
                  <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">Referencia (opcional)</label>
                  <input
                    type="text"
                    value={overtimeReferencia}
                    onChange={(e) => setOvertimeReferencia(e.target.value)}
                    placeholder="Ej. TRF-12345"
                    className="precision-input text-xs"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">Observaciones (opcional)</label>
                <textarea
                  rows={2}
                  value={overtimeObs}
                  onChange={(e) => setOvertimeObs(e.target.value)}
                  className="precision-input text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E9F0]">
                <button
                  type="button"
                  onClick={() => setInvoicingOvertime(null)}
                  className="btn-precision-outline text-xs py-2 px-4 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busyId === invoicingOvertime.id}
                  className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
                >
                  {busyId === invoicingOvertime.id ? 'Facturando...' : 'Emitir Factura de Horas Extra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Confirmación de Saldo a Favor / Reembolso */}
      {resolving && (
        <div
          className="fixed inset-0 z-50 bg-[#0F182E]/50 flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setResolving(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#DCE2EC] shadow-2xl max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1D2B4E] text-white border-b-2 border-[#FDC62B] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">
                  {resolving.mode === 'SALDO_FAVOR'
                    ? 'Registrar Saldo a Favor (Nota de Crédito CxC)'
                    : 'Registrar Devolución de Dinero (Reembolso)'}
                </h3>
                <p className="text-[11px] text-slate-300">
                  {resolving.item.contrato?.codigo} · {resolving.item.contrato?.cliente?.nombre}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResolving(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmResolution} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-[#FFFDF5] border border-[#FDC62B] flex items-center justify-between">
                <span className="font-bold text-[#1D2B4E]">Monto a favor del cliente:</span>
                <strong className="text-base font-mono font-black text-[#1D2B4E]">
                  {formatCurrency(resolving.item.creditoCliente)}
                </strong>
              </div>

              {resolving.mode === 'SALDO_FAVOR' ? (
                <p className="text-[#6E6E6E] leading-relaxed">
                  Se emitirá automáticamente una <strong>Nota de Crédito en CxC</strong> a nombre de{' '}
                  <strong>{resolving.item.contrato?.cliente?.nombre}</strong> con su asiento contable, disponible para aplicar a futuras facturas o contratos.
                </p>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">
                      Método de devolución *
                    </label>
                    <select
                      value={metodoReembolso}
                      onChange={(e) => {
                        const val = e.target.value as 'EFECTIVO' | 'TRANSFERENCIA' | 'CHEQUE';
                        setMetodoReembolso(val);
                        setBancoCuentaCodigo(val === 'EFECTIVO' ? '110101' : '110201');
                      }}
                      className="precision-input text-xs"
                    >
                      <option value="EFECTIVO">Efectivo (Caja General)</option>
                      <option value="TRANSFERENCIA">Transferencia Bancaria</option>
                      <option value="CHEQUE">Cheque</option>
                    </select>
                  </div>

                  {metodoReembolso !== 'EFECTIVO' && (
                    <div>
                      <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">
                        Cuenta bancaria de salida *
                      </label>
                      <select
                        value={bancoCuentaCodigo}
                        onChange={(e) => setBancoCuentaCodigo(e.target.value)}
                        className="precision-input text-xs"
                      >
                        {BANCOS_BM_OPTIONS.map((b) => (
                          <option key={b.codigo} value={b.codigo}>
                            {b.value}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">
                      Referencia / N° de transferencia o cheque
                    </label>
                    <input
                      type="text"
                      value={referenciaReembolso}
                      onChange={(e) => setReferenciaReembolso(e.target.value)}
                      placeholder="Ej. TRF-88412 o Recibo de egreso"
                      className="precision-input text-xs"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">
                  Observaciones (opcional)
                </label>
                <textarea
                  rows={2}
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  placeholder="Nota adicional para el comprobante y contabilidad..."
                  className="precision-input text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E9F0]">
                <button
                  type="button"
                  onClick={() => setResolving(null)}
                  className="btn-precision-outline text-xs py-2 px-4 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busyId === resolving.item.id}
                  className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
                >
                  {busyId === resolving.item.id
                    ? 'Procesando...'
                    : resolving.mode === 'SALDO_FAVOR'
                      ? 'Confirmar Saldo a Favor'
                      : 'Confirmar Reembolso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
