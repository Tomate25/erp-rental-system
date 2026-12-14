import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Plus,
  RefreshCw,
  Wrench,
  X,
} from 'lucide-react';
import { DamageChargesPanel } from '../../billing/components/DamageChargesPanel';
import { getDamageReturns, getInvoices } from '../../billing/services/billing.api';
import type { Factura, RetornoConDanos } from '../../billing/types/billing.types';
import { InvoicePrintView } from '../../billing/components/InvoicePrintView';
import { readTabFromUrl, syncTabToUrl } from '../../../shared/utils/module-navigation';
import { getMaintenances } from '../services/maintenance.api';
import type { Maintenance } from '../types/maintenance.types';
import { MaintenanceOrdersTab } from '../components/MaintenanceOrdersTab';
import { MaintenanceOrderModal } from '../components/MaintenanceOrderModal';

const MAINTENANCE_TABS = ['damages', 'orders'] as const;
type MaintenanceTab = (typeof MAINTENANCE_TABS)[number];

function isReturnFinalizado(retorno: RetornoConDanos): boolean {
  if (retorno.facturaCargo) return true;
  const repairs = retorno.items.flatMap((item) => item.reparaciones);
  return repairs.length > 0 && repairs.every((r) => r.estado === 'COMPLETADO');
}

export function MaintenanceDashboard() {
  const [activeTab, setActiveTabState] = useState<MaintenanceTab>(() =>
    readTabFromUrl(MAINTENANCE_TABS, 'damages'),
  );
  const [returns, setReturns] = useState<RetornoConDanos[]>([]);
  const [invoices, setInvoices] = useState<Factura[]>([]);
  const [orders, setOrders] = useState<Maintenance[]>([]);
  const [viewingInvoice, setViewingInvoice] = useState<Factura | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [ordersError, setOrdersError] = useState(false);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const setActiveTab = (tab: MaintenanceTab) => {
    setActiveTabState(tab);
    syncTabToUrl(tab);
  };

  const refresh = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const [damageResult, invoicesResult, ordersResult] = await Promise.allSettled([
        getDamageReturns(),
        getInvoices(),
        getMaintenances(),
      ]);

      if (damageResult.status === 'fulfilled') {
        setReturns(damageResult.value);
        setError(false);
      } else {
        setError(true);
      }

      if (invoicesResult.status === 'fulfilled') {
        setInvoices(invoicesResult.value);
      }

      if (ordersResult.status === 'fulfilled') {
        setOrders(ordersResult.value);
        setOrdersError(false);
      } else {
        setOrdersError(true);
      }
    } catch (reason) {
      console.error('Error cargando mantenimiento y reparaciones', reason);
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh(false);
  }, [refresh]);

  const activeDamageRepairsCount = useMemo(
    () => returns.filter((r) => !isReturnFinalizado(r)).length,
    [returns],
  );

  const activeOrdersCount = useMemo(
    () => orders.filter((o) => o.estado === 'PROGRAMADO' || o.estado === 'EN_PROCESO').length,
    [orders],
  );

  if (viewingInvoice) {
    return (
      <div className="w-full space-y-4 pb-8">
        <InvoicePrintView factura={viewingInvoice} onBack={() => setViewingInvoice(null)} />
      </div>
    );
  }

  return (
    <div className="w-full space-y-4 pb-8">
      {/* Header Corporativo BM Navy / Gold */}
      <header className="bg-white border border-[#DCE2EC] rounded-2xl px-4 sm:px-5 py-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0 shadow-xs">
            <Wrench className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-[#1D2B4E] truncate">
              Fallas y Mantenimiento de Flota
            </h1>
            <p className="text-xs text-[#686B76]">
              Control de daños en retorno, órdenes de taller preventivas y correctivas, y costos operativos en C$.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void refresh(true)}
            disabled={refreshing}
            className="btn-precision-outline text-xs py-2 px-3.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={() => setIsCreateModalOpen(true)}
            className="btn-precision-primary text-xs py-2 px-3.5 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#FDC62B]" />
            <span>Nueva Orden de Taller</span>
          </button>
        </div>
      </header>

      {/* Banner de confirmación global */}
      {bannerMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">{bannerMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            aria-label="Cerrar notificación"
            className="p-1 rounded-lg hover:bg-emerald-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Navegación de 2 Pestañas BM Navy */}
      <nav
        aria-label="Secciones de mantenimiento"
        className="bg-white border border-[#DCE2EC] rounded-xl p-1.5 shadow-2xs flex items-center gap-1.5 overflow-x-auto"
      >
        <button
          type="button"
          onClick={() => setActiveTab('damages')}
          aria-pressed={activeTab === 'damages'}
          className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'damages'
              ? 'bg-[#1D2B4E] text-white shadow-2xs'
              : 'text-[#686B76] hover:bg-[#F4F6F9] hover:text-[#1D2B4E]'
          }`}
        >
          <AlertTriangle
            className={`w-3.5 h-3.5 ${activeTab === 'damages' ? 'text-[#FDC62B]' : 'text-amber-600'}`}
          />
          <span>Daños en Retorno</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
              activeTab === 'damages'
                ? 'bg-white/15 text-white'
                : activeDamageRepairsCount > 0
                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                  : 'bg-[#F4F6F9] text-[#686B76] border border-[#E5E8EE]'
            }`}
          >
            {activeDamageRepairsCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          aria-pressed={activeTab === 'orders'}
          className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'orders'
              ? 'bg-[#1D2B4E] text-white shadow-2xs'
              : 'text-[#686B76] hover:bg-[#F4F6F9] hover:text-[#1D2B4E]'
          }`}
        >
          <ClipboardList
            className={`w-3.5 h-3.5 ${activeTab === 'orders' ? 'text-[#FDC62B]' : 'text-[#1D2B4E]'}`}
          />
          <span>Órdenes de Taller (Preventivo / Correctivo)</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
              activeTab === 'orders'
                ? 'bg-white/15 text-white'
                : activeOrdersCount > 0
                  ? 'bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]'
                  : 'bg-[#F4F6F9] text-[#686B76] border border-[#E5E8EE]'
            }`}
          >
            {activeOrdersCount}
          </span>
        </button>
      </nav>

      {/* Alertas de carga por pestaña */}
      {activeTab === 'damages' && error && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs text-red-800 flex items-center justify-between gap-3"
        >
          <span>No se pudieron cargar los datos de reparaciones en retorno.</span>
          <button
            type="button"
            onClick={() => void refresh(true)}
            className="underline font-semibold cursor-pointer shrink-0"
          >
            Reintentar
          </button>
        </div>
      )}

      {activeTab === 'orders' && ordersError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs text-red-800 flex items-center justify-between gap-3"
        >
          <span>No se pudieron cargar las órdenes de taller.</span>
          <button
            type="button"
            onClick={() => void refresh(true)}
            className="underline font-semibold cursor-pointer shrink-0"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Contenido de Pestaña Activa */}
      {activeTab === 'damages' ? (
        loading ? (
          <div className="p-10 text-center text-xs font-medium text-[#686B76] bg-white border border-[#DCE2EC] rounded-xl shadow-2xs">
            Cargando equipos y reparaciones de taller...
          </div>
        ) : (
          <DamageChargesPanel
            returns={returns}
            invoices={invoices}
            onRefresh={() => refresh(false)}
            onOpenInvoice={(inv) => setViewingInvoice(inv)}
            canEditRepair
            canInvoice={false}
          />
        )
      ) : (
        <MaintenanceOrdersTab
          orders={orders}
          loading={loading}
          onRefresh={() => refresh(false)}
          onCreateNew={() => setIsCreateModalOpen(true)}
        />
      )}

      {/* Modal para Crear Nueva OT */}
      <MaintenanceOrderModal
        isOpen={isCreateModalOpen}
        order={null}
        onClose={() => setIsCreateModalOpen(false)}
        onSaved={async (msg) => {
          await refresh(false);
          setActiveTab('orders');
          setBannerMessage(msg);
        }}
      />
    </div>
  );
}
