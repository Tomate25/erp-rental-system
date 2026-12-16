import React, { useState, useEffect, useMemo } from 'react';
import {
  Receipt,
  CheckCircle,
  CreditCard,
  Coins,
  X,
  Printer,
  Search,
  Sparkles,
  TrendingUp,
  CheckCheck,
  Layers,
  Wrench,
  Landmark,
  RotateCcw,
  RefreshCw,
  Ban,
  Clock,
  AlertCircle,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  FileText,
} from 'lucide-react';
import {
  getContractCortes,
  getDamageReturns,
  invoiceCorte,
  getInvoices,
  registerInvoicePayment,
} from '../services/billing.api';
import {
  getReturnSettlements,
  getOvertimeReturns,
  consolidateContractCortes,
  type LiquidacionRetorno,
  type OvertimeReturnRecord,
} from '../../operations/services/operations.api';
import { getCuentasBancarias, type CuentasBancariasRes } from '../../accounting/services/accounting.api';
import { BANCOS_BM_OPTIONS, resolveCuentaDestinoLabel } from '../../../shared/constants/bank-accounts';
import type { Factura, FacturaPago, CorteFacturacionResumen, RetornoConDanos } from '../types/billing.types';
import { formatCurrency } from '../../../shared/utils/formatters';
import { InvoicePrintView } from '../components/InvoicePrintView';
import { ReceiptPrintView } from '../components/ReceiptPrintView';
import { RepairChargesBillingView } from '../components/RepairChargesBillingView';
import { OrdersBillingPanel, type PedidoGrupo } from '../components/OrdersBillingPanel';
import { EarlyReturnSettlementsPanel } from '../components/EarlyReturnSettlementsPanel';
import { FACTURA_CORTE_CREDITO_30, FACTURA_CORTE_CONTADO } from '../constants/invoice-payload';
import {
  formatCondicionPagoLabel,
  resolveContratoCondicion,
  resolveInvoiceCondicion,
} from '../utils/billing-condition';
import { METODOS_CON_BANCO, montoComoTexto, montoInicialAbono, validatePayment } from '../validators/payment.validator';

import { serverErrorMessage } from '../../../shared/utils/errors';
import { LIMITS } from '../../../shared/validation/limits';
import { readTabFromUrl, syncTabToUrl } from '../../../shared/utils/module-navigation';

const BILLING_TABS = ['ORDERS', 'INVOICES', 'DAMAGES', 'EARLY_RETURNS'] as const;
type BillingTab = (typeof BILLING_TABS)[number];

interface BillingNotice {
  type: 'success' | 'error';
  message: string;
  invoice?: Factura;
}

const getInvoiceBalance = (inv: Factura): number => {
  const total = Number(inv.total) || 0;
  const totalPagado = Number(inv.totalPagado) || 0;
  return inv.saldoPendiente !== undefined
    ? Number(inv.saldoPendiente) || 0
    : Math.max(0, total - totalPagado);
};

const classifyInvoice = (inv: Factura) => {
  const total = Number(inv.total) || 0;
  const totalPagado = Number(inv.totalPagado) || 0;
  const saldoPendiente = getInvoiceBalance(inv);
  const isCancelled = inv.estado === 'CANCELADA';
  const isPaid = !isCancelled && (inv.estado === 'PAGADA' || saldoPendiente <= 0);
  const isCreditCortes =
    !isCancelled &&
    !isPaid &&
    inv.condicionPago === 'CREDITO' &&
    (totalPagado > 0 || inv.estado === 'PAGADA_PARCIAL');
  const isNew = !isCancelled && !isPaid && !isCreditCortes && totalPagado === 0;
  const pctPagado = total > 0 ? Math.min(100, Math.round((totalPagado / total) * 100)) : 0;

  return {
    total,
    totalPagado,
    saldoPendiente,
    isCancelled,
    isPaid,
    isCreditCortes,
    isNew,
    pctPagado,
  };
};

const formatShortDate = (value?: string): string => {
  if (!value) return '—';
  try {
    return new Intl.DateTimeFormat('es-NI', {
      timeZone: 'America/Managua',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(value));
  } catch {
    return value;
  }
};

export const BillingDashboard: React.FC<{ canEditRepair?: boolean; canInvoiceDamage?: boolean }> = ({
  canEditRepair: _canEditRepair = false,
  canInvoiceDamage = false,
}) => {
  const [activeTab, setActiveTabState] = useState<BillingTab>(() =>
    readTabFromUrl(BILLING_TABS, 'ORDERS'),
  );
  const setActiveTab = (tab: BillingTab) => {
    setActiveTabState(tab);
    syncTabToUrl(tab);
  };

  const [contractCortes, setContractCortes] = useState<CorteFacturacionResumen[]>([]);
  const [invoices, setInvoices] = useState<Factura[]>([]);
  const [damageReturns, setDamageReturns] = useState<RetornoConDanos[]>([]);
  const [earlyReturnSettlements, setEarlyReturnSettlements] = useState<LiquidacionRetorno[]>([]);
  const [overtimeReturns, setOvertimeReturns] = useState<OvertimeReturnRecord[]>([]);
  const [bancosData, setBancosData] = useState<CuentasBancariasRes | null>(null);
  const [mostrarSaldosBancos, setMostrarSaldosBancos] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [cortesError, setCortesError] = useState(false);
  const [invoicesError, setInvoicesError] = useState(false);
  const [damageError, setDamageError] = useState(false);

  // Banner de feedback dismissible (sin window.alert)
  const [billingNotice, setBillingNotice] = useState<BillingNotice | null>(null);

  // Modal BM de confirmación para facturar corte (sin window.confirm)
  const [confirmingCorte, setConfirmingCorte] = useState<CorteFacturacionResumen | null>(null);
  const [isInvoicingCorte, setIsInvoicingCorte] = useState(false);

  // Modal BM de confirmación para consolidar cortes pendientes en 1 factura
  const [consolidatingPedido, setConsolidatingPedido] = useState<PedidoGrupo | null>(null);
  const [isConsolidatingCortes, setIsConsolidatingCortes] = useState(false);

  // Filtros y sub-pestañas para Organización de Facturas
  const [invoiceSubTab, setInvoiceSubTab] = useState<'ALL' | 'NEW' | 'CREDIT_CORTES' | 'PAID'>('ALL');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceCondFilter, setInvoiceCondFilter] = useState<'ALL' | 'CONTADO' | 'CREDITO'>('ALL');

  // Modal State para Registrar Abono / Pago Parcial
  const [abonoInvoice, setAbonoInvoice] = useState<Factura | null>(null);
  // El monto es texto para que un campo vacío no se convierta en 0 (ver `parseNumberOrNaN`).
  const [montoAbono, setMontoAbono] = useState<string>('');
  const [metodoPagoAbono, setMetodoPagoAbono] = useState<string>('TRANSFERENCIA');
  const [referenciaAbono, setReferenciaAbono] = useState<string>('');
  const [bancoAbono, setBancoAbono] = useState<string>('');
  const [abonoError, setAbonoError] = useState<string | null>(null);
  const [isSubmittingAbono, setIsSubmittingAbono] = useState(false);

  // Invoice Print / View State
  const [viewingInvoice, setViewingInvoice] = useState<Factura | null>(null);
  const [viewingReceipt, setViewingReceipt] = useState<{ factura: Factura; pago: FacturaPago } | null>(null);

  const fetchData = async (showLoading = true) => {
    if (showLoading) setIsLoading(true);
    else setIsRefreshing(true);
    try {
      const [
        cortesResult,
        invoicesResult,
        damageResult,
        bancosResult,
        settlementsResult,
        overtimeResult,
      ] = await Promise.allSettled([
        getContractCortes(),
        getInvoices(),
        getDamageReturns(),
        getCuentasBancarias(),
        getReturnSettlements(),
        getOvertimeReturns(),
      ]);
      setCortesError(cortesResult.status === 'rejected');
      setInvoicesError(invoicesResult.status === 'rejected');
      if (cortesResult.status === 'fulfilled') setContractCortes(cortesResult.value);
      else console.error('Error cargando cortes de contratos', cortesResult.reason);
      if (invoicesResult.status === 'fulfilled') setInvoices(invoicesResult.value);
      else console.error('Error cargando facturas', invoicesResult.reason);
      setDamageError(damageResult.status === 'rejected');
      if (damageResult.status === 'fulfilled') setDamageReturns(damageResult.value);
      else console.error('Error cargando retornos con daños', damageResult.reason);
      if (bancosResult.status === 'fulfilled' && bancosResult.value) setBancosData(bancosResult.value);
      if (settlementsResult.status === 'fulfilled') setEarlyReturnSettlements(settlementsResult.value);
      if (overtimeResult.status === 'fulfilled') setOvertimeReturns(overtimeResult.value);
    } finally {
      if (showLoading) setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Cierre de modales con tecla Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (abonoInvoice && !isSubmittingAbono) {
        setAbonoInvoice(null);
      } else if (confirmingCorte && !isInvoicingCorte) {
        setConfirmingCorte(null);
      } else if (consolidatingPedido && !isConsolidatingCortes) {
        setConsolidatingPedido(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [abonoInvoice, isSubmittingAbono, confirmingCorte, isInvoicingCorte, consolidatingPedido, isConsolidatingCortes]);

  const handleConfirmConsolidateCortes = async () => {
    if (!consolidatingPedido) return;
    setIsConsolidatingCortes(true);
    setBillingNotice(null);
    try {
      const pending = consolidatingPedido.cortes.filter((c) => c.estado === 'PENDIENTE');
      const res = await consolidateContractCortes(
        consolidatingPedido.id,
        pending.map((c) => c.id),
      );
      setConsolidatingPedido(null);
      await fetchData(false);
      setBillingNotice({
        type: 'success',
        message: `${res.totalCortesUnificados} cortes pendientes de ${consolidatingPedido.codigo} fueron consolidados en 1 solo corte por ${formatCurrency(Number(res.corteConsolidado.monto))}. Ya puedes emitir la factura única.`,
      });
    } catch (err: any) {
      setBillingNotice({
        type: 'error',
        message: serverErrorMessage(err, 'No se pudieron consolidar los cortes pendientes.'),
      });
    } finally {
      setIsConsolidatingCortes(false);
    }
  };

  // Resolver factura completa (incluyendo pagos/detalle) al abrir desde cualquier subvista
  const handleOpenInvoice = (inv: Factura) => {
    const full = invoices.find((f) => f.id === inv.id);
    setViewingInvoice(full || inv);
  };

  const pedidos = useMemo<PedidoGrupo[]>(() => {
    const map = new Map<string, PedidoGrupo>();

    // 1. Agrupar cortes por contrato
    for (const corte of contractCortes) {
      const cid = corte.contratoId;
      if (!map.has(cid)) {
        const condResuelta = resolveContratoCondicion(corte.contrato);
        map.set(cid, {
          id: cid,
          tipo: 'CONTRATO',
          codigo: corte.contrato?.codigo || `CONTRATO-${cid.substring(0, 8)}`,
          cliente: corte.contrato?.cliente
            ? { id: corte.contrato.cliente.id, nombre: corte.contrato.cliente.nombre }
            : { nombre: 'Cliente General' },
          condicionPago: condResuelta.condicionPago,
          plazoCreditoDias: condResuelta.plazoCreditoDias,
          totalPedido: 0,
          totalFacturado: 0,
          totalPagado: 0,
          saldoPendiente: 0,
          estadoCobro: 'NUEVO_POR_COBRAR',
          porcentajeCobrado: 0,
          cortes: [],
          facturas: [],
          reparaciones: [],
          fechaReferencia: corte.fechaInicio || new Date().toISOString(),
        });
      }
      map.get(cid)!.cortes.push(corte);
    }

    // 2. Asociar facturas existentes a sus contratos o crear pedidos por cotización / factura directa
    for (const inv of invoices) {
      const clientData = inv.cliente
        ? { id: inv.cliente.id, nombre: inv.cliente.nombre, rfc: inv.cliente.rfc }
        : { nombre: 'Cliente General' };
      const invCond = resolveInvoiceCondicion(inv);
      if (inv.contratoId) {
        if (!map.has(inv.contratoId)) {
          const condResuelta = inv.contrato
            ? resolveContratoCondicion({
                condiciones: inv.contrato.condiciones,
                cotizacion: inv.contrato.cotizacion,
                cliente: inv.cliente,
              })
            : invCond;
          map.set(inv.contratoId, {
            id: inv.contratoId,
            tipo: 'CONTRATO',
            codigo: inv.contrato?.codigo || `CONTRATO-${inv.contratoId.substring(0, 8)}`,
            cliente: clientData,
            condicionPago: condResuelta.condicionPago,
            plazoCreditoDias: condResuelta.plazoCreditoDias,
            totalPedido: 0,
            totalFacturado: 0,
            totalPagado: 0,
            saldoPendiente: 0,
            estadoCobro: 'NUEVO_POR_COBRAR',
            porcentajeCobrado: 0,
            cortes: [],
            facturas: [],
            reparaciones: [],
            fechaReferencia: inv.fechaEmision || new Date().toISOString(),
          });
        }
        map.get(inv.contratoId)!.facturas.push(inv);
      } else if (inv.cotizacionId) {
        const cotKey = `COT-${inv.cotizacionId}`;
        if (!map.has(cotKey)) {
          map.set(cotKey, {
            id: cotKey,
            tipo: 'COTIZACION',
            codigo: inv.cotizacion?.numeroCotizacion || `COT-${inv.cotizacionId.substring(0, 8)}`,
            cliente: clientData,
            condicionPago: invCond.condicionPago,
            plazoCreditoDias: invCond.plazoCreditoDias,
            totalPedido: 0,
            totalFacturado: 0,
            totalPagado: 0,
            saldoPendiente: 0,
            estadoCobro: 'NUEVO_POR_COBRAR',
            porcentajeCobrado: 0,
            cortes: [],
            facturas: [],
            reparaciones: [],
            fechaReferencia: inv.fechaEmision || new Date().toISOString(),
          });
        }
        map.get(cotKey)!.facturas.push(inv);
      } else {
        const facKey = `FAC-${inv.id}`;
        map.set(facKey, {
          id: facKey,
          tipo: 'ESTANDAR',
          codigo: inv.folio || `FAC-${inv.id.substring(0, 8)}`,
          cliente: clientData,
          condicionPago: invCond.condicionPago,
          plazoCreditoDias: invCond.plazoCreditoDias,
          totalPedido: 0,
          totalFacturado: 0,
          totalPagado: 0,
          saldoPendiente: 0,
          estadoCobro: 'NUEVO_POR_COBRAR',
          porcentajeCobrado: 0,
          cortes: [],
          facturas: [inv],
          reparaciones: [],
          fechaReferencia: inv.fechaEmision || new Date().toISOString(),
        });
      }
    }

    // 3. Asociar reparaciones con daños a los contratos
    for (const ret of damageReturns) {
      const cid = ret.contrato?.id;
      if (cid && map.has(cid)) {
        map.get(cid)!.reparaciones.push(ret);
      }
    }

    // 4. Calcular métricas, ordenar sub-listas y determinar estado de cobro
    const list = Array.from(map.values());
    for (const pedido of list) {
      pedido.cortes.sort((a, b) => a.numeroCorte - b.numeroCorte);
      pedido.facturas.sort(
        (a, b) => new Date(a.fechaEmision).getTime() - new Date(b.fechaEmision).getTime(),
      );

      const facturasActivas = pedido.facturas.filter((f) => f.estado !== 'CANCELADA');
      const totalFacturado = facturasActivas.reduce((acc, f) => acc + (Number(f.total) || 0), 0);
      const totalPagado = facturasActivas.reduce((acc, f) => acc + (Number(f.totalPagado) || 0), 0);
      const saldoFacturado = facturasActivas.reduce((acc, f) => acc + getInvoiceBalance(f), 0);

      const montoCortesPendientes = pedido.cortes
        .filter((c) => c.estado !== 'FACTURADO')
        .reduce((acc, c) => acc + (Number(c.monto) || 0), 0);

      pedido.totalFacturado = Math.round((totalFacturado + Number.EPSILON) * 100) / 100;
      pedido.totalPagado = Math.round((totalPagado + Number.EPSILON) * 100) / 100;
      pedido.totalPedido = Math.round((totalFacturado + montoCortesPendientes + Number.EPSILON) * 100) / 100;
      pedido.saldoPendiente = Math.round((saldoFacturado + montoCortesPendientes + Number.EPSILON) * 100) / 100;

      if (pedido.totalPedido > 0) {
        pedido.porcentajeCobrado = Math.min(100, Math.round((pedido.totalPagado / pedido.totalPedido) * 100));
      } else {
        pedido.porcentajeCobrado = pedido.totalPagado > 0 ? 100 : 0;
      }

      if (pedido.saldoPendiente <= 0 && (pedido.totalPagado > 0 || pedido.totalPedido === 0)) {
        pedido.estadoCobro = 'LIQUIDADO';
        pedido.porcentajeCobrado = 100;
      }

      const todasFacturasPagadas =
        facturasActivas.length > 0 &&
        facturasActivas.every((f) => f.estado === 'PAGADA' || getInvoiceBalance(f) <= 0);
      const todosCortesFacturados =
        pedido.cortes.length === 0 || pedido.cortes.every((c) => c.estado === 'FACTURADO');

      if (todasFacturasPagadas && todosCortesFacturados && pedido.saldoPendiente <= 0) {
        pedido.estadoCobro = 'LIQUIDADO';
      } else if (pedido.condicionPago === 'CREDITO') {
        const tienePagos =
          totalPagado > 0 ||
          facturasActivas.some((f) => f.estado === 'PAGADA' || (Number(f.totalPagado) || 0) > 0);
        pedido.estadoCobro = tienePagos ? 'CREDITO_CORTE_PAGADO' : 'CREDITO_PENDIENTE';
      } else {
        pedido.estadoCobro = 'NUEVO_POR_COBRAR';
      }
    }

    return list.sort((a, b) => new Date(b.fechaReferencia).getTime() - new Date(a.fechaReferencia).getTime());
  }, [contractCortes, invoices, damageReturns]);

  const invoiceStats = useMemo(() => {
    let countNuevas = 0;
    let countCreditoCortes = 0;
    let countPagadas = 0;
    let countAnuladas = 0;
    let totalFacturado = 0;
    let totalCobrado = 0;
    let totalSaldoPendiente = 0;

    for (const inv of invoices) {
      const c = classifyInvoice(inv);
      if (c.isCancelled) {
        countAnuladas++;
        continue;
      }

      totalFacturado += c.total;
      totalCobrado += c.totalPagado;
      if (!c.isPaid) {
        totalSaldoPendiente += c.saldoPendiente;
      }

      if (c.isPaid) {
        countPagadas++;
      } else if (c.isCreditCortes) {
        countCreditoCortes++;
      } else if (c.isNew) {
        countNuevas++;
      }
    }

    return {
      countTotal: invoices.length,
      countActivas: invoices.length - countAnuladas,
      countNuevas,
      countCreditoCortes,
      countPagadas,
      countAnuladas,
      totalFacturado,
      totalCobrado,
      totalSaldoPendiente,
    };
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      const { isPaid, isCreditCortes, isNew } = classifyInvoice(inv);

      if (invoiceSubTab === 'NEW' && !isNew) return false;
      if (invoiceSubTab === 'CREDIT_CORTES' && !isCreditCortes) return false;
      if (invoiceSubTab === 'PAID' && !isPaid) return false;

      if (invoiceCondFilter !== 'ALL' && inv.condicionPago !== invoiceCondFilter) return false;

      if (invoiceSearch.trim()) {
        const query = invoiceSearch.toLowerCase().trim();
        const folioMatch = inv.folio?.toLowerCase().includes(query);
        const reciboMatch = (inv.pagos || []).some((p) => p.numeroRecibo?.toLowerCase().includes(query));
        const clienteMatch = inv.cliente?.nombre?.toLowerCase().includes(query);
        const cotizacionMatch = inv.cotizacion?.numeroCotizacion?.toLowerCase().includes(query);
        const contratoMatch = inv.contrato?.codigo?.toLowerCase().includes(query);
        if (!folioMatch && !reciboMatch && !clienteMatch && !cotizacionMatch && !contratoMatch) {
          return false;
        }
      }

      return true;
    });
  }, [invoices, invoiceSubTab, invoiceCondFilter, invoiceSearch]);

  const handleInvoiceCorteDirect = (corteId: string) => {
    const targetCorte = contractCortes.find((c) => c.id === corteId);
    if (!targetCorte) {
      setBillingNotice({
        type: 'error',
        message: 'No se encontró el corte seleccionado. Actualiza la vista e intenta nuevamente.',
      });
      return;
    }
    setConfirmingCorte(targetCorte);
  };

  const handleConfirmInvoiceCorte = async () => {
    if (!confirmingCorte || isInvoicingCorte) return;
    const corte = confirmingCorte;
    const condResuelta = resolveContratoCondicion(corte.contrato);
    const isContado = condResuelta.condicionPago === 'CONTADO';
    const diasCredito = condResuelta.plazoCreditoDias || 30;

    setIsInvoicingCorte(true);
    try {
      const payload = isContado
        ? { ...FACTURA_CORTE_CONTADO }
        : { ...FACTURA_CORTE_CREDITO_30, plazoCreditoDias: diasCredito };
      const createdInvoice = await invoiceCorte(corte.id, payload);
      setActiveTab('INVOICES');
      const refreshed = await getInvoices();
      setInvoices(refreshed);
      const targetInvoice = refreshed.find((inv) => inv.id === createdInvoice.id) || createdInvoice;

      setConfirmingCorte(null);
      if (isContado) {
        setBillingNotice({
          type: 'success',
          message: `Factura ${targetInvoice.folio} emitida de CONTADO para el Corte #${corte.numeroCorte}. Registra el pago o abre la factura para imprimir.`,
          invoice: targetInvoice,
        });
        handleOpenAbonoModal(targetInvoice);
      } else {
        setBillingNotice({
          type: 'success',
          message: `Factura ${targetInvoice.folio} emitida a CRÉDITO (${diasCredito} días) para el Corte #${corte.numeroCorte}.`,
          invoice: targetInvoice,
        });
        setViewingInvoice(targetInvoice);
      }
      fetchData(false);
    } catch (error: unknown) {
      setConfirmingCorte(null);
      setBillingNotice({
        type: 'error',
        message: serverErrorMessage(error, 'Error al facturar corte de contrato'),
      });
    } finally {
      setIsInvoicingCorte(false);
    }
  };

  const handleOpenAbonoModal = (inv: Factura) => {
    if (inv.estado === 'CANCELADA') return;
    setAbonoInvoice(inv);
    // Sin ruido de coma flotante: 100.10000000000001 daría 400 en el backend (máximo 2 decimales).
    setMontoAbono(montoComoTexto(montoInicialAbono(inv)));
    setMetodoPagoAbono('TRANSFERENCIA');
    setReferenciaAbono('');
    setBancoAbono('110201 - LA FISE 750-100-489');
    setAbonoError(null);
  };

  const handleConfirmAbono = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!abonoInvoice) return;
    setAbonoError(null);
    // Mismos límites y textos que RegisterPaymentDto del backend; el cuerpo no lleva campos fuera del DTO.
    const validacion = validatePayment({
      monto: montoAbono,
      metodo: metodoPagoAbono,
      referencia: referenciaAbono,
      banco: bancoAbono,
    });
    if (!validacion.ok) {
      setAbonoError(validacion.error);
      return;
    }
    setIsSubmittingAbono(true);
    try {
      const result = await registerInvoicePayment(abonoInvoice.id, validacion.payload);
      setAbonoInvoice(null);
      setViewingReceipt({ factura: result.factura, pago: result.pago });
      fetchData(false);
    } catch (err: unknown) {
      setAbonoError(serverErrorMessage(err, 'Error al registrar el abono'));
    } finally {
      setIsSubmittingAbono(false);
    }
  };

  const pendingDamagesCount = useMemo(
    () => damageReturns.filter((retorno) => !retorno.facturaCargo).length,
    [damageReturns],
  );

  const pendingEarlyReturnsCount = useMemo(
    () =>
      earlyReturnSettlements.filter(
        (s) =>
          s.estado === 'PENDIENTE_APROBACION' ||
          (s.estado === 'APROBADA' && Number(s.creditoCliente || 0) > 0 && !s.destinoCredito),
      ).length +
      overtimeReturns.filter((o) => o.controlHoras?.estadoSobretiempo === 'PENDIENTE').length,
    [earlyReturnSettlements, overtimeReturns],
  );

  // Cálculo en vivo para el modal de Registrar Pago
  const abonoLivePreview = useMemo(() => {
    if (!abonoInvoice) return null;
    const saldoActual = getInvoiceBalance(abonoInvoice);
    const halfAmount = Math.round((saldoActual / 2) * 100) / 100;
    const parsed = Number(montoAbono);
    const hasValidPositive = montoAbono.trim() !== '' && Number.isFinite(parsed) && parsed > 0;
    const exceedsSaldo = hasValidPositive && parsed > saldoActual + 0.001;
    const saldoRestante = hasValidPositive
      ? Math.max(0, Math.round((saldoActual - parsed) * 100) / 100)
      : saldoActual;
    const resultingStatus: 'LIQUIDADA' | 'PARCIAL' | null = !hasValidPositive
      ? null
      : saldoRestante <= 0
      ? 'LIQUIDADA'
      : 'PARCIAL';

    return {
      saldoActual,
      halfAmount,
      hasValidPositive,
      exceedsSaldo,
      saldoRestante,
      resultingStatus,
    };
  }, [abonoInvoice, montoAbono]);

  // Condición resuelta para el modal de Confirmar Corte
  const confirmingCorteCondition = useMemo(() => {
    if (!confirmingCorte) return null;
    return resolveContratoCondicion(confirmingCorte.contrato);
  }, [confirmingCorte]);

  if (viewingReceipt) {
    return (
      <ReceiptPrintView
        factura={viewingReceipt.factura}
        pago={viewingReceipt.pago}
        onBack={() => setViewingReceipt(null)}
      />
    );
  }

  if (viewingInvoice) {
    return <InvoicePrintView factura={viewingInvoice} onBack={() => setViewingInvoice(null)} />;
  }

  return (
    <div className="animate-fadeIn w-full space-y-5 pb-10 font-sans">
      {/* Cabecera Corporativa BM */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-[#1D2B4E] text-[#FDC62B] border-b-2 border-[#FDC62B] shadow-2xs shrink-0">
            <Receipt className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[#1D2B4E] tracking-tight leading-tight">
              Facturación y Cobranza
            </h1>
            <p className="text-xs text-[#686B76] truncate">
              Gestión de contratos, emisión de facturas de renta o taller, y control de cobros en C$.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={() => fetchData(false)}
            disabled={isRefreshing || isLoading}
            className="btn-precision-outline text-xs py-2 px-3 cursor-pointer"
            title="Actualizar datos de facturación y saldos"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#1D2B4E] ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Barra de 4 Pestañas Scrollable Horizontal */}
      <div className="bg-white p-1.5 rounded-2xl border border-[#DCE2EC] shadow-2xs">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
          <button
            type="button"
            onClick={() => setActiveTab('ORDERS')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'ORDERS'
                ? 'bg-[#1D2B4E] text-white shadow-2xs'
                : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#F4F6F9]'
            }`}
          >
            <Layers className={`w-3.5 h-3.5 ${activeTab === 'ORDERS' ? 'text-[#FDC62B]' : 'text-[#686B76]'}`} />
            <span>Pedidos y Contratos</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                activeTab === 'ORDERS'
                  ? 'bg-white/15 text-[#FDC62B]'
                  : 'bg-[#EEF2F8] text-[#1D2B4E]'
              }`}
            >
              {pedidos.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('INVOICES')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'INVOICES'
                ? 'bg-[#1D2B4E] text-white shadow-2xs'
                : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#F4F6F9]'
            }`}
          >
            <FileText className={`w-3.5 h-3.5 ${activeTab === 'INVOICES' ? 'text-[#FDC62B]' : 'text-[#686B76]'}`} />
            <span>Facturas Emitidas</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                activeTab === 'INVOICES'
                  ? 'bg-white/15 text-[#FDC62B]'
                  : 'bg-[#EEF2F8] text-[#1D2B4E]'
              }`}
            >
              {invoices.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('DAMAGES')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'DAMAGES'
                ? 'bg-[#1D2B4E] text-white shadow-2xs'
                : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#F4F6F9]'
            }`}
          >
            <Wrench className={`w-3.5 h-3.5 ${activeTab === 'DAMAGES' ? 'text-[#FDC62B]' : 'text-[#686B76]'}`} />
            <span>Fallas por Facturar</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                activeTab === 'DAMAGES'
                  ? 'bg-white/15 text-[#FDC62B]'
                  : pendingDamagesCount > 0
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-[#EEF2F8] text-[#1D2B4E]'
              }`}
            >
              {pendingDamagesCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('EARLY_RETURNS')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'EARLY_RETURNS'
                ? 'bg-[#1D2B4E] text-white shadow-2xs'
                : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#F4F6F9]'
            }`}
          >
            <RotateCcw className={`w-3.5 h-3.5 ${activeTab === 'EARLY_RETURNS' ? 'text-[#FDC62B]' : 'text-[#686B76]'}`} />
            <span>Retornos y Horas Extra</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                activeTab === 'EARLY_RETURNS'
                  ? 'bg-white/15 text-[#FDC62B]'
                  : pendingEarlyReturnsCount > 0
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-[#EEF2F8] text-[#1D2B4E]'
              }`}
            >
              {pendingEarlyReturnsCount}
            </span>
          </button>
        </div>
      </div>

      {/* Banner de Feedback Dismissible (éxito / error al facturar o cobrar) */}
      {billingNotice && (
        <div
          role={billingNotice.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            billingNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            {billingNotice.type === 'success' ? (
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <span className="font-medium leading-relaxed">{billingNotice.message}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            {billingNotice.invoice && (
              <button
                type="button"
                onClick={() => handleOpenInvoice(billingNotice.invoice!)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-xs transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Ver / Imprimir factura
              </button>
            )}
            <button
              type="button"
              onClick={() => setBillingNotice(null)}
              className="p-1 rounded-lg hover:bg-black/5 transition-colors cursor-pointer"
              aria-label="Cerrar notificación"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Alerta de error de carga */}
      {(cortesError || invoicesError || damageError) && !isLoading && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>No se pudieron cargar todos los datos de facturación. Comprueba la conexión con el servidor.</span>
          </div>
          <button
            type="button"
            onClick={() => fetchData()}
            className="font-semibold underline whitespace-nowrap cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Franja Compacta de Tesorería (Bancos y Caja) */}
      {bancosData?.resumen && (
        <div className="bg-white border border-[#DCE2EC] rounded-2xl px-4 py-3 shadow-2xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
              <span className="inline-flex items-center gap-2 font-semibold text-[#1D2B4E]">
                <span className="p-1.5 rounded-lg bg-[#1D2B4E] text-[#FDC62B]">
                  <Landmark className="w-3.5 h-3.5" />
                </span>
                Tesorería (Bancos y Caja)
              </span>
              <span className="font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full tabular-nums">
                Disponible: {formatCurrency(bancosData.resumen.saldoTotalDisponible)}
              </span>
              <span className="text-[#686B76] text-[11px] tabular-nums">
                Bancos:{' '}
                <strong className="text-[#1D2B4E] font-semibold">
                  {formatCurrency(bancosData.resumen.totalBancos)}
                </strong>{' '}
                · Caja:{' '}
                <strong className="text-[#1D2B4E] font-semibold">
                  {formatCurrency(bancosData.resumen.totalCaja)}
                </strong>
              </span>
            </div>

            <button
              type="button"
              onClick={() => setMostrarSaldosBancos((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D2B4E] hover:text-[#14203C] bg-[#F8FAFC] hover:bg-[#EEF2F8] border border-[#DCE2EC] px-2.5 py-1 rounded-lg transition-colors cursor-pointer self-start md:self-center shrink-0"
            >
              <span>{mostrarSaldosBancos ? 'Ocultar cuentas' : 'Ver saldo por cuenta'}</span>
              {mostrarSaldosBancos ? (
                <ChevronUp className="w-3.5 h-3.5 text-[#686B76]" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-[#686B76]" />
              )}
            </button>
          </div>

          {mostrarSaldosBancos && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 mt-3 pt-3 border-t border-[#E5E8EE]">
              {bancosData.cuentas
                .filter(
                  (c) =>
                    c.saldoActual !== 0 ||
                    c.movimientosCount > 0 ||
                    ['110101', '110201', '110203'].includes(c.codigo),
                )
                .map((c) => (
                  <div
                    key={c.codigo}
                    className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE] text-xs"
                  >
                    <div className="font-mono font-semibold text-[#1D2B4E] text-[10px]">{c.codigo}</div>
                    <div className="font-medium text-[#1D2B4E] truncate mt-0.5" title={c.nombre}>
                      {c.nombre}
                    </div>
                    <div
                      className={`font-bold mt-1 tabular-nums ${
                        c.saldoActual < 0 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatCurrency(c.saldoActual)}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Contenido de la Pestaña Activa */}
      <div>
        {isLoading ? (
          <div className="flex flex-col justify-center items-center h-64 bg-white rounded-2xl border border-[#DCE2EC] gap-3">
            <div className="animate-spin rounded-full h-8 w-8 border-2 border-[#1D2B4E] border-t-transparent" />
            <span className="text-xs font-medium text-[#686B76]">Cargando facturación...</span>
          </div>
        ) : activeTab === 'ORDERS' ? (
          <OrdersBillingPanel
            pedidos={pedidos}
            onOpenInvoice={handleOpenInvoice}
            onOpenReceipt={(data) => setViewingReceipt(data)}
            onRegisterPayment={(inv) => handleOpenAbonoModal(inv)}
            onInvoiceCorte={(corteId) => handleInvoiceCorteDirect(corteId)}
            onConsolidateCortes={(pedido) => setConsolidatingPedido(pedido)}
            canManage={canInvoiceDamage}
          />
        ) : activeTab === 'DAMAGES' ? (
          <RepairChargesBillingView
            returns={damageReturns}
            onRefresh={() => fetchData(false)}
            onOpenInvoice={handleOpenInvoice}
            canInvoice={canInvoiceDamage}
          />
        ) : activeTab === 'EARLY_RETURNS' ? (
          <EarlyReturnSettlementsPanel
            settlements={earlyReturnSettlements}
            overtimeReturns={overtimeReturns}
            canManage={canInvoiceDamage}
            onRefresh={() => fetchData(false)}
          />
        ) : (
          <div className="space-y-4">
            {/* KPIs Compactos de Facturas Emitidas */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Facturas Emitidas
                </div>
                <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
                  {invoiceStats.countTotal}
                </div>
                <div className="mt-0.5 text-[11px] text-[#686B76] tabular-nums">
                  {invoiceStats.countPagadas} pagadas
                  {invoiceStats.countAnuladas > 0 ? ` · ${invoiceStats.countAnuladas} anuladas` : ` · ${invoiceStats.countNuevas} nuevas`}
                </div>
              </div>

              <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Total Facturado
                </div>
                <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums truncate">
                  {formatCurrency(invoiceStats.totalFacturado)}
                </div>
                <div className="mt-0.5 text-[11px] text-[#686B76] tabular-nums">
                  {invoiceStats.countActivas} factura(s) vigente(s)
                </div>
              </div>

              <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Total Cobrado
                </div>
                <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-emerald-700 tabular-nums truncate">
                  {formatCurrency(invoiceStats.totalCobrado)}
                </div>
                <div className="mt-0.5 text-[11px] text-[#686B76] tabular-nums">
                  {invoiceStats.totalFacturado > 0
                    ? `${Math.min(100, Math.round((invoiceStats.totalCobrado / invoiceStats.totalFacturado) * 100))}% cobrado`
                    : 'Sin cobros registrados'}
                </div>
              </div>

              <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Saldo Pendiente
                </div>
                <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-amber-700 tabular-nums truncate">
                  {formatCurrency(invoiceStats.totalSaldoPendiente)}
                </div>
                <div className="mt-0.5 text-[11px] text-[#686B76] tabular-nums">
                  {invoiceStats.countCreditoCortes} en crédito con abonos
                </div>
              </div>
            </div>

            {/* Barra de Filtros, Sub-pestañas y Buscador */}
            <div className="bg-white p-3.5 rounded-2xl border border-[#DCE2EC] shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Sub-pestañas */}
              <div className="flex bg-[#F4F6F9] p-1 rounded-xl border border-[#E5E8EE] overflow-x-auto gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setInvoiceSubTab('ALL')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer tabular-nums ${
                    invoiceSubTab === 'ALL'
                      ? 'bg-white text-[#1D2B4E] shadow-2xs border border-[#DCE2EC]'
                      : 'text-[#686B76] hover:text-[#1D2B4E]'
                  }`}
                >
                  Todas ({invoiceStats.countTotal})
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceSubTab('NEW')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer tabular-nums ${
                    invoiceSubTab === 'NEW'
                      ? 'bg-white text-[#1D2B4E] shadow-2xs border border-[#DCE2EC]'
                      : 'text-[#686B76] hover:text-[#1D2B4E]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#1D2B4E]" />
                  Nuevas ({invoiceStats.countNuevas})
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceSubTab('CREDIT_CORTES')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer tabular-nums ${
                    invoiceSubTab === 'CREDIT_CORTES'
                      ? 'bg-white text-amber-700 shadow-2xs border border-[#DCE2EC]'
                      : 'text-[#686B76] hover:text-amber-700'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5 text-amber-600" />
                  Crédito con Abonos ({invoiceStats.countCreditoCortes})
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceSubTab('PAID')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer tabular-nums ${
                    invoiceSubTab === 'PAID'
                      ? 'bg-white text-emerald-700 shadow-2xs border border-[#DCE2EC]'
                      : 'text-[#686B76] hover:text-emerald-700'
                  }`}
                >
                  <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Pagadas ({invoiceStats.countPagadas})
                </button>
              </div>

              {/* Buscador y Pills de Condición */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 lg:justify-end">
                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76]" />
                  <input
                    type="text"
                    placeholder="Buscar folio, recibo, cliente, contrato..."
                    value={invoiceSearch}
                    onChange={(e) => setInvoiceSearch(e.target.value)}
                    className="w-full pl-8 pr-8 py-1.5 text-xs bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-[#1D2B4E] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
                  />
                  {invoiceSearch && (
                    <button
                      type="button"
                      onClick={() => setInvoiceSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                      aria-label="Limpiar búsqueda"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="inline-flex bg-[#F4F6F9] p-0.5 rounded-xl border border-[#E5E8EE] self-start sm:self-auto">
                  {(['ALL', 'CONTADO', 'CREDITO'] as const).map((cond) => (
                    <button
                      key={cond}
                      type="button"
                      onClick={() => setInvoiceCondFilter(cond)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                        invoiceCondFilter === cond
                          ? 'bg-[#1D2B4E] text-white shadow-2xs'
                          : 'text-[#686B76] hover:text-[#1D2B4E]'
                      }`}
                    >
                      {cond === 'ALL' ? 'Todas' : cond === 'CONTADO' ? 'Contado' : 'Crédito'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Vista Dual Responsiva de Facturas Emitidas */}
            {filteredInvoices.length > 0 ? (
              <>
                {/* Escritorio: Tabla de Alta Densidad */}
                <div className="hidden md:block bg-white border border-[#DCE2EC] rounded-2xl shadow-2xs overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] uppercase tracking-wider text-[#686B76] font-semibold">
                          <th className="py-2.5 px-4">Folio / Origen</th>
                          <th className="py-2.5 px-4">Cliente</th>
                          <th className="py-2.5 px-4">Condición</th>
                          <th className="py-2.5 px-4 text-right">Total / Saldo</th>
                          <th className="py-2.5 px-4 text-center">Estado de Cobro</th>
                          <th className="py-2.5 px-4 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E8EE] text-xs">
                        {filteredInvoices.map((inv) => {
                          const {
                            total,
                            totalPagado,
                            saldoPendiente,
                            isCancelled,
                            isPaid,
                            isCreditCortes,
                            isNew,
                            pctPagado,
                          } = classifyInvoice(inv);
                          const isMantenimiento = inv.tipoFactura === 'CARGO_DANOS' || Boolean(inv.devolucionId);
                          const destinationAccounts = Array.from(
                            new Set(
                              (inv.pagos || []).map((p) => {
                                const cta = resolveCuentaDestinoLabel(p.banco, p.metodo);
                                return `${cta.codigo} · ${cta.nombre}`;
                              }),
                            ),
                          );

                          return (
                            <tr
                              key={inv.id}
                              className={`hover:bg-[#F8FAFC] transition-colors ${isCancelled ? 'bg-rose-50/20' : ''}`}
                            >
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono text-xs font-semibold text-[#1D2B4E]">
                                    {inv.folio}
                                  </span>
                                  {isCancelled && (
                                    <span className="text-[10px] font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200 inline-flex items-center gap-1">
                                      <Ban className="w-2.5 h-2.5" /> Anulada
                                    </span>
                                  )}
                                  {isNew && (
                                    <span className="text-[10px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] px-2 py-0.5 rounded-md border border-[#DCE2EC] inline-flex items-center gap-1">
                                      <Sparkles className="w-2.5 h-2.5 text-[#1D2B4E]" /> Nueva
                                    </span>
                                  )}
                                  {isCreditCortes && (
                                    <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 inline-flex items-center gap-1 tabular-nums">
                                      <TrendingUp className="w-2.5 h-2.5" /> Abono ({pctPagado}%)
                                    </span>
                                  )}
                                  {isPaid && (
                                    <span className="text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 inline-flex items-center gap-1">
                                      <CheckCheck className="w-2.5 h-2.5" /> Liquidada
                                    </span>
                                  )}
                                </div>

                                <div className="mt-1 flex flex-wrap gap-1">
                                  {isMantenimiento ? (
                                    <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 inline-flex items-center gap-1">
                                      <Wrench className="w-2.5 h-2.5" /> Mantenimiento (Taller)
                                    </span>
                                  ) : inv.corteNumero || inv.corteId ? (
                                    <span className="text-[10px] font-medium text-[#4A5568] bg-[#F4F6F9] px-2 py-0.5 rounded-md border border-[#E5E8EE]">
                                      Corte #{inv.corteNumero || 1} (Contrato)
                                    </span>
                                  ) : inv.cotizacion ? (
                                    <span className="text-[10px] font-medium text-[#686B76] bg-[#F4F6F9] px-2 py-0.5 rounded-md border border-[#E5E8EE]">
                                      Cotización {inv.cotizacion.numeroCotizacion}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-medium text-[#686B76] bg-[#F4F6F9] px-2 py-0.5 rounded-md border border-[#E5E8EE]">
                                      Estándar
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="py-3 px-4">
                                <div className="font-semibold text-[#1D2B4E]">
                                  {inv.cliente?.nombre || 'Cliente General'}
                                </div>
                                <div className="text-[11px] text-[#686B76] mt-0.5 flex items-center gap-2 flex-wrap tabular-nums">
                                  {inv.contrato?.codigo && <span>Contrato: {inv.contrato.codigo}</span>}
                                  <span>{formatShortDate(inv.fechaEmision)}</span>
                                </div>
                              </td>

                              <td className="py-3 px-4">
                                <span
                                  className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-md border whitespace-nowrap ${
                                    inv.condicionPago === 'CONTADO'
                                      ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                                      : 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC]'
                                  }`}
                                >
                                  {formatCondicionPagoLabel(inv.condicionPago, inv.plazoCreditoDias)}
                                </span>
                              </td>

                              <td className="py-3 px-4 text-right tabular-nums">
                                <div className={`font-bold text-xs ${isCancelled ? 'text-[#686B76] line-through' : 'text-[#1D2B4E]'}`}>
                                  {formatCurrency(total)}
                                </div>
                                {isCancelled ? (
                                  <div className="text-[10px] text-rose-700 font-medium mt-0.5">
                                    Sin saldo exigible
                                  </div>
                                ) : !isPaid ? (
                                  <div className="text-[11px] text-amber-700 font-semibold mt-0.5">
                                    Saldo: {formatCurrency(saldoPendiente)}
                                  </div>
                                ) : null}
                                {totalPagado > 0 && (
                                  <div className="text-[10px] text-emerald-700 font-medium">
                                    Abonado: {formatCurrency(totalPagado)}
                                  </div>
                                )}
                                {destinationAccounts.length > 0 && (
                                  <div className="mt-1 flex flex-wrap justify-end gap-1">
                                    {destinationAccounts.map((label) => (
                                      <span
                                        key={label}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-medium"
                                      >
                                        <Landmark className="w-2.5 h-2.5 shrink-0" />
                                        <span className="truncate max-w-[160px]">{label}</span>
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </td>

                              <td className="py-3 px-4 text-center">
                                {isCancelled ? (
                                  <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 bg-rose-50 text-rose-700 border-rose-200">
                                    <Ban className="w-3 h-3" />
                                    Anulada
                                  </span>
                                ) : isPaid ? (
                                  <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border-emerald-200">
                                    <CheckCircle className="w-3 h-3 text-emerald-600" />
                                    Pagada
                                  </span>
                                ) : inv.estado === 'PAGADA_PARCIAL' || isCreditCortes ? (
                                  <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 bg-amber-50 text-amber-700 border-amber-200">
                                    <Coins className="w-3 h-3 text-amber-600" />
                                    Pago Parcial
                                  </span>
                                ) : inv.estado === 'VENCIDA' ? (
                                  <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 bg-red-50 text-red-700 border-red-200">
                                    <AlertCircle className="w-3 h-3 text-red-600" />
                                    Vencida
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]">
                                    <Clock className="w-3 h-3 text-[#4A5568]" />
                                    Pendiente
                                  </span>
                                )}
                              </td>

                              <td className="py-3 px-4 text-right">
                                <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenInvoice(inv)}
                                    className="btn-precision-outline text-xs py-1.5 px-2.5 cursor-pointer"
                                    title="Ver / Imprimir Factura PDF"
                                  >
                                    <Printer className="w-3.5 h-3.5 text-[#1D2B4E]" /> Ver Factura
                                  </button>

                                  {(inv.pagos || []).map((pago, index) => (
                                    <button
                                      key={pago.id}
                                      type="button"
                                      onClick={() => setViewingReceipt({ factura: inv, pago })}
                                      className="btn-precision-outline text-xs py-1.5 px-2.5 cursor-pointer"
                                      title={`Ver / imprimir recibo ${pago.numeroRecibo ? `N.º ${pago.numeroRecibo}` : `del pago ${index + 1}`}`}
                                    >
                                      <Printer className="w-3.5 h-3.5 text-[#4A5568]" /> Recibo {pago.numeroRecibo || index + 1}
                                    </button>
                                  ))}

                                  {canInvoiceDamage && !isCancelled && !isPaid && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenAbonoModal(inv)}
                                      className="btn-precision-primary text-xs py-1.5 px-2.5 cursor-pointer"
                                      title="Registrar un pago a esta factura"
                                    >
                                      <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" /> Registrar pago
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Móvil: Tarjetas Apiladas Limpias */}
                <div className="md:hidden space-y-3">
                  {filteredInvoices.map((inv) => {
                    const {
                      total,
                      totalPagado,
                      saldoPendiente,
                      isCancelled,
                      isPaid,
                      isCreditCortes,
                      isNew,
                      pctPagado,
                    } = classifyInvoice(inv);
                    const isMantenimiento = inv.tipoFactura === 'CARGO_DANOS' || Boolean(inv.devolucionId);
                    const destinationAccounts = Array.from(
                      new Set(
                        (inv.pagos || []).map((p) => {
                          const cta = resolveCuentaDestinoLabel(p.banco, p.metodo);
                          return `${cta.codigo} · ${cta.nombre}`;
                        }),
                      ),
                    );

                    return (
                      <div
                        key={inv.id}
                        className={`bg-white border rounded-2xl p-4 space-y-3 shadow-2xs ${
                          isCancelled ? 'border-rose-200 bg-rose-50/15' : 'border-[#DCE2EC]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-xs font-semibold text-[#1D2B4E]">
                                {inv.folio}
                              </span>
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md border bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]">
                                {formatCondicionPagoLabel(inv.condicionPago, inv.plazoCreditoDias)}
                              </span>
                              {isNew && (
                                <span className="text-[10px] font-semibold text-[#1D2B4E] bg-[#F8FAFC] px-2 py-0.5 rounded-md border border-[#DCE2EC]">
                                  Nueva
                                </span>
                              )}
                              {isCreditCortes && (
                                <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 tabular-nums">
                                  Abono {pctPagado}%
                                </span>
                              )}
                            </div>
                            <div className="font-semibold text-sm text-[#1D2B4E] truncate">
                              {inv.cliente?.nombre || 'Cliente General'}
                            </div>
                            <div className="text-[11px] text-[#686B76] flex items-center gap-2 flex-wrap tabular-nums">
                              <span>{formatShortDate(inv.fechaEmision)}</span>
                              {inv.contrato?.codigo && <span>· {inv.contrato.codigo}</span>}
                              {isMantenimiento && (
                                <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                                  · <Wrench className="w-3 h-3" /> Taller
                                </span>
                              )}
                              {!isMantenimiento && (inv.corteNumero || inv.corteId) && (
                                <span>· Corte #{inv.corteNumero || 1}</span>
                              )}
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isCancelled ? (
                              <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 bg-rose-50 text-rose-700 border-rose-200">
                                <Ban className="w-3 h-3" /> Anulada
                              </span>
                            ) : isPaid ? (
                              <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border-emerald-200">
                                <CheckCircle className="w-3 h-3 text-emerald-600" /> Pagada
                              </span>
                            ) : inv.estado === 'PAGADA_PARCIAL' || isCreditCortes ? (
                              <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 bg-amber-50 text-amber-700 border-amber-200">
                                <Coins className="w-3 h-3 text-amber-600" /> Pago Parcial
                              </span>
                            ) : inv.estado === 'VENCIDA' ? (
                              <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 bg-red-50 text-red-700 border-red-200">
                                <AlertCircle className="w-3 h-3 text-red-600" /> Vencida
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]">
                                <Clock className="w-3 h-3 text-[#4A5568]" /> Pendiente
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE] text-xs">
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                              Total
                            </div>
                            <div className={`font-bold tabular-nums mt-0.5 ${isCancelled ? 'text-[#686B76] line-through' : 'text-[#1D2B4E]'}`}>
                              {formatCurrency(total)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                              Abonado
                            </div>
                            <div className="font-semibold text-emerald-700 tabular-nums mt-0.5">
                              {formatCurrency(totalPagado)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                              Saldo
                            </div>
                            <div className="font-bold tabular-nums mt-0.5">
                              {isCancelled ? (
                                <span className="text-rose-700 font-medium">Anulada</span>
                              ) : isPaid ? (
                                <span className="text-emerald-700">C$ 0.00</span>
                              ) : (
                                <span className="text-amber-700">{formatCurrency(saldoPendiente)}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {destinationAccounts.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {destinationAccounts.map((label) => (
                              <span
                                key={label}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-medium"
                              >
                                <Landmark className="w-2.5 h-2.5 shrink-0" /> {label}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleOpenInvoice(inv)}
                            className="btn-precision-outline text-xs py-1.5 px-3 flex-1 min-w-[110px] cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5 text-[#1D2B4E]" /> Ver Factura
                          </button>

                          {(inv.pagos || []).map((pago, index) => (
                            <button
                              key={pago.id}
                              type="button"
                              onClick={() => setViewingReceipt({ factura: inv, pago })}
                              className="btn-precision-outline text-xs py-1.5 px-3 cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5 text-[#4A5568]" /> Recibo {pago.numeroRecibo || index + 1}
                            </button>
                          ))}

                          {canInvoiceDamage && !isCancelled && !isPaid && (
                            <button
                              type="button"
                              onClick={() => handleOpenAbonoModal(inv)}
                              className="btn-precision-primary text-xs py-1.5 px-3 flex-1 min-w-[130px] cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" /> Registrar pago
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="text-center py-14 px-4 bg-white border border-[#DCE2EC] rounded-2xl shadow-2xs">
                <Receipt className="w-10 h-10 text-[#686B76] mx-auto mb-3 opacity-70" />
                <h3 className="text-sm font-semibold text-[#1D2B4E]">
                  {invoices.length === 0
                    ? 'No hay facturas emitidas'
                    : 'No se encontraron facturas con los filtros seleccionados'}
                </h3>
                {invoices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setInvoiceSubTab('ALL');
                      setInvoiceSearch('');
                      setInvoiceCondFilter('ALL');
                    }}
                    className="mt-3 btn-precision-outline text-xs py-1.5 px-3 cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal BM de Confirmación para Facturar Corte de Contrato */}
      {confirmingCorte && confirmingCorteCondition && (
        <div
          className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isInvoicingCorte) {
              setConfirmingCorte(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-corte-title"
            className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-2xl max-w-md w-full overflow-hidden max-h-[92vh] flex flex-col"
          >
            {/* Header BM Navy + Gold */}
            <div className="px-5 py-4 bg-[#1D2B4E] border-b-2 border-[#FDC62B] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-xl bg-white/10 text-[#FDC62B] shrink-0">
                  <Receipt className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 id="confirm-corte-title" className="font-bold text-white text-sm leading-tight">
                    Confirmar Facturación de Corte
                  </h3>
                  <p className="text-[11px] text-white/75 truncate">
                    Corte #{confirmingCorte.numeroCorte} · {confirmingCorte.contrato?.codigo}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isInvoicingCorte}
                onClick={() => setConfirmingCorte(null)}
                className="p-1.5 text-white/70 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#686B76]">Cliente</span>
                  <span className="font-semibold text-[#1D2B4E] text-right">
                    {confirmingCorte.contrato?.cliente?.nombre || 'Cliente General'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#686B76]">Contrato</span>
                  <span className="font-mono font-semibold text-[#1D2B4E]">
                    {confirmingCorte.contrato?.codigo}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#686B76]">Número de corte</span>
                  <span className="font-semibold text-[#1D2B4E] tabular-nums">
                    Corte #{confirmingCorte.numeroCorte}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#686B76]">Período</span>
                  <span className="font-medium text-[#1D2B4E] inline-flex items-center gap-1 tabular-nums">
                    <CalendarDays className="w-3.5 h-3.5 text-[#686B76]" />
                    {formatShortDate(confirmingCorte.fechaInicio)} — {formatShortDate(confirmingCorte.fechaFin)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#686B76]">Condición de pago</span>
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${
                      confirmingCorteCondition.condicionPago === 'CONTADO'
                        ? 'bg-[#FEF0C7] text-[#1D2B4E] border-[#FDC62B]/60'
                        : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                    }`}
                  >
                    {formatCondicionPagoLabel(
                      confirmingCorteCondition.condicionPago,
                      confirmingCorteCondition.plazoCreditoDias,
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-[#E5E8EE]">
                  <span className="font-semibold text-[#1D2B4E]">Monto del corte</span>
                  <span className="text-base font-bold text-[#1D2B4E] tabular-nums">
                    {formatCurrency(confirmingCorte.monto)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-[#EEF2F8]/70 border border-[#DCE2EC] px-3.5 py-2.5 text-[11px] text-[#4A5568] leading-relaxed">
                {confirmingCorteCondition.condicionPago === 'CONTADO'
                  ? 'Al emitir esta factura de CONTADO se abrirá inmediatamente la ventana de cobro para registrar el pago y emitir el recibo.'
                  : `La factura se emitirá bajo condición de CRÉDITO (${confirmingCorteCondition.plazoCreditoDias || 30} días) y quedará disponible para impresión y abonos.`}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isInvoicingCorte}
                onClick={() => setConfirmingCorte(null)}
                className="btn-precision-outline text-xs py-2 px-4 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isInvoicingCorte}
                onClick={handleConfirmInvoiceCorte}
                className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5 text-[#FDC62B]" />
                {isInvoicingCorte ? 'Emitiendo factura...' : 'Confirmar y Emitir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal BM: Confirmar Consolidación de Cortes Pendientes en 1 Factura */}
      {consolidatingPedido && (() => {
        const pendientes = consolidatingPedido.cortes.filter((c) => c.estado === 'PENDIENTE');
        const primero = pendientes[0];
        const ultimo = pendientes[pendientes.length - 1];
        const montoTotal = pendientes.reduce((s, c) => s + (Number(c.monto) || 0), 0);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#1D2B4E]/50 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="consolidate-cortes-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && !isConsolidatingCortes) setConsolidatingPedido(null);
            }}
          >
            <div className="bg-white rounded-2xl border border-[#DCE2EC] shadow-2xl w-full max-w-md overflow-hidden">
              <div className="px-5 py-4 bg-[#1D2B4E] border-b-2 border-[#FDC62B] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 rounded-xl bg-white/10 text-[#FDC62B] shrink-0">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 id="consolidate-cortes-title" className="font-bold text-white text-sm leading-tight">
                      Consolidar cortes en 1 sola factura
                    </h3>
                    <p className="text-[11px] text-white/75 truncate">
                      {consolidatingPedido.codigo} · {consolidatingPedido.cliente.nombre}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isConsolidatingCortes}
                  onClick={() => setConsolidatingPedido(null)}
                  className="p-1.5 text-white/70 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                  aria-label="Cerrar modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4 text-xs">
                <p className="text-[#4A5568] leading-relaxed">
                  Se unificarán <strong className="text-[#1D2B4E]">{pendientes.length} cortes pendientes</strong> en un único corte listo para facturar con todo el período y monto consolidado:
                </p>
                <div className="bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl p-3.5 space-y-2 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[#686B76]">Período consolidado</span>
                    <span className="font-semibold text-[#1D2B4E]">
                      {primero ? formatShortDate(primero.fechaInicio) : '—'} — {ultimo ? formatShortDate(ultimo.fechaFin) : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#686B76]">Cortes a unificar</span>
                    <span className="font-semibold text-[#1D2B4E]">
                      {pendientes.map((c) => `#${c.numeroCorte}`).join(' + ')}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[#E5E8EE] text-sm font-bold">
                    <span className="text-[#1D2B4E]">Total consolidado</span>
                    <span className="text-emerald-700">{formatCurrency(montoTotal)}</span>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E5E8EE]">
                  <button
                    type="button"
                    disabled={isConsolidatingCortes}
                    onClick={() => setConsolidatingPedido(null)}
                    className="btn-precision-outline text-xs py-2 px-4 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={isConsolidatingCortes}
                    onClick={handleConfirmConsolidateCortes}
                    className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#FDC62B]" />
                    {isConsolidatingCortes ? 'Consolidando...' : 'Confirmar consolidación'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal BM para Registrar Pago / Abono */}
      {abonoInvoice && abonoLivePreview && (
        <div
          className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmittingAbono) {
              setAbonoInvoice(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="register-payment-title"
            className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-2xl max-w-md w-full overflow-hidden max-h-[92vh] flex flex-col"
          >
            {/* Header BM Navy + Gold */}
            <div className="px-5 py-4 bg-[#1D2B4E] border-b-2 border-[#FDC62B] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-xl bg-white/10 text-[#FDC62B] shrink-0">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 id="register-payment-title" className="font-bold text-white text-sm leading-tight">
                    Registrar Pago
                  </h3>
                  <p className="text-[11px] text-white/75 truncate">
                    {abonoInvoice.folio} · {abonoInvoice.cliente?.nombre}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmittingAbono}
                onClick={() => setAbonoInvoice(null)}
                className="p-1.5 text-white/70 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmAbono} className="p-5 space-y-4 overflow-y-auto">
              {/* Resumen del Saldo */}
              <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#DCE2EC] space-y-1.5 text-xs">
                <div className="flex justify-between text-[#686B76]">
                  <span>Total Factura</span>
                  <span className="font-semibold text-[#1D2B4E] tabular-nums">
                    {formatCurrency(abonoInvoice.total)}
                  </span>
                </div>
                <div className="flex justify-between text-[#686B76]">
                  <span>Abonado Previo</span>
                  <span className="font-semibold text-emerald-700 tabular-nums">
                    {formatCurrency(abonoInvoice.totalPagado || 0)}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-sm pt-2 border-t border-[#E5E8EE]">
                  <span className="text-[#1D2B4E]">Saldo Pendiente</span>
                  <span className="text-amber-700 tabular-nums">
                    {formatCurrency(abonoLivePreview.saldoActual)}
                  </span>
                </div>
              </div>

              {/* Monto a Pagar + Pills rápidas */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-[11px] font-semibold text-[#686B76] uppercase tracking-wider">
                    Monto a Pagar (C$) *
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMontoAbono(montoComoTexto(abonoLivePreview.saldoActual))}
                      className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#EEF2F8] hover:bg-[#1D2B4E] text-[#1D2B4E] hover:text-white border border-[#DCE2EC] transition-colors cursor-pointer"
                    >
                      Saldo total
                    </button>
                    {abonoLivePreview.halfAmount >= 0.01 && (
                      <button
                        type="button"
                        onClick={() => setMontoAbono(montoComoTexto(abonoLivePreview.halfAmount))}
                        className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#F8FAFC] hover:bg-[#1D2B4E] text-[#4A5568] hover:text-white border border-[#DCE2EC] transition-colors cursor-pointer"
                      >
                        50%
                      </button>
                    )}
                  </div>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={abonoLivePreview.saldoActual}
                    value={montoAbono}
                    onChange={(e) => setMontoAbono(e.target.value)}
                    className="precision-input text-sm font-bold tabular-nums pl-9"
                    required
                  />
                  <span className="text-xs font-bold text-emerald-700 absolute left-3 top-1/2 -translate-y-1/2 select-none">
                    C$
                  </span>
                </div>

                {/* Bloque compacto en vivo: Saldo restante y Estado resultante */}
                <div className="mt-2 px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE] flex items-center justify-between gap-2 text-[11px]">
                  <div className="min-w-0">
                    <span className="text-[#686B76]">Saldo restante tras este pago: </span>
                    <span
                      className={`font-bold tabular-nums ${
                        abonoLivePreview.exceedsSaldo
                          ? 'text-red-700'
                          : abonoLivePreview.saldoRestante <= 0
                          ? 'text-emerald-700'
                          : 'text-[#1D2B4E]'
                      }`}
                    >
                      {abonoLivePreview.exceedsSaldo
                        ? 'Supera el saldo'
                        : formatCurrency(abonoLivePreview.saldoRestante)}
                    </span>
                  </div>
                  {abonoLivePreview.resultingStatus && !abonoLivePreview.exceedsSaldo && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                        abonoLivePreview.resultingStatus === 'LIQUIDADA'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {abonoLivePreview.resultingStatus === 'LIQUIDADA' ? 'Liquidada' : 'Pago Parcial'}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-[#686B76] uppercase tracking-wider block mb-1">
                    Método de Pago *
                  </label>
                  <select
                    value={metodoPagoAbono}
                    onChange={(e) => setMetodoPagoAbono(e.target.value)}
                    className="precision-input text-xs font-semibold"
                  >
                    <option value="TRANSFERENCIA">Transferencia Bancaria</option>
                    <option value="EFECTIVO">Efectivo / Caja</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="TARJETA">Tarjeta Débito/Crédito</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-[#686B76] uppercase tracking-wider block mb-1">
                    N° Comprobante / Ref.
                  </label>
                  <input
                    type="text"
                    value={referenciaAbono}
                    onChange={(e) => setReferenciaAbono(e.target.value)}
                    maxLength={LIMITS.pago.referencia}
                    placeholder="Ej. TR-982341"
                    className="precision-input text-xs font-mono font-semibold"
                  />
                </div>
              </div>

              {METODOS_CON_BANCO.includes(metodoPagoAbono) ? (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-[#686B76] uppercase tracking-wider block">
                    Cuenta Bancaria Destino (Contabilidad) *
                  </label>
                  <select
                    value={
                      BANCOS_BM_OPTIONS.some((b) => b.value === bancoAbono)
                        ? bancoAbono
                        : '__CUSTOM__'
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      setBancoAbono(val === '__CUSTOM__' ? '' : val);
                    }}
                    className="precision-input text-xs font-semibold"
                  >
                    {BANCOS_BM_OPTIONS.map((b) => {
                      const live = bancosData?.cuentas.find((c) => c.codigo === b.codigo);
                      return (
                        <option key={b.codigo} value={b.value}>
                          {b.codigo} - {b.nombre}
                          {live ? ` (Saldo: ${formatCurrency(live.saldoActual)})` : ''}
                        </option>
                      );
                    })}
                    <option value="__CUSTOM__">Otro banco / escribir manual...</option>
                  </select>
                  {!BANCOS_BM_OPTIONS.some((b) => b.value === bancoAbono) && (
                    <input
                      type="text"
                      value={bancoAbono}
                      onChange={(e) => setBancoAbono(e.target.value)}
                      maxLength={LIMITS.pago.banco}
                      className="precision-input text-xs font-medium"
                      placeholder="Nombre del banco o cuenta"
                    />
                  )}
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 flex items-center gap-2">
                  <Landmark className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>
                    Este cobro ingresará automáticamente a:{' '}
                    <strong className="font-semibold">
                      {metodoPagoAbono === 'EFECTIVO'
                        ? '110101 - CAJA GENERAL'
                        : '110201 - LA FISE 750-100-489'}
                    </strong>
                  </span>
                </div>
              )}

              {abonoError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{abonoError}</span>
                </div>
              )}

              <div className="pt-3.5 border-t border-[#E5E8EE] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isSubmittingAbono}
                  onClick={() => setAbonoInvoice(null)}
                  className="btn-precision-outline text-xs py-2 px-4 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAbono}
                  className="btn-precision-primary text-xs py-2 px-5 cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" />
                  {isSubmittingAbono ? 'Registrando...' : 'Confirmar Pago'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
