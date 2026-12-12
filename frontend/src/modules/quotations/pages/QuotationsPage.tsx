import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  AlertCircle,
  Sparkles,
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  Users,
  User as UserIcon,
  Send,
  Truck,
  CheckCircle2,
  Plus,
  ShieldCheck,
  FileEdit,
  Eye,
  ExternalLink,
  Link2,
  Check,
  History,
  FileText,
  Pencil,
  XCircle,
  X,
  ArrowRight,
  CheckCheck,
} from 'lucide-react';
import { LoadingState } from '../../../shared/components/LoadingState';
import { EmptyState } from '../../../shared/components/EmptyState';
import {
  getQuotations,
  acceptQuotationOnBehalf,
  approveInternalQuotation,
  cancelQuotation,
  sendQuotationEmail,
  confirmExternalAvailability,
  type ConfirmExternalItemPayload,
} from '../services/quotations.api';
import type { Cotizacion } from '../types/quotation.types';
import { EstadoCotizacionValues } from '../types/quotation.types';
import { formatCurrency } from '../../../shared/utils/formatters';
import { groupQuotationsByNumber, type QuotationGroup } from '../utils/quotation-groups';
import { QuotationForm } from '../components/QuotationForm';
import { QuotationPrintView } from '../components/QuotationPrintView';
import { VersionHistoryModal } from '../components/VersionHistoryModal';
import { AcceptOnBehalfModal } from '../components/AcceptOnBehalfModal';
import { CancelQuotationModal } from '../components/CancelQuotationModal';
import { ConfirmExternalAvailabilityModal } from '../components/ConfirmExternalAvailabilityModal';
import { SendQuotationModal } from '../components/SendQuotationModal';
import { getStoredUser } from '../../../shared/utils/auth-storage';

type QuotationTab =
  | 'ALL'
  | 'APPROVAL'
  | 'PENDING'
  | 'SENT'
  | 'RETURNED'
  | 'APPROVED'
  | 'CANCELLED';

const isReturnedQuotation = (q: Cotizacion): boolean =>
  q.estado !== EstadoCotizacionValues.CANCELADA &&
  (q.estado === EstadoCotizacionValues.RECHAZADA ||
    !!q.motivoRechazo ||
    !!q.notasRevision);

const formatShortDate = (dateValue?: string | null): string => {
  if (!dateValue) return '—';
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('es-NI', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

export const QuotationsPage: React.FC = () => {
  const [quotations, setQuotations] = useState<Cotizacion[]>([]);
  const [filteredGroups, setFilteredGroups] = useState<QuotationGroup[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<QuotationTab>('ALL');
  const [viewScope, setViewScope] = useState<'MINE' | 'ALL'>('MINE');
  const [selectedAdvisor, setSelectedAdvisor] = useState('ALL');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingQuotation, setEditingQuotation] = useState<Cotizacion | null>(null);
  const [printingQuotation, setPrintingQuotation] = useState<Cotizacion | null>(null);
  const [historyQuoteNumber, setHistoryQuoteNumber] = useState<string | null>(null);

  // Estados para aceptación en nombre del cliente, envío por correo, renta externa y cancelación
  const [acceptingQuotation, setAcceptingQuotation] = useState<Cotizacion | null>(null);
  const [isAccepting, setIsAccepting] = useState(false);
  const [sendingQuotation, setSendingQuotation] = useState<Cotizacion | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [confirmingExternalQuotation, setConfirmingExternalQuotation] =
    useState<Cotizacion | null>(null);
  const [isConfirmingExternal, setIsConfirmingExternal] = useState(false);
  const [cancellingQuotation, setCancellingQuotation] = useState<Cotizacion | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [startModification, setStartModification] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const copyPublicLink = async (tokenPublico?: string | null) => {
    if (!tokenPublico) return;
    const url = `${window.location.origin}/cotizacion/${tokenPublico}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(tokenPublico);
      setTimeout(() => setCopiedToken(null), 3000);
    } catch {
      setActionFeedback({
        type: 'error',
        message: `No se pudo copiar automáticamente al portapapeles. Enlace público: ${url}`,
      });
    }
  };

  const handleConfirmAcceptOnBehalf = async (data: {
    medioConfirmacion: string;
    notas: string;
  }) => {
    if (!acceptingQuotation) return;
    setIsAccepting(true);
    try {
      const res = await acceptQuotationOnBehalf(acceptingQuotation.id, data);
      setActionFeedback({
        type: 'success',
        message:
          res.message ||
          `Cotización aceptada y Contrato ${res.data.codigoContrato || ''} generado con éxito.`,
      });
      await loadData();
    } catch (err: any) {
      setActionFeedback({
        type: 'error',
        message:
          err?.response?.data?.message || err?.message || 'Error al aceptar la cotización.',
      });
      throw err;
    } finally {
      setIsAccepting(false);
    }
  };

  const currentUser = getStoredUser<any>();

  const userRoles: string[] = (currentUser?.roles || []).map((r: any) =>
    typeof r === 'string' ? r : r?.nombre || r?.rol?.nombre || '',
  );
  const isAdvisorOnly =
    userRoles.includes('COMERCIAL') &&
    !userRoles.includes('ADMIN') &&
    !userRoles.includes('GERENTE');
  const canApproveInternal = userRoles.some((r) =>
    ['ADMIN', 'GERENTE', 'SUPERADMIN'].includes(r),
  );
  const canConfirmAnyExternal = userRoles.some((r) =>
    ['ADMIN', 'GERENTE', 'SUPERADMIN', 'OPERACIONES', 'INVENTARIO'].includes(r),
  );

  const isQuoteOwner = (q: Cotizacion): boolean => {
    if (!currentUser?.id) return false;
    return (
      q.asesorId === currentUser.id ||
      q.asesor?.id === currentUser.id ||
      q.cliente?.vendedorId === currentUser.id
    );
  };

  const canMutateQuotation = (q: Cotizacion): boolean =>
    canApproveInternal || !isAdvisorOnly || isQuoteOwner(q);

  const getExternalRentalSummary = (q: Cotizacion) => {
    const extItems = (q.items || []).filter((it) => Boolean(it.requiereRentaExterna));
    const pending = extItems.filter((it) => !it.disponibilidadExternaConfirmada);
    const confirmed = extItems.filter((it) => Boolean(it.disponibilidadExternaConfirmada));
    return {
      hasExternal: extItems.length > 0,
      pendingCount: pending.length,
      confirmedCount: confirmed.length,
      isBlockedForContract: pending.length > 0,
    };
  };

  const canSendToClient = (q: Cotizacion): boolean => {
    if (!canMutateQuotation(q)) return false;
    return (
      q.estado === EstadoCotizacionValues.PENDIENTE ||
      q.estado === EstadoCotizacionValues.ENVIADA ||
      q.estado === EstadoCotizacionValues.VISTA
    );
  };

  const canAcceptOnBehalf = (q: Cotizacion): boolean => {
    if (!canMutateQuotation(q)) return false;
    return (
      q.estado === EstadoCotizacionValues.ENVIADA ||
      q.estado === EstadoCotizacionValues.VISTA
    );
  };

  const canCancelQuotation = (q: Cotizacion): boolean =>
    canMutateQuotation(q) &&
    (q.estado === EstadoCotizacionValues.PENDIENTE ||
      q.estado === EstadoCotizacionValues.ENVIADA ||
      q.estado === EstadoCotizacionValues.VISTA ||
      q.estado === EstadoCotizacionValues.ACEPTADA ||
      q.estado === EstadoCotizacionValues.CONVERTIDA_A_CONTRATO);

  const canModifyQuotation = (q: Cotizacion): boolean =>
    canMutateQuotation(q) &&
    (q.estado === EstadoCotizacionValues.PENDIENTE ||
      q.estado === EstadoCotizacionValues.ENVIADA ||
      q.estado === EstadoCotizacionValues.VISTA);

  const handleConfirmSendToClient = async (emailDestino: string) => {
    if (!sendingQuotation) return;
    setIsSending(true);
    try {
      const res = await sendQuotationEmail(sendingQuotation.id, { emailDestino });
      setActionFeedback({
        type: 'success',
        message:
          res.message ||
          `Cotización ${sendingQuotation.numeroCotizacion} enviada a ${emailDestino}.`,
      });
      await loadData();
    } catch (err: any) {
      setActionFeedback({
        type: 'error',
        message:
          err?.response?.data?.message ||
          err?.message ||
          'Error al enviar la cotización al cliente.',
      });
      throw err;
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirmExternalAvailability = async (payload: {
    items: ConfirmExternalItemPayload[];
  }) => {
    if (!confirmingExternalQuotation) return;
    setIsConfirmingExternal(true);
    try {
      const res = await confirmExternalAvailability(confirmingExternalQuotation.id, payload);
      setActionFeedback({
        type: 'success',
        message:
          res.message ||
          `Disponibilidad confirmada para ${confirmingExternalQuotation.numeroCotizacion}. Ya se puede formalizar el contrato.`,
      });
      await loadData();
    } catch (err: any) {
      setActionFeedback({
        type: 'error',
        message:
          err?.response?.data?.message ||
          err?.message ||
          'Error al confirmar disponibilidad de renta externa.',
      });
      throw err;
    } finally {
      setIsConfirmingExternal(false);
    }
  };

  const handleConfirmCancelQuotation = async (motivo: string) => {
    if (!cancellingQuotation) return;
    setIsCancelling(true);
    try {
      const res = await cancelQuotation(cancellingQuotation.id, motivo);
      setActionFeedback({
        type: 'success',
        message:
          res.message ||
          `Cotización ${cancellingQuotation.numeroCotizacion} cancelada con éxito.`,
      });
      await loadData();
    } catch (err: any) {
      setActionFeedback({
        type: 'error',
        message:
          err?.response?.data?.message || err?.message || 'Error al cancelar la cotización.',
      });
      throw err;
    } finally {
      setIsCancelling(false);
    }
  };

  const handleApproveInternal = async (q: Cotizacion) => {
    setApprovingId(q.id);
    try {
      const res = await approveInternalQuotation(q.id);
      setActionFeedback({
        type: 'success',
        message:
          res.message ||
          `Cotización ${q.numeroCotizacion} aprobada internamente y marcada como enviada al cliente.`,
      });
      await loadData();
    } catch (err: any) {
      setActionFeedback({
        type: 'error',
        message:
          err?.response?.data?.message || err?.message || 'Error al autorizar la cotización.',
      });
    } finally {
      setApprovingId(null);
    }
  };

  const handleSuggestModification = (q: Cotizacion) => {
    setEditingQuotation(q);
    setStartModification(true);
    setIsFormOpen(true);
  };

  const groupedQuotations = useMemo(
    () => groupQuotationsByNumber(quotations),
    [quotations],
  );

  const mineGroups = useMemo(() => {
    if (!currentUser?.id) return groupedQuotations;
    return groupedQuotations.filter(({ latest: q }) => isQuoteOwner(q));
  }, [groupedQuotations, currentUser?.id]);

  const scopedGroups = useMemo(
    () => (viewScope === 'MINE' ? mineGroups : groupedQuotations),
    [viewScope, mineGroups, groupedQuotations],
  );

  const advisorOptions = useMemo(() => {
    const map = new Map<string, string>();
    quotations.forEach((q) => {
      if (q.asesor?.id) {
        map.set(q.asesor.id, `${q.asesor.nombre} ${q.asesor.apellido}`.trim());
      }
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [quotations]);

  const summary = useMemo(() => {
    const latestQuotes = scopedGroups.map((g) => g.latest);
    const sumTotal = (list: Cotizacion[]) =>
      list.reduce((acc, item) => acc + (Number(item.total) || 0), 0);

    const approvalQuotes = latestQuotes.filter(
      (q) => q.estado === EstadoCotizacionValues.EN_REVISION,
    );
    const pendingQuotes = latestQuotes.filter(
      (q) =>
        q.estado === EstadoCotizacionValues.BORRADOR ||
        q.estado === EstadoCotizacionValues.PENDIENTE,
    );
    const sentQuotes = latestQuotes.filter(
      (q) =>
        q.estado === EstadoCotizacionValues.ENVIADA ||
        q.estado === EstadoCotizacionValues.VISTA,
    );
    const returnedQuotes = latestQuotes.filter(isReturnedQuotation);
    const approvedQuotes = latestQuotes.filter(
      (q) =>
        q.estado === EstadoCotizacionValues.ACEPTADA ||
        q.estado === EstadoCotizacionValues.CONVERTIDA_A_CONTRATO,
    );
    const cancelledQuotes = latestQuotes.filter(
      (q) => q.estado === EstadoCotizacionValues.CANCELADA,
    );

    return {
      countAll: latestQuotes.length,
      countApproval: approvalQuotes.length,
      amountApproval: sumTotal(approvalQuotes),
      countPending: pendingQuotes.length,
      countSent: sentQuotes.length,
      countReturned: returnedQuotes.length,
      countApproved: approvedQuotes.length,
      countCancelled: cancelledQuotes.length,
    };
  }, [scopedGroups]);

  const toggleFolder = (key: string) => {
    setExpandedFolders((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const data = await getQuotations({ all: true });
      setQuotations(data);
    } catch (error) {
      console.error('Error loading quotations', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    let result = scopedGroups;

    // Filtro por pestaña usando la versión vigente de cada carpeta
    if (activeTab === 'APPROVAL') {
      result = result.filter(
        ({ latest: q }) => q.estado === EstadoCotizacionValues.EN_REVISION,
      );
    } else if (activeTab === 'PENDING') {
      result = result.filter(
        ({ latest: q }) =>
          q.estado === EstadoCotizacionValues.BORRADOR ||
          q.estado === EstadoCotizacionValues.PENDIENTE,
      );
    } else if (activeTab === 'SENT') {
      result = result.filter(
        ({ latest: q }) =>
          q.estado === EstadoCotizacionValues.ENVIADA ||
          q.estado === EstadoCotizacionValues.VISTA,
      );
    } else if (activeTab === 'RETURNED') {
      result = result.filter(({ latest: q }) => isReturnedQuotation(q));
    } else if (activeTab === 'APPROVED') {
      result = result.filter(
        ({ latest: q }) =>
          q.estado === EstadoCotizacionValues.ACEPTADA ||
          q.estado === EstadoCotizacionValues.CONVERTIDA_A_CONTRATO,
      );
    } else if (activeTab === 'CANCELLED') {
      result = result.filter(
        ({ latest: q }) => q.estado === EstadoCotizacionValues.CANCELADA,
      );
    }

    // Filtro por creador/asesor cuando está en vista "Todas las cotizaciones"
    if (viewScope === 'ALL' && selectedAdvisor !== 'ALL') {
      result = result.filter(
        ({ latest: q }) => (q.asesorId || q.asesor?.id) === selectedAdvisor,
      );
    }

    // Filtro por búsqueda
    const query = searchQuery.toLowerCase().trim();
    if (query !== '') {
      result = result.filter(
        ({ latest: q }) =>
          q.numeroCotizacion?.toLowerCase().includes(query) ||
          q.cliente?.nombre.toLowerCase().includes(query) ||
          q.proyecto?.toLowerCase().includes(query) ||
          (q.asesor
            ? `${q.asesor.nombre} ${q.asesor.apellido}`.toLowerCase().includes(query)
            : false),
      );
    }

    setFilteredGroups(result);
  }, [searchQuery, activeTab, selectedAdvisor, viewScope, scopedGroups]);

  const handleCreateNew = () => {
    setEditingQuotation(null);
    setStartModification(false);
    setIsFormOpen(true);
  };

  const handleEdit = (q: Cotizacion) => {
    setEditingQuotation(q);
    setStartModification(false);
    setIsFormOpen(true);
  };

  const handlePrint = (q: Cotizacion) => {
    setPrintingQuotation(q);
  };

  const getStatusBadge = (q: Cotizacion) => {
    const base =
      'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border w-max whitespace-nowrap';

    if (q.estado === EstadoCotizacionValues.CANCELADA) {
      return (
        <span className={`${base} bg-red-50 text-red-700 border-red-200`}>
          <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
          Cancelada
        </span>
      );
    }
    if (q.estado === EstadoCotizacionValues.CONVERTIDA_A_CONTRATO) {
      return (
        <span className={`${base} bg-emerald-50 text-emerald-700 border-emerald-200`}>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
          En contrato
        </span>
      );
    }
    if (q.estado === EstadoCotizacionValues.ACEPTADA) {
      return (
        <span className={`${base} bg-emerald-50 text-emerald-700 border-emerald-200`}>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          Aceptada
        </span>
      );
    }
    if (
      q.estado === EstadoCotizacionValues.RECHAZADA ||
      (q.estado !== EstadoCotizacionValues.PENDIENTE && !!q.notasRevision)
    ) {
      return (
        <span
          className={`${base} bg-orange-50 text-orange-800 border-orange-200`}
          title={q.notasRevision || 'Cotización devuelta con observaciones'}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" />
          Devuelta
        </span>
      );
    }
    switch (q.estado) {
      case EstadoCotizacionValues.EN_REVISION:
        return (
          <span
            className={`${base} bg-amber-50 text-amber-800 border-amber-300`}
            title="En cola de autorización gerencial"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#FDC62B] ring-1 ring-amber-500/40 shrink-0" />
            Por aprobar
          </span>
        );
      case EstadoCotizacionValues.PENDIENTE:
        return (
          <span
            className={`${base} bg-[#EEF2F8] text-[#1D2B4E] border-[#1D2B4E]/20`}
            title="Autorizada por Gerencia (lista para enviar al cliente)"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#1D2B4E] shrink-0" />
            Autorizada
          </span>
        );
      case EstadoCotizacionValues.ENVIADA:
        return (
          <span className={`${base} bg-sky-50 text-sky-800 border-sky-200`}>
            <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
            Enviada
          </span>
        );
      case EstadoCotizacionValues.VISTA:
        return (
          <span className={`${base} bg-indigo-50 text-indigo-800 border-indigo-200`}>
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
            Vista
          </span>
        );
      default:
        return (
          <span className={`${base} bg-slate-100 text-slate-700 border-slate-200`}>
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
            Borrador
          </span>
        );
    }
  };

  const renderRowActions = (q: Cotizacion, layout: 'desktop' | 'mobile') => {
    const extStatus = getExternalRentalSummary(q);
    const canApproveThis =
      canApproveInternal &&
      (q.estado === EstadoCotizacionValues.EN_REVISION ||
        q.estado === EstadoCotizacionValues.BORRADOR ||
        q.estado === EstadoCotizacionValues.PENDIENTE);
    const canConfirmThisExt =
      extStatus.isBlockedForContract &&
      q.estado !== EstadoCotizacionValues.CANCELADA &&
      q.estado !== EstadoCotizacionValues.ACEPTADA &&
      q.estado !== EstadoCotizacionValues.CONVERTIDA_A_CONTRATO &&
      (canConfirmAnyExternal || isQuoteOwner(q));
    const showSend = canSendToClient(q);
    const showAccept = canAcceptOnBehalf(q);
    const showModify = canModifyQuotation(q);
    const showCancel = canCancelQuotation(q);
    const showPublic =
      Boolean(q.tokenPublico) && q.estado !== EstadoCotizacionValues.CANCELADA;
    const isCopied = copiedToken === q.tokenPublico;
    const isPendingApproval = q.estado === EstadoCotizacionValues.EN_REVISION;

    const hasPrimaryAction = canApproveThis || canConfirmThisExt || showSend || showAccept;

    if (layout === 'mobile') {
      return (
        <div className="space-y-2">
          {hasPrimaryAction && (
            <div className="flex flex-wrap items-center gap-2">
              {canApproveThis && (
                <button
                  type="button"
                  onClick={() => handleApproveInternal(q)}
                  disabled={approvingId === q.id}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                    isPendingApproval
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                  }`}
                  title="Aprobar internamente y habilitar envío al cliente"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{approvingId === q.id ? 'Aprobando...' : 'Aprobar'}</span>
                </button>
              )}
              {canConfirmThisExt && (
                <button
                  type="button"
                  onClick={() => setConfirmingExternalQuotation(q)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 transition-colors cursor-pointer"
                  title="Confirmar renta externa con proveedor o existencia disponible para habilitar el contrato"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Confirmar Disp.</span>
                </button>
              )}
              {showSend && (
                <button
                  type="button"
                  onClick={() => setSendingQuotation(q)}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    q.estado === EstadoCotizacionValues.PENDIENTE
                      ? 'bg-[#1D2B4E] hover:bg-[#14203C] text-white shadow-2xs'
                      : 'bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200'
                  }`}
                  title="Enviar cotización aprobada al cliente por correo"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Enviar</span>
                </button>
              )}
              {showAccept && (
                <button
                  type="button"
                  onClick={() => setAcceptingQuotation(q)}
                  disabled={extStatus.isBlockedForContract}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    extStatus.isBlockedForContract
                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 cursor-pointer'
                  }`}
                  title={
                    extStatus.isBlockedForContract
                      ? 'Bloqueado: primero confirma la disponibilidad / renta externa de los equipos pendientes antes de generar contrato'
                      : 'Confirmar que el cliente aprobó mediante los términos y generar contrato'
                  }
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Aceptar</span>
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleEdit(q)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white hover:bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] transition-colors cursor-pointer"
              title={canMutateQuotation(q) ? 'Abrir cotización' : 'Consultar cotización'}
            >
              {canMutateQuotation(q) ? (
                <FileEdit className="w-3.5 h-3.5 text-[#1D2B4E]" />
              ) : (
                <Eye className="w-3.5 h-3.5 text-[#686B76]" />
              )}
              <span>{canMutateQuotation(q) ? 'Abrir' : 'Consultar'}</span>
            </button>
            <button
              type="button"
              onClick={() => handlePrint(q)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white hover:bg-[#F4F6F9] text-[#1D2B4E] border border-[#DCE2EC] transition-colors cursor-pointer"
              title="Vista de impresión / PDF"
            >
              <FileText className="w-3.5 h-3.5 text-[#686B76]" />
              <span>PDF</span>
            </button>
            {showPublic && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    window.open(`/cotizacion/${q.tokenPublico}`, '_blank', 'noopener,noreferrer')
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white hover:bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] transition-colors cursor-pointer"
                  title="Abrir visualización pública de la cotización"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#1D2B4E]" />
                  <span>Ver</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyPublicLink(q.tokenPublico)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    isCopied
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-white hover:bg-[#F4F6F9] text-[#1D2B4E] border-[#DCE2EC]'
                  }`}
                  title={
                    isCopied
                      ? 'Enlace copiado'
                      : 'Copiar enlace de visualización para el cliente'
                  }
                >
                  {isCopied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5 text-[#686B76]" />
                  )}
                  <span>{isCopied ? 'Copiado' : 'Enlace'}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setHistoryQuoteNumber(q.numeroCotizacion)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white hover:bg-[#F4F6F9] text-[#686B76] hover:text-[#1D2B4E] border border-[#DCE2EC] transition-colors cursor-pointer"
              title="Ver historial de versiones"
            >
              <History className="w-3.5 h-3.5" />
              <span>Historial</span>
            </button>
            {showModify && (
              <button
                type="button"
                onClick={() => handleSuggestModification(q)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors cursor-pointer"
                title="Abrir en modo modificación; la nueva versión se creará solo al confirmar y guardar"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Modificar</span>
              </button>
            )}
            {showCancel && (
              <button
                type="button"
                onClick={() => setCancellingQuotation(q)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white hover:bg-red-50 text-red-700 border border-red-200 transition-colors cursor-pointer"
                title="Cancelar cotización porque el cliente desistió"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Cancelar</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    // Desktop layout: clean separation between Primary Workflow CTA(s) and Compact Secondary Utility Bar
    return (
      <div className="flex flex-col items-end gap-1.5">
        {hasPrimaryAction && (
          <div className="flex items-center justify-end gap-1.5 flex-wrap">
            {canApproveThis && (
              <button
                type="button"
                onClick={() => handleApproveInternal(q)}
                disabled={approvingId === q.id}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  isPendingApproval
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                }`}
                title="Aprobar internamente y habilitar envío al cliente"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{approvingId === q.id ? '...' : 'Aprobar'}</span>
              </button>
            )}
            {canConfirmThisExt && (
              <button
                type="button"
                onClick={() => setConfirmingExternalQuotation(q)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 transition-colors cursor-pointer"
                title="Confirmar renta externa con proveedor o existencia disponible para habilitar el contrato"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>Confirmar Disp.</span>
              </button>
            )}
            {showSend && (
              <button
                type="button"
                onClick={() => setSendingQuotation(q)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  q.estado === EstadoCotizacionValues.PENDIENTE
                    ? 'bg-[#1D2B4E] hover:bg-[#14203C] text-white shadow-2xs'
                    : 'bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200'
                }`}
                title="Enviar cotización aprobada al cliente por correo"
              >
                <Send className="w-3 h-3" />
                <span>Enviar</span>
              </button>
            )}
            {showAccept && (
              <button
                type="button"
                onClick={() => setAcceptingQuotation(q)}
                disabled={extStatus.isBlockedForContract}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  extStatus.isBlockedForContract
                    ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 cursor-pointer'
                }`}
                title={
                  extStatus.isBlockedForContract
                    ? 'Bloqueado: primero confirma la disponibilidad / renta externa de los equipos pendientes antes de generar contrato'
                    : 'Confirmar que el cliente aprobó mediante los términos y generar contrato'
                }
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Aceptar</span>
              </button>
            )}
          </div>
        )}

        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE]">
          <button
            type="button"
            onClick={() => handleEdit(q)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-[#1D2B4E] hover:bg-white hover:shadow-2xs transition-all cursor-pointer"
            title={canMutateQuotation(q) ? 'Abrir cotización' : 'Consultar cotización'}
          >
            {canMutateQuotation(q) ? (
              <FileEdit className="w-3.5 h-3.5 text-[#1D2B4E]" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-[#686B76]" />
            )}
            <span>{canMutateQuotation(q) ? 'Abrir' : 'Consultar'}</span>
          </button>

          <button
            type="button"
            onClick={() => handlePrint(q)}
            className="p-1.5 rounded-md text-[#686B76] hover:text-[#1D2B4E] hover:bg-white transition-colors cursor-pointer"
            title="Imprimir / Descargar PDF"
            aria-label="PDF"
          >
            <FileText className="w-3.5 h-3.5" />
          </button>

          {showPublic && (
            <>
              <button
                type="button"
                onClick={() =>
                  window.open(`/cotizacion/${q.tokenPublico}`, '_blank', 'noopener,noreferrer')
                }
                className="p-1.5 rounded-md text-[#686B76] hover:text-[#1D2B4E] hover:bg-white transition-colors cursor-pointer"
                title="Abrir visualización pública de la cotización"
                aria-label="Ver enlace público"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => copyPublicLink(q.tokenPublico)}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  isCopied
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-white'
                }`}
                title={
                  isCopied
                    ? 'Enlace copiado al portapapeles'
                    : 'Copiar enlace de visualización para el cliente'
                }
                aria-label={isCopied ? 'Copiado' : 'Copiar enlace'}
              >
                {isCopied ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setHistoryQuoteNumber(q.numeroCotizacion)}
            className="p-1.5 rounded-md text-[#686B76] hover:text-[#1D2B4E] hover:bg-white transition-colors cursor-pointer"
            title="Ver historial de versiones"
            aria-label="Historial"
          >
            <History className="w-3.5 h-3.5" />
          </button>

          {showModify && (
            <button
              type="button"
              onClick={() => handleSuggestModification(q)}
              className="p-1.5 rounded-md text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer"
              title="Modificar cotización (creará nueva versión al guardar)"
              aria-label="Modificar"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}

          {showCancel && (
            <button
              type="button"
              onClick={() => setCancellingQuotation(q)}
              className="p-1.5 rounded-md text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
              title="Cancelar cotización porque el cliente desistió"
              aria-label="Cancelar"
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  if (printingQuotation) {
    return (
      <QuotationPrintView
        quotation={printingQuotation}
        onBack={() => setPrintingQuotation(null)}
      />
    );
  }

  if (isFormOpen) {
    return (
      <QuotationForm
        initialData={editingQuotation}
        startModification={startModification}
        onCancel={() => {
          setIsFormOpen(false);
          setStartModification(false);
        }}
        onSubmitSuccess={() => {
          setIsFormOpen(false);
          setStartModification(false);
          loadData();
        }}
      />
    );
  }

  const tabs: Array<{
    id: QuotationTab;
    label: string;
    count: number;
    highlightAmber?: boolean;
  }> = [
    { id: 'ALL', label: 'Todas', count: summary.countAll },
    {
      id: 'APPROVAL',
      label: 'Por Aprobar',
      count: summary.countApproval,
      highlightAmber: summary.countApproval > 0,
    },
    { id: 'PENDING', label: 'Borradores / Autorizadas', count: summary.countPending },
    { id: 'SENT', label: 'Enviadas / Vistas', count: summary.countSent },
    { id: 'RETURNED', label: 'Devueltas', count: summary.countReturned },
    { id: 'APPROVED', label: 'Aceptadas', count: summary.countApproved },
    { id: 'CANCELLED', label: 'Canceladas', count: summary.countCancelled },
  ];

  return (
    <div className="w-full space-y-4 pb-8 font-sans">
      {/* Header Ejecutivo */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-[#1D2B4E] tracking-tight">
            Cotizaciones y Presupuestos
          </h2>
          <p className="text-xs text-[#686B76] mt-0.5">
            Presupuesto, control de versiones y autorización gerencial antes del contrato.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full lg:w-auto">
          {/* Selector de ámbito: Mis cotizaciones vs Todas las cotizaciones */}
          <div className="inline-flex items-center bg-[#F4F6F9] p-1 rounded-xl border border-[#DCE2EC] w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setViewScope('MINE');
                setSelectedAdvisor('ALL');
              }}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                viewScope === 'MINE'
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'text-[#686B76] hover:text-[#1D2B4E]'
              }`}
              title="Ver únicamente las cotizaciones creadas o asignadas a ti"
            >
              <UserIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Mis cotizaciones</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                  viewScope === 'MINE'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#E5E8EE] text-[#686B76]'
                }`}
              >
                {mineGroups.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewScope('ALL')}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                viewScope === 'ALL'
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'text-[#686B76] hover:text-[#1D2B4E]'
              }`}
              title="Ver todas las cotizaciones de la empresa y quién las creó"
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Todas las cotizaciones</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                  viewScope === 'ALL'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#E5E8EE] text-[#686B76]'
                }`}
              >
                {groupedQuotations.length}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleCreateNew}
            className="btn-precision-tertiary w-full sm:w-auto py-2 px-4 text-xs sm:text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva cotización</span>
          </button>
        </div>
      </div>

      {/* Feedback de Acciones */}
      {actionFeedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {actionFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span className="break-words">{actionFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="p-1 rounded-md hover:bg-black/5 transition-colors cursor-pointer shrink-0"
            aria-label="Cerrar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Banner Compacto de Cola de Aprobación (solo Gerencia/Admin) */}
      {canApproveInternal && summary.countApproval > 0 && activeTab !== 'APPROVAL' && (
        <div className="bg-[#EEF2F8] border border-[#1D2B4E]/20 rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FDC62B] ring-4 ring-[#FDC62B]/25 shrink-0" />
            <p className="text-xs text-[#1D2B4E] leading-snug">
              <span className="font-bold tabular-nums">{summary.countApproval}</span>{' '}
              {summary.countApproval === 1
                ? 'cotización espera autorización gerencial'
                : 'cotizaciones esperan autorización gerencial'}{' '}
              <span className="text-[#686B76] font-medium tabular-nums">
                ({formatCurrency(summary.amountApproval)})
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('APPROVAL')}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            <span>Ver cola de aprobación</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Toolbar: Pestañas de Estado + Filtro Asesor + Buscador */}
      <div className="bg-white p-3 rounded-xl border border-[#DCE2EC] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-[#F4F6F9] p-1 rounded-xl border border-[#E5E8EE] overflow-x-auto no-scrollbar [scrollbar-width:none] [&::-webkit-scrollbar]:hidden w-full lg:w-auto">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-white text-[#1D2B4E] border border-[#DCE2EC] shadow-2xs'
                    : 'text-[#686B76] hover:text-[#1D2B4E] border border-transparent'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${
                    tab.highlightAmber
                      ? isActive
                        ? 'bg-[#FDC62B] text-[#1D2B4E]'
                        : 'bg-amber-100 text-amber-800 border border-amber-300/70'
                      : isActive
                        ? 'bg-[#EEF2F8] text-[#1D2B4E]'
                        : 'bg-[#E5E8EE] text-[#686B76]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto shrink-0">
          {viewScope === 'ALL' && (
            <select
              value={selectedAdvisor}
              onChange={(e) => setSelectedAdvisor(e.target.value)}
              className="precision-input py-2 text-xs font-medium sm:w-48 cursor-pointer"
              title="Filtrar por creador / asesor"
            >
              <option value="ALL">Todos los asesores</option>
              {advisorOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}

          <div className="relative w-full sm:w-64 shrink-0">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#686B76]">
              <Search className="h-3.5 w-3.5" />
            </div>
            <input
              type="text"
              placeholder="Buscar N°, cliente, proyecto..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="precision-input pl-9 pr-8 py-2 text-xs w-full"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                aria-label="Limpiar búsqueda"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Contenido Principal: Loading / Empty / Desktop Table + Mobile Cards */}
      {isLoading ? (
        <LoadingState message="Cargando cotizaciones..." />
      ) : filteredGroups.length === 0 ? (
        <EmptyState
          icon={AlertCircle}
          tone="neutral"
          title={
            activeTab === 'APPROVAL'
              ? 'No hay cotizaciones por aprobar'
              : 'No hay cotizaciones registradas'
          }
          description={
            activeTab === 'APPROVAL'
              ? 'Todas las cotizaciones enviadas a revisión gerencial ya fueron atendidas.'
              : 'No se encontraron documentos con los filtros actuales.'
          }
        />
      ) : (
        <>
          {/* Vista Desktop (lg+) */}
          <div className="hidden lg:block bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[#686B76] uppercase tracking-wider text-[11px] font-semibold">
                    <th className="py-2.5 px-4">N° Cotización</th>
                    <th className="py-2.5 px-4">Cliente / Proyecto</th>
                    <th className="py-2.5 px-4">Asesor</th>
                    <th className="py-2.5 px-4">Fecha</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                    <th className="py-2.5 px-4">Estado / Disponibilidad</th>
                    <th className="py-2.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EE] text-[#1D2B4E]">
                  {filteredGroups.map((group) => {
                    const q = group.latest;
                    const hasFolder = group.archivedVersions.length > 0;
                    const isExpanded = Boolean(expandedFolders[group.key]);
                    const extStatus = getExternalRentalSummary(q);
                    const isPendingApproval = q.estado === EstadoCotizacionValues.EN_REVISION;

                    return (
                      <React.Fragment key={group.key}>
                        <tr
                          className={`hover:bg-[#F8FAFC] transition-colors ${
                            isPendingApproval ? 'bg-amber-50/20' : ''
                          }`}
                        >
                          <td className="py-3 px-4 align-top">
                            <div className="flex items-center gap-1.5">
                              {hasFolder && (
                                <button
                                  type="button"
                                  onClick={() => toggleFolder(group.key)}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] hover:bg-[#DCE2EC] transition-colors cursor-pointer"
                                  title={
                                    isExpanded
                                      ? 'Cerrar carpeta de versiones anteriores'
                                      : `Ver ${group.archivedVersions.length} versión(es) anterior(es) archivada(s)`
                                  }
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="w-3 h-3" />
                                  ) : (
                                    <ChevronRight className="w-3 h-3" />
                                  )}
                                  {isExpanded ? (
                                    <FolderOpen className="w-3.5 h-3.5" />
                                  ) : (
                                    <Folder className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                              <span className="font-mono text-xs font-semibold text-[#1D2B4E] whitespace-nowrap">
                                {q.numeroCotizacion}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#686B76] font-mono mt-0.5 flex items-center gap-1.5 tabular-nums">
                              <span>v{q.version}</span>
                              {hasFolder && (
                                <span className="text-[10px] font-sans font-medium text-[#1D2B4E]">
                                  ({group.versions.length} vers.)
                                </span>
                              )}
                            </div>
                            {q.promocionNombre && (
                              <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <Sparkles className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                                <span
                                  className="truncate max-w-[130px]"
                                  title={q.promocionNombre}
                                >
                                  {q.promocionNombre}
                                </span>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 align-top">
                            <div className="font-semibold text-[#1D2B4E] flex items-center gap-1.5 flex-wrap">
                              <span>{q.cliente?.nombre || 'Sin cliente'}</span>
                              {(q.cliente?.nombre?.toUpperCase().includes('PRUEBA') ||
                                !q.asesor) && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase bg-amber-50 text-amber-800 border border-amber-200">
                                  Prueba
                                </span>
                              )}
                            </div>
                            {q.proyecto && (
                              <div className="text-[11px] text-[#686B76] mt-0.5 line-clamp-2">
                                {q.proyecto}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 align-top">
                            {q.asesor ? (
                              <div className="flex items-center gap-2">
                                <span className="w-6 h-6 rounded-full bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-[10px] font-bold flex items-center justify-center shrink-0">
                                  {q.asesor.nombre.charAt(0)}
                                </span>
                                <span className="font-medium text-[#1D2B4E] text-xs whitespace-nowrap">
                                  {q.asesor.nombre} {q.asesor.apellido}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[#686B76] text-xs italic">Sin asesor</span>
                            )}
                          </td>

                          <td className="py-3 px-4 align-top text-[#686B76] tabular-nums whitespace-nowrap">
                            {formatShortDate(q.fechaEmision)}
                          </td>

                          <td className="py-3 px-4 align-top text-right font-bold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                            {formatCurrency(q.total)}
                          </td>

                          <td className="py-3 px-4 align-top">
                            <div className="flex flex-col gap-1.5">
                              {getStatusBadge(q)}

                              {extStatus.isBlockedForContract &&
                                q.estado !== EstadoCotizacionValues.CANCELADA && (
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 text-[10px] font-semibold border border-amber-300 w-max"
                                    title="Pendiente de renta externa a proveedor: el contrato queda bloqueado hasta confirmar existencia"
                                  >
                                    <Truck className="w-3 h-3 text-amber-700 shrink-0" />
                                    <span>
                                      Renta externa pend. ({extStatus.pendingCount})
                                    </span>
                                  </span>
                                )}

                              {extStatus.hasExternal &&
                                !extStatus.isBlockedForContract &&
                                q.estado !== EstadoCotizacionValues.CANCELADA && (
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-semibold border border-emerald-200 w-max"
                                    title="Renta externa / existencia confirmada: ya está disponible para realizar el contrato"
                                  >
                                    <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                    <span>Disp. externa confirmada</span>
                                  </span>
                                )}

                              {q.estado === EstadoCotizacionValues.CANCELADA &&
                                q.motivoRechazo && (
                                  <span
                                    className="text-[11px] text-[#686B76] max-w-[210px] truncate"
                                    title={q.motivoRechazo}
                                  >
                                    Motivo: {q.motivoRechazo}
                                  </span>
                                )}

                              {q.estado !== EstadoCotizacionValues.CANCELADA &&
                                q.notasRevision && (
                                  <span
                                    className="text-[11px] text-orange-800 max-w-[210px] truncate"
                                    title={q.notasRevision}
                                  >
                                    Obs.: {q.notasRevision}
                                  </span>
                                )}
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top text-right">
                            {renderRowActions(q, 'desktop')}
                          </td>
                        </tr>

                        {isExpanded &&
                          group.archivedVersions.map((arch) => (
                            <tr
                              key={arch.id}
                              className="bg-[#F8FAFC] hover:bg-[#EEF2F8]/50 transition-colors text-[11px]"
                            >
                              <td className="py-2.5 px-4 pl-8">
                                <div className="font-mono font-semibold text-[#686B76] flex items-center gap-1.5">
                                  <span className="text-[#686B76]/60">↳</span>
                                  <span>
                                    {arch.numeroCotizacion} · v{arch.version}
                                  </span>
                                </div>
                                <div className="text-[10px] text-[#686B76] pl-4">
                                  Versión archivada
                                </div>
                              </td>
                              <td className="py-2.5 px-4 text-[#686B76]">
                                <div className="font-medium">
                                  {arch.cliente?.nombre || 'Sin cliente'}
                                </div>
                                {arch.proyecto && (
                                  <div className="text-[10px] text-[#686B76]">
                                    {arch.proyecto}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-[#686B76]">
                                {arch.asesor
                                  ? `${arch.asesor.nombre} ${arch.asesor.apellido}`
                                  : '—'}
                              </td>
                              <td className="py-2.5 px-4 text-[#686B76] tabular-nums">
                                {formatShortDate(arch.fechaEmision)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-semibold text-[#686B76] tabular-nums whitespace-nowrap">
                                {formatCurrency(arch.total)}
                              </td>
                              <td className="py-2.5 px-4">{getStatusBadge(arch)}</td>
                              <td className="py-2.5 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleEdit(arch)}
                                    className="px-2.5 py-1 text-[11px] font-semibold text-[#1D2B4E] bg-white hover:bg-[#EEF2F8] rounded-lg transition-colors border border-[#DCE2EC] cursor-pointer"
                                  >
                                    Consultar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handlePrint(arch)}
                                    className="px-2.5 py-1 text-[11px] font-semibold text-[#686B76] hover:text-[#1D2B4E] bg-white hover:bg-[#F4F6F9] rounded-lg transition-colors border border-[#DCE2EC] cursor-pointer"
                                  >
                                    PDF
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Vista Móvil y Tablet (< lg) */}
          <div className="lg:hidden space-y-3">
            {filteredGroups.map((group) => {
              const q = group.latest;
              const hasFolder = group.archivedVersions.length > 0;
              const isExpanded = Boolean(expandedFolders[group.key]);
              const extStatus = getExternalRentalSummary(q);
              const isPendingApproval = q.estado === EstadoCotizacionValues.EN_REVISION;

              return (
                <div
                  key={group.key}
                  className={`bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden ${
                    isPendingApproval ? 'border-l-4 border-l-[#FDC62B]' : ''
                  }`}
                >
                  {/* Card Header */}
                  <div className="px-4 pt-3.5 pb-2.5 border-b border-[#E5E8EE] flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-xs font-bold text-[#1D2B4E]">
                          {q.numeroCotizacion}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#F4F6F9] border border-[#E5E8EE] font-mono text-[10px] font-semibold text-[#686B76] tabular-nums">
                          v{q.version}
                        </span>
                        {hasFolder && (
                          <button
                            type="button"
                            onClick={() => toggleFolder(group.key)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] text-[10px] font-semibold cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                            {isExpanded ? (
                              <FolderOpen className="w-3 h-3" />
                            ) : (
                              <Folder className="w-3 h-3" />
                            )}
                            <span className="tabular-nums">
                              {group.versions.length} vers.
                            </span>
                          </button>
                        )}
                      </div>
                      {q.promocionNombre && (
                        <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 max-w-full">
                          <Sparkles className="w-3 h-3 text-emerald-600 shrink-0" />
                          <span className="truncate">{q.promocionNombre}</span>
                        </div>
                      )}
                    </div>

                    <div className="shrink-0">{getStatusBadge(q)}</div>
                  </div>

                  {/* Card Body */}
                  <div className="px-4 py-3 space-y-2.5">
                    <div>
                      <div className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-1.5 flex-wrap">
                        <span>{q.cliente?.nombre || 'Sin cliente'}</span>
                        {(q.cliente?.nombre?.toUpperCase().includes('PRUEBA') || !q.asesor) && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase bg-amber-50 text-amber-800 border border-amber-200">
                            Prueba
                          </span>
                        )}
                      </div>
                      {q.proyecto && (
                        <p className="text-xs text-[#686B76] mt-0.5">{q.proyecto}</p>
                      )}
                    </div>

                    <div className="flex items-end justify-between gap-2 pt-1 border-t border-[#F4F6F9]">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          {q.asesor ? (
                            <>
                              <span className="w-5 h-5 rounded-full bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-[10px] font-bold flex items-center justify-center shrink-0">
                                {q.asesor.nombre.charAt(0)}
                              </span>
                              <span className="text-xs font-medium text-[#1D2B4E] truncate">
                                {q.asesor.nombre} {q.asesor.apellido}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs text-[#686B76] italic">Sin asesor</span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#686B76] tabular-nums">
                          Emitida: {formatShortDate(q.fechaEmision)}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                          Total
                        </div>
                        <div className="text-base font-bold text-[#1D2B4E] tabular-nums">
                          {formatCurrency(q.total)}
                        </div>
                      </div>
                    </div>

                    {/* Alertas de disponibilidad externa / notas */}
                    {extStatus.isBlockedForContract &&
                      q.estado !== EstadoCotizacionValues.CANCELADA && (
                        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
                          <Truck className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          <span>
                            Pendiente renta externa ({extStatus.pendingCount}) · Sin disp. para
                            contrato
                          </span>
                        </div>
                      )}

                    {extStatus.hasExternal &&
                      !extStatus.isBlockedForContract &&
                      q.estado !== EstadoCotizacionValues.CANCELADA && (
                        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Renta externa confirmada · Listo para contrato</span>
                        </div>
                      )}

                    {q.estado === EstadoCotizacionValues.CANCELADA && q.motivoRechazo && (
                      <div className="text-[11px] text-[#686B76] bg-[#F8FAFC] border border-[#E5E8EE] rounded-lg px-2.5 py-1.5">
                        <span className="font-semibold text-[#1D2B4E]">Motivo:</span>{' '}
                        {q.motivoRechazo}
                      </div>
                    )}

                    {q.estado !== EstadoCotizacionValues.CANCELADA && q.notasRevision && (
                      <div className="text-[11px] text-orange-900 bg-orange-50/80 border border-orange-200 rounded-lg px-2.5 py-1.5">
                        <span className="font-semibold">Observación:</span> {q.notasRevision}
                      </div>
                    )}
                  </div>

                  {/* Versiones Archivadas Colapsables */}
                  {hasFolder && isExpanded && (
                    <div className="bg-[#F8FAFC] border-t border-[#E5E8EE] px-4 py-2.5 space-y-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                        Versiones anteriores archivadas
                      </div>
                      {group.archivedVersions.map((arch) => (
                        <div
                          key={arch.id}
                          className="bg-white border border-[#E5E8EE] rounded-lg p-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                {arch.numeroCotizacion} · v{arch.version}
                              </span>
                              {getStatusBadge(arch)}
                            </div>
                            <div className="text-[11px] text-[#686B76] mt-0.5 tabular-nums">
                              {formatShortDate(arch.fechaEmision)} ·{' '}
                              <span className="font-semibold text-[#1D2B4E]">
                                {formatCurrency(arch.total)}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleEdit(arch)}
                              className="px-2 py-1 text-[11px] font-semibold text-[#1D2B4E] bg-[#F8FAFC] hover:bg-[#EEF2F8] rounded-md border border-[#DCE2EC] cursor-pointer"
                            >
                              Consultar
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrint(arch)}
                              className="px-2 py-1 text-[11px] font-semibold text-[#686B76] bg-[#F8FAFC] hover:bg-[#EEF2F8] rounded-md border border-[#DCE2EC] cursor-pointer"
                            >
                              PDF
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Card Footer: Acciones táctiles */}
                  <div className="px-4 py-3 bg-[#F8FAFC] border-t border-[#E5E8EE]">
                    {renderRowActions(q, 'mobile')}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Modal de Historial Completo de Versiones (v1, v2, v3...) */}
      <VersionHistoryModal
        isOpen={!!historyQuoteNumber}
        numeroCotizacion={historyQuoteNumber}
        onClose={() => setHistoryQuoteNumber(null)}
        onSelectVersion={(selectedVersion) => {
          setHistoryQuoteNumber(null);
          handleEdit(selectedVersion);
        }}
      />

      <AcceptOnBehalfModal
        isOpen={!!acceptingQuotation}
        quotation={acceptingQuotation}
        onClose={() => setAcceptingQuotation(null)}
        onConfirm={handleConfirmAcceptOnBehalf}
        isLoading={isAccepting}
      />

      <CancelQuotationModal
        isOpen={!!cancellingQuotation}
        quotation={cancellingQuotation}
        onClose={() => setCancellingQuotation(null)}
        onConfirm={handleConfirmCancelQuotation}
        isLoading={isCancelling}
      />

      <SendQuotationModal
        isOpen={!!sendingQuotation}
        quotation={sendingQuotation}
        onClose={() => setSendingQuotation(null)}
        onConfirm={handleConfirmSendToClient}
        isLoading={isSending}
      />

      <ConfirmExternalAvailabilityModal
        isOpen={!!confirmingExternalQuotation}
        quotation={confirmingExternalQuotation}
        onClose={() => setConfirmingExternalQuotation(null)}
        onConfirm={handleConfirmExternalAvailability}
        isLoading={isConfirmingExternal}
      />
    </div>
  );
};
