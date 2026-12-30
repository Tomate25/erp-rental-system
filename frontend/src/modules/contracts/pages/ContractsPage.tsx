import { LoadingState } from '../../../shared/components/LoadingState';
import { ErrorAlert } from '../../../shared/components/ErrorAlert';
import { EmptyState } from '../../../shared/components/EmptyState';
import React, { useState, useEffect, useCallback } from 'react';
import type { Contract, ContractsPaginatedCounts } from '../../operations/services/operations.api';
import { getContractsPaginated, finalizeContract } from '../../operations/services/operations.api';
import { ContractForm } from '../components/ContractForm';
import { ContractPrintView } from '../components/ContractPrintView';
import { ContractCortesModal } from '../components/ContractCortesModal';
import { ContractOpenModal } from '../components/ContractOpenModal';
import { RescheduleContractDatesModal } from '../components/RescheduleContractDatesModal';
import { SwapEquipmentModal } from '../../operations/components/SwapEquipmentModal';
import { isContractContado } from '../utils/contractCondition';
import { parseHistoricalContractMeta, isHistoricalContado } from '../utils/historicalContractMeta';
import { getContractOpsSummary } from '../utils/contractFinalize';
import { totalExtendedDays } from '../utils/contractExtension';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { serverErrorMessage } from '../../../shared/utils/errors';
import {
  FileText, Plus, Search, ShieldCheck, X, Printer, Users, Key, Clock,
  CheckCircle, Flag, ArrowLeftRight, AlertTriangle, ArrowRight, CalendarPlus, CalendarClock,
  XCircle, Archive, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
} from 'lucide-react';
import { getStoredUser } from '../../../shared/utils/auth-storage';

const EMPTY_COUNTS: ContractsPaginatedCounts = {
  ALL: 0,
  SIN_ABRIR: 0,
  ACTIVO: 0,
  FINALIZADO: 0,
  CANCELADO: 0,
  HISTORICO: 0,
  OPERATIVO: 0,
};

export const ContractsPage: React.FC = () => {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [counts, setCounts] = useState<ContractsPaginatedCounts>(EMPTY_COUNTS);
  const [advisors, setAdvisors] = useState<{ id: string; nombre: string }[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(24);
  const [totalPages, setTotalPages] = useState(1);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedAdvisor, setSelectedAdvisor] = useState('ALL');
  const [activeTab, setActiveTab] = useState<'ALL' | 'SIN_ABRIR' | 'ACTIVO' | 'FINALIZADO' | 'CANCELADO'>('ALL');
  const [activeOrigin, setActiveOrigin] = useState<'ALL' | 'OPERATIVO' | 'HISTORICO'>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const currentUser = getStoredUser<any>();

  const userRoles: string[] = (currentUser?.roles || []).map((r: any) =>
    String(typeof r === 'string' ? r : r?.nombre || r?.rol?.nombre || '').toUpperCase()
  );
  const hasCompanyWideRole = userRoles.some((r) =>
    ['ADMIN', 'GERENTE', 'OPERACIONES', 'MANTENIMIENTO', 'FACTURACION', 'CONTABILIDAD', 'LOGISTICA', 'BODEGA', 'SUPERVISOR', 'INVENTARIO', 'AUDITOR'].includes(r),
  );
  const hasCustomOpsAccess =
    Boolean(currentUser?.permisosModulosPersonalizados) &&
    Boolean(currentUser?.permisosModulos?.operations || currentUser?.permisosModulos?.billing || currentUser?.permisosModulos?.maintenance);
  const isAdvisorOnly =
    (userRoles.includes('COMERCIAL') || userRoles.includes('VENDEDOR')) &&
    !hasCompanyWideRole &&
    !hasCustomOpsAccess;
  const canSwapEquipment =
    (Boolean(currentUser?.permisosModulosPersonalizados) && currentUser?.permisosModulos?.operations === 'ESCRITURA') ||
    userRoles.some((r) =>
      ['ADMIN', 'GERENTE', 'OPERACIONES', 'MANTENIMIENTO', 'LOGISTICA', 'BODEGA', 'SUPERVISOR'].includes(r),
    );

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedContractForDetail, setSelectedContractForDetail] = useState<Contract | null>(null);
  const [contractToPrint, setContractToPrint] = useState<Contract | null>(null);
  const [selectedContractForCortes, setSelectedContractForCortes] = useState<{ contract: Contract; mode: 'cortes' | 'extend' } | null>(null);
  const [selectedContractForOpen, setSelectedContractForOpen] = useState<Contract | null>(null);
  const [selectedContractForReschedule, setSelectedContractForReschedule] = useState<Contract | null>(null);
  const [selectedContractForSwap, setSelectedContractForSwap] = useState<Contract | null>(null);
  const [contractToFinalize, setContractToFinalize] = useState<Contract | null>(null);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [finalizeModalError, setFinalizeModalError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    if (!contractToFinalize || isFinalizing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContractToFinalize(null);
        setFinalizeModalError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contractToFinalize, isFinalizing]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const loadContracts = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getContractsPaginated({
        page,
        limit,
        estado: activeTab,
        origen: activeOrigin,
        search: debouncedSearch,
        advisorId: selectedAdvisor,
      });
      setContracts(data.items || []);
      setTotal(data.total || 0);
      setTotalPages(Math.max(1, data.totalPages || 1));
      setCounts(data.counts || EMPTY_COUNTS);
      setAdvisors(data.advisors || []);
    } catch {
      setError('Error al cargar la lista de contratos de alquiler');
    } finally {
      setIsLoading(false);
    }
  }, [page, limit, activeTab, activeOrigin, debouncedSearch, selectedAdvisor]);

  useEffect(() => {
    void loadContracts();
  }, [loadContracts]);

  const openFinalizeModal = (contract: Contract) => {
    setActionNotice(null);
    setFinalizeModalError(null);
    setContractToFinalize(contract);
  };

  const navigateToBillingEarlyReturns = () => {
    setContractToFinalize(null);
    setFinalizeModalError(null);
    window.history.pushState({}, '', '/?modulo=billing&tab=EARLY_RETURNS');
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const handleConfirmFinalizeContract = async () => {
    if (!contractToFinalize) return;
    const { id: contractId, codigo } = contractToFinalize;
    setIsFinalizing(true);
    setFinalizeModalError(null);
    setActionNotice(null);
    try {
      await finalizeContract(contractId);
      setContractToFinalize(null);
      setActionNotice({ type: 'success', text: `Contrato ${codigo} finalizado correctamente.` });
      await loadContracts();
    } catch (err: unknown) {
      const msg = serverErrorMessage(err, `No se pudo finalizar el contrato ${codigo}.`);
      setFinalizeModalError(msg);
      setActionNotice({ type: 'error', text: msg });
    } finally {
      setIsFinalizing(false);
    }
  };

  const getStatusBadge = (estado: string) => {
    switch (estado) {
      case 'SIN_ABRIR':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1 font-bold">
            <Clock className="w-3 h-3 text-amber-600" /> Sin Abrir
          </span>
        );
      case 'ACTIVO':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 font-bold">
            <CheckCircle className="w-3 h-3 text-emerald-600" /> Abierto
          </span>
        );
      case 'FINALIZADO':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-300 flex items-center gap-1 font-bold">
            <Flag className="w-3 h-3 text-slate-500" /> Finalizado
          </span>
        );
      case 'CANCELADO':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-red-50 text-red-700 border border-red-200 flex items-center gap-1 font-bold">
            <XCircle className="w-3 h-3 text-red-600" /> Cancelado
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-[#1A73E8]/10 text-[#1A73E8] border border-[#1A73E8]/20 font-bold">
            {estado}
          </span>
        );
    }
  };

  const formatCurrency = (amount: number) => {
    const val = isNaN(Number(amount)) ? 0 : Number(amount);
    return `C$ ${val.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('es-NI', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  // 1. Si está activo el modo de impresión de plantilla oficial estilo BM CONSTRUCCIONES
  if (contractToPrint) {
    return (
      <ContractPrintView
        contract={contractToPrint}
        onBack={() => setContractToPrint(null)}
      />
    );
  }

  // 2. Si está activo el modo de creación de pantalla completa (ContractForm)
  if (isFormOpen) {
    return (
      <ContractForm
        onCancel={() => setIsFormOpen(false)}
        onSubmitSuccess={() => {
          setIsFormOpen(false);
          loadContracts();
        }}
      />
    );
  }

  return (
    <div className="space-y-6 animate-fadeIn font-sans w-full">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#E5E8EE] pb-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3.5 rounded-2xl bg-[#37474F] text-white shadow-md shadow-[#37474F]/20">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-black text-[#1B1D22] tracking-tight">Gestión de Contratos de Alquiler</h2>
            <p className="text-xs text-[#747780] font-medium">
              Captura directa asignando Cliente o desde Cotización, gestión de cortes y formato de entrega oficial.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {isAdvisorOnly && (
            <span className="px-3.5 py-1.5 rounded-2xl bg-blue-50 text-[#1A73E8] text-xs font-black border border-[#1A73E8]/20 flex items-center gap-1.5 shadow-xs">
              <Users className="w-3.5 h-3.5" />
              Tus Contratos Asignados ({currentUser?.nombre || 'Asesor'})
            </span>
          )}
          <button
            onClick={() => setIsFormOpen(true)}
            className="btn-precision-primary bg-[#37474F] hover:bg-[#263238] flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> Crear Nuevo Contrato
          </button>
        </div>
      </div>

      {/* Pestañas de Estado, Origen y Filtros */}
      <div className="bg-white p-4 rounded-2xl border border-[#E5E8EE] flex flex-col gap-3 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex bg-[#F4F6F9] p-1 rounded-xl w-full lg:w-auto border border-[#E5E8EE] overflow-x-auto">
            {[
              { id: 'ALL', label: 'Todos', count: counts.ALL },
              { id: 'SIN_ABRIR', label: 'Sin Abrir', count: counts.SIN_ABRIR },
              { id: 'ACTIVO', label: 'Abiertos', count: counts.ACTIVO },
              { id: 'FINALIZADO', label: 'Finalizados', count: counts.FINALIZADO },
              { id: 'CANCELADO', label: 'Cancelados', count: counts.CANCELADO },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id as typeof activeTab);
                  setPage(1);
                }}
                className={`flex-1 lg:flex-none px-3.5 py-1.5 text-[11px] font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-white text-[#1A73E8] shadow-xs border border-[#E5E8EE]'
                    : 'text-[#747780] hover:text-[#1B1D22]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-black tabular-nums ${
                    activeTab === tab.id
                      ? 'bg-[#E8F0FE] text-[#1A73E8]'
                      : 'bg-[#E5E8EE] text-[#747780]'
                  }`}
                >
                  {tab.count.toLocaleString('es-NI')}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <div className="relative w-full sm:w-72">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#747780]">
                <Search className="w-4 h-4" />
              </div>
              <input
                type="text"
                placeholder="Buscar acta, contrato, cliente, vendedor, proyecto..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="precision-input pl-10 text-xs w-full"
              />
            </div>

            {!isAdvisorOnly && (
              <div className="relative">
                <select
                  value={selectedAdvisor}
                  onChange={(e) => {
                    setSelectedAdvisor(e.target.value);
                    setPage(1);
                  }}
                  className="bg-[#F4F6F9] border border-[#E5E8EE] rounded-xl px-3 py-2 text-xs font-bold text-[#1B1D22] focus:outline-none cursor-pointer"
                >
                  <option value="ALL">Todos los Asesores</option>
                  {advisors.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nombre}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Selector rápido de origen y resumen de página */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#F0F2F6]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#747780] mr-1">Origen:</span>
            {[
              { id: 'ALL', label: 'Todos', count: counts.ALL },
              { id: 'OPERATIVO', label: 'Operativos', count: counts.OPERATIVO },
              { id: 'HISTORICO', label: 'Históricos (2024–2026)', count: counts.HISTORICO },
            ].map((org) => (
              <button
                key={org.id}
                type="button"
                onClick={() => {
                  setActiveOrigin(org.id as typeof activeOrigin);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer border flex items-center gap-1.5 ${
                  activeOrigin === org.id
                    ? org.id === 'HISTORICO'
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                      : 'bg-[#1D2B4E] text-white border-[#1D2B4E]'
                    : 'bg-white text-[#747780] border-[#E5E8EE] hover:text-[#1B1D22]'
                }`}
              >
                {org.id === 'HISTORICO' && <Archive className="w-3 h-3" />}
                <span>{org.label}</span>
                <span className="tabular-nums opacity-80">({org.count.toLocaleString('es-NI')})</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#747780] font-medium">
            <span className="tabular-nums">
              {total === 0
                ? '0 contratos'
                : `Mostrando ${((page - 1) * limit + 1).toLocaleString('es-NI')}–${Math.min(page * limit, total).toLocaleString('es-NI')} de ${total.toLocaleString('es-NI')}`}
            </span>
            <select
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Contratos por página"
              className="bg-[#F4F6F9] border border-[#E5E8EE] rounded-lg px-2 py-1 text-[11px] font-bold text-[#1B1D22] focus:outline-none cursor-pointer"
            >
              <option value={24}>24 / pág.</option>
              <option value={48}>48 / pág.</option>
              <option value={96}>96 / pág.</option>
            </select>
          </div>
        </div>
      </div>

      {/* Content */}
      {actionNotice && (
        <div
          role="alert"
          className={`rounded-2xl border p-3.5 text-xs font-semibold flex items-center justify-between gap-3 ${
            actionNotice.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {actionNotice.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle className="w-4 h-4 shrink-0" />}
            {actionNotice.text}
          </span>
          <button type="button" onClick={() => setActionNotice(null)} className="p-1 rounded-lg hover:bg-black/5 cursor-pointer" aria-label="Cerrar aviso">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {isLoading ? (
        <LoadingState message="Cargando contratos jurídicos..." />
      ) : error ? (
        <ErrorAlert message={error} />
      ) : contracts.length === 0 ? (
        <EmptyState
          icon={FileText}
          tone="neutral"
          title="No se encontraron contratos"
          description="Aún no hay contratos registrados para los criterios seleccionados."
        />
      ) : (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {contracts.map((c) => {
            const ops = getContractOpsSummary(c);
            const hist = parseHistoricalContractMeta(c.condiciones);
            const isContado = hist ? isHistoricalContado(hist) : isContractContado(c);
            return (
            <div
              key={c.id}
              className={`bg-white border rounded-2xl p-5 shadow-xs transition-all flex flex-col justify-between ${
                hist
                  ? 'border-indigo-200/80 hover:border-indigo-400'
                  : 'border-[#E5E8EE] hover:border-[#37474F]/40'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-[#E5E8EE] pb-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black font-mono text-[#37474F] bg-[#F4F6F9] px-2.5 py-1 rounded-lg border border-[#E5E8EE]">
                      {c.codigo}
                    </span>
                    {hist && (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center gap-1">
                        <Archive className="w-2.5 h-2.5" /> Histórico
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isContado ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-300 font-mono">
                        {hist?.condicionPago || 'Contado'}
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-blue-50 text-blue-800 border border-blue-300 font-mono">
                        {hist?.condicionPago || 'Crédito'}
                      </span>
                    )}
                    {getStatusBadge(c.estado)}
                  </div>
                </div>

                {/* Indicadores operativos de cierre manual, ampliaciones, ajustes de fechas y sustituciones */}
                {!hist && (ops.todosDevueltos || ops.sustituciones.length > 0 || (c.ampliaciones && c.ampliaciones.length > 0) || (c.reprogramaciones && c.reprogramaciones.length > 0)) && (
                  <div className="flex flex-wrap gap-1.5">
                    {c.reprogramaciones && c.reprogramaciones.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-[#1D2B4E] border border-slate-300">
                        <CalendarClock className="w-3 h-3 text-[#1D2B4E]" /> Fechas ajustadas ({c.reprogramaciones.length})
                      </span>
                    )}
                    {c.ampliaciones && c.ampliaciones.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#1D2B4E] border border-[#1A73E8]/30">
                        <CalendarPlus className="w-3 h-3 text-[#1A73E8]" /> Ampliado +{totalExtendedDays(c)}d
                      </span>
                    )}
                    {c.estado === 'ACTIVO' && ops.listoParaCerrar && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300">
                        <CheckCircle className="w-3 h-3" /> Equipos devueltos · Listo para cierre manual
                      </span>
                    )}
                    {c.estado === 'ACTIVO' && ops.todosDevueltos && ops.liquidacionPendienteCaja && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
                        <AlertTriangle className="w-3 h-3" /> Retorno anticipado · Pendiente en Caja
                      </span>
                    )}
                    {c.estado === 'ACTIVO' && ops.todosDevueltos && !ops.liquidacionPendienteCaja && ops.cortesPendientes > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
                        <Clock className="w-3 h-3" /> Equipos devueltos · {ops.cortesPendientes} corte(s) por facturar
                      </span>
                    )}
                    {ops.sustituciones.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FFF8E1] text-[#8A6100] border border-[#FDC62B]">
                        <ArrowLeftRight className="w-3 h-3" /> {ops.sustituciones.length} sustitución(es) de equipo
                      </span>
                    )}
                  </div>
                )}

                <div>
                  <span className="text-[9px] font-extrabold text-[#747780] uppercase block">Arrendatario / Cliente</span>
                  <h4 className="text-sm font-black text-[#1B1D22]">{c.cliente?.nombre}</h4>
                  {hist ? (
                    <>
                      <span className="text-[10px] text-indigo-700 font-mono font-bold block mt-0.5">
                        Acta #{hist.acta} · Historial Excel ({hist.tipo})
                      </span>
                      {hist.vendedor && (
                        <span className="text-[10px] text-[#37474F] font-semibold block mt-0.5">
                          Vendedor: {hist.vendedor}
                        </span>
                      )}
                      {hist.proyecto && (
                        <span className="text-[10px] text-[#555966] block mt-0.5 truncate" title={hist.proyecto}>
                          Proyecto: {hist.proyecto}
                        </span>
                      )}
                      {hist.ubicacion && (
                        <span className="text-[10px] text-[#555966] block mt-0.5 truncate" title={hist.ubicacion}>
                          Ubicación: {hist.ubicacion}
                        </span>
                      )}
                      {hist.facturaProlongo && (
                        <span className="text-[10px] text-amber-700 font-semibold block mt-0.5">
                          Prórroga: {hist.facturaProlongo}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      {c.cotizacion?.numeroCotizacion ? (
                        <span className="text-[10px] text-[#1A73E8] font-mono font-bold block mt-0.5">
                          Vínculo: Cotización {c.cotizacion.numeroCotizacion}
                        </span>
                      ) : (
                        <span className="text-[10px] text-emerald-700 font-mono font-bold block mt-0.5">
                          Origen: Creación Directa sin Cotización
                        </span>
                      )}
                      {(c.cotizacion as any)?.asesor && (
                        <span className="text-[10px] text-[#37474F] font-semibold block mt-0.5">
                          Asesor: {(c.cotizacion as any).asesor.nombre} {(c.cotizacion as any).asesor.apellido}
                        </span>
                      )}
                    </>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] bg-[#F8FAFC] p-3 rounded-xl border border-[#E5E8EE]">
                  <div>
                    <span className="text-[#747780] font-extrabold text-[9px] uppercase block">Vigencia Inicial</span>
                    <span className="font-bold text-[#37474F]">{formatDate(c.fechaInicio)}</span>
                  </div>
                  <div>
                    <span className="text-[#747780] font-extrabold text-[9px] uppercase block">Fin pactado</span>
                    <span className="font-bold text-[#37474F]">{formatDate(c.fechaFinPactada || c.fechaFin)}</span>
                  </div>
                </div>

                <div>
                  <span className="text-[9px] font-extrabold text-[#747780] uppercase block">
                    {hist ? 'Total Histórico (Excel)' : 'Depósito de Garantía'}
                  </span>
                  <span className={`text-sm font-black font-mono ${hist ? 'text-indigo-900' : 'text-[#1B1D22]'}`}>
                    {hist ? formatCurrency(hist.total ?? 0) : formatCurrency(c.depositoGarantia)}
                  </span>
                </div>
              </div>

              <div className="border-t border-[#E5E8EE] pt-3 mt-4 flex flex-col gap-2">
                {!hist && (
                  c.estado === 'SIN_ABRIR' ? (
                    <div className="flex gap-2">
                      <button
                        onClick={() => setSelectedContractForOpen(c)}
                        className={`text-white text-xs py-2 flex-1 flex items-center justify-center gap-1.5 shadow-xs font-black cursor-pointer rounded-xl transition-all ${
                          isContractContado(c)
                            ? 'bg-emerald-600 hover:bg-emerald-700'
                            : 'bg-[#1A73E8] hover:bg-[#1557B0]'
                        }`}
                      >
                        <Key className="w-3.5 h-3.5" />
                        {isContractContado(c)
                          ? 'Abrir (Contado)'
                          : 'Abrir (Crédito)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedContractForReschedule(c)}
                        className="text-xs py-2 px-3 flex items-center justify-center gap-1 font-bold rounded-xl border border-[#1D2B4E]/25 bg-white text-[#1D2B4E] hover:bg-[#EEF2F8] transition-all cursor-pointer"
                        title="Ajustar o reprogramar fechas del período (no es ampliación)"
                      >
                        <CalendarClock className="w-3.5 h-3.5" /> Fechas
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => setSelectedContractForCortes({ contract: c, mode: 'cortes' })}
                        className="btn-precision-primary bg-[#1A73E8] hover:bg-[#1557B0] text-xs py-2 flex-1 flex items-center justify-center gap-1.5 shadow-xs font-bold"
                      >
                        Cortes
                      </button>
                      {c.estado === 'ACTIVO' && !ops.todosDevueltos && (
                        <>
                          <button
                            type="button"
                            onClick={() => setSelectedContractForReschedule(c)}
                            className="text-xs py-2 px-2.5 flex items-center justify-center gap-1 font-bold rounded-xl border border-[#1D2B4E]/25 bg-white text-[#1D2B4E] hover:bg-[#EEF2F8] transition-all cursor-pointer"
                            title="Ajustar o reprogramar fechas del período (no es ampliación)"
                          >
                            <CalendarClock className="w-3.5 h-3.5" /> Fechas
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedContractForCortes({ contract: c, mode: 'extend' })}
                            className="text-xs py-2 px-3 flex items-center justify-center gap-1 font-bold rounded-xl border border-[#D99B00] bg-[#FFFDF5] text-[#1D2B4E] hover:bg-[#FFF5D6] transition-all cursor-pointer shadow-xs"
                            title="Ampliar plazo del contrato, agregar nuevos cortes y actualizar Operaciones"
                          >
                            <CalendarPlus className="w-3.5 h-3.5 text-[#D99B00]" /> Ampliar
                          </button>
                        </>
                      )}
                      {c.estado === 'ACTIVO' && (
                        <button
                          type="button"
                          onClick={() => openFinalizeModal(c)}
                          className={`text-xs py-2 px-3 flex items-center justify-center gap-1 font-bold rounded-xl border transition-all cursor-pointer ${
                            ops.listoParaCerrar
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-xs'
                              : 'btn-precision-outline border-slate-300 text-slate-700 hover:bg-slate-100'
                          }`}
                          title={
                            ops.listoParaCerrar
                              ? 'Todos los equipos regresaron y no hay pendientes: cerrar contrato'
                              : ops.blockers[0]?.title || 'Finalizar contrato manualmente (valida retornos, cortes y liquidaciones)'
                          }
                        >
                          <Flag className={`w-3.5 h-3.5 ${ops.listoParaCerrar ? 'text-white' : 'text-slate-500'}`} /> Finalizar
                        </button>
                      )}
                    </div>
                  )
                )}

                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={() => setContractToPrint(c)}
                    className="btn-precision-outline text-xs py-1.5 px-2.5 border-[#1A73E8]/30 text-[#1A73E8] hover:bg-[#E8F0FE] flex items-center gap-1 flex-1 justify-center"
                  >
                    <Printer className="w-3.5 h-3.5" /> Formato
                  </button>

                  <button
                    onClick={() => setSelectedContractForDetail(c)}
                    className="btn-precision-outline text-xs py-1.5 px-3 border-[#37474F]/30 text-[#37474F] hover:bg-[#F4F6F9] flex-1 text-center"
                  >
                    Ficha Legal
                  </button>
                </div>
              </div>
            </div>
            );
          })}
        </div>

        {/* Barra de Paginación */}
        {totalPages > 1 && (
          <div className="bg-white border border-[#E5E8EE] rounded-2xl px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
            <span className="text-xs text-[#747780] font-medium tabular-nums">
              Página <strong className="text-[#1B1D22]">{page}</strong> de{' '}
              <strong className="text-[#1B1D22]">{totalPages}</strong> ·{' '}
              {total.toLocaleString('es-NI')} contratos en total
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage(1)}
                className="btn-precision-outline p-2 disabled:opacity-40 cursor-pointer"
                aria-label="Primera página"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn-precision-outline px-3 py-1.5 text-xs flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="btn-precision-outline px-3 py-1.5 text-xs flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                Siguiente <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage(totalPages)}
                className="btn-precision-outline p-2 disabled:opacity-40 cursor-pointer"
                aria-label="Última página"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        </>
      )}

      {/* Modal de Cortes de Facturación / Ampliación */}
      {selectedContractForCortes && (
        <ContractCortesModal
          contract={selectedContractForCortes.contract}
          initialMode={selectedContractForCortes.mode}
          onClose={() => {
            setSelectedContractForCortes(null);
            loadContracts();
          }}
          onUpdate={loadContracts}
        />
      )}

      {/* Modal para Abrir Contrato y Configurar Cortes */}
      {selectedContractForOpen && (
        <ContractOpenModal
          contract={selectedContractForOpen}
          onClose={() => setSelectedContractForOpen(null)}
          onSuccess={() => {
            setSelectedContractForOpen(null);
            loadContracts();
            setActiveTab('ACTIVO');
          }}
        />
      )}

      {selectedContractForReschedule && (
        <RescheduleContractDatesModal
          contract={selectedContractForReschedule}
          onClose={() => setSelectedContractForReschedule(null)}
          onSuccess={(updated) => {
            setSelectedContractForReschedule(null);
            setActionNotice({
              type: 'success',
              text: `Fechas de ${updated.codigo} actualizadas (${formatDate(updated.fechaInicio)} → ${formatDate(updated.fechaFinPactada || updated.fechaFin)}).`,
            });
            loadContracts();
          }}
          onSwitchToExtend={
            selectedContractForReschedule.estado === 'ACTIVO'
              ? () => {
                  const target = selectedContractForReschedule;
                  setSelectedContractForReschedule(null);
                  setSelectedContractForCortes({ contract: target, mode: 'extend' });
                }
              : undefined
          }
        />
      )}

      {/* Modal de Detalle */}
      {selectedContractForDetail && (
        <div className="fixed inset-0 bg-[#37474F]/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn font-sans">
          <div className="bg-white rounded-3xl border border-[#E5E8EE] shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            
            <div className="p-6 bg-[#37474F] text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-white/10">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-black tracking-tight">Ficha Legal de Contrato {selectedContractForDetail.codigo}</h3>
                  <p className="text-xs text-white/80 font-medium">Cliente: {selectedContractForDetail.cliente?.nombre}</p>
                </div>
              </div>

              <button
                onClick={() => setSelectedContractForDetail(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-1 text-xs">
              {(() => {
                const detailHist = parseHistoricalContractMeta(selectedContractForDetail.condiciones);
                if (!detailHist) {
                  return (
                    <>
                      <div className="grid grid-cols-2 gap-4 bg-[#F8FAFC] p-4 rounded-2xl border border-[#E5E8EE]">
                        <div>
                          <span className="text-[10px] font-extrabold text-[#747780] uppercase block">Período de Contrato</span>
                          <span className="font-extrabold text-[#1B1D22]">
                            {formatDate(selectedContractForDetail.fechaInicio)} - {formatDate(selectedContractForDetail.fechaFinPactada || selectedContractForDetail.fechaFin)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] font-extrabold text-[#747780] uppercase block">Depósito de Garantía Custodiado</span>
                          <span className="font-mono font-black text-sm text-[#1B1D22]">
                            {formatCurrency(selectedContractForDetail.depositoGarantia)}
                          </span>
                        </div>
                      </div>

                      <div>
                        <h4 className="font-black text-[#1B1D22] uppercase tracking-wider text-[11px] mb-2">Equipos y Valores de Renta</h4>
                        <div className="border border-[#E5E8EE] rounded-xl overflow-hidden divide-y divide-[#E5E8EE]">
                          {selectedContractForDetail.items.map((it, idx) => (
                            <div key={idx} className="p-3 flex items-center justify-between font-medium">
                              <div>
                                <span className="font-extrabold text-[#1B1D22] block">{formatEquipmentFullName(it.equipo, { includeCode: true })}</span>
                                <span className="text-[10px] text-[#747780]">
                                  Tipo Control: {it.tipoControl || it.equipo?.tipoControl}
                                </span>
                              </div>
                              <div className="text-right">
                                <span className="font-mono font-bold text-[#1A73E8] block">{formatCurrency(it.precioRenta)} /día</span>
                                <span className="text-[10px] text-[#747780]">Cantidad: {it.cantidad} u.</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  );
                }
                return (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 bg-indigo-50/50 p-4 rounded-2xl border border-indigo-200">
                      <div>
                        <span className="text-[10px] font-extrabold text-indigo-700 uppercase block">Período de Contrato</span>
                        <span className="font-extrabold text-[#1B1D22]">
                          {formatDate(selectedContractForDetail.fechaInicio)} - {formatDate(selectedContractForDetail.fechaFinPactada || selectedContractForDetail.fechaFin)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold text-indigo-700 uppercase block">Acta / Tipo</span>
                        <span className="font-mono font-black text-[#1B1D22]">
                          #{detailHist.acta} · {detailHist.tipo}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold text-indigo-700 uppercase block">Total Histórico (Excel)</span>
                        <span className="font-mono font-black text-sm text-indigo-900">
                          {formatCurrency(detailHist.total ?? 0)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold text-indigo-700 uppercase block">Estado Original</span>
                        <span className="font-bold text-[#1B1D22]">{detailHist.estadoOriginal || selectedContractForDetail.estado}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold text-indigo-700 uppercase block">Condición de Pago</span>
                        <span className="font-bold text-[#1B1D22]">{detailHist.condicionPago || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold text-indigo-700 uppercase block">Vendedor</span>
                        <span className="font-bold text-[#1B1D22]">{detailHist.vendedor || '—'}</span>
                      </div>
                      {detailHist.proyecto && (
                        <div className="col-span-2 sm:col-span-3">
                          <span className="text-[10px] font-extrabold text-indigo-700 uppercase block">Proyecto</span>
                          <span className="font-semibold text-[#1B1D22]">{detailHist.proyecto}</span>
                        </div>
                      )}
                      {detailHist.ubicacion && (
                        <div className="col-span-2 sm:col-span-3">
                          <span className="text-[10px] font-extrabold text-indigo-700 uppercase block">Ubicación</span>
                          <span className="font-semibold text-[#1B1D22]">{detailHist.ubicacion}</span>
                        </div>
                      )}
                      {detailHist.facturaProlongo && (
                        <div className="col-span-2 sm:col-span-3">
                          <span className="text-[10px] font-extrabold text-amber-700 uppercase block">Factura que Prolongó</span>
                          <span className="font-mono font-bold text-amber-900">{detailHist.facturaProlongo}</span>
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl bg-[#F8FAFC] border border-[#E5E8EE] p-3.5 text-[#555966] flex items-center gap-2.5">
                      <Archive className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>
                        Registro histórico importado desde Excel (2024–2026) sin desglose de maquinaria individual ni impacto en facturación, CxC, contabilidad o inventario.
                      </span>
                    </div>
                  </>
                );
              })()}

              {/* Historial de Ampliaciones / Prórrogas */}
              {(selectedContractForDetail.ampliaciones || []).length > 0 && (
                <div>
                  <h4 className="font-black text-[#1D2B4E] uppercase tracking-wider text-[11px] mb-2 flex items-center gap-1.5">
                    <CalendarPlus className="w-3.5 h-3.5 text-[#1A73E8]" />
                    Historial de Ampliaciones de Plazo ({selectedContractForDetail.ampliaciones?.length})
                  </h4>
                  <div className="space-y-2">
                    {(selectedContractForDetail.ampliaciones || []).map((amp) => (
                      <div key={amp.id} className="p-3 rounded-xl bg-blue-50/60 border border-blue-200 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#1D2B4E]">
                            {amp.fechaFinAnterior ? formatDate(amp.fechaFinAnterior) : '—'} → {amp.fechaFinNueva ? formatDate(amp.fechaFinNueva) : '—'} (+{amp.diasAdicionales} día{amp.diasAdicionales === 1 ? '' : 's'})
                          </span>
                          <span className="font-mono font-bold text-emerald-700">
                            +{formatCurrency(amp.montoAdicional)}
                          </span>
                        </div>
                        {amp.motivo && (
                          <p className="text-[11px] text-[#37474F]">{amp.motivo}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Historial de Ajustes / Reprogramaciones de Fechas */}
              {(selectedContractForDetail.reprogramaciones || []).length > 0 && (
                <div>
                  <h4 className="font-black text-[#1D2B4E] uppercase tracking-wider text-[11px] mb-2 flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-[#1D2B4E]" />
                    Historial de Ajustes de Fechas ({selectedContractForDetail.reprogramaciones?.length})
                  </h4>
                  <div className="space-y-2">
                    {(selectedContractForDetail.reprogramaciones || []).map((rep) => (
                      <div key={rep.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#1D2B4E] text-[11px]">
                            {rep.fechaInicioAnterior ? formatDate(rep.fechaInicioAnterior) : '—'}–{rep.fechaFinAnterior ? formatDate(rep.fechaFinAnterior) : '—'}
                            {' → '}
                            {rep.fechaInicioNueva ? formatDate(rep.fechaInicioNueva) : '—'}–{rep.fechaFinNueva ? formatDate(rep.fechaFinNueva) : '—'}
                          </span>
                          <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700">
                            {rep.diasAnteriores}d → {rep.diasNuevos}d
                            {rep.desplazamientoDias !== 0
                              ? ` (${rep.desplazamientoDias > 0 ? `+${rep.desplazamientoDias}` : rep.desplazamientoDias}d)`
                              : ''}
                          </span>
                        </div>
                        {rep.motivo && (
                          <p className="text-[11px] text-[#37474F]">{rep.motivo}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Historial de Sustituciones de Equipo (si hubo cambios por avería) */}
              {(() => {
                const detailOps = getContractOpsSummary(selectedContractForDetail);
                if (detailOps.sustituciones.length === 0) return null;
                return (
                  <div>
                    <h4 className="font-black text-[#1D2B4E] uppercase tracking-wider text-[11px] mb-2 flex items-center gap-1.5">
                      <ArrowLeftRight className="w-3.5 h-3.5 text-[#D99B00]" />
                      Historial de Cambios / Sustituciones de Equipo ({detailOps.sustituciones.length})
                    </h4>
                    <div className="space-y-2">
                      {detailOps.sustituciones.map((s: any) => (
                        <div key={s.id} className="p-3 rounded-xl bg-[#FFFDF5] border border-[#FDC62B]/60 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-[#1D2B4E]">
                              Acta {s.codigo || s.actaEntregaData?.folio || '—'}
                            </span>
                            <span className="text-[10px] font-semibold text-[#6E6E6E]">
                              {s.fechaDespacho ? formatDate(s.fechaDespacho) : ''}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#37474F] leading-relaxed">
                            {s.actaEntregaData?.observaciones || s.comentarios || 'Sustitución de equipo en obra.'}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              <div>
                <h4 className="font-black text-[#1B1D22] uppercase tracking-wider text-[11px] mb-1">Cláusulas Legales y Términos</h4>
                <div className="bg-[#F4F6F9] p-3 rounded-xl border border-[#E5E8EE] text-[#37474F] italic leading-relaxed">
                  "{selectedContractForDetail.condiciones}"
                </div>
              </div>
            </div>

            <div className="border-t border-[#E5E8EE] p-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    const c = selectedContractForDetail;
                    setSelectedContractForDetail(null);
                    setContractToPrint(c);
                  }}
                  className="btn-precision-primary bg-[#1A73E8] text-xs flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" /> Ver / Imprimir Formato Oficial
                </button>

                {canSwapEquipment &&
                  selectedContractForDetail.estado === 'ACTIVO' &&
                  getContractOpsSummary(selectedContractForDetail).enObra > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const c = selectedContractForDetail;
                        setSelectedContractForDetail(null);
                        setSelectedContractForSwap(c);
                      }}
                      className="btn-precision-outline text-xs flex items-center gap-1.5 border-[#1D2B4E]/35 text-[#1D2B4E] hover:bg-[#EEF2F8]"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 text-[#D99B00]" /> Cambiar / Sustituir Equipo
                    </button>
                  )}
              </div>

              <button
                onClick={() => setSelectedContractForDetail(null)}
                className="btn-precision-outline text-xs"
              >
                Cerrar Ficha
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Modal de Finalización / Bloqueos Pendientes */}
      {contractToFinalize && (() => {
        const finalizeOps = getContractOpsSummary(contractToFinalize);
        const hasBlockers = finalizeOps.blockers.length > 0;
        const hasEarlyReturnBlocker = finalizeOps.liquidacionPendienteCaja;
        const hasCortesBlocker = finalizeOps.cortesPendientes > 0;

        return (
          <div
            className="fixed inset-0 z-50 bg-[#0F182E]/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn font-sans"
            onClick={() => {
              if (!isFinalizing) {
                setContractToFinalize(null);
                setFinalizeModalError(null);
              }
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="modal-finalize-contract-title"
              className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 bg-[#1D2B4E] text-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`p-2 rounded-xl shrink-0 ${hasBlockers ? 'bg-[#FDC62B]/20 text-[#FDC62B]' : 'bg-emerald-500/20 text-emerald-300'}`}>
                    {hasBlockers ? <AlertTriangle className="w-5 h-5" /> : <Flag className="w-5 h-5" />}
                  </div>
                  <div className="min-w-0">
                    <h3 id="modal-finalize-contract-title" className="text-sm sm:text-base font-bold tracking-tight truncate">
                      {hasBlockers
                        ? `No se puede finalizar ${contractToFinalize.codigo}`
                        : `Finalizar contrato ${contractToFinalize.codigo}`}
                    </h3>
                    <p className="text-[11px] text-white/75 truncate">
                      {contractToFinalize.cliente?.nombre || 'Cliente'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isFinalizing}
                  onClick={() => {
                    setContractToFinalize(null);
                    setFinalizeModalError(null);
                  }}
                  className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs overflow-y-auto">
                {finalizeModalError && (
                  <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-3 text-red-800 flex items-start gap-2.5 leading-relaxed">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                    <span className="font-medium">{finalizeModalError}</span>
                  </div>
                )}

                {hasBlockers ? (
                  <>
                    <p className="text-[#4A5568] leading-relaxed">
                      Para cerrar definitivamente este contrato, primero debes resolver {finalizeOps.blockers.length === 1 ? 'el siguiente pendiente' : 'los siguientes pendientes'}:
                    </p>
                    <div className="space-y-2.5">
                      {finalizeOps.blockers.map((blocker) => (
                        <div
                          key={blocker.code}
                          className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5"
                        >
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                          <div className="space-y-0.5">
                            <p className="font-bold text-[#1D2B4E]">{blocker.title}</p>
                            <p className="text-[11px] text-amber-900/90 leading-relaxed">{blocker.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-[#4A5568] leading-relaxed">
                      ¿Confirmas que deseas cerrar definitivamente el arrendamiento{' '}
                      <strong className="font-semibold text-[#1D2B4E]">{contractToFinalize.codigo}</strong>? Esta acción pasará el contrato a estado <strong className="font-semibold text-[#1D2B4E]">FINALIZADO</strong>.
                    </p>
                    <div className="rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[#686B76]">Equipos devueltos</span>
                        <span className="font-semibold text-emerald-700 tabular-nums">
                          {finalizeOps.totalRetornado} / {finalizeOps.totalDespachado}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#686B76]">Cortes pendientes</span>
                        <span className="font-semibold text-emerald-700">0</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#686B76]">Retorno anticipado pendiente</span>
                        <span className="font-semibold text-emerald-700">Ninguno</span>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 shrink-0">
                {hasBlockers ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setContractToFinalize(null);
                        setFinalizeModalError(null);
                      }}
                      className="btn-precision-outline text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
                    >
                      Entendido
                    </button>
                    {hasCortesBlocker && !hasEarlyReturnBlocker && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = contractToFinalize;
                          setContractToFinalize(null);
                          setFinalizeModalError(null);
                          setSelectedContractForCortes({ contract: target, mode: 'cortes' });
                        }}
                        className="btn-precision-primary text-xs py-2 px-4 cursor-pointer w-full sm:w-auto inline-flex items-center justify-center gap-1.5"
                      >
                        Ver Cortes <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {hasEarlyReturnBlocker && (
                      <button
                        type="button"
                        onClick={navigateToBillingEarlyReturns}
                        className="btn-precision-primary text-xs py-2 px-4 cursor-pointer w-full sm:w-auto inline-flex items-center justify-center gap-1.5"
                      >
                        Ir a Retornos Anticipados <ArrowRight className="w-3.5 h-3.5 text-[#FDC62B]" />
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={isFinalizing}
                      onClick={() => {
                        setContractToFinalize(null);
                        setFinalizeModalError(null);
                      }}
                      className="btn-precision-outline text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={isFinalizing}
                      onClick={handleConfirmFinalizeContract}
                      className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold rounded-xl text-xs py-2 px-4 cursor-pointer w-full sm:w-auto inline-flex items-center justify-center gap-1.5 shadow-xs transition-all"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      {isFinalizing ? 'Finalizando...' : 'Confirmar Finalización'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal de Sustitución de Maquinaria desde Contratos */}
      {selectedContractForSwap && (
        <SwapEquipmentModal
          contract={selectedContractForSwap}
          onClose={() => setSelectedContractForSwap(null)}
          onSuccess={async () => {
            const code = selectedContractForSwap.codigo;
            setSelectedContractForSwap(null);
            setActionNotice({
              type: 'success',
              text: `Sustitución de equipo aplicada en contrato ${code}. El equipo averiado pasó a taller y el reemplazo quedó despachado.`,
            });
            await loadContracts();
          }}
        />
      )}

    </div>
  );
};
