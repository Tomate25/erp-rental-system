import React, { useState, useMemo } from 'react';
import {
  FolderClosed,
  ChevronDown,
  ChevronRight,
  Sparkles,
  TrendingUp,
  CheckCheck,
  Receipt,
  Search,
  Printer,
  CreditCard,
  CalendarDays,
  CheckCircle,
  Coins,
  Wrench,
  Ban,
  Clock,
  AlertCircle,
  X,
  ChevronsUpDown,
  Landmark,
  Layers,
} from 'lucide-react';
import type { Factura, FacturaPago, CorteFacturacionResumen, RetornoConDanos } from '../types/billing.types';
import { formatCurrency } from '../../../shared/utils/formatters';
import { formatCondicionPagoLabel } from '../utils/billing-condition';
import { resolveCuentaDestinoLabel } from '../../../shared/constants/bank-accounts';

export interface PedidoGrupo {
  id: string;
  tipo: 'CONTRATO' | 'COTIZACION' | 'ESTANDAR';
  codigo: string;
  cliente: { id?: string; nombre: string; rfc?: string | null };
  condicionPago: 'CONTADO' | 'CREDITO';
  plazoCreditoDias?: number;
  totalPedido: number;
  totalFacturado: number;
  totalPagado: number;
  saldoPendiente: number;
  estadoCobro: 'NUEVO_POR_COBRAR' | 'CREDITO_CORTE_PAGADO' | 'CREDITO_PENDIENTE' | 'LIQUIDADO';
  porcentajeCobrado: number;
  cortes: CorteFacturacionResumen[];
  facturas: Factura[];
  reparaciones: RetornoConDanos[];
  fechaReferencia: string;
}

interface OrdersBillingPanelProps {
  pedidos: PedidoGrupo[];
  onOpenInvoice: (inv: Factura) => void;
  onOpenReceipt: (data: { factura: Factura; pago: FacturaPago }) => void;
  onRegisterPayment: (inv: Factura) => void;
  onInvoiceCorte: (corteId: string) => void;
  onConsolidateCortes?: (pedido: PedidoGrupo) => void;
  canManage?: boolean;
}

const getSaldoFactura = (inv: Factura): number => {
  const total = Number(inv.total) || 0;
  const totalPagado = Number(inv.totalPagado) || 0;
  return inv.saldoPendiente !== undefined
    ? Number(inv.saldoPendiente) || 0
    : Math.max(0, total - totalPagado);
};

const getFacturaStatus = (inv: Factura) => {
  const saldo = getSaldoFactura(inv);
  const isCancelled = inv.estado === 'CANCELADA';
  const isPaid = !isCancelled && (inv.estado === 'PAGADA' || saldo <= 0);
  const isPartial = !isCancelled && !isPaid && inv.estado === 'PAGADA_PARCIAL';
  const isOverdue = !isCancelled && !isPaid && inv.estado === 'VENCIDA';
  return { saldo, isCancelled, isPaid, isPartial, isOverdue };
};

const InvoiceStatusBadge: React.FC<{ factura: Factura }> = ({ factura }) => {
  const { isCancelled, isPaid, isPartial, isOverdue } = getFacturaStatus(factura);

  if (isCancelled) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold bg-rose-50 text-rose-700 border-rose-200">
        <Ban className="w-2.5 h-2.5" />
        Anulada
      </span>
    );
  }
  if (isPaid) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold bg-emerald-50 text-emerald-700 border-emerald-200">
        <CheckCircle className="w-2.5 h-2.5 text-emerald-600" />
        Pagada
      </span>
    );
  }
  if (isPartial) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold bg-amber-50 text-amber-700 border-amber-200">
        <Coins className="w-2.5 h-2.5 text-amber-600" />
        Abono parcial
      </span>
    );
  }
  if (isOverdue) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold bg-red-50 text-red-700 border-red-200">
        <AlertCircle className="w-2.5 h-2.5 text-red-600" />
        Vencida
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]">
      <Clock className="w-2.5 h-2.5 text-[#4A5568]" />
      Pendiente
    </span>
  );
};

const DestinationAccountsPills: React.FC<{ pagos?: FacturaPago[]; centered?: boolean }> = ({ pagos, centered = false }) => {
  if (!pagos || pagos.length === 0) return null;
  const labels = Array.from(
    new Set(
      pagos.map((p) => {
        const cta = resolveCuentaDestinoLabel(p.banco, p.metodo);
        return `${cta.codigo} · ${cta.nombre}`;
      }),
    ),
  );
  return (
    <div className={`mt-1 flex flex-wrap gap-1 ${centered ? 'justify-center' : 'justify-start'}`}>
      {labels.map((label) => (
        <span
          key={label}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-medium"
        >
          <Landmark className="w-2.5 h-2.5 shrink-0" />
          <span className="truncate max-w-[160px]">{label}</span>
        </span>
      ))}
    </div>
  );
};

export const OrdersBillingPanel: React.FC<OrdersBillingPanelProps> = ({
  pedidos,
  onOpenInvoice,
  onOpenReceipt,
  onRegisterPayment,
  onInvoiceCorte,
  onConsolidateCortes,
  canManage = true,
}) => {
  const [filtroEstado, setFiltroEstado] = useState<'ALL' | 'NEW' | 'CREDIT_CORTES' | 'PAID'>('ALL');
  const [filtroCondicion, setFiltroCondicion] = useState<'ALL' | 'CONTADO' | 'CREDITO'>('ALL');
  const [busqueda, setBusqueda] = useState('');
  const [pedidosExpandidos, setPedidosExpandidos] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setPedidosExpandidos((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const expandAll = () => {
    const all: Record<string, boolean> = {};
    pedidos.forEach((p) => {
      all[p.id] = true;
    });
    setPedidosExpandidos(all);
  };

  const collapseAll = () => {
    const none: Record<string, boolean> = {};
    pedidos.forEach((p) => {
      none[p.id] = false;
    });
    setPedidosExpandidos(none);
  };

  const formatDate = (value?: string) => {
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

  // Contadores y KPIs ejecutivos
  const stats = useMemo(() => {
    let countNuevos = 0;
    let countCreditoCortes = 0;
    let countLiquidados = 0;
    let totalPedidosMonto = 0;
    let totalCobradoMonto = 0;
    let totalSaldoPendiente = 0;
    let cortesListos = 0;

    for (const p of pedidos) {
      totalPedidosMonto += Number(p.totalPedido) || 0;
      totalCobradoMonto += Number(p.totalPagado) || 0;
      totalSaldoPendiente += Number(p.saldoPendiente) || 0;
      cortesListos += p.cortes.filter((c) => c.estado !== 'FACTURADO' && c.disponibleParaFacturar).length;

      if (p.estadoCobro === 'LIQUIDADO') {
        countLiquidados++;
      } else if (p.estadoCobro === 'CREDITO_CORTE_PAGADO') {
        countCreditoCortes++;
      } else {
        countNuevos++;
      }
    }

    const pctGlobal = totalPedidosMonto > 0 ? Math.min(100, Math.round((totalCobradoMonto / totalPedidosMonto) * 100)) : 0;

    return {
      countTotal: pedidos.length,
      countNuevos,
      countCreditoCortes,
      countLiquidados,
      totalPedidosMonto,
      totalCobradoMonto,
      totalSaldoPendiente,
      cortesListos,
      pctGlobal,
    };
  }, [pedidos]);

  // Filtrado
  const pedidosFiltrados = useMemo(() => {
    return pedidos.filter((p) => {
      if (
        filtroEstado === 'NEW' &&
        p.estadoCobro !== 'NUEVO_POR_COBRAR' &&
        p.estadoCobro !== 'CREDITO_PENDIENTE'
      ) {
        return false;
      }
      if (filtroEstado === 'CREDIT_CORTES' && p.estadoCobro !== 'CREDITO_CORTE_PAGADO') return false;
      if (filtroEstado === 'PAID' && p.estadoCobro !== 'LIQUIDADO') return false;

      if (filtroCondicion !== 'ALL' && p.condicionPago !== filtroCondicion) return false;

      if (busqueda.trim()) {
        const q = busqueda.toLowerCase().trim();
        const codigoMatch = p.codigo.toLowerCase().includes(q);
        const clienteMatch = p.cliente.nombre.toLowerCase().includes(q);
        const folioMatch = p.facturas.some((f) => f.folio.toLowerCase().includes(q));
        if (!codigoMatch && !clienteMatch && !folioMatch) return false;
      }

      return true;
    });
  }, [pedidos, filtroEstado, filtroCondicion, busqueda]);

  const anyExpanded = useMemo(
    () => pedidosFiltrados.some((p) => pedidosExpandidos[p.id]),
    [pedidosFiltrados, pedidosExpandidos],
  );

  return (
    <div className="space-y-4">
      {/* KPIs Compactos BM (4 columnas responsivas) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Pedidos y Contratos
          </div>
          <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {stats.countTotal}
          </div>
          <div className="mt-0.5 text-[11px] text-[#686B76] tabular-nums">
            {stats.countNuevos + stats.countCreditoCortes} activos · {stats.countLiquidados} liquidados
          </div>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Total Contratado
          </div>
          <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums truncate">
            {formatCurrency(stats.totalPedidosMonto)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#686B76] tabular-nums">
            {stats.cortesListos > 0
              ? `${stats.cortesListos} corte(s) listo(s) para facturar`
              : 'Cortes y facturas activas'}
          </div>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Cobrado Acumulado
          </div>
          <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-emerald-700 tabular-nums truncate">
            {formatCurrency(stats.totalCobradoMonto)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#686B76] tabular-nums">
            {stats.pctGlobal}% recuperado del total
          </div>
        </div>

        <div className="px-4 py-3 rounded-xl border border-[#DCE2EC] bg-white shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Saldo por Cobrar
          </div>
          <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-amber-700 tabular-nums truncate">
            {formatCurrency(stats.totalSaldoPendiente)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#686B76] tabular-nums">
            {stats.countCreditoCortes} en crédito con cortes pagados
          </div>
        </div>
      </div>

      {/* Barra de Filtros, Sub-pestañas y Búsqueda */}
      <div className="bg-white p-3.5 rounded-2xl border border-[#DCE2EC] shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Pestañas de estado */}
        <div className="flex bg-[#F4F6F9] p-1 rounded-xl border border-[#E5E8EE] overflow-x-auto gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setFiltroEstado('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer tabular-nums ${
              filtroEstado === 'ALL'
                ? 'bg-white text-[#1D2B4E] shadow-2xs border border-[#DCE2EC]'
                : 'text-[#686B76] hover:text-[#1D2B4E]'
            }`}
          >
            Todos ({stats.countTotal})
          </button>
          <button
            type="button"
            onClick={() => setFiltroEstado('NEW')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 tabular-nums ${
              filtroEstado === 'NEW'
                ? 'bg-white text-[#1D2B4E] shadow-2xs border border-[#DCE2EC]'
                : 'text-[#686B76] hover:text-[#1D2B4E]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#1D2B4E]" />
            Por Cobrar ({stats.countNuevos})
          </button>
          <button
            type="button"
            onClick={() => setFiltroEstado('CREDIT_CORTES')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 tabular-nums ${
              filtroEstado === 'CREDIT_CORTES'
                ? 'bg-white text-amber-700 shadow-2xs border border-[#DCE2EC]'
                : 'text-[#686B76] hover:text-amber-700'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 text-amber-600" />
            Crédito con Cortes ({stats.countCreditoCortes})
          </button>
          <button
            type="button"
            onClick={() => setFiltroEstado('PAID')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 tabular-nums ${
              filtroEstado === 'PAID'
                ? 'bg-white text-emerald-700 shadow-2xs border border-[#DCE2EC]'
                : 'text-[#686B76] hover:text-emerald-700'
            }`}
          >
            <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
            Liquidados ({stats.countLiquidados})
          </button>
        </div>

        {/* Buscador, Pills de Condición y Expansión */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 lg:justify-end">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76]" />
            <input
              type="text"
              placeholder="Buscar pedido, contrato, cliente o folio..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="w-full pl-8 pr-8 py-1.5 text-xs bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-[#1D2B4E] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2">
            {/* Pills de condición */}
            <div className="inline-flex bg-[#F4F6F9] p-0.5 rounded-xl border border-[#E5E8EE]">
              {(['ALL', 'CONTADO', 'CREDITO'] as const).map((cond) => (
                <button
                  key={cond}
                  type="button"
                  onClick={() => setFiltroCondicion(cond)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    filtroCondicion === cond
                      ? 'bg-[#1D2B4E] text-white shadow-2xs'
                      : 'text-[#686B76] hover:text-[#1D2B4E]'
                  }`}
                >
                  {cond === 'ALL' ? 'Todas' : cond === 'CONTADO' ? 'Contado' : 'Crédito'}
                </button>
              ))}
            </div>

            {/* Expandir / Colapsar */}
            <button
              type="button"
              onClick={anyExpanded ? collapseAll : expandAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#1D2B4E] bg-white hover:bg-[#F4F6F9] border border-[#DCE2EC] rounded-xl transition-colors cursor-pointer shrink-0"
              title={anyExpanded ? 'Colapsar todos los pedidos' : 'Expandir todos los pedidos'}
            >
              <ChevronsUpDown className="w-3.5 h-3.5 text-[#686B76]" />
              {anyExpanded ? 'Colapsar' : 'Expandir'}
            </button>
          </div>
        </div>
      </div>

      {/* Listado de Pedidos y Contratos */}
      <div className="space-y-3">
        {pedidosFiltrados.map((pedido) => {
          const isExpanded = pedidosExpandidos[pedido.id] ?? false;
          const billedCortesCount = pedido.cortes.filter((c) => c.estado === 'FACTURADO').length;
          const pendingCortesList = pedido.cortes.filter((c) => c.estado === 'PENDIENTE');
          const canConsolidatePending =
            pedido.tipo === 'CONTRATO' &&
            pendingCortesList.length >= 2 &&
            (() => {
              const idxs = pendingCortesList.map((pc) =>
                pedido.cortes.findIndex((c) => c.id === pc.id),
              );
              return idxs.every((idx, i) => i === 0 || idx === idxs[i - 1] + 1);
            })();
          const totalCortesCount = pedido.cortes.length;
          const facturasExtra = pedido.cortes.length > 0
            ? pedido.facturas.filter(
                (f) =>
                  f.estado === 'CANCELADA' ||
                  !pedido.cortes.some(
                    (c) =>
                      c.id === f.corteId ||
                      (f.corteNumero === c.numeroCorte && f.corteNumero !== undefined),
                  ),
              )
            : [];

          return (
            <div
              key={pedido.id}
              className="bg-white border border-[#DCE2EC] rounded-2xl shadow-2xs overflow-hidden transition-colors hover:border-[#1D2B4E]/35"
            >
              {/* Cabecera del Pedido */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => toggleExpand(pedido.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleExpand(pedido.id);
                  }
                }}
                aria-expanded={isExpanded}
                className="p-4 bg-white hover:bg-[#F8FAFC] transition-colors cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="p-2.5 rounded-xl bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] shrink-0 mt-0.5">
                    <FolderClosed className="w-4 h-4" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-[#1D2B4E] text-sm leading-snug">
                        {pedido.cliente.nombre}
                      </h3>

                      <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] px-2 py-0.5 rounded-md border border-[#DCE2EC]">
                        {pedido.codigo}
                      </span>

                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                          pedido.condicionPago === 'CONTADO'
                            ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                            : 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC]'
                        }`}
                      >
                        {formatCondicionPagoLabel(pedido.condicionPago, pedido.plazoCreditoDias)}
                      </span>

                      {pedido.estadoCobro === 'LIQUIDADO' && (
                        <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 inline-flex items-center gap-1">
                          <CheckCheck className="w-3 h-3" /> Liquidado
                        </span>
                      )}
                      {pedido.estadoCobro === 'CREDITO_CORTE_PAGADO' && (
                        <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 inline-flex items-center gap-1">
                          <TrendingUp className="w-3 h-3" /> Crédito · Cortes pagados
                        </span>
                      )}
                      {pedido.estadoCobro === 'CREDITO_PENDIENTE' && (
                        <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 inline-flex items-center gap-1">
                          <Coins className="w-3 h-3" /> Crédito · Por cobrar
                        </span>
                      )}
                      {pedido.estadoCobro === 'NUEVO_POR_COBRAR' && (
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                            pedido.condicionPago === 'CONTADO'
                              ? 'text-[#1D2B4E] bg-[#FEF0C7] border-[#FDC62B]/60'
                              : 'text-amber-700 bg-amber-50 border-amber-200'
                          }`}
                        >
                          <Coins className="w-3 h-3" />
                          {pedido.condicionPago === 'CONTADO'
                            ? 'Contado · Por cobrar'
                            : 'Crédito · Por cobrar'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 text-xs text-[#686B76] mt-1.5 flex-wrap tabular-nums">
                      <span>Emisión: {formatDate(pedido.fechaReferencia)}</span>
                      <span className="text-[#DCE2EC]">•</span>
                      <span>
                        {totalCortesCount > 0
                          ? `${billedCortesCount} de ${totalCortesCount} cortes facturados`
                          : `${pedido.facturas.length} factura(s) emitida(s)`}
                      </span>
                      <span className="text-[#DCE2EC]">•</span>
                      <span className="text-emerald-700 font-semibold">
                        {pedido.porcentajeCobrado}% cobrado
                      </span>
                    </div>

                    {/* Barra de progreso BM Navy / Emerald */}
                    <div className="w-full max-w-md h-1.5 bg-[#E5E8EE] rounded-full overflow-hidden mt-2">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          pedido.porcentajeCobrado >= 100
                            ? 'bg-emerald-600'
                            : 'bg-gradient-to-r from-[#1D2B4E] to-emerald-500'
                        }`}
                        style={{ width: `${pedido.porcentajeCobrado}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Métricas financieras del pedido y botón expandir */}
                <div className="flex items-center justify-between md:justify-end gap-4 sm:gap-5 pt-3 md:pt-0 border-t md:border-t-0 border-[#E5E8EE] shrink-0">
                  <div className="text-left md:text-right">
                    <div className="text-[10px] text-[#686B76] uppercase tracking-wider font-semibold">
                      Total Pedido
                    </div>
                    <div className="font-bold text-[#1D2B4E] text-sm tabular-nums">
                      {formatCurrency(pedido.totalPedido)}
                    </div>
                    {pedido.saldoPendiente > 0 ? (
                      <div className="text-[11px] font-semibold text-amber-700 tabular-nums mt-0.5">
                        Saldo: {formatCurrency(pedido.saldoPendiente)}
                      </div>
                    ) : (
                      <div className="text-[11px] font-semibold text-emerald-700 tabular-nums mt-0.5">
                        Saldado (C$ 0.00)
                      </div>
                    )}
                  </div>

                  <span
                    className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#F4F6F9] rounded-lg transition-colors"
                    aria-hidden="true"
                  >
                    {isExpanded ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
                  </span>
                </div>
              </div>

              {/* Desglose Estructurado de Facturas y Cortes (100% Responsivo) */}
              {isExpanded && (
                <div className="p-3.5 sm:p-4 bg-[#F8FAFC] border-t border-[#E5E8EE] space-y-3">
                  <div className="text-[11px] font-semibold text-[#686B76] uppercase tracking-wider flex flex-wrap items-center justify-between gap-2">
                    <span>Secuencia de facturación y cortes</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {canManage && canConsolidatePending && onConsolidateCortes && (
                        <button
                          type="button"
                          onClick={() => onConsolidateCortes(pedido)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1D2B4E] hover:bg-[#14203C] text-white text-[11px] font-semibold normal-case tracking-normal transition-colors cursor-pointer"
                          title="Unificar los cortes pendientes en uno solo para emitir una única factura consolidada"
                        >
                          <Layers className="w-3.5 h-3.5 text-[#FDC62B]" />
                          Consolidar {pendingCortesList.length} cortes en 1 factura
                        </button>
                      )}
                      <span className="font-normal normal-case tabular-nums">
                        {pedido.facturas.length} factura(s) · {pedido.cortes.length} corte(s)
                      </span>
                    </div>
                  </div>

                  {/* Vista Escritorio: Tabla de alta densidad */}
                  <div className="hidden md:block bg-white rounded-xl border border-[#DCE2EC] overflow-hidden shadow-2xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] uppercase tracking-wider text-[#686B76] font-semibold">
                            <th className="py-2.5 px-3.5">Corte / Folio</th>
                            <th className="py-2.5 px-3.5">Período / Emisión</th>
                            <th className="py-2.5 px-3.5 text-right">Total</th>
                            <th className="py-2.5 px-3.5 text-right">Saldo Pendiente</th>
                            <th className="py-2.5 px-3.5 text-center">Estado de Cobro</th>
                            <th className="py-2.5 px-3.5 text-right">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E8EE]">
                          {pedido.cortes.length > 0 ? (
                            <>
                              {pedido.cortes.map((corte) => {
                                const factura = pedido.facturas.find(
                                  (f) =>
                                    f.estado !== 'CANCELADA' &&
                                    (f.corteId === corte.id ||
                                      (f.corteNumero === corte.numeroCorte &&
                                        f.corteNumero !== undefined)),
                                );
                                const status = factura ? getFacturaStatus(factura) : null;

                                return (
                                  <tr key={corte.id} className="hover:bg-[#F8FAFC] transition-colors">
                                    <td className="py-2.5 px-3.5">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-semibold text-[#1D2B4E] bg-[#EEF2F8] px-2 py-0.5 rounded-md border border-[#DCE2EC] text-[10px] tabular-nums">
                                          Corte #{corte.numeroCorte}
                                        </span>
                                        {factura ? (
                                          <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                            {factura.folio}
                                          </span>
                                        ) : (
                                          <span className="text-[#686B76] text-xs italic">
                                            Sin facturar
                                          </span>
                                        )}
                                      </div>
                                    </td>

                                    <td className="py-2.5 px-3.5 text-[#686B76] whitespace-nowrap text-[11px] tabular-nums">
                                      <span className="inline-flex items-center gap-1">
                                        <CalendarDays className="w-3 h-3 shrink-0" />
                                        {formatDate(corte.fechaInicio)} — {formatDate(corte.fechaFin)}
                                      </span>
                                    </td>

                                    <td className="py-2.5 px-3.5 text-right font-semibold text-[#1D2B4E] tabular-nums">
                                      {formatCurrency(factura ? factura.total : corte.monto)}
                                    </td>

                                    <td className="py-2.5 px-3.5 text-right tabular-nums">
                                      {factura && status ? (
                                        status.isCancelled ? (
                                          <span className="text-rose-700 font-medium">Anulada</span>
                                        ) : status.isPaid ? (
                                          <span className="text-emerald-700 font-semibold">C$ 0.00</span>
                                        ) : (
                                          <span className="text-amber-700 font-semibold">
                                            {formatCurrency(status.saldo)}
                                          </span>
                                        )
                                      ) : (
                                        <span className="text-[#686B76]">
                                          {formatCurrency(corte.monto)}
                                        </span>
                                      )}
                                    </td>

                                    <td className="py-2.5 px-3.5 text-center">
                                      {factura ? (
                                        <>
                                          <InvoiceStatusBadge factura={factura} />
                                          <DestinationAccountsPills pagos={factura.pagos} centered />
                                        </>
                                      ) : corte.disponibleParaFacturar ? (
                                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FEF0C7] text-[#1D2B4E] border border-[#FDC62B]/60">
                                          Listo para facturar
                                        </span>
                                      ) : (
                                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#F4F6F9] text-[#686B76] border border-[#E5E8EE]">
                                          Próximo corte
                                        </span>
                                      )}
                                    </td>

                                    <td className="py-2.5 px-3.5 text-right">
                                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                        {factura && status ? (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => onOpenInvoice(factura)}
                                              className="btn-precision-outline text-xs py-1 px-2.5 cursor-pointer"
                                              title="Ver Factura PDF"
                                            >
                                              <Printer className="w-3.5 h-3.5 text-[#1D2B4E]" /> Ver
                                            </button>

                                            {(factura.pagos || []).map((pago, index) => (
                                              <button
                                                key={pago.id}
                                                type="button"
                                                onClick={() => onOpenReceipt({ factura, pago })}
                                                className="btn-precision-outline text-xs py-1 px-2.5 cursor-pointer"
                                                title={`Ver recibo ${pago.numeroRecibo ? `N.º ${pago.numeroRecibo}` : `de pago ${index + 1}`}`}
                                              >
                                                <Printer className="w-3.5 h-3.5 text-[#4A5568]" /> R#{pago.numeroRecibo || index + 1}
                                              </button>
                                            ))}

                                            {canManage && !status.isCancelled && !status.isPaid && (
                                              <button
                                                type="button"
                                                onClick={() => onRegisterPayment(factura)}
                                                className="btn-precision-primary text-xs py-1 px-2.5 cursor-pointer"
                                                title="Registrar pago a esta factura"
                                              >
                                                <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" /> Cobrar
                                              </button>
                                            )}
                                          </>
                                        ) : corte.disponibleParaFacturar ? (
                                          canManage ? (
                                            <button
                                              type="button"
                                              onClick={() => onInvoiceCorte(corte.id)}
                                              className="btn-precision-primary text-xs py-1 px-2.5 cursor-pointer"
                                              title="Emitir factura para este corte"
                                            >
                                              <Receipt className="w-3.5 h-3.5 text-[#FDC62B]" /> Facturar corte #{corte.numeroCorte}
                                            </button>
                                          ) : (
                                            <span className="text-[11px] text-[#686B76] italic">
                                              Disponible para facturar
                                            </span>
                                          )
                                        ) : (
                                          <span className="text-[11px] text-[#686B76] italic tabular-nums">
                                            Disp. {formatDate(corte.fechaDisponible)}
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}

                              {/* Facturas adicionales no asociadas a cortes (ej. taller / cargo daños) */}
                              {facturasExtra.map((extraInv) => {
                                const status = getFacturaStatus(extraInv);
                                const isMantenimiento = extraInv.tipoFactura === 'CARGO_DANOS' || Boolean(extraInv.devolucionId);

                                return (
                                  <tr key={extraInv.id} className="hover:bg-[#F8FAFC] transition-colors bg-amber-50/20">
                                    <td className="py-2.5 px-3.5">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                                            isMantenimiento
                                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                                              : 'bg-[#F4F6F9] text-[#4A5568] border-[#DCE2EC]'
                                          }`}
                                        >
                                          {isMantenimiento && <Wrench className="w-2.5 h-2.5 text-amber-700" />}
                                          {isMantenimiento ? 'Mantenimiento / Taller' : 'Cargo Extra'}
                                        </span>
                                        <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                          {extraInv.folio}
                                        </span>
                                      </div>
                                    </td>

                                    <td className="py-2.5 px-3.5 text-[#686B76] whitespace-nowrap text-[11px] tabular-nums">
                                      <span className="inline-flex items-center gap-1">
                                        <CalendarDays className="w-3 h-3 shrink-0" />
                                        {formatDate(extraInv.fechaEmision)}
                                      </span>
                                    </td>

                                    <td className="py-2.5 px-3.5 text-right font-semibold text-[#1D2B4E] tabular-nums">
                                      {formatCurrency(extraInv.total)}
                                    </td>

                                    <td className="py-2.5 px-3.5 text-right tabular-nums">
                                      {status.isCancelled ? (
                                        <span className="text-rose-700 font-medium">Anulada</span>
                                      ) : status.isPaid ? (
                                        <span className="text-emerald-700 font-semibold">C$ 0.00</span>
                                      ) : (
                                        <span className="text-amber-700 font-semibold">
                                          {formatCurrency(status.saldo)}
                                        </span>
                                      )}
                                    </td>

                                    <td className="py-2.5 px-3.5 text-center">
                                      <InvoiceStatusBadge factura={extraInv} />
                                      <DestinationAccountsPills pagos={extraInv.pagos} centered />
                                    </td>

                                    <td className="py-2.5 px-3.5 text-right">
                                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                        <button
                                          type="button"
                                          onClick={() => onOpenInvoice(extraInv)}
                                          className="btn-precision-outline text-xs py-1 px-2.5 cursor-pointer"
                                          title="Ver Factura PDF"
                                        >
                                          <Printer className="w-3.5 h-3.5 text-[#1D2B4E]" /> Ver
                                        </button>

                                        {(extraInv.pagos || []).map((pago, index) => (
                                          <button
                                            key={pago.id}
                                            type="button"
                                            onClick={() => onOpenReceipt({ factura: extraInv, pago })}
                                            className="btn-precision-outline text-xs py-1 px-2.5 cursor-pointer"
                                            title={`Ver recibo ${pago.numeroRecibo ? `N.º ${pago.numeroRecibo}` : `de pago ${index + 1}`}`}
                                          >
                                            <Printer className="w-3.5 h-3.5 text-[#4A5568]" /> R#{pago.numeroRecibo || index + 1}
                                          </button>
                                        ))}

                                        {canManage && !status.isCancelled && !status.isPaid && (
                                          <button
                                            type="button"
                                            onClick={() => onRegisterPayment(extraInv)}
                                            className="btn-precision-primary text-xs py-1 px-2.5 cursor-pointer"
                                            title="Registrar cobro a esta factura"
                                          >
                                            <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" /> Cobrar
                                          </button>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </>
                          ) : (
                            /* Sin cortes: facturas directas */
                            pedido.facturas.map((inv) => {
                              const status = getFacturaStatus(inv);
                              const isMantenimiento = inv.tipoFactura === 'CARGO_DANOS' || Boolean(inv.devolucionId);

                              return (
                                <tr key={inv.id} className="hover:bg-[#F8FAFC] transition-colors">
                                  <td className="py-2.5 px-3.5">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      {isMantenimiento && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold bg-amber-50 text-amber-800 border-amber-200">
                                          <Wrench className="w-2.5 h-2.5 text-amber-700" />
                                          Mantenimiento
                                        </span>
                                      )}
                                      <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                        {inv.folio}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3.5 text-[#686B76] text-[11px] tabular-nums">
                                    {formatDate(inv.fechaEmision)}
                                  </td>
                                  <td className="py-2.5 px-3.5 text-right font-semibold text-[#1D2B4E] tabular-nums">
                                    {formatCurrency(inv.total)}
                                  </td>
                                  <td className="py-2.5 px-3.5 text-right tabular-nums">
                                    {status.isCancelled ? (
                                      <span className="text-rose-700 font-medium">Anulada</span>
                                    ) : status.isPaid ? (
                                      <span className="text-emerald-700 font-semibold">C$ 0.00</span>
                                    ) : (
                                      <span className="text-amber-700 font-semibold">
                                        {formatCurrency(status.saldo)}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3.5 text-center">
                                    <InvoiceStatusBadge factura={inv} />
                                    <DestinationAccountsPills pagos={inv.pagos} centered />
                                  </td>
                                  <td className="py-2.5 px-3.5 text-right">
                                    <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                      <button
                                        type="button"
                                        onClick={() => onOpenInvoice(inv)}
                                        className="btn-precision-outline text-xs py-1 px-2.5 cursor-pointer"
                                        title="Ver Factura PDF"
                                      >
                                        <Printer className="w-3.5 h-3.5 text-[#1D2B4E]" /> Ver
                                      </button>
                                      {(inv.pagos || []).map((pago, index) => (
                                        <button
                                          key={pago.id}
                                          type="button"
                                          onClick={() => onOpenReceipt({ factura: inv, pago })}
                                          className="btn-precision-outline text-xs py-1 px-2.5 cursor-pointer"
                                          title={`Ver recibo ${pago.numeroRecibo ? `N.º ${pago.numeroRecibo}` : `de pago ${index + 1}`}`}
                                        >
                                          <Printer className="w-3.5 h-3.5 text-[#4A5568]" /> R#{pago.numeroRecibo || index + 1}
                                        </button>
                                      ))}
                                      {canManage && !status.isCancelled && !status.isPaid && (
                                        <button
                                          type="button"
                                          onClick={() => onRegisterPayment(inv)}
                                          className="btn-precision-primary text-xs py-1 px-2.5 cursor-pointer"
                                          title="Registrar pago a esta factura"
                                        >
                                          <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" /> Cobrar
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Vista Móvil: Tarjetas apiladas responsivas */}
                  <div className="md:hidden space-y-2.5">
                    {pedido.cortes.length > 0 ? (
                      <>
                        {pedido.cortes.map((corte) => {
                          const factura = pedido.facturas.find(
                            (f) =>
                              f.estado !== 'CANCELADA' &&
                              (f.corteId === corte.id ||
                                (f.corteNumero === corte.numeroCorte &&
                                  f.corteNumero !== undefined)),
                          );
                          const status = factura ? getFacturaStatus(factura) : null;

                          return (
                            <div
                              key={corte.id}
                              className="rounded-xl border border-[#DCE2EC] bg-white p-3.5 space-y-2.5 shadow-2xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="space-y-1 min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-semibold text-[#1D2B4E] bg-[#EEF2F8] px-2 py-0.5 rounded-md border border-[#DCE2EC] text-[10px] tabular-nums">
                                      Corte #{corte.numeroCorte}
                                    </span>
                                    {factura ? (
                                      <span className="font-mono text-xs font-semibold text-[#1D2B4E]">
                                        {factura.folio}
                                      </span>
                                    ) : (
                                      <span className="text-[#686B76] text-xs italic">Sin facturar</span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-[#686B76] flex items-center gap-1 tabular-nums">
                                    <CalendarDays className="w-3 h-3 shrink-0" />
                                    {formatDate(corte.fechaInicio)} — {formatDate(corte.fechaFin)}
                                  </div>
                                </div>

                                <div className="shrink-0">
                                  {factura ? (
                                    <InvoiceStatusBadge factura={factura} />
                                  ) : corte.disponibleParaFacturar ? (
                                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FEF0C7] text-[#1D2B4E] border border-[#FDC62B]/60">
                                      Listo
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#F4F6F9] text-[#686B76] border border-[#E5E8EE]">
                                      Próximo
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE] text-xs">
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider font-semibold text-[#686B76]">
                                    Total
                                  </div>
                                  <div className="font-bold text-[#1D2B4E] tabular-nums">
                                    {formatCurrency(factura ? factura.total : corte.monto)}
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="text-[10px] uppercase tracking-wider font-semibold text-[#686B76]">
                                    Saldo
                                  </div>
                                  <div className="tabular-nums font-bold">
                                    {factura && status ? (
                                      status.isCancelled ? (
                                        <span className="text-rose-700 font-medium">Anulada</span>
                                      ) : status.isPaid ? (
                                        <span className="text-emerald-700">C$ 0.00</span>
                                      ) : (
                                        <span className="text-amber-700">{formatCurrency(status.saldo)}</span>
                                      )
                                    ) : (
                                      <span className="text-[#686B76] font-medium">{formatCurrency(corte.monto)}</span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {factura && <DestinationAccountsPills pagos={factura.pagos} />}

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                {factura && status ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => onOpenInvoice(factura)}
                                      className="btn-precision-outline text-xs py-1.5 px-3 flex-1 min-w-[100px] cursor-pointer"
                                    >
                                      <Printer className="w-3.5 h-3.5 text-[#1D2B4E]" /> Ver Factura
                                    </button>
                                    {(factura.pagos || []).map((pago, index) => (
                                      <button
                                        key={pago.id}
                                        type="button"
                                        onClick={() => onOpenReceipt({ factura, pago })}
                                        className="btn-precision-outline text-xs py-1.5 px-3 cursor-pointer"
                                      >
                                        <Printer className="w-3.5 h-3.5 text-[#4A5568]" /> R#{pago.numeroRecibo || index + 1}
                                      </button>
                                    ))}
                                    {canManage && !status.isCancelled && !status.isPaid && (
                                      <button
                                        type="button"
                                        onClick={() => onRegisterPayment(factura)}
                                        className="btn-precision-primary text-xs py-1.5 px-3 flex-1 min-w-[110px] cursor-pointer"
                                      >
                                        <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" /> Cobrar
                                      </button>
                                    )}
                                  </>
                                ) : corte.disponibleParaFacturar ? (
                                  canManage ? (
                                    <button
                                      type="button"
                                      onClick={() => onInvoiceCorte(corte.id)}
                                      className="btn-precision-primary text-xs py-2 px-3 w-full cursor-pointer"
                                    >
                                      <Receipt className="w-3.5 h-3.5 text-[#FDC62B]" /> Facturar corte #{corte.numeroCorte}
                                    </button>
                                  ) : (
                                    <span className="text-[11px] text-[#686B76] italic">
                                      Disponible para facturar
                                    </span>
                                  )
                                ) : (
                                  <span className="text-[11px] text-[#686B76] italic tabular-nums">
                                    Disponible a partir del {formatDate(corte.fechaDisponible)}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        {/* Móvil: Cargos Extra / Taller */}
                        {facturasExtra.map((extraInv) => {
                          const status = getFacturaStatus(extraInv);
                          const isMantenimiento = extraInv.tipoFactura === 'CARGO_DANOS' || Boolean(extraInv.devolucionId);

                          return (
                            <div
                              key={extraInv.id}
                              className="rounded-xl border border-amber-200/80 bg-white p-3.5 space-y-2.5 shadow-2xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="space-y-1 min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                                        isMantenimiento
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : 'bg-[#F4F6F9] text-[#4A5568] border-[#DCE2EC]'
                                      }`}
                                    >
                                      {isMantenimiento && <Wrench className="w-2.5 h-2.5 text-amber-700" />}
                                      {isMantenimiento ? 'Mantenimiento / Taller' : 'Cargo Extra'}
                                    </span>
                                    <span className="font-mono text-xs font-semibold text-[#1D2B4E]">
                                      {extraInv.folio}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[#686B76] flex items-center gap-1 tabular-nums">
                                    <CalendarDays className="w-3 h-3 shrink-0" />
                                    {formatDate(extraInv.fechaEmision)}
                                  </div>
                                </div>
                                <InvoiceStatusBadge factura={extraInv} />
                              </div>

                              <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE] text-xs">
                                <div>
                                  <div className="text-[10px] uppercase tracking-wider font-semibold text-[#686B76]">
                                    Total
                                  </div>
                                  <div className="font-bold text-[#1D2B4E] tabular-nums">
                                    {formatCurrency(extraInv.total)}
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="text-[10px] uppercase tracking-wider font-semibold text-[#686B76]">
                                    Saldo
                                  </div>
                                  <div className="tabular-nums font-bold">
                                    {status.isCancelled ? (
                                      <span className="text-rose-700 font-medium">Anulada</span>
                                    ) : status.isPaid ? (
                                      <span className="text-emerald-700">C$ 0.00</span>
                                    ) : (
                                      <span className="text-amber-700">{formatCurrency(status.saldo)}</span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <DestinationAccountsPills pagos={extraInv.pagos} />

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => onOpenInvoice(extraInv)}
                                  className="btn-precision-outline text-xs py-1.5 px-3 flex-1 min-w-[100px] cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5 text-[#1D2B4E]" /> Ver Factura
                                </button>
                                {(extraInv.pagos || []).map((pago, index) => (
                                  <button
                                    key={pago.id}
                                    type="button"
                                    onClick={() => onOpenReceipt({ factura: extraInv, pago })}
                                    className="btn-precision-outline text-xs py-1.5 px-3 cursor-pointer"
                                  >
                                    <Printer className="w-3.5 h-3.5 text-[#4A5568]" /> R#{pago.numeroRecibo || index + 1}
                                  </button>
                                ))}
                                {canManage && !status.isCancelled && !status.isPaid && (
                                  <button
                                    type="button"
                                    onClick={() => onRegisterPayment(extraInv)}
                                    className="btn-precision-primary text-xs py-1.5 px-3 flex-1 min-w-[110px] cursor-pointer"
                                  >
                                    <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" /> Cobrar
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </>
                    ) : (
                      /* Móvil: Facturas Directas */
                      pedido.facturas.map((inv) => {
                        const status = getFacturaStatus(inv);
                        const isMantenimiento = inv.tipoFactura === 'CARGO_DANOS' || Boolean(inv.devolucionId);

                        return (
                          <div
                            key={inv.id}
                            className="rounded-xl border border-[#DCE2EC] bg-white p-3.5 space-y-2.5 shadow-2xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {isMantenimiento && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold bg-amber-50 text-amber-800 border-amber-200">
                                      <Wrench className="w-2.5 h-2.5 text-amber-700" />
                                      Mantenimiento
                                    </span>
                                  )}
                                  <span className="font-mono text-xs font-semibold text-[#1D2B4E]">
                                    {inv.folio}
                                  </span>
                                </div>
                                <div className="text-[11px] text-[#686B76] flex items-center gap-1 tabular-nums">
                                  <CalendarDays className="w-3 h-3 shrink-0" />
                                  {formatDate(inv.fechaEmision)}
                                </div>
                              </div>
                              <InvoiceStatusBadge factura={inv} />
                            </div>

                            <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE] text-xs">
                              <div>
                                <div className="text-[10px] uppercase tracking-wider font-semibold text-[#686B76]">
                                  Total
                                </div>
                                <div className="font-bold text-[#1D2B4E] tabular-nums">
                                  {formatCurrency(inv.total)}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="text-[10px] uppercase tracking-wider font-semibold text-[#686B76]">
                                  Saldo
                                </div>
                                <div className="tabular-nums font-bold">
                                  {status.isCancelled ? (
                                    <span className="text-rose-700 font-medium">Anulada</span>
                                  ) : status.isPaid ? (
                                    <span className="text-emerald-700">C$ 0.00</span>
                                  ) : (
                                    <span className="text-amber-700">{formatCurrency(status.saldo)}</span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <DestinationAccountsPills pagos={inv.pagos} />

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => onOpenInvoice(inv)}
                                className="btn-precision-outline text-xs py-1.5 px-3 flex-1 min-w-[100px] cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5 text-[#1D2B4E]" /> Ver Factura
                              </button>
                              {(inv.pagos || []).map((pago, index) => (
                                <button
                                  key={pago.id}
                                  type="button"
                                  onClick={() => onOpenReceipt({ factura: inv, pago })}
                                  className="btn-precision-outline text-xs py-1.5 px-3 cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5 text-[#4A5568]" /> R#{pago.numeroRecibo || index + 1}
                                </button>
                              ))}
                              {canManage && !status.isCancelled && !status.isPaid && (
                                <button
                                  type="button"
                                  onClick={() => onRegisterPayment(inv)}
                                  className="btn-precision-primary text-xs py-1.5 px-3 flex-1 min-w-[110px] cursor-pointer"
                                >
                                  <CreditCard className="w-3.5 h-3.5 text-[#FDC62B]" /> Cobrar
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {pedidosFiltrados.length === 0 && (
          <div className="text-center py-14 px-4 bg-white border border-[#DCE2EC] rounded-2xl shadow-2xs">
            <Receipt className="w-10 h-10 text-[#686B76] mx-auto mb-3 opacity-70" />
            <h3 className="text-sm font-semibold text-[#1D2B4E]">
              {pedidos.length === 0
                ? 'No hay pedidos ni contratos registrados'
                : 'No se encontraron pedidos con los filtros seleccionados'}
            </h3>
            {pedidos.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setFiltroEstado('ALL');
                  setFiltroCondicion('ALL');
                  setBusqueda('');
                }}
                className="mt-3 btn-precision-outline text-xs py-1.5 px-3 cursor-pointer"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
