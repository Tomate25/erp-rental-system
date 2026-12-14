import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Printer,
  RotateCcw,
  Search,
  ShieldOff,
  Wallet,
  X,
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
  const [modalError, setModalError] = useState<string | null>(null);

  // Modal 1: Facturación de Horas Extra / Sobretiempo
  const [invoicingOvertime, setInvoicingOvertime] = useState<OvertimeReturnRecord | null>(null);
  const [overtimeSubtotal, setOvertimeSubtotal] = useState('');
  const [overtimeCondicion, setOvertimeCondicion] = useState<'CONTADO' | 'CREDITO'>('CONTADO');
  const [overtimeMetodo, setOvertimeMetodo] = useState<'EFECTIVO' | 'TRANSFERENCIA' | 'CHEQUE'>('EFECTIVO');
  const [overtimeBanco, setOvertimeBanco] = useState('110101');
  const [overtimeReferencia, setOvertimeReferencia] = useState('');
  const [overtimeObs, setOvertimeObs] = useState('');

  // Modal 2: Exoneración de Horas Extra / Sobretiempo
  const [waivingOvertime, setWaivingOvertime] = useState<OvertimeReturnRecord | null>(null);
  const [waiveReason, setWaiveReason] = useState('');

  // Modal 3: Aprobación de Liquidación Anticipada
  const [approvingSettlement, setApprovingSettlement] = useState<LiquidacionRetorno | null>(null);

  // Modal 4: Resolución de excedente (Saldo a Favor vs Reembolso)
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

  const hasOpenModal = Boolean(
    invoicingOvertime || waivingOvertime || approvingSettlement || resolving,
  );

  // Cierre con tecla Escape en todos los modales
  useEffect(() => {
    if (!hasOpenModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyId) {
        setInvoicingOvertime(null);
        setWaivingOvertime(null);
        setApprovingSettlement(null);
        setResolving(null);
        setModalError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasOpenModal, busyId]);

  const openInvoiceOvertimeModal = (rec: OvertimeReturnRecord) => {
    setModalError(null);
    setInvoicingOvertime(rec);
    setOvertimeSubtotal(String(rec.controlHoras.subtotalExtra.toFixed(2)));
    setOvertimeCondicion('CONTADO');
    setOvertimeMetodo('EFECTIVO');
    setOvertimeBanco('110101');
    setOvertimeReferencia('');
    setOvertimeObs('');
  };

  const openWaiveOvertimeModal = (rec: OvertimeReturnRecord) => {
    setModalError(null);
    setWaivingOvertime(rec);
    setWaiveReason('');
  };

  const openApproveModal = (item: LiquidacionRetorno) => {
    setModalError(null);
    setApprovingSettlement(item);
  };

  const openResolveModal = (item: LiquidacionRetorno, mode: 'SALDO_FAVOR' | 'REEMBOLSO') => {
    setModalError(null);
    setResolving({ item, mode });
    setMetodoReembolso('EFECTIVO');
    setBancoCuentaCodigo('110101');
    setReferenciaReembolso('');
    setObservaciones('');
  };

  const handleInvoiceOvertimeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoicingOvertime) return;
    setBusyId(invoicingOvertime.id);
    setNotice(null);
    setModalError(null);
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
      const msg = serverErrorMessage(err, 'No se pudo facturar el sobretiempo.');
      setModalError(msg);
      setNotice({ type: 'error', text: msg });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmWaiveOvertime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waivingOvertime) return;
    const motivo = waiveReason.trim();
    if (!motivo) {
      setModalError('Ingresa el motivo de la exoneración para continuar.');
      return;
    }
    setBusyId(waivingOvertime.id);
    setNotice(null);
    setModalError(null);
    try {
      await exonerarSobretiempoRetorno(waivingOvertime.id, motivo);
      setNotice({
        type: 'success',
        text: `Sobretiempo de ${waivingOvertime.contrato?.codigo || 'el contrato'} exonerado y registrado en auditoría.`,
      });
      setWaivingOvertime(null);
      setWaiveReason('');
      await onRefresh();
    } catch (err: unknown) {
      const msg = serverErrorMessage(err, 'No se pudo exonerar el sobretiempo.');
      setModalError(msg);
      setNotice({ type: 'error', text: msg });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmApprove = async () => {
    if (!approvingSettlement) return;
    const returnId = approvingSettlement.devolucionCierreId || approvingSettlement.devolucionCierre?.id;
    if (!returnId) return;

    setBusyId(approvingSettlement.id);
    setNotice(null);
    setModalError(null);
    try {
      await aprobarLiquidacionRetorno(returnId);
      setNotice({
        type: 'success',
        text: `Liquidación anticipada aprobada para ${approvingSettlement.contrato?.codigo || 'el contrato'}. ${
          Number(approvingSettlement.creditoCliente || 0) > 0
            ? 'Ahora elige si el excedente se deja como Saldo a Favor o se devuelve en Reembolso.'
            : 'Ya puedes cerrar el contrato manualmente desde Contratos.'
        }`,
      });
      setApprovingSettlement(null);
      await onRefresh();
    } catch (err: unknown) {
      const msg = serverErrorMessage(err, 'No se pudo aprobar la liquidación anticipada.');
      setModalError(msg);
      setNotice({ type: 'error', text: msg });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmResolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolving) return;
    const returnId = resolving.item.devolucionCierreId || resolving.item.devolucionCierre?.id;
    if (!returnId) return;

    setBusyId(resolving.item.id);
    setNotice(null);
    setModalError(null);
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
      const msg = serverErrorMessage(err, 'No se pudo procesar el destino del excedente.');
      setModalError(msg);
      setNotice({ type: 'error', text: msg });
    } finally {
      setBusyId(null);
    }
  };

  const isPendingAction = (s: LiquidacionRetorno) =>
    s.estado === 'PENDIENTE_APROBACION' ||
    (s.estado === 'APROBADA' && Number(s.creditoCliente || 0) > 0 && !s.destinoCredito);

  const earlyStats = useMemo(() => {
    let pendingApproval = 0;
    let pendingCredit = 0;
    let creditToResolve = 0;
    let creditResolved = 0;

    for (const s of settlements) {
      const credito = Number(s.creditoCliente || 0);
      if (s.estado === 'PENDIENTE_APROBACION') {
        pendingApproval++;
        creditToResolve += credito;
      } else if (credito > 0 && !s.destinoCredito) {
        pendingCredit++;
        creditToResolve += credito;
      } else if (credito > 0 && s.destinoCredito) {
        creditResolved += credito;
      }
    }

    return {
      total: settlements.length,
      pendingCount: pendingApproval + pendingCredit,
      pendingApproval,
      pendingCredit,
      creditToResolve,
      creditResolved,
    };
  }, [settlements]);

  const overtimeStats = useMemo(() => {
    let pendingCount = 0;
    let pendingAmount = 0;
    let billedCount = 0;
    let billedAmount = 0;
    let waivedCount = 0;

    for (const o of overtimeReturns) {
      const st = o.controlHoras?.estadoSobretiempo;
      const amt = Number(o.controlHoras?.totalExtra || 0);
      if (st === 'PENDIENTE') {
        pendingCount++;
        pendingAmount += amt;
      } else if (st === 'FACTURADO') {
        billedCount++;
        billedAmount += amt;
      } else {
        waivedCount++;
      }
    }

    return {
      total: overtimeReturns.length,
      pendingCount,
      pendingAmount,
      billedCount,
      billedAmount,
      waivedCount,
    };
  }, [overtimeReturns]);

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

  const pendingCount = earlyStats.pendingCount;
  const overtimePendingCount = overtimeStats.pendingCount;

  // Vista imprimible de comprobante (estilo corporativo BM limpio)
  if (printingItem) {
    const res = printingItem.detalle?.resolucionCredito;
    return (
      <div className="bg-white rounded-xl border border-[#DCE2EC] p-5 sm:p-6 max-w-2xl mx-auto space-y-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E8EE] pb-4 print:hidden">
          <button
            type="button"
            onClick={() => setPrintingItem(null)}
            className="btn-precision-outline text-xs py-2 px-3.5 cursor-pointer"
          >
            Volver a Retornos Anticipados
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-precision-primary text-xs py-2 px-3.5 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Imprimir Comprobante
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-[#1D2B4E] pb-4">
          <div className="flex items-center gap-3">
            <img
              src="/bm-logo.png"
              alt={company?.nombre || 'BM Construcciones'}
              className="h-11 w-auto object-contain"
            />
            <div>
              <h2 className="text-sm font-bold text-[#1D2B4E] uppercase tracking-tight">
                {company?.nombre || 'BM CONSTRUCCIONES S.A.'}
              </h2>
              {company?.rfc && <p className="text-[11px] text-[#686B76]">RUC: {company.rfc}</p>}
              {company?.direccion && <p className="text-[11px] text-[#686B76]">{company.direccion}</p>}
            </div>
          </div>
          <div className="sm:text-right">
            <span className="inline-block px-2.5 py-0.5 rounded bg-[#1D2B4E] text-[#FDC62B] text-[10px] font-bold uppercase tracking-wider">
              {printingItem.destinoCredito === 'SALDO_FAVOR'
                ? 'Constancia de Saldo a Favor'
                : 'Comprobante de Reembolso'}
            </span>
            <p className="text-xs font-mono font-semibold text-[#1D2B4E] mt-1">
              {res?.numeroNotaCredito || res?.numeroAsiento || printingItem.contrato?.codigo}
            </p>
            <p className="text-[11px] text-[#686B76]">
              Fecha: {formatDate(res?.fechaProcesamiento || printingItem.aprobadoAt)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#F8FAFC] p-4 rounded-xl border border-[#DCE2EC]">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
              Cliente
            </span>
            <strong className="font-semibold text-[#1D2B4E]">
              {printingItem.contrato?.cliente?.nombre || '—'}
            </strong>
          </div>
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
              Contrato / Acta Retorno
            </span>
            <strong className="font-mono font-semibold text-[#1D2B4E]">
              {printingItem.contrato?.codigo || '—'} · {printingItem.devolucionCierre?.codigo || '—'}
            </strong>
          </div>
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
              Período usado / pactado
            </span>
            <strong className="font-semibold text-[#1D2B4E] tabular-nums">
              {printingItem.diasCobrados} de {printingItem.diasPactados} días ({printingItem.diasAnticipados} días anticipados)
            </strong>
          </div>
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
              Recepción Física
            </span>
            <strong className="font-semibold text-[#1D2B4E]">{formatDate(printingItem.fechaRecepcion)}</strong>
          </div>
        </div>

        <div className="border border-[#DCE2EC] rounded-xl overflow-hidden text-xs">
          <div className="flex justify-between px-4 py-2.5 border-b border-[#E5E8EE]">
            <span className="text-[#686B76]">Total Facturado al Cliente</span>
            <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums">
              {formatCurrency(printingItem.montoFacturado)}
            </span>
          </div>
          <div className="flex justify-between px-4 py-2.5 border-b border-[#E5E8EE]">
            <span className="text-[#686B76]">
              Renta Efectiva Devengada (<span className="tabular-nums">{printingItem.diasCobrados}</span> días)
            </span>
            <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums">
              {formatCurrency(printingItem.montoDevengado)}
            </span>
          </div>
          <div className="flex justify-between items-center px-4 py-3 bg-[#FFFDF5]">
            <span className="font-bold text-[#1D2B4E]">
              {printingItem.destinoCredito === 'SALDO_FAVOR'
                ? 'Saldo a Favor Acreditado en CxC'
                : 'Monto Reembolsado al Cliente'}
            </span>
            <span className="font-mono font-bold text-base text-[#1D2B4E] tabular-nums">
              {formatCurrency(printingItem.creditoCliente)}
            </span>
          </div>
        </div>

        {res && (
          <div className="text-xs space-y-1 bg-[#F8FAFC] p-3.5 rounded-xl border border-[#DCE2EC] text-[#1D2B4E]">
            {res.numeroNotaCredito && (
              <p>
                <strong className="font-semibold">Nota de Crédito CxC:</strong>{' '}
                <span className="font-mono font-semibold">{res.numeroNotaCredito}</span>
              </p>
            )}
            {res.metodoReembolso && (
              <p>
                <strong className="font-semibold">Método de Reembolso:</strong> {res.metodoReembolso}
                {res.bancoCuentaNombre ? ` · ${res.bancoCuentaNombre}` : ''}
                {res.referenciaReembolso ? ` · Ref: ${res.referenciaReembolso}` : ''}
              </p>
            )}
            {res.numeroAsiento && (
              <p>
                <strong className="font-semibold">Asiento Contable:</strong>{' '}
                <span className="font-mono font-semibold">{res.numeroAsiento}</span>
              </p>
            )}
            {res.observaciones && (
              <p>
                <strong className="font-semibold">Observaciones:</strong> {res.observaciones}
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-8 pt-10 text-center text-[11px] text-[#686B76]">
          <div className="border-t border-[#DCE2EC] pt-2">Autorizado por (Facturación / Caja)</div>
          <div className="border-t border-[#DCE2EC] pt-2">Recibido Conforme (Cliente)</div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4">
      {notice && (
        <div
          role="alert"
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
            notice.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="Cerrar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Selector de sección: Retornos Anticipados vs Horas Extra / Sobretiempo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap sm:flex-nowrap bg-white p-1 rounded-xl border border-[#DCE2EC] gap-1 shadow-2xs w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setSection('EARLY')}
            className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer tabular-nums ${
              section === 'EARLY'
                ? 'bg-[#1D2B4E] text-white shadow-2xs'
                : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#F8FAFC]'
            }`}
          >
            Retornos Anticipados ({pendingCount} pendientes)
          </button>
          <button
            type="button"
            onClick={() => setSection('OVERTIME')}
            className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer tabular-nums ${
              section === 'OVERTIME'
                ? 'bg-[#1D2B4E] text-white shadow-2xs'
                : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#F8FAFC]'
            }`}
          >
            Horas Extra / Sobretiempo ({overtimePendingCount} pendientes)
          </button>
        </div>
      </div>

      {/* KPIs compactos BM (4 columnas) */}
      {section === 'EARLY' ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
              Liquidaciones Totales
            </span>
            <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5">
              {earlyStats.total}
            </div>
            <p className="text-[11px] text-[#686B76] tabular-nums">
              {earlyStats.total - earlyStats.pendingCount} resuelta(s)
            </p>
          </div>

          <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              Pendientes de Acción
            </span>
            <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5">
              {earlyStats.pendingCount}
            </div>
            <p className="text-[11px] text-[#686B76] tabular-nums">
              {earlyStats.pendingApproval} por aprobar · {earlyStats.pendingCredit} por definir destino
            </p>
          </div>

          <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#FDC62B]" />
              Excedente por Resolver
            </span>
            <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5">
              {formatCurrency(earlyStats.creditToResolve)}
            </div>
            <p className="text-[11px] text-[#686B76]">Saldo a favor o reembolso pendiente</p>
          </div>

          <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Excedente Procesado
            </span>
            <div className="text-lg sm:text-xl font-bold tracking-tight text-emerald-700 tabular-nums mt-0.5">
              {formatCurrency(earlyStats.creditResolved)}
            </div>
            <p className="text-[11px] text-[#686B76]">Acreditado en CxC o reembolsado</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
              Retornos con Sobretiempo
            </span>
            <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5">
              {overtimeStats.total}
            </div>
            <p className="text-[11px] text-[#686B76] tabular-nums">
              {overtimeStats.waivedCount} exonerado(s)
            </p>
          </div>

          <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              Pendiente de Facturar
            </span>
            <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5">
              {formatCurrency(overtimeStats.pendingAmount)}
            </div>
            <p className="text-[11px] text-[#686B76] tabular-nums">
              {overtimeStats.pendingCount} retorno(s) por cobrar
            </p>
          </div>

          <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Sobretiempo Facturado
            </span>
            <div className="text-lg sm:text-xl font-bold tracking-tight text-emerald-700 tabular-nums mt-0.5">
              {formatCurrency(overtimeStats.billedAmount)}
            </div>
            <p className="text-[11px] text-[#686B76] tabular-nums">
              {overtimeStats.billedCount} factura(s) emitida(s)
            </p>
          </div>

          <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
              Exonerados
            </span>
            <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-0.5">
              {overtimeStats.waivedCount}
            </div>
            <p className="text-[11px] text-[#686B76]">Con motivo en auditoría</p>
          </div>
        </div>
      )}

      {/* Barra de filtros y búsqueda */}
      <div className="bg-white p-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap bg-[#F4F6F9] p-1 rounded-xl border border-[#E5E8EE] gap-1">
          {[
            {
              id: 'ALL' as const,
              label: `Todos (${section === 'EARLY' ? settlements.length : overtimeReturns.length})`,
            },
            {
              id: 'PENDING' as const,
              label: `Pendientes (${section === 'EARLY' ? pendingCount : overtimePendingCount})`,
            },
            {
              id: 'DONE' as const,
              label: `Resueltos (${
                section === 'EARLY'
                  ? settlements.length - pendingCount
                  : overtimeReturns.length - overtimePendingCount
              })`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`flex-1 sm:flex-initial px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer tabular-nums ${
                filter === tab.id
                  ? 'bg-white text-[#1D2B4E] shadow-2xs border border-[#DCE2EC]'
                  : 'text-[#686B76] hover:text-[#1D2B4E]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar contrato, cliente o folio..."
            className="precision-input pl-9 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Contenido principal */}
      {section === 'OVERTIME' ? (
        filteredOvertime.length === 0 ? (
          <EmptyState
            icon={Clock}
            tone="neutral"
            title="No hay cargos por horas extra o sobretiempo"
            description="Cuando un equipo rentado por hora exceda sus horas pactadas (horómetro o reloj desde entrega en obra) o un equipo por día regrese en fecha posterior, aparecerá aquí para facturar o exonerar."
          />
        ) : (
          <div className="space-y-3">
            {filteredOvertime.map((rec) => {
              const ch = rec.controlHoras;
              const isBusy = busyId === rec.id;
              return (
                <article
                  key={rec.id}
                  className="bg-white rounded-xl border border-[#DCE2EC] shadow-2xs overflow-hidden"
                >
                  <div className="px-4 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] px-2 py-0.5 rounded-md border border-[#DCE2EC]">
                          {rec.contrato?.codigo || 'Contrato'}
                        </span>
                        <span className="text-sm font-semibold text-[#1D2B4E] truncate">
                          {rec.contrato?.cliente?.nombre || 'Cliente'}
                        </span>
                        {rec.codigo && (
                          <span className="text-[11px] font-mono text-[#686B76]">Retorno: {rec.codigo}</span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#686B76] mt-1 leading-relaxed">
                        Inicio cobro (obra):{' '}
                        <strong className="font-semibold text-[#1D2B4E]">{formatDate(ch.fechaInicioCobro)}</strong> ·
                        Recepción:{' '}
                        <strong className="font-semibold text-[#1D2B4E]">{formatDate(ch.fechaRecepcion)}</strong> ·
                        Promedio uso:{' '}
                        <strong className="font-semibold text-[#1D2B4E] tabular-nums">
                          {ch.promedioHorasDiaGlobal} hrs/día
                        </strong>{' '}
                        <span className="tabular-nums">
                          (jornada ref.: {ch.politica.horasPromedioJornada} hrs/día · tolerancia{' '}
                          {ch.politica.toleranciaAtrasoMinutos} min)
                        </span>
                      </p>
                    </div>
                    <div className="shrink-0">
                      {ch.estadoSobretiempo === 'PENDIENTE' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                          <Clock className="w-3 h-3" /> Pendiente de facturar
                        </span>
                      ) : ch.estadoSobretiempo === 'FACTURADO' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" /> Facturado ({ch.numeroFactura || 'OK'})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#F4F6F9] text-[#4A5568] border border-[#DCE2EC]">
                          <ShieldOff className="w-3 h-3" /> Exonerado
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Detalle por equipo */}
                  <div className="p-4 space-y-2.5">
                    {ch.items
                      .filter((it) => it.totalExtra > 0)
                      .map((it) => (
                        <div
                          key={it.equipoId}
                          className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="font-semibold text-[#1D2B4E]">
                              {it.equipoNombre}{' '}
                              <span className="text-[11px] font-normal text-[#686B76]">
                                ({it.tipoTarifa === 'HORA' ? 'Tarifa por Hora' : 'Tarifa por Día'})
                              </span>
                            </p>
                            <p className="text-[11px] text-[#686B76] tabular-nums">
                              Horómetro:{' '}
                              <strong className="font-semibold text-[#1D2B4E]">
                                {it.horometroSalida} → {it.horometroRetorno}
                              </strong>{' '}
                              ({it.horasHorometro} h) · Reloj en obra:{' '}
                              <strong className="font-semibold text-[#1D2B4E]">{it.horasRelojEnObra} h</strong> ·
                              Promedio:{' '}
                              <strong className="font-semibold text-[#1D2B4E]">{it.horasPromedioPorDia} h/día</strong>
                            </p>
                            {it.nota && <p className="text-[11px] text-amber-700 font-medium">{it.nota}</p>}
                          </div>
                          <div className="sm:text-right shrink-0 border-t sm:border-t-0 border-[#E5E8EE] pt-2 sm:pt-0">
                            <span className="block text-[11px] font-medium text-[#686B76] tabular-nums">
                              {it.tipoTarifa === 'HORA' ? `+${it.horasExtra} hr(s)` : `+${it.diasExtra} día(s)`} ×{' '}
                              {formatCurrency(it.tarifaAplicada)}
                            </span>
                            <span className="font-mono font-bold text-sm text-[#1D2B4E] tabular-nums">
                              {formatCurrency(it.totalExtra)}
                            </span>
                            <span className="block text-[10px] text-[#686B76]">(IVA incluido)</span>
                          </div>
                        </div>
                      ))}

                    {ch.motivoExoneracion && (
                      <p className="text-xs text-[#686B76] bg-[#F8FAFC] border border-[#E5E8EE] rounded-xl p-3">
                        <strong className="font-semibold text-[#1D2B4E]">Motivo de exoneración:</strong>{' '}
                        {ch.motivoExoneracion}
                      </p>
                    )}

                    {canManage && ch.estadoSobretiempo === 'PENDIENTE' && (
                      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openWaiveOvertimeModal(rec)}
                          className="btn-precision-outline text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
                        >
                          <ShieldOff className="w-3.5 h-3.5" />
                          Exonerar
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openInvoiceOvertimeModal(rec)}
                          className="btn-precision-primary text-xs py-2 px-4 cursor-pointer w-full sm:w-auto tabular-nums"
                        >
                          <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" />
                          Facturar Horas Extra ({formatCurrency(ch.totalExtra)})
                        </button>
                      </div>
                    )}
                  </div>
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
        <div className="space-y-3">
          {filtered.map((item) => {
            const credito = Number(item.creditoCliente || 0);
            const res = item.detalle?.resolucionCredito;
            const isBusy = busyId === item.id;

            return (
              <article
                key={item.id}
                className="bg-white rounded-xl border border-[#DCE2EC] shadow-2xs overflow-hidden"
              >
                <div className="px-4 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] px-2 py-0.5 rounded-md border border-[#DCE2EC]">
                        {item.contrato?.codigo || 'Contrato'}
                      </span>
                      <span className="text-sm font-semibold text-[#1D2B4E] truncate">
                        {item.contrato?.cliente?.nombre || 'Cliente'}
                      </span>
                      {item.devolucionCierre?.codigo && (
                        <span className="text-[11px] font-mono text-[#686B76]">
                          Acta Retorno: {item.devolucionCierre.codigo}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#686B76] mt-1">
                      Inicio cobro:{' '}
                      <strong className="font-semibold text-[#1D2B4E]">{formatDate(item.fechaInicioCobro)}</strong> ·
                      Recepción física:{' '}
                      <strong className="font-semibold text-[#1D2B4E]">{formatDate(item.fechaRecepcion)}</strong> · Fin
                      pactado:{' '}
                      <strong className="font-semibold text-[#1D2B4E]">{formatDate(item.fechaFinPactada)}</strong>
                    </p>
                  </div>

                  <div className="shrink-0">
                    {item.estado === 'PENDIENTE_APROBACION' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                        <Clock className="w-3 h-3" /> Pendiente de aprobación
                      </span>
                    ) : credito > 0 && !item.destinoCredito ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FEF0C7] text-[#1D2B4E] border border-[#FDC62B]">
                        <Wallet className="w-3 h-3" /> Aprobada · Definir destino del excedente
                      </span>
                    ) : item.destinoCredito === 'SALDO_FAVOR' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" /> Saldo a Favor ({res?.numeroNotaCredito || 'CxC'})
                      </span>
                    ) : item.destinoCredito === 'REEMBOLSO' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" /> Reembolso ({res?.metodoReembolso || 'Caja'})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#F4F6F9] text-[#4A5568] border border-[#DCE2EC]">
                        <CheckCircle2 className="w-3 h-3" /> Aprobada (sin excedente)
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-4 space-y-3.5">
                  {/* Resumen numérico */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                    <div className="px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        Días cobrados / pactados
                      </span>
                      <strong className="text-sm font-bold text-[#1D2B4E] tabular-nums block mt-0.5">
                        {item.diasCobrados} de {item.diasPactados} días
                      </strong>
                      <span className="block text-[11px] text-amber-700 font-medium tabular-nums">
                        {item.diasAnticipados} día(s) anticipados
                      </span>
                    </div>

                    <div className="px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        Renta devengada real
                      </span>
                      <strong className="text-sm font-mono font-bold text-[#1D2B4E] tabular-nums block mt-0.5">
                        {formatCurrency(item.montoDevengado)}
                      </strong>
                      <span className="block text-[11px] text-[#686B76] tabular-nums">
                        Pactado: {formatCurrency(item.montoPactado)}
                      </span>
                    </div>

                    <div className="px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        Total facturado
                      </span>
                      <strong className="text-sm font-mono font-bold text-[#1D2B4E] tabular-nums block mt-0.5">
                        {formatCurrency(item.montoFacturado)}
                      </strong>
                    </div>

                    <div
                      className={`px-3.5 py-2.5 rounded-xl border ${
                        credito > 0
                          ? 'bg-[#FFFDF5] border-[#FDC62B]'
                          : 'bg-[#F8FAFC] border-[#E5E8EE]'
                      }`}
                    >
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        Excedente a favor
                      </span>
                      <strong
                        className={`text-sm font-mono font-bold tabular-nums block mt-0.5 ${
                          credito > 0 ? 'text-[#1D2B4E]' : 'text-[#686B76]'
                        }`}
                      >
                        {formatCurrency(credito)}
                      </strong>
                      {credito > 0 && (
                        <span className="block text-[11px] text-[#686B76]">
                          {item.destinoCredito ? 'Procesado' : 'Requiere decisión de Caja'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Detalle de resolución si ya fue procesada */}
                  {res && (
                    <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="space-y-0.5 text-emerald-800">
                        <p className="font-semibold">
                          {item.destinoCredito === 'SALDO_FAVOR'
                            ? `Acreditado como Saldo a Favor en CxC · Nota de Crédito ${res.numeroNotaCredito || ''}`
                            : `Reembolsado vía ${res.metodoReembolso || 'EFECTIVO'}${res.bancoCuentaNombre ? ` (${res.bancoCuentaNombre})` : ''}${res.referenciaReembolso ? ` · Ref: ${res.referenciaReembolso}` : ''}`}
                        </p>
                        <p className="text-[11px] text-emerald-700">
                          Asiento: <span className="font-mono font-semibold">{res.numeroAsiento || '—'}</span> · Fecha:{' '}
                          {formatDate(res.fechaProcesamiento)}
                          {res.observaciones ? ` · ${res.observaciones}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPrintingItem(item)}
                        className="btn-precision-outline text-xs py-1.5 px-3 inline-flex items-center gap-1.5 bg-white shrink-0 w-full sm:w-auto cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" /> Comprobante
                      </button>
                    </div>
                  )}

                  {/* Acciones de Facturación y Caja */}
                  {canManage &&
                    (item.estado === 'PENDIENTE_APROBACION' ||
                      (item.estado === 'APROBADA' && credito > 0 && !item.destinoCredito)) && (
                      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
                        {item.estado === 'PENDIENTE_APROBACION' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openApproveModal(item)}
                            className="btn-precision-primary text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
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
                              className="btn-precision-primary text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
                            >
                              <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" />
                              Dejar como Saldo a Favor (NC CxC)
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openResolveModal(item, 'REEMBOLSO')}
                              className="btn-precision-tertiary text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              Devolver Dinero (Reembolso)
                            </button>
                          </>
                        )}
                      </div>
                    )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal 1: Facturación de Sobretiempo / Horas Extra */}
      {invoicingOvertime && (
        <div
          className="fixed inset-0 z-50 bg-[#0F182E]/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => {
            if (!busyId) {
              setInvoicingOvertime(null);
              setModalError(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-invoice-overtime-title"
            className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-2xl max-w-md w-full max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 id="modal-invoice-overtime-title" className="text-sm font-semibold text-[#1D2B4E]">
                  Facturar Horas Extra / Sobretiempo
                </h3>
                <p className="text-[11px] text-[#686B76] truncate">
                  <span className="font-mono font-semibold text-[#1D2B4E]">
                    {invoicingOvertime.contrato?.codigo}
                  </span>{' '}
                  · {invoicingOvertime.contrato?.cliente?.nombre}
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => {
                  setInvoicingOvertime(null);
                  setModalError(null);
                }}
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer shrink-0"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleInvoiceOvertimeSubmit} className="flex flex-col flex-1 min-h-0">
              <div className="p-5 space-y-4 text-xs overflow-y-auto">
                {modalError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-red-700 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{modalError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-[#1D2B4E] mb-1">
                    Subtotal a facturar (sin IVA, C$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={overtimeSubtotal}
                    onChange={(e) => setOvertimeSubtotal(e.target.value)}
                    className="precision-input text-xs font-mono font-semibold tabular-nums"
                  />
                  <p className="text-[11px] text-[#686B76] mt-1.5 tabular-nums">
                    IVA 15%:{' '}
                    <strong className="font-semibold text-[#1D2B4E]">
                      {formatCurrency((Number(overtimeSubtotal) || 0) * 0.15)}
                    </strong>{' '}
                    · Total con IVA:{' '}
                    <strong className="font-bold text-[#1D2B4E]">
                      {formatCurrency((Number(overtimeSubtotal) || 0) * 1.15)}
                    </strong>
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#1D2B4E] mb-1">Condición *</label>
                    <select
                      value={overtimeCondicion}
                      onChange={(e) => setOvertimeCondicion(e.target.value as 'CONTADO' | 'CREDITO')}
                      className="precision-input text-xs"
                    >
                      <option value="CONTADO">Contado (cobra hoy)</option>
                      <option value="CREDITO">Crédito 30 días (CxC)</option>
                    </select>
                  </div>
                  {overtimeCondicion === 'CONTADO' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#1D2B4E] mb-1">Método *</label>
                      <select
                        value={overtimeMetodo}
                        onChange={(e) => {
                          const v = e.target.value as 'EFECTIVO' | 'TRANSFERENCIA' | 'CHEQUE';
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
                    <label className="block text-[11px] font-semibold text-[#1D2B4E] mb-1">
                      Cuenta bancaria *
                    </label>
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
                    <label className="block text-[11px] font-semibold text-[#1D2B4E] mb-1">
                      Referencia (opcional)
                    </label>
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
                  <label className="block text-[11px] font-semibold text-[#1D2B4E] mb-1">
                    Observaciones (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={overtimeObs}
                    onChange={(e) => setOvertimeObs(e.target.value)}
                    className="precision-input text-xs"
                  />
                </div>
              </div>

              <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2 shrink-0">
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => {
                    setInvoicingOvertime(null);
                    setModalError(null);
                  }}
                  className="btn-precision-outline text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busyId === invoicingOvertime.id}
                  className="btn-precision-primary text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
                >
                  {busyId === invoicingOvertime.id ? 'Facturando...' : 'Emitir Factura de Horas Extra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Exonerar Sobretiempo / Horas Extra */}
      {waivingOvertime && (
        <div
          className="fixed inset-0 z-50 bg-[#0F182E]/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => {
            if (!busyId) {
              setWaivingOvertime(null);
              setModalError(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-waive-overtime-title"
            className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-2xl max-w-md w-full max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 id="modal-waive-overtime-title" className="text-sm font-semibold text-[#1D2B4E]">
                  Exonerar Sobretiempo / Horas Extra
                </h3>
                <p className="text-[11px] text-[#686B76] truncate">
                  <span className="font-mono font-semibold text-[#1D2B4E]">
                    {waivingOvertime.contrato?.codigo || 'Contrato'}
                  </span>{' '}
                  · {waivingOvertime.contrato?.cliente?.nombre || 'Cliente'}
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => {
                  setWaivingOvertime(null);
                  setModalError(null);
                }}
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer shrink-0"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmWaiveOvertime} className="flex flex-col flex-1 min-h-0">
              <div className="p-5 space-y-4 text-xs overflow-y-auto">
                {modalError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-red-700 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{modalError}</span>
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                      Monto de sobretiempo a exonerar
                    </span>
                    {waivingOvertime.codigo && (
                      <span className="text-[11px] font-mono text-[#686B76]">
                        Retorno: {waivingOvertime.codigo}
                      </span>
                    )}
                  </div>
                  <strong className="text-base font-mono font-bold text-[#1D2B4E] tabular-nums shrink-0">
                    {formatCurrency(waivingOvertime.controlHoras.totalExtra)}
                  </strong>
                </div>

                <div>
                  <label
                    htmlFor="waive-overtime-reason"
                    className="block text-[11px] font-semibold text-[#1D2B4E] mb-1"
                  >
                    Motivo de exoneración *
                  </label>
                  <textarea
                    id="waive-overtime-reason"
                    rows={3}
                    required
                    value={waiveReason}
                    onChange={(e) => {
                      setWaiveReason(e.target.value);
                      if (modalError) setModalError(null);
                    }}
                    placeholder="Indica el motivo autorizado para registrar en auditoría..."
                    className="precision-input text-xs"
                  />
                  <p className="text-[11px] text-[#686B76] mt-1">
                    Esta exoneración quedará registrada en el historial de auditoría del contrato.
                  </p>
                </div>
              </div>

              <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2 shrink-0">
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => {
                    setWaivingOvertime(null);
                    setModalError(null);
                  }}
                  className="btn-precision-outline text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busyId === waivingOvertime.id || !waiveReason.trim()}
                  className="btn-precision-primary text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
                >
                  {busyId === waivingOvertime.id ? 'Procesando...' : 'Confirmar Exoneración'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Confirmación de Aprobación de Liquidación Anticipada */}
      {approvingSettlement && (
        <div
          className="fixed inset-0 z-50 bg-[#0F182E]/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => {
            if (!busyId) {
              setApprovingSettlement(null);
              setModalError(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-approve-settlement-title"
            className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-2xl max-w-md w-full max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 id="modal-approve-settlement-title" className="text-sm font-semibold text-[#1D2B4E]">
                  Aprobar Liquidación Anticipada
                </h3>
                <p className="text-[11px] text-[#686B76] truncate">
                  <span className="font-mono font-semibold text-[#1D2B4E]">
                    {approvingSettlement.contrato?.codigo || 'Contrato'}
                  </span>{' '}
                  · {approvingSettlement.contrato?.cliente?.nombre || 'Cliente'}
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => {
                  setApprovingSettlement(null);
                  setModalError(null);
                }}
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer shrink-0"
                aria-label="Cerrar"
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

              <div className="border border-[#DCE2EC] rounded-xl overflow-hidden divide-y divide-[#E5E8EE]">
                <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#F8FAFC]">
                  <span className="text-[#686B76]">Días cobrados / pactados</span>
                  <strong className="font-semibold text-[#1D2B4E] tabular-nums">
                    {approvingSettlement.diasCobrados} de {approvingSettlement.diasPactados} días (
                    {approvingSettlement.diasAnticipados} anticipados)
                  </strong>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="text-[#686B76]">Renta devengada real</span>
                  <strong className="font-mono font-semibold text-[#1D2B4E] tabular-nums">
                    {formatCurrency(approvingSettlement.montoDevengado)}
                  </strong>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="text-[#686B76]">Total facturado</span>
                  <strong className="font-mono font-semibold text-[#1D2B4E] tabular-nums">
                    {formatCurrency(approvingSettlement.montoFacturado)}
                  </strong>
                </div>
                <div className="flex items-center justify-between px-3.5 py-3 bg-[#FFFDF5]">
                  <span className="font-semibold text-[#1D2B4E]">Crédito a favor del cliente</span>
                  <strong className="font-mono font-bold text-sm text-[#1D2B4E] tabular-nums">
                    {formatCurrency(approvingSettlement.creditoCliente)}
                  </strong>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-start gap-2.5 leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <p>
                  Al aprobar esta liquidación anticipada,{' '}
                  <strong className="font-semibold">se ajustarán o anularán los cortes futuros pendientes</strong> del
                  contrato.{' '}
                  {Number(approvingSettlement.creditoCliente || 0) > 0
                    ? 'Posteriormente podrás definir si el excedente queda como Saldo a Favor (NC CxC) o Reembolso.'
                    : 'Luego podrás cerrar el contrato manualmente desde Contratos.'}
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => {
                  setApprovingSettlement(null);
                  setModalError(null);
                }}
                className="btn-precision-outline text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyId === approvingSettlement.id}
                onClick={handleConfirmApprove}
                className="btn-precision-primary text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {busyId === approvingSettlement.id ? 'Aprobando...' : 'Confirmar Aprobación'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Confirmación de Saldo a Favor / Reembolso */}
      {resolving && (
        <div
          className="fixed inset-0 z-50 bg-[#0F182E]/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => {
            if (!busyId) {
              setResolving(null);
              setModalError(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-resolve-credit-title"
            className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-2xl max-w-md w-full max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 id="modal-resolve-credit-title" className="text-sm font-semibold text-[#1D2B4E]">
                  {resolving.mode === 'SALDO_FAVOR'
                    ? 'Registrar Saldo a Favor (Nota de Crédito CxC)'
                    : 'Registrar Devolución de Dinero (Reembolso)'}
                </h3>
                <p className="text-[11px] text-[#686B76] truncate">
                  <span className="font-mono font-semibold text-[#1D2B4E]">
                    {resolving.item.contrato?.codigo}
                  </span>{' '}
                  · {resolving.item.contrato?.cliente?.nombre}
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => {
                  setResolving(null);
                  setModalError(null);
                }}
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer shrink-0"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmResolution} className="flex flex-col flex-1 min-h-0">
              <div className="p-5 space-y-4 text-xs overflow-y-auto">
                {modalError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-red-700 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{modalError}</span>
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-[#FFFDF5] border border-[#FDC62B] flex items-center justify-between gap-3">
                  <span className="font-semibold text-[#1D2B4E]">Monto a favor del cliente:</span>
                  <strong className="text-base font-mono font-bold text-[#1D2B4E] tabular-nums">
                    {formatCurrency(resolving.item.creditoCliente)}
                  </strong>
                </div>

                {resolving.mode === 'SALDO_FAVOR' ? (
                  <p className="text-[#686B76] leading-relaxed">
                    Se emitirá automáticamente una{' '}
                    <strong className="font-semibold text-[#1D2B4E]">Nota de Crédito en CxC</strong> a nombre de{' '}
                    <strong className="font-semibold text-[#1D2B4E]">
                      {resolving.item.contrato?.cliente?.nombre}
                    </strong>{' '}
                    con su asiento contable, disponible para aplicar a futuras facturas o contratos.
                  </p>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#1D2B4E] mb-1">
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
                        <label className="block text-[11px] font-semibold text-[#1D2B4E] mb-1">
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
                      <label className="block text-[11px] font-semibold text-[#1D2B4E] mb-1">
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
                  <label className="block text-[11px] font-semibold text-[#1D2B4E] mb-1">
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
              </div>

              <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2 shrink-0">
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => {
                    setResolving(null);
                    setModalError(null);
                  }}
                  className="btn-precision-outline text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busyId === resolving.item.id}
                  className="btn-precision-primary text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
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
