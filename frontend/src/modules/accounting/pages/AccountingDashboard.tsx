import React, { useState, useEffect, useCallback } from 'react';
import {
  getCuentasPorCobrar,
  getCuentasPorPagar,
  getEstadoResultados,
  getBalanceGeneral,
} from '../services/accounting.api';
import { markInvoiceAsPaid } from '../../billing/services/billing.api';
import { cxcApi } from '../../cxc/services/cxc.api';
import {
  exportAccountingEstadosFinancierosExcel,
  exportTodosEstadosCuentaExcel,
} from '../../cxc/services/export-estado-cuenta.service';
import {
  Calculator,
  AlertCircle,
  CheckCircle2,
  CreditCard,
  BookOpen,
  Scale,
  FileSpreadsheet,
  Layers,
  TrendingUp,
  Landmark,
  Package,
  Database,
  FileCheck2,
  RefreshCw,
  Building2,
  Download,
  X,
  Archive,
} from 'lucide-react';
import { CatalogoCuentasTab } from '../components/CatalogoCuentasTab';
import { BalanzaComprobacionTab } from '../components/BalanzaComprobacionTab';
import { LibroDiarioTab } from '../components/LibroDiarioTab';
import { QuickBooksExportTab } from '../components/QuickBooksExportTab';
import { SaldosInicialesTab } from '../components/SaldosInicialesTab';
import { AsientosContablesTab } from '../components/AsientosContablesTab';
import { BancosCuentasTab } from '../components/BancosCuentasTab';
import { CierresContablesTab } from '../components/CierresContablesTab';
import {
  readTabFromUrl,
  syncTabToUrl,
} from '../../../shared/utils/module-navigation';

const ACCOUNTING_TABS = [
  'CATALOGO',
  'SALDOS_INICIALES',
  'ASIENTOS',
  'BANCOS',
  'BALANZA',
  'DIARIO',
  'QUICKBOOKS',
  'CXC',
  'CXP',
  'PL',
  'BALANCE',
  'CIERRES',
] as const;
type AccountingTab = (typeof ACCOUNTING_TABS)[number];

interface PayModalInvoice {
  id: string;
  folio: string;
  clienteNombre: string;
  saldoPendiente: number;
}

export const AccountingDashboard: React.FC = () => {
  const [activeTab, setActiveTabState] = useState<AccountingTab>(() =>
    readTabFromUrl(ACCOUNTING_TABS, 'CATALOGO'),
  );
  const setActiveTab = (tab: AccountingTab) => {
    setActiveTabState(tab);
    syncTabToUrl(tab);
  };

  const [cxcData, setCxcData] = useState<any>({
    resumenGlobal: {
      totalFacturado: 0,
      totalCobrado: 0,
      totalPendiente: 0,
      totalVencido: 0,
    },
    clientes: [],
  });
  const [cxpData, setCxpData] = useState<any>({
    resumenGlobal: {
      totalGastosMantenimiento: 0,
      totalPendientePago: 0,
      totalPagado: 0,
    },
    cuentasPorPagar: [],
  });
  const [plData, setPlData] = useState<any>({
    periodo: 'Ejercicio Fiscal Actual',
    ingresos: {
      totalIngresosBrutos: 0,
      facturacionAlquiler: 0,
      cargosPorDanio: 0,
      subtotalSinIva: 0,
      ivaRecaudado: 0,
    },
    costosOperativos: {
      mantenimientoYRepuestos: 0,
      gastosAdministrativos: 0,
    },
    indicadoresFinancieros: {
      utilidadBruta: 0,
      utilidadNeta: 0,
      margenUtilidadNetaPorcentaje: 0,
    },
  });
  const [balanceData, setBalanceData] = useState<any>({
    fechaCorte: new Date().toISOString(),
    equilibrioContable: true,
    activos: {
      corrientes: {
        efectivoYBancos: 0,
        cuentasPorCobrar: 0,
        depositosGarantiaCustodiados: 0,
        totalActivoCorriente: 0,
      },
      noCorrientes: { flotaMaquinariaYEquipos: 0, totalActivoNoCorriente: 0 },
      totalActivos: 0,
    },
    pasivos: {
      corrientes: {
        cuentasPorPagar: 0,
        garantiasPorDevolver: 0,
        totalPasivos: 0,
      },
    },
    patrimonio: { capitalContableYUtilidades: 0, totalPatrimonio: 0 },
  });

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingStatements, setDownloadingStatements] = useState(false);
  const [payModalInvoice, setPayModalInvoice] =
    useState<PayModalInvoice | null>(null);
  const [payingInvoice, setPayingInvoice] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleDescargarEstadosCuentaTodos = async () => {
    setDownloadingStatements(true);
    setActionFeedback(null);
    try {
      const payload = await cxcApi.getTodosEstadosCuenta({
        moneda: 'NIO',
        soloConMovimientos: false,
      });
      await exportTodosEstadosCuentaExcel(payload);
      setActionFeedback({
        type: 'success',
        message: 'Estados de cuenta exportados correctamente a Excel.',
      });
    } catch (err) {
      console.error('Error descargando estados de cuenta:', err);
      setActionFeedback({
        type: 'error',
        message: 'No se pudieron descargar los estados de cuenta.',
      });
    } finally {
      setDownloadingStatements(false);
    }
  };

  const handleDescargarEstadosFinancieros = async () => {
    setDownloadingStatements(true);
    setActionFeedback(null);
    try {
      await exportAccountingEstadosFinancierosExcel({
        cxcData,
        cxpData,
        plData,
        balanceData,
      });
      setActionFeedback({
        type: 'success',
        message: 'Estados financieros exportados correctamente a Excel.',
      });
    } catch (err) {
      console.error('Error descargando estados financieros:', err);
      setActionFeedback({
        type: 'error',
        message: 'No se pudieron descargar los estados financieros.',
      });
    } finally {
      setDownloadingStatements(false);
    }
  };

  const loadFinancialData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const results = await Promise.allSettled([
        getCuentasPorCobrar(),
        getCuentasPorPagar(),
        getEstadoResultados(),
        getBalanceGeneral(),
      ]);

      if (results[0].status === 'fulfilled' && results[0].value)
        setCxcData(results[0].value);
      if (results[1].status === 'fulfilled' && results[1].value)
        setCxpData(results[1].value);
      if (results[2].status === 'fulfilled' && results[2].value)
        setPlData(results[2].value);
      if (results[3].status === 'fulfilled' && results[3].value)
        setBalanceData(results[3].value);
    } catch (err: any) {
      console.error(err);
      setError('Error al cargar la información financiera y contable.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFinancialData();
  }, [loadFinancialData]);

  useEffect(() => {
    if (!payModalInvoice) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !payingInvoice) {
        setPayModalInvoice(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [payModalInvoice, payingInvoice]);

  const handleConfirmPayInvoice = async () => {
    if (!payModalInvoice) return;
    setPayingInvoice(true);
    setActionFeedback(null);
    try {
      await markInvoiceAsPaid(payModalInvoice.id);
      const folio = payModalInvoice.folio;
      setPayModalInvoice(null);
      await loadFinancialData();
      setActionFeedback({
        type: 'success',
        message: `Cobro de factura ${folio} registrado y sincronizado en libros contables.`,
      });
    } catch {
      setActionFeedback({
        type: 'error',
        message:
          'Error al registrar el cobro de la factura. Verifica la conexión e intenta de nuevo.',
      });
    } finally {
      setPayingInvoice(false);
    }
  };

  const formatCurrency = (amount: number) => {
    const val = isNaN(Number(amount)) ? 0 : Number(amount);
    return `C$ ${val.toLocaleString('es-NI', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'Sin fecha';
    return new Date(dateStr).toLocaleDateString('es-NI', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const isFinancialAuxTab = ['CXC', 'CXP', 'PL', 'BALANCE'].includes(activeTab);

  const primaryTabs: Array<{
    id: AccountingTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'CATALOGO', label: 'Catálogo BM (119 Cuentas)', icon: BookOpen },
    { id: 'SALDOS_INICIALES', label: 'Datos Iniciales', icon: Database },
    { id: 'ASIENTOS', label: 'Comprobantes / Asientos', icon: FileCheck2 },
    { id: 'BANCOS', label: 'Bancos y Caja', icon: Building2 },
    { id: 'BALANZA', label: 'Balanza de Comprobación', icon: Scale },
    { id: 'DIARIO', label: 'Libro Diario', icon: Layers },
    { id: 'QUICKBOOKS', label: 'QuickBooks Export', icon: FileSpreadsheet },
  ];

  const auxiliaryTabs: Array<{
    id: AccountingTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'CXC', label: 'CxC Clientes', icon: CreditCard },
    { id: 'CXP', label: 'CxP Flota', icon: Package },
    { id: 'PL', label: 'P&L', icon: TrendingUp },
    { id: 'BALANCE', label: 'Balance', icon: Landmark },
    { id: 'CIERRES', label: 'Cierres e Histórico', icon: Archive },
  ];

  return (
    <div className="w-full space-y-4 pb-10 font-sans antialiased">
      {/* Header Corporativo BM */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl px-5 py-4 shadow-2xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#1D2B4E] flex items-center justify-center shrink-0 shadow-2xs">
            <Calculator className="w-5 h-5 text-[#FDC62B]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight text-[#1D2B4E] truncate">
              Módulo Contable & Facturación Fiscal
            </h2>
            <p className="text-xs text-[#686B76] truncate">
              BM Construcciones S.A. · Catálogo Oficial BM (119 Cuentas) · Datos Iniciales · Balanza Dinámica · Libro Diario · QuickBooks
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadFinancialData}
            disabled={isLoading}
            title="Sincronizar libros contables y estados financieros"
            className="btn-precision-outline py-2 px-3 text-xs cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#1D2B4E] ${isLoading ? 'animate-spin' : ''}`}
            />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={handleDescargarEstadosFinancieros}
            disabled={downloadingStatements || isLoading}
            title="Exportar CxC, CxP, P&L y Balance General a Excel"
            className="btn-precision-primary py-2 px-3.5 text-xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#FDC62B]" />
            <span>
              {downloadingStatements
                ? 'Generando Excel...'
                : 'Estados Financieros (Excel)'}
            </span>
          </button>
        </div>
      </div>

      {/* Feedback Banner Global */}
      {actionFeedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            )}
            <span>{actionFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            title="Cerrar notificación"
            className="p-1 rounded-lg hover:bg-black/5 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Barra de Navegación por Pestañas BM */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl p-2 shadow-2xs flex flex-col xl:flex-row xl:items-center gap-2">
        {/* Grupo 1: Libros Principales y Operación Contable */}
        <div className="flex flex-wrap items-center gap-1 flex-1">
          {primaryTabs.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                  isActive
                    ? 'bg-[#1D2B4E] text-white shadow-2xs'
                    : 'text-[#4A5568] hover:text-[#1D2B4E] hover:bg-[#F4F6F9]'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActive ? 'text-[#FDC62B]' : 'text-[#686B76]'
                  }`}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Separador */}
        <div className="hidden xl:block w-px h-7 bg-[#E5E8EE]" />
        <div className="xl:hidden h-px w-full bg-[#E5E8EE]" />

        {/* Grupo 2: Auxiliares y Estados Financieros */}
        <div className="flex flex-wrap items-center gap-1 shrink-0">
          {auxiliaryTabs.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                  isActive
                    ? 'bg-[#1D2B4E] text-white shadow-2xs'
                    : 'text-[#4A5568] hover:text-[#1D2B4E] hover:bg-[#F4F6F9]'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActive ? 'text-[#FDC62B]' : 'text-[#686B76]'
                  }`}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Contenido según pestaña activa */}
      {activeTab === 'CATALOGO' && <CatalogoCuentasTab />}

      {activeTab === 'SALDOS_INICIALES' && (
        <SaldosInicialesTab onSaldosActualizados={loadFinancialData} />
      )}

      {activeTab === 'ASIENTOS' && (
        <AsientosContablesTab onAsientoRegistrado={loadFinancialData} />
      )}

      {activeTab === 'BANCOS' && <BancosCuentasTab />}

      {activeTab === 'BALANZA' && <BalanzaComprobacionTab />}

      {activeTab === 'DIARIO' && <LibroDiarioTab />}

      {activeTab === 'QUICKBOOKS' && <QuickBooksExportTab />}

      {activeTab === 'CIERRES' && <CierresContablesTab />}

      {/* Auxiliares Financieros (CxC, CxP, P&L, Balance) */}
      {isFinancialAuxTab &&
        (isLoading ? (
          <div className="bg-white border border-[#DCE2EC] rounded-xl p-12 text-center shadow-2xs">
            <div className="w-8 h-8 border-[3px] border-[#1D2B4E] border-t-[#FDC62B] rounded-full animate-spin mx-auto mb-3" />
            <p className="text-xs font-medium text-[#686B76]">
              Procesando libros contables y partidas financieras...
            </p>
          </div>
        ) : error ? (
          <div className="p-4 bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadFinancialData}
              className="btn-precision-outline py-1.5 px-3 text-xs cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reintentar</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* TAB: CUENTAS POR COBRAR (CxC) */}
            {activeTab === 'CXC' && (
              <div className="space-y-4">
                {/* KPIs CxC */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                      Total Facturado Emitido
                    </span>
                    <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
                      {formatCurrency(cxcData.resumenGlobal?.totalFacturado)}
                    </span>
                    <span className="text-[11px] text-[#686B76]">
                      Facturación acumulada en libros
                    </span>
                  </div>

                  <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 block">
                      Total Cobrado Real
                    </span>
                    <span className="text-lg sm:text-xl font-bold tracking-tight text-emerald-700 tabular-nums block mt-0.5">
                      {formatCurrency(cxcData.resumenGlobal?.totalCobrado)}
                    </span>
                    <span className="text-[11px] text-[#686B76]">
                      Recuperación aplicada en caja
                    </span>
                  </div>

                  <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E] block">
                      Saldo Pendiente por Cobrar
                    </span>
                    <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
                      {formatCurrency(cxcData.resumenGlobal?.totalPendiente)}
                    </span>
                    <span className="text-[11px] text-[#686B76]">
                      Cartera vigente + vencida
                    </span>
                  </div>

                  <div className="bg-red-50/50 px-4 py-3 rounded-xl border border-red-200 shadow-2xs">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-red-700 block">
                      Facturas Vencidas
                    </span>
                    <span className="text-lg sm:text-xl font-bold tracking-tight text-red-700 tabular-nums block mt-0.5">
                      {formatCurrency(cxcData.resumenGlobal?.totalVencido)}
                    </span>
                    <span className="text-[11px] text-red-700/80">
                      Requiere gestión de cobro
                    </span>
                  </div>
                </div>

                {/* Cartera CxC por Cliente */}
                <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
                  <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#1D2B4E]">
                        Cartera de Clientes y Antigüedad de Saldos (CxC)
                      </h3>
                      <p className="text-[11px] text-[#686B76]">
                        {cxcData.clientes?.length || 0} clientes con historial de facturación
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleDescargarEstadosCuentaTodos}
                      disabled={downloadingStatements}
                      title="Descargar libro Excel consolidado con todos los estados de cuenta"
                      className="btn-precision-primary py-2 px-3.5 text-xs cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#FDC62B]" />
                      <span>
                        {downloadingStatements
                          ? 'Generando...'
                          : 'Descargar Todos los Estados de Cuenta (Excel)'}
                      </span>
                    </button>
                  </div>

                  <div className="p-4">
                    {!cxcData.clientes || cxcData.clientes.length === 0 ? (
                      <div className="p-8 text-center text-xs font-medium text-[#686B76] bg-[#F8FAFC] rounded-xl border border-[#E5E8EE]">
                        No hay registros de cuentas por cobrar en el sistema.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {cxcData.clientes?.map((cl: any) => (
                          <div
                            key={cl.clienteId}
                            className="border border-[#DCE2EC] rounded-xl overflow-hidden bg-white"
                          >
                            <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <h4 className="text-sm font-semibold text-[#1D2B4E]">
                                  {cl.clienteNombre}
                                </h4>
                                <span className="font-mono text-[11px] font-semibold text-[#686B76]">
                                  RUC/Cédula: {cl.clienteRuc}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-4 text-xs">
                                <div>
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                                    Facturas
                                  </span>
                                  <span className="font-semibold text-[#1D2B4E] tabular-nums">
                                    {cl.totalFacturas} u.
                                  </span>
                                </div>

                                <div>
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                                    Cobrado Real
                                  </span>
                                  <span className="font-semibold text-emerald-700 tabular-nums">
                                    {formatCurrency(cl.totalPagado)}
                                  </span>
                                </div>

                                <div>
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                                    Saldo Pendiente
                                  </span>
                                  <span className="font-bold text-[#1D2B4E] tabular-nums">
                                    {formatCurrency(cl.saldoPendiente)}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Facturas del cliente */}
                            <div className="overflow-x-auto">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                  <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                                    <th className="py-2.5 px-4">Folio</th>
                                    <th className="py-2.5 px-4">
                                      Origen / Documento
                                    </th>
                                    <th className="py-2.5 px-4">Emisión</th>
                                    <th className="py-2.5 px-4">Vencimiento</th>
                                    <th className="py-2.5 px-4 text-right">
                                      Monto Total
                                    </th>
                                    <th className="py-2.5 px-4 text-right">
                                      Cobrado
                                    </th>
                                    <th className="py-2.5 px-4 text-right">
                                      Saldo Pendiente
                                    </th>
                                    <th className="py-2.5 px-4 text-center">
                                      Estado
                                    </th>
                                    <th className="py-2.5 px-4 text-right">
                                      Acción
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#E5E8EE]">
                                  {cl.facturas?.map((f: any) => (
                                    <tr
                                      key={f.id}
                                      className="hover:bg-[#F8FAFC] transition-colors"
                                    >
                                      <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                        {f.folio}
                                      </td>
                                      <td className="py-2.5 px-4 font-semibold text-[#1D2B4E]">
                                        {f.origen}
                                      </td>
                                      <td className="py-2.5 px-4 text-[#686B76] whitespace-nowrap">
                                        {formatDate(f.fechaEmision)}
                                      </td>
                                      <td className="py-2.5 px-4 text-[#686B76] whitespace-nowrap">
                                        {formatDate(f.fechaVence)}
                                      </td>
                                      <td className="py-2.5 px-4 text-right font-semibold text-[#1B1D22] tabular-nums whitespace-nowrap">
                                        {formatCurrency(f.total)}
                                      </td>
                                      <td className="py-2.5 px-4 text-right text-emerald-700 font-semibold tabular-nums whitespace-nowrap">
                                        {formatCurrency(f.montoPagado)}
                                      </td>
                                      <td
                                        className={`py-2.5 px-4 text-right font-bold tabular-nums whitespace-nowrap ${
                                          f.saldoPendiente > 0
                                            ? f.esVencida
                                              ? 'text-red-700'
                                              : 'text-[#1D2B4E]'
                                            : 'text-emerald-700'
                                        }`}
                                      >
                                        {formatCurrency(f.saldoPendiente)}
                                      </td>
                                      <td className="py-2.5 px-4 text-center">
                                        <span
                                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                            f.estado === 'PAGADA'
                                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                              : f.esVencida
                                                ? 'bg-red-50 text-red-700 border-red-200'
                                                : 'bg-amber-50 text-amber-700 border-amber-200'
                                          }`}
                                        >
                                          <span
                                            className={`w-1.5 h-1.5 rounded-full ${
                                              f.estado === 'PAGADA'
                                                ? 'bg-emerald-600'
                                                : f.esVencida
                                                  ? 'bg-red-600'
                                                  : 'bg-amber-600'
                                            }`}
                                          />
                                          {f.estado}
                                        </span>
                                      </td>
                                      <td className="py-2.5 px-4 text-right">
                                        {f.saldoPendiente > 0 ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setPayModalInvoice({
                                                id: f.id,
                                                folio: f.folio,
                                                clienteNombre: cl.clienteNombre,
                                                saldoPendiente: Number(
                                                  f.saldoPendiente || 0,
                                                ),
                                              })
                                            }
                                            title={`Registrar cobro total de la factura ${f.folio}`}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 hover:border-emerald-600 text-xs font-semibold transition-all cursor-pointer"
                                          >
                                            <CreditCard className="w-3.5 h-3.5" />
                                            <span>Registrar Cobro</span>
                                          </button>
                                        ) : (
                                          <span className="text-[11px] text-[#686B76]">
                                            Liquidada
                                          </span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB: CUENTAS POR PAGAR (CxP) */}
            {activeTab === 'CXP' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                      Taller y Mantenimiento
                    </span>
                    <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
                      {formatCurrency(
                        cxpData?.resumenGlobal?.totalGastosMantenimiento,
                      )}
                    </span>
                    <span className="text-[11px] text-[#686B76]">
                      Órdenes internas de flota
                    </span>
                  </div>

                  <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 block">
                      Subalquiler de Maquinaria
                    </span>
                    <span className="text-lg sm:text-xl font-bold tracking-tight text-amber-700 tabular-nums block mt-0.5">
                      {formatCurrency(
                        cxpData?.resumenGlobal?.totalSubarriendoMaquinaria,
                      )}
                    </span>
                    <span className="text-[11px] text-[#686B76]">
                      Proveedores de equipos externos
                    </span>
                  </div>

                  <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E] block">
                      Pasivo Total Pendiente
                    </span>
                    <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
                      {formatCurrency(
                        cxpData?.resumenGlobal?.totalPendientePago,
                      )}
                    </span>
                    <span className="text-[11px] text-[#686B76]">
                      Obligaciones por liquidar
                    </span>
                  </div>

                  <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 block">
                      Total Liquidado / Pagado
                    </span>
                    <span className="text-lg sm:text-xl font-bold tracking-tight text-emerald-700 tabular-nums block mt-0.5">
                      {formatCurrency(cxpData?.resumenGlobal?.totalPagado)}
                    </span>
                    <span className="text-[11px] text-[#686B76]">
                      Pasivos cancelados
                    </span>
                  </div>
                </div>

                <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
                  <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#1D2B4E]">
                        Detalle de Pasivos por Mantenimiento y Proveedores (CxP)
                      </h3>
                      <p className="text-[11px] text-[#686B76]">
                        {cxpData?.cuentasPorPagar?.length || 0} registros en cartera de cuentas por pagar
                      </p>
                    </div>
                  </div>

                  {!cxpData?.cuentasPorPagar ||
                  cxpData.cuentasPorPagar.length === 0 ? (
                    <div className="p-8 text-center text-xs font-medium text-[#686B76]">
                      No hay registros de cuentas por pagar o mantenimientos pendientes.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                            <th className="py-2.5 px-4">Categoría / Origen</th>
                            <th className="py-2.5 px-4">
                              Concepto / Maquinaria
                            </th>
                            <th className="py-2.5 px-4">
                              Referencia / Contrato
                            </th>
                            <th className="py-2.5 px-4">Fecha</th>
                            <th className="py-2.5 px-4 text-right">
                              Costo / Pasivo
                            </th>
                            <th className="py-2.5 px-4 text-center">Estado</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E8EE]">
                          {cxpData.cuentasPorPagar?.map((item: any) => {
                            const isProveedor =
                              item.categoria === 'MAQUINARIA_PROVEEDOR';
                            const isCompraInsumos =
                              item.categoria === 'COMPRA_INSUMOS';
                            const isPaid =
                              item.estado === 'COMPLETADO' ||
                              item.estado === 'PAGADO';
                            return (
                              <tr
                                key={item.id}
                                className="hover:bg-[#F8FAFC] transition-colors"
                              >
                                <td className="py-2.5 px-4">
                                  {isProveedor ? (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                      <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                                      Proveedor:{' '}
                                      {item.proveedorNombre || 'Externo'}
                                    </span>
                                  ) : isCompraInsumos ? (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                                      <span className="w-1.5 h-1.5 rounded-full bg-[#1D2B4E]" />
                                      Compras:{' '}
                                      {item.proveedorNombre || 'Proveedor'}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F8FAFC] text-[#4A5568] border border-[#DCE2EC]">
                                      <span className="w-1.5 h-1.5 rounded-full bg-[#4A5568]" />
                                      Taller BM
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-4">
                                  <span className="font-semibold text-[#1D2B4E] block">
                                    {item.concepto}
                                  </span>
                                  {item.equipoCodigo && (
                                    <span className="font-mono text-[11px] font-semibold text-[#686B76]">
                                      Código: {item.equipoCodigo}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-4 text-[#686B76]">
                                  {isProveedor ? (
                                    <span>
                                      Ref.{' '}
                                      <strong className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                        {item.contratoCodigo}
                                      </strong>{' '}
                                      ({item.clienteNombre})
                                    </span>
                                  ) : (
                                    <span>{item.insumos}</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-4 text-[#686B76] whitespace-nowrap">
                                  {formatDate(item.fechaProgramada)}
                                </td>
                                <td className="py-2.5 px-4 text-right font-bold text-[#1B1D22] tabular-nums whitespace-nowrap">
                                  {formatCurrency(item.costo)}
                                </td>
                                <td className="py-2.5 px-4 text-center">
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                      isPaid
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : isProveedor || isCompraInsumos
                                          ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                                          : 'bg-amber-50 text-amber-700 border-amber-200'
                                    }`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${
                                        isPaid
                                          ? 'bg-emerald-600'
                                          : isProveedor || isCompraInsumos
                                            ? 'bg-[#1D2B4E]'
                                            : 'bg-amber-600'
                                      }`}
                                    />
                                    {isProveedor &&
                                    item.estado === 'EN_RENTA_ACTIVA'
                                      ? 'EN RENTA ACTIVA'
                                      : item.estado}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB: ESTADO DE RESULTADOS (P&L) */}
            {activeTab === 'PL' && (
              <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
                <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1D2B4E]">
                      Estado de Resultados (Pérdidas y Ganancias)
                    </h3>
                    <p className="text-xs text-[#686B76] mt-0.5">
                      {plData?.periodo} · Integrado con Facturación, Nómina, Insumos, Subarriendos, Saldos Iniciales y Asientos Manuales BM
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="px-3 py-1.5 rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] text-right">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        Margen Utilidad Neta
                      </span>
                      <span className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                        {
                          plData?.indicadoresFinancieros
                            ?.margenUtilidadNetaPorcentaje
                        }
                        %
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={loadFinancialData}
                      title="Recalcular Estado de Resultados"
                      className="btn-precision-outline py-2 px-3 text-xs cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Actualizar</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDescargarEstadosFinancieros}
                      disabled={downloadingStatements}
                      title="Exportar Estado de Resultados y Balance a Excel"
                      className="btn-precision-primary py-2 px-3.5 text-xs cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#FDC62B]" />
                      <span>
                        {downloadingStatements
                          ? 'Generando...'
                          : 'Descargar Estados (Excel)'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Estructura del P&L */}
                <div className="p-5 space-y-4 text-xs">
                  {/* INGRESOS */}
                  <div className="border border-[#DCE2EC] rounded-xl p-4 bg-[#F8FAFC] space-y-2">
                    <div className="flex justify-between items-center text-sm font-bold text-emerald-700 border-b border-[#E5E8EE] pb-2">
                      <span>(+) INGRESOS OPERATIVOS BRUTOS</span>
                      <span className="tabular-nums">
                        {formatCurrency(plData?.ingresos?.totalIngresosBrutos)}
                      </span>
                    </div>
                    <div className="flex justify-between pl-3 text-[#1D2B4E]">
                      <span>Facturación por Alquiler de Maquinaria</span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(plData?.ingresos?.facturacionAlquiler)}
                      </span>
                    </div>
                    <div className="flex justify-between pl-3 text-[#1D2B4E]">
                      <span>Cargos Evaluados por Daño y Reparaciones</span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(plData?.ingresos?.cargosPorDanio)}
                      </span>
                    </div>
                    {(Number(plData?.ingresos?.ingresosLibroBM || 0) !== 0 ||
                      Number(
                        plData?.ingresos?.otrosIngresosYFinancieros || 0,
                      ) !== 0 ||
                      Number(plData?.ingresos?.descuentosSobreVentas || 0) !==
                        0) && (
                      <>
                        <div className="flex justify-between pl-3 text-[#1D2B4E]">
                          <span>
                            Ingresos en Libros BM (4101 Saldos/Asientos)
                          </span>
                          <span className="font-semibold tabular-nums">
                            {formatCurrency(plData?.ingresos?.ingresosLibroBM)}
                          </span>
                        </div>
                        <div className="flex justify-between pl-3 text-[#1D2B4E]">
                          <span>
                            Otros Ingresos y Utilidad Cambiaria (4103/4104)
                          </span>
                          <span className="font-semibold tabular-nums">
                            {formatCurrency(
                              plData?.ingresos?.otrosIngresosYFinancieros,
                            )}
                          </span>
                        </div>
                        <div className="flex justify-between pl-3 text-red-700">
                          <span>
                            (-) Descuentos y Devoluciones s/Ventas (410103)
                          </span>
                          <span className="font-semibold tabular-nums">
                            -
                            {formatCurrency(
                              plData?.ingresos?.descuentosSobreVentas,
                            )}
                          </span>
                        </div>
                      </>
                    )}
                    <div className="pt-1.5 border-t border-[#E5E8EE] text-[11px] text-[#686B76] tabular-nums">
                      Subtotal Neto Sin IVA Facturas:{' '}
                      <strong className="text-[#1D2B4E]">
                        {formatCurrency(plData?.ingresos?.subtotalSinIva)}
                      </strong>{' '}
                      · IVA Recaudado:{' '}
                      <strong className="text-[#1D2B4E]">
                        {formatCurrency(plData?.ingresos?.ivaRecaudado)}
                      </strong>
                    </div>
                  </div>

                  {/* COSTOS OPERATIVOS */}
                  <div className="border border-[#DCE2EC] rounded-xl p-4 bg-[#F8FAFC] space-y-2">
                    <div className="flex justify-between items-center text-sm font-bold text-amber-700 border-b border-[#E5E8EE] pb-2">
                      <span>(-) COSTOS OPERATIVOS Y DE VENTA (5101 / TALLER)</span>
                      <span className="tabular-nums">
                        {formatCurrency(
                          (plData?.costosOperativos?.mantenimientoYRepuestos ||
                            0) +
                            (plData?.costosOperativos?.subarriendoMaquinaria ||
                              0) +
                            (plData?.costosOperativos?.consumoInsumosTaller ||
                              0) +
                            (plData?.costosOperativos?.otrosCostosVentaBM || 0),
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between pl-3 text-[#1D2B4E]">
                      <span>Mantenimiento Preventivo / Correctivo (610112)</span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(
                          plData?.costosOperativos?.mantenimientoYRepuestos,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between pl-3 text-[#1D2B4E]">
                      <span>Subarrendamiento de Maquinaria (510106)</span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(
                          plData?.costosOperativos?.subarriendoMaquinaria,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between pl-3 text-[#1D2B4E]">
                      <span>
                        Consumo de Insumos y Repuestos en Bodega (5101xx)
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(
                          plData?.costosOperativos?.consumoInsumosTaller,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between pl-3 text-[#1D2B4E]">
                      <span>Costos de Venta en Libros / Asientos BM (5101)</span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(
                          plData?.costosOperativos?.otrosCostosVentaBM,
                        )}
                      </span>
                    </div>
                  </div>

                  {/* UTILIDAD BRUTA */}
                  <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl flex justify-between items-center text-sm font-bold text-emerald-800">
                    <span>(=) UTILIDAD BRUTA</span>
                    <span className="tabular-nums">
                      {formatCurrency(
                        plData?.indicadoresFinancieros?.utilidadBruta,
                      )}
                    </span>
                  </div>

                  {/* GASTOS ADMINISTRATIVOS */}
                  <div className="border border-[#DCE2EC] rounded-xl p-4 bg-[#F8FAFC] space-y-2">
                    <div className="flex justify-between items-center text-sm font-bold text-red-700 border-b border-[#E5E8EE] pb-2">
                      <span>
                        (-) GASTOS DE ADMINISTRACIÓN, NÓMINA Y FINANCIEROS (6101/6102)
                      </span>
                      <span className="tabular-nums">
                        {formatCurrency(
                          plData?.costosOperativos?.gastosAdministrativos,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between pl-3 text-[#1D2B4E]">
                      <span>
                        Nómina, Cargas Patronales INSS/INATEC y Comisiones
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(
                          plData?.costosOperativos?.nominaYLaboral,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between pl-3 text-[#1D2B4E]">
                      <span>
                        Gastos Operativos, Financieros y Depreciación (Libros/Asientos BM)
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(
                          plData?.costosOperativos
                            ?.gastosOperativosYFinancierosBM,
                        )}
                      </span>
                    </div>
                  </div>

                  {/* UTILIDAD NETA */}
                  <div className="px-5 py-4 bg-[#1D2B4E] text-white rounded-xl flex justify-between items-center text-sm sm:text-base font-bold">
                    <span>(=) UTILIDAD NETA DEL EJERCICIO</span>
                    <span className="text-[#FDC62B] tabular-nums">
                      {formatCurrency(
                        plData?.indicadoresFinancieros?.utilidadNeta,
                      )}
                    </span>
                  </div>

                  {/* Desglose por Cuenta BM */}
                  {plData?.desgloseContableBM &&
                    (plData.desgloseContableBM.ingresos?.length > 0 ||
                      plData.desgloseContableBM.costos?.length > 0 ||
                      plData.desgloseContableBM.gastos?.length > 0) && (
                      <div className="border border-[#DCE2EC] rounded-xl overflow-hidden bg-white">
                        <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E5E8EE]">
                          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                            Detalle de Cuentas de Resultado BM Construcciones (Saldos + Asientos)
                          </h4>
                        </div>
                        <div className="max-h-72 overflow-y-auto overflow-x-auto">
                          <table className="w-full text-xs border-collapse">
                            <thead>
                              <tr className="bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#686B76] border-b border-[#E5E8EE]">
                                <th className="py-2.5 px-4 text-left">Código</th>
                                <th className="py-2.5 px-4 text-left">
                                  Cuenta BM
                                </th>
                                <th className="py-2.5 px-4 text-center">
                                  Grupo
                                </th>
                                <th className="py-2.5 px-4 text-right">
                                  Saldo Neto
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E5E8EE]">
                              {[
                                ...(plData.desgloseContableBM.ingresos || []),
                                ...(plData.desgloseContableBM.costos || []),
                                ...(plData.desgloseContableBM.gastos || []),
                              ].map((cta: any) => (
                                <tr
                                  key={cta.codigo}
                                  className="hover:bg-[#F8FAFC] transition-colors"
                                >
                                  <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                    {cta.codigo}
                                  </td>
                                  <td className="py-2.5 px-4 font-semibold text-[#1D2B4E]">
                                    {cta.nombre}
                                  </td>
                                  <td className="py-2.5 px-4 text-center">
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                                      {cta.grupo}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-semibold text-[#1B1D22] tabular-nums">
                                    {formatCurrency(cta.neto)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                </div>
              </div>
            )}

            {/* TAB: BALANCE GENERAL */}
            {activeTab === 'BALANCE' && (
              <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
                <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1D2B4E]">
                      Balance General (Estado de Situación Financiera)
                    </h3>
                    <p className="text-xs text-[#686B76] mt-0.5">
                      Fecha de Corte: {formatDate(balanceData?.fechaCorte)} ·{' '}
                      {balanceData?.integradoConLibroBM
                        ? 'Conectado al Catálogo y Saldos Oficiales BM'
                        : 'Modo Operativo Directo'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {balanceData?.equilibrioContable && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 font-semibold text-xs rounded-full border border-emerald-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                        Ecuación Contable Balanceada
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={loadFinancialData}
                      title="Actualizar Balance General"
                      className="btn-precision-outline py-2 px-3 text-xs cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Actualizar</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDescargarEstadosFinancieros}
                      disabled={downloadingStatements}
                      title="Descargar Balance General en Excel"
                      className="btn-precision-primary py-2 px-3.5 text-xs cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#FDC62B]" />
                      <span>
                        {downloadingStatements
                          ? 'Generando...'
                          : 'Descargar Excel'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {/* COLUMNA ACTIVOS */}
                  <div className="border border-[#DCE2EC] rounded-xl p-4 bg-[#F8FAFC] space-y-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700 border-b border-[#E5E8EE] pb-2">
                      ACTIVOS (Recursos de la Empresa)
                    </h4>

                    <div className="space-y-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        ACTIVO CORRIENTE (Circulante)
                      </span>
                      <div className="flex justify-between pl-2 text-[#1D2B4E]">
                        <span>Efectivo y Bancos (1101/1102 + Cobros)</span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(
                            balanceData?.activos?.corrientes?.efectivoYBancos,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pl-2 text-[#1D2B4E]">
                        <span>Cuentas por Cobrar Clientes (1103)</span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(
                            balanceData?.activos?.corrientes?.cuentasPorCobrar,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pl-2 text-[#1D2B4E]">
                        <span>Anticipos e Impuestos a Favor (1105/1107)</span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(
                            balanceData?.activos?.corrientes
                              ?.anticiposEImpuestosFavor,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pl-2 text-[#1D2B4E]">
                        <span>Inventario Bodega Repuestos (1210)</span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(
                            balanceData?.activos?.corrientes?.inventarioTaller,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pl-2 text-[#1D2B4E]">
                        <span>Depósitos de Garantía en Custodia (120106)</span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(
                            balanceData?.activos?.corrientes
                              ?.depositosGarantiaCustodiados,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-[#E5E8EE] font-bold text-[#1D2B4E]">
                        <span>Subtotal Activo Corriente</span>
                        <span className="tabular-nums">
                          {formatCurrency(
                            balanceData?.activos?.corrientes
                              ?.totalActivoCorriente,
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[#E5E8EE]">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        ACTIVO NO CORRIENTE (Fijo Neto)
                      </span>
                      <div className="flex justify-between pl-2 text-[#1D2B4E]">
                        <span>
                          Flota, Maquinaria, Transporte y Equipos (1201)
                        </span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(
                            balanceData?.activos?.noCorrientes
                              ?.flotaMaquinariaYEquipos,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pl-2 text-red-700">
                        <span>(-) Depreciación Acumulada (1209)</span>
                        <span className="font-semibold tabular-nums">
                          -
                          {formatCurrency(
                            balanceData?.activos?.noCorrientes
                              ?.depreciacionAcumulada,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-[#E5E8EE] font-bold text-[#1D2B4E]">
                        <span>Subtotal Activo No Corriente Neto</span>
                        <span className="tabular-nums">
                          {formatCurrency(
                            balanceData?.activos?.noCorrientes
                              ?.totalActivoNoCorriente,
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex justify-between items-center text-sm font-bold">
                      <span>TOTAL ACTIVOS</span>
                      <span className="tabular-nums">
                        {formatCurrency(balanceData?.activos?.totalActivos)}
                      </span>
                    </div>
                  </div>

                  {/* COLUMNA PASIVOS Y PATRIMONIO */}
                  <div className="border border-[#DCE2EC] rounded-xl p-4 bg-[#F8FAFC] space-y-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-700 border-b border-[#E5E8EE] pb-2">
                      PASIVOS Y PATRIMONIO
                    </h4>

                    <div className="space-y-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        PASIVO CORRIENTE Y NO CORRIENTE
                      </span>
                      <div className="flex justify-between pl-2 text-[#1D2B4E]">
                        <span>Cuentas por Pagar y Proveedores (2101/2105)</span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(
                            balanceData?.pasivos?.corrientes?.cuentasPorPagar,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pl-2 text-[#1D2B4E]">
                        <span>
                          Impuestos, Retenciones y Provisiones (2102-2104)
                        </span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(
                            balanceData?.pasivos?.corrientes
                              ?.impuestosYCargasPorPagar,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pl-2 text-[#1D2B4E]">
                        <span>Anticipos y Garantías de Clientes (2106)</span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(
                            balanceData?.pasivos?.corrientes
                              ?.garantiasPorDevolver,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pl-2 text-[#1D2B4E]">
                        <span>Préstamos Bancarios LP (2201)</span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(
                            balanceData?.pasivos?.noCorrientes
                              ?.prestamosBancariosLP,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-[#E5E8EE] font-bold text-[#1D2B4E]">
                        <span>Total Pasivos</span>
                        <span className="tabular-nums">
                          {formatCurrency(
                            balanceData?.pasivos?.totalPasivosGeneral ??
                              balanceData?.pasivos?.corrientes?.totalPasivos,
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[#E5E8EE]">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                        PATRIMONIO (Capital y Resultados)
                      </span>
                      <div className="flex justify-between pl-2 text-[#1D2B4E]">
                        <span>
                          Capital Social y Utilidades Acumuladas (31xx)
                        </span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(
                            balanceData?.patrimonio?.capitalContableYUtilidades,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pl-2 text-[#1D2B4E]">
                        <span>Resultado del Ejercicio Actual</span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(
                            balanceData?.patrimonio?.resultadoDelEjercicio,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-[#E5E8EE] font-bold text-[#1D2B4E]">
                        <span>Total Patrimonio</span>
                        <span className="tabular-nums">
                          {formatCurrency(
                            balanceData?.patrimonio?.totalPatrimonio,
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="px-4 py-3 bg-[#1D2B4E] text-white rounded-xl flex justify-between items-center text-sm font-bold">
                      <span>TOTAL PASIVOS + PATRIMONIO</span>
                      <span className="text-[#FDC62B] tabular-nums">
                        {formatCurrency(
                          (balanceData?.pasivos?.totalPasivosGeneral ??
                            balanceData?.pasivos?.corrientes?.totalPasivos ??
                            0) +
                            (balanceData?.patrimonio?.totalPatrimonio || 0),
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}

      {/* Modal BM de Confirmación de Cobro de Factura */}
      {payModalInvoice && (
        <div
          className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pay-invoice-modal-title"
          onClick={() => {
            if (!payingInvoice) setPayModalInvoice(null);
          }}
        >
          <div
            className="bg-white border border-[#DCE2EC] rounded-2xl shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                  <CreditCard className="w-4 h-4 text-emerald-700" />
                </div>
                <h3
                  id="pay-invoice-modal-title"
                  className="text-sm font-semibold text-[#1D2B4E]"
                >
                  Confirmar Cobro de Factura
                </h3>
              </div>
              <button
                type="button"
                disabled={payingInvoice}
                onClick={() => setPayModalInvoice(null)}
                title="Cerrar ventana"
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-[#4A5568] leading-relaxed">
                ¿Deseas registrar el cobro completo de esta factura y actualizar automáticamente los libros contables y cuentas por cobrar?
              </p>

              <div className="bg-[#F8FAFC] border border-[#E5E8EE] rounded-xl p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#686B76]">Folio de factura</span>
                  <span className="font-mono font-semibold text-[#1D2B4E]">
                    {payModalInvoice.folio}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#686B76]">Cliente</span>
                  <span className="font-semibold text-[#1D2B4E] text-right truncate">
                    {payModalInvoice.clienteNombre}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#E5E8EE]">
                  <span className="font-semibold text-[#1D2B4E]">
                    Saldo a liquidar
                  </span>
                  <span className="text-sm font-bold text-emerald-700 tabular-nums">
                    {formatCurrency(payModalInvoice.saldoPendiente)}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={payingInvoice}
                onClick={() => setPayModalInvoice(null)}
                className="btn-precision-outline py-2 px-3.5 text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={payingInvoice}
                onClick={handleConfirmPayInvoice}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs transition-all cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {payingInvoice ? 'Registrando...' : 'Confirmar Cobro'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
