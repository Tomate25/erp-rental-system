import React, { useState, useEffect, useRef, useMemo } from 'react';
import type { Cotizacion, DetalleCotizacion } from '../types/quotation.types';
import type { EstadoCotizacion } from '../types/quotation.types';
import { EstadoCotizacionValues } from '../types/quotation.types';
import { createQuotation, updateQuotation, createNewVersion, getQuotationVersions, acceptQuotationOnBehalf, approveInternalQuotation, cancelQuotation, sendQuotationEmail, confirmExternalAvailability, type ConfirmExternalItemPayload } from '../services/quotations.api';
import { formatCurrency } from '../../../shared/utils/formatters';
import { getStoredUser } from '../../../shared/utils/auth-storage';
import { ArrowLeft, Save, Send, Plus, Trash2, Search, User, Briefcase, History, Check, AlertTriangle, XCircle, Lock, Tag, DollarSign, CreditCard, CheckCircle2, Layers, Sparkles, Link as LinkIcon, Copy, Truck, Mail, Calendar, ShieldCheck, ExternalLink } from 'lucide-react';
import { ClientSearchModal } from './ClientSearchModal';
import { EquipmentSearchModal } from './EquipmentSearchModal';
import { RevisionNoteModal } from './RevisionNoteModal';
import { AcceptOnBehalfModal } from './AcceptOnBehalfModal';
import { CancelQuotationModal } from './CancelQuotationModal';
import { ConfirmExternalAvailabilityModal } from './ConfirmExternalAvailabilityModal';
import { SendQuotationModal } from './SendQuotationModal';
import { ApplyPromotionModal } from './ApplyPromotionModal';
import type { Promocion } from '../../promotions/types/promotion.types';
import {
  calculatePromotionQuotationPricing,
  formatCordobas,
} from '../../promotions/utils/promotionPricing';
import { LIMITS } from '../../../shared/validation/limits';
import type { StockDisponibilidadReferencia } from '../validators/quotation.validator';
import { getEquipmentPeriodAvailability } from '../../availability/services/availability.api';
import {
  buildCatalogDescription,
  composeClientPhone,
  prepareQuotationSubmit,
  reescalarDuracion,
  conservarHorasAlCambiarPeriodo,
  cotizacionDefinidaPorHora,
  diasVentanaParaHoras,
  calcularImporteLinea,
  isYellowLineEquipment,
  resolveTierPrice,
  resolveAutoTier,
  rentalDaysBetween,
  addDaysToDateStr,
  formatDateDisplay,
  formatDateLong,
  userCanEditQuotationCatalogTariff,
  itemHasCatalogTariff,
  isQuotationCatalogTariffLocked,
  quotationTariffsDiffer,
  type NivelPrecio,
} from '../utils/quotation-form';
import { serverErrorMessage } from '../../../shared/utils/errors';

const QL = LIMITS.cotizacion;

interface QuotationFormProps {
  initialData?: Cotizacion | null;
  startModification?: boolean;
  onCancel: () => void;
  onSubmitSuccess: () => void;
}

export const QuotationForm: React.FC<QuotationFormProps> = ({
  initialData,
  startModification = false,
  onCancel,
  onSubmitSuccess,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [versionSuccessMsg, setVersionSuccessMsg] = useState<string | null>(null);
  const [isModificationMode, setIsModificationMode] = useState<boolean>(
    Boolean(startModification && initialData?.id),
  );

  // Estado de la Cotización Activa (Versión actual o seleccionada)
  const [activeQuoteId, setActiveQuoteId] = useState<string | null>(initialData?.id || null);
  const [numeroCotizacion, setNumeroCotizacion] = useState<string>(initialData?.numeroCotizacion || '');
  const [versionNumber, setVersionNumber] = useState<number>(initialData?.version || 1);
  const [estadoActual, setEstadoActual] = useState<EstadoCotizacion>(initialData?.estado || EstadoCotizacionValues.BORRADOR);
  const [notasRevision, setNotasRevision] = useState<string | null>(initialData?.notasRevision || null);
  const [motivoCancelacion, setMotivoCancelacion] = useState<string | null>(initialData?.motivoRechazo || null);
  const [tokenPublico, setTokenPublico] = useState<string | null>(initialData?.tokenPublico || null);
  const [linkCopied, setLinkCopied] = useState(false);

  // Lista de todas las versiones históricas para esta cotización (v1, v2, v3...)
  const [versionHistory, setVersionHistory] = useState<Cotizacion[]>([]);

  const isEditMode = !!activeQuoteId;
  const currentUser = getStoredUser<any>();

  const userRoles: string[] = (currentUser?.roles || []).map((r: any) =>
    typeof r === 'string' ? r : r?.nombre || r?.rol?.nombre || ''
  );
  const canAuthorizeSpecialPrice = userRoles.some((r) => ['ADMIN', 'GERENTE', 'SUPERADMIN'].includes(r));
  const canEditCatalogTariff = userCanEditQuotationCatalogTariff(userRoles, currentUser?.email);
  const canApproveInternal = userRoles.some((r) => ['ADMIN', 'GERENTE', 'SUPERADMIN'].includes(r));
  const isAdvisorOnly = userRoles.includes('COMERCIAL') && !canApproveInternal;
  const canConfirmAnyExternal = userRoles.some((r) => ['ADMIN', 'GERENTE', 'SUPERADMIN', 'OPERACIONES', 'INVENTARIO'].includes(r));

  const isQuoteOwner =
    !initialData ||
    !currentUser?.id ||
    initialData.asesorId === currentUser.id ||
    initialData.asesor?.id === currentUser.id ||
    initialData.cliente?.vendedorId === currentUser.id;

  const isReadOnlyOtherAdvisor = Boolean(isEditMode && isAdvisorOnly && !isQuoteOwner);
  const canMutateCurrent = !isReadOnlyOtherAdvisor;

  const maxVersionInHistory = versionHistory.length > 0 ? Math.max(...versionHistory.map(v => v.version)) : versionNumber;
  const isLatestVersion = versionHistory.length === 0 || (versionHistory[0]?.id === activeQuoteId && versionNumber >= maxVersionInHistory);
  const canEditInReview = Boolean(
    isEditMode &&
      isLatestVersion &&
      estadoActual === EstadoCotizacionValues.EN_REVISION &&
      canEditCatalogTariff,
  );
  const isFormEditable =
    canMutateCurrent &&
    (isModificationMode ||
      canEditInReview ||
      (isLatestVersion &&
        (!isEditMode ||
          estadoActual === EstadoCotizacionValues.BORRADOR ||
          estadoActual === EstadoCotizacionValues.PENDIENTE ||
          estadoActual === EstadoCotizacionValues.RECHAZADA)));

  // Form State
  const [clienteId, setClienteId] = useState(initialData?.clienteId || '');
  const [clienteNombre, setClienteNombre] = useState(initialData?.cliente?.nombre || '');
  const [proyecto, setProyecto] = useState(initialData?.proyecto || '');
  const [atencion, setAtencion] = useState(initialData?.atencion || '');
  const [telefono, setTelefono] = useState(initialData?.telefono || '');
  const [avisoTelefono, setAvisoTelefono] = useState<string | null>(null);
  const [email, setEmail] = useState(initialData?.email || '');
  const [referencia, setReferencia] = useState(initialData?.referencia || '');
  // Condición Comercial de Pago: CONTADO vs CRÉDITO
  const initialCondicion = (() => {
    const raw = (initialData?.condiciones || '').toUpperCase();
    if (raw.includes('CREDITO') || raw.includes('CRÉDITO')) return 'CREDITO';
    if (raw.includes('CONTADO')) return 'CONTADO';
    return 'CONTADO';
  })();
  const [tipoCondicionPago, setTipoCondicionPago] = useState<'CONTADO' | 'CREDITO'>(initialCondicion);
  const [plazoCreditoDias, setPlazoCreditoDias] = useState<number>(() => {
    const raw = initialData?.condiciones || '';
    const match = raw.match(/(\d+)\s*(?:días|dias)/i);
    return match ? Number(match[1]) : 30;
  });
  const [notasCondiciones, setNotasCondiciones] = useState<string>(() => {
    const raw = initialData?.condiciones || '';
    return raw.replace(/^Condición de pago:\s*(?:CONTADO|CR[EÉ]DITO(?:\s*\(\d+\s*d[ií]as\))?)[.\n\r\s]*/i, '').trim();
  });
  const [condiciones, setCondiciones] = useState(initialData?.condiciones || 'Condición de pago: CONTADO.');

  useEffect(() => {
    const prefijo = tipoCondicionPago === 'CONTADO'
      ? 'Condición de pago: CONTADO.'
      : `Condición de pago: CRÉDITO (${plazoCreditoDias} días).`;
    const resultado = notasCondiciones.trim()
      ? `${prefijo} ${notasCondiciones.trim()}`
      : prefijo;
    setCondiciones(resultado);
  }, [tipoCondicionPago, plazoCreditoDias, notasCondiciones]);
  const [validezDias, setValidezDias] = useState(initialData?.validezDias || 15);
  const todayStr = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const initialStart = initialData?.fechaInicioRenta?.slice(0, 10) || todayStr;
  const initialDays = (() => {
    const between = rentalDaysBetween(
      initialData?.fechaInicioRenta?.slice(0, 10) || '',
      initialData?.fechaFinRenta?.slice(0, 10) || '',
    );
    return between > 0 ? between : 30;
  })();
  const initialEnd =
    initialData?.fechaFinRenta?.slice(0, 10) ||
    addDaysToDateStr(initialStart, initialDays);

  const [fechaInicioRenta, setFechaInicioRenta] = useState(initialStart);
  const [fechaFinRenta, setFechaFinRenta] = useState(initialEnd);
  const [cantidadDiasInput, setCantidadDiasInput] = useState<number | string>(initialDays);
  const lastValidDuration = useRef(rentalDaysBetween(initialStart, initialEnd));
  const diasRenta = rentalDaysBetween(fechaInicioRenta, fechaFinRenta);

  const [tipoDescuentoGlobal, setTipoDescuentoGlobal] = useState<'MONTO' | 'PORCENTAJE'>('MONTO');
  const [descuentoGlobalValor, setDescuentoGlobalValor] = useState<string>(
    initialData?.descuento ? String(initialData.descuento) : ''
  );
  const inferAplicaIva = (q?: Partial<Cotizacion> | null): boolean => {
    if (q?.aplicaIva !== undefined) return Boolean(q.aplicaIva);
    if (q && Number(q.subtotal || 0) > 0 && Number(q.iva || 0) === 0) return false;
    return true;
  };
  const [aplicaIva, setAplicaIva] = useState<boolean>(() => inferAplicaIva(initialData));
  const [tierWarning, setTierWarning] = useState<string | null>(null);
  const [promocionId, setPromocionId] = useState<string | undefined>(
    initialData?.promocionId || undefined,
  );
  const [promocionNombre, setPromocionNombre] = useState<string | undefined>(
    initialData?.promocionNombre || undefined,
  );
  const [descuentoPromocional, setDescuentoPromocional] = useState<number>(
    initialData?.descuentoPromocional || 0,
  );
  const [activePromotion, setActivePromotion] = useState<Promocion | null>(null);
  const [promoNotice, setPromoNotice] = useState<string | null>(null);
  const [isPromoModalOpen, setIsPromoModalOpen] = useState(false);

  const promoMinDays = Math.max(1, Number(activePromotion?.diasMinimos) || 1);
  const hasPromoMinDaysError = Boolean(
    activePromotion &&
      promocionId &&
      activePromotion.tipoCobro !== 'POR_HORA' &&
      diasRenta > 0 &&
      diasRenta < promoMinDays,
  );

  const normalizeItem = (it: DetalleCotizacion): DetalleCotizacion => {
    const isHourly = it.tipoCobro === 'POR_HORA' || it.tipoTarifa === 'HORA' || it.descripcion?.toUpperCase().includes('[POR HORA]') || isYellowLineEquipment(it);
    const desc = it.descuento ? Number(it.descuento) : 0;
    const catalogRate = it.equipo
      ? resolveTierPrice({
          precioDia: it.equipo.precioRentaDia,
          precioDiaB: it.equipo.precioDiaB,
          precioDiaC: it.equipo.precioDiaC,
          precioHora: it.equipo.precioRentaHora,
          precioHoraB: it.equipo.precioHoraB,
          precioHoraC: it.equipo.precioHoraC,
          tipoTarifa: isHourly ? 'HORA' : 'DIA',
          nivelPrecio: it.nivelPrecio || 'PRECIO_A',
          precioUnitarioActual: it.precioUnitario,
        })
      : null;
    const tarifaPersonalizada = Boolean(
      it.tarifaPersonalizada ||
        (it.equipoId && catalogRate !== null && quotationTariffsDiffer(it.precioUnitario, catalogRate)),
    );
    return {
      ...it,
      nivelPrecio: it.nivelPrecio || 'PRECIO_A',
      tipoCobro: isHourly ? 'POR_HORA' : 'POR_DIA',
      tipoTarifa: isHourly ? 'HORA' : 'DIA',
      horasEditadas: isHourly ? true : it.horasEditadas,
      tipoDescuento: it.tipoDescuento || 'MONTO',
      descuentoInput: it.descuentoInput !== undefined ? it.descuentoInput : (desc > 0 ? desc : ''),
      descuento: desc,
      tarifaPersonalizada,
    };
  };

  const [items, setItems] = useState<DetalleCotizacion[]>((initialData?.items || []).map(normalizeItem));
  const cotizacionSoloHora = useMemo(() => cotizacionDefinidaPorHora(items), [items]);

  // Cotización solo por hora: la vigencia cubre las horas, pero no las convierte en días de cobro.
  useEffect(() => {
    if (!cotizacionSoloHora || !isFormEditable || !fechaInicioRenta) return;
    const diasVentana = diasVentanaParaHoras(items.map((item) => Number(item.dias)));
    const end = addDaysToDateStr(fechaInicioRenta, diasVentana);
    if (!end || (end === fechaFinRenta && Number(cantidadDiasInput) === diasVentana)) return;
    lastValidDuration.current = diasVentana;
    setCantidadDiasInput(diasVentana);
    setFechaFinRenta(end);
  }, [cotizacionSoloHora, isFormEditable, fechaInicioRenta, fechaFinRenta, cantidadDiasInput, items]);
  const [periodAvailability, setPeriodAvailability] = useState<
    Record<string, StockDisponibilidadReferencia>
  >({});

  // Recalcular disponibilidad de inventario por período en tiempo real
  useEffect(() => {
    if (fechaInicioRenta && fechaFinRenta && diasRenta > 0) {
      let isCancelled = false;
      const excludeId = isEditMode && initialData?.id ? initialData.id : undefined;
      getEquipmentPeriodAvailability(fechaInicioRenta, fechaFinRenta, undefined, excludeId)
        .then((periodData) => {
          if (isCancelled) return;
          const map: Record<string, StockDisponibilidadReferencia> = {};
          periodData.forEach((eq) => {
            const isSerial = eq.tipoControl ? eq.tipoControl === 'SERIALIZADO' : Boolean(eq.numeroSerie && (eq.cantidadTotal ?? 1) <= 1);
            const disp =
              eq.cantidadDisponiblePeriodo !== undefined
                ? eq.cantidadDisponiblePeriodo
                : eq.cantidadDisponibleActual;
            map[eq.id] = {
              disponible: Math.max(0, Number(disp) || 0),
              nombre: eq.descripcion || eq.modelo,
              isSerialized: isSerial,
              motivoOcupacion: eq.motivoOcupacion || null,
              fechaEstimadaLiberacion: eq.fechaEstimadaLiberacion || null,
            };
          });
          setPeriodAvailability(map);
        })
        .catch((err) => {
          console.error('Error actualizando disponibilidad del período:', err);
        });
      return () => {
        isCancelled = true;
      };
    } else {
      setPeriodAvailability({});
    }
  }, [fechaInicioRenta, fechaFinRenta, diasRenta, isEditMode, initialData?.id]);

  const availabilityErrors = React.useMemo(() => {
    if (!isFormEditable) return [];
    const errors: { index: number; equipoId?: string; descripcion: string; message: string }[] = [];
    const grouped = new Map<string, { total: number; lines: number[]; allLines: number[]; desc: string }>();

    items.forEach((it, idx) => {
      if (it.equipoId) {
        const g = grouped.get(it.equipoId) || { total: 0, lines: [], allLines: [], desc: it.descripcion || 'Equipo' };
        g.allLines.push(idx);
        if (!it.requiereRentaExterna) {
          g.total += Number(it.cantidad) || 0;
          g.lines.push(idx);
        }
        grouped.set(it.equipoId, g);
      }
    });

    const formatDateNI = (iso: string) => {
      if (!iso) return '';
      const parts = iso.slice(0, 10).split('-');
      return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
    };

    const rangoTexto =
      fechaInicioRenta && fechaFinRenta
        ? ` del ${formatDateNI(fechaInicioRenta)} al ${formatDateNI(fechaFinRenta)}`
        : '';

    for (const [eqId, g] of grouped.entries()) {
      const avail = periodAvailability[eqId];
      const itemRef = items[g.allLines[0]];
      const stockPeriodo =
        avail?.disponible !== undefined
          ? avail.disponible
          : (itemRef?.equipo?.cantidadDisponiblePeriodo !== undefined
              ? itemRef.equipo.cantidadDisponiblePeriodo
              : itemRef?.equipo?.cantidadDisponible);

      const isSerialized =
        avail?.isSerialized ??
        (itemRef?.equipo?.tipoControl
          ? itemRef.equipo.tipoControl === 'SERIALIZADO'
          : Boolean(itemRef?.equipo?.numeroSerie && (itemRef?.equipo?.cantidadTotal ?? 1) <= 1));

      if (isSerialized && (g.total > 1 || g.allLines.length > 1)) {
        errors.push({
          index: g.allLines[0],
          equipoId: eqId,
          descripcion: g.desc,
          message: `El equipo serializado "${g.desc}" no puede agregarse más de una vez ni con cantidad mayor a 1.`,
        });
      } else if (g.lines.length > 0 && stockPeriodo !== undefined && g.total > stockPeriodo) {
        errors.push({
          index: g.lines[0],
          equipoId: eqId,
          descripcion: g.desc,
          message: `No hay suficiente stock de "${g.desc}": solicitado ${g.total}, disponible ${stockPeriodo}${rangoTexto}.`,
        });
      }
    }

    return errors;
  }, [items, periodAvailability, fechaInicioRenta, fechaFinRenta, isFormEditable]);

  const hasAvailabilityErrors = availabilityErrors.length > 0;
  const externalRentalItems = items.filter((it) => Boolean(it.requiereRentaExterna));
  const pendingExternalItems = externalRentalItems.filter((it) => !it.disponibilidadExternaConfirmada);
  const hasPendingExternalRental = pendingExternalItems.length > 0;

  // Modal States
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [isEquipmentModalOpen, setIsEquipmentModalOpen] = useState(false);
  const [isRevisionModalOpen, setIsRevisionModalOpen] = useState(false);
  const [isAcceptModalOpen, setIsAcceptModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isSendModalOpen, setIsSendModalOpen] = useState(false);
  const [isConfirmExternalModalOpen, setIsConfirmExternalModalOpen] = useState(false);

  const canCancelCurrentQuotation =
    canMutateCurrent &&
    !isModificationMode &&
    isEditMode &&
    isLatestVersion &&
    (estadoActual === EstadoCotizacionValues.PENDIENTE ||
      estadoActual === EstadoCotizacionValues.ENVIADA ||
      estadoActual === EstadoCotizacionValues.VISTA ||
      estadoActual === EstadoCotizacionValues.ACEPTADA ||
      estadoActual === EstadoCotizacionValues.CONVERTIDA_A_CONTRATO);

  const handleSendEmailToClient = async (emailDestino: string) => {
    if (!activeQuoteId) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await sendQuotationEmail(activeQuoteId, { emailDestino });
      setEstadoActual(EstadoCotizacionValues.ENVIADA);
      if (res?.data?.tokenPublico) setTokenPublico(res.data.tokenPublico);
      setVersionSuccessMsg(res.message || `Cotización enviada al cliente (${emailDestino}).`);
    } catch (err: any) {
      setError(serverErrorMessage(err, 'No fue posible enviar la cotización al cliente.'));
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmExternal = async (payload: { items: ConfirmExternalItemPayload[] }) => {
    if (!activeQuoteId) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await confirmExternalAvailability(activeQuoteId, payload);
      if (res?.data?.items) {
        setItems(res.data.items.map(normalizeItem));
      }
      setVersionSuccessMsg(
        res.message || 'Disponibilidad confirmada. La cotización ya está lista para generar contrato.',
      );
      if (numeroCotizacion) {
        await fetchVersionHistory(numeroCotizacion);
      }
    } catch (err: any) {
      setError(serverErrorMessage(err, 'No fue posible confirmar la disponibilidad externa.'));
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelQuotation = async (motivo: string) => {
    if (!activeQuoteId) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await cancelQuotation(activeQuoteId, motivo);
      setEstadoActual(EstadoCotizacionValues.CANCELADA);
      setMotivoCancelacion(motivo);
      setVersionSuccessMsg(
        res.message || `Cotización ${numeroCotizacion} cancelada con éxito.`,
      );
      if (numeroCotizacion) {
        await fetchVersionHistory(numeroCotizacion);
      }
      onSubmitSuccess();
    } catch (err: any) {
      setError(serverErrorMessage(err, 'No se pudo cancelar la cotización.'));
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  // Cargar el historial completo de versiones de esta cotización
  const fetchVersionHistory = async (quoteNumber: string) => {
    try {
      const history = await getQuotationVersions(quoteNumber);
      setVersionHistory(history);
    } catch (e) {
      console.error('Error al cargar historial de versiones:', e);
    }
  };

  useEffect(() => {
    if (initialData?.numeroCotizacion) {
      fetchVersionHistory(initialData.numeroCotizacion);
    }
  }, [initialData]);

  // Cambiar entre versiones (ej. Ver v1 o editar v2)
  const handleSelectVersion = (q: Cotizacion) => {
    setActiveQuoteId(q.id);
    setNumeroCotizacion(q.numeroCotizacion);
    setVersionNumber(q.version);
    setEstadoActual(q.estado);
    setNotasRevision(q.notasRevision || null);
    setMotivoCancelacion(q.motivoRechazo || null);
    setTokenPublico(q.tokenPublico || null);
    setClienteId(q.clienteId);
    setClienteNombre(q.cliente?.nombre || '');
    setProyecto(q.proyecto || '');
    setAtencion(q.atencion || '');
    setTelefono(q.telefono || '');
    setEmail(q.email || '');
    setReferencia(q.referencia || '');
    if (q.condiciones) {
      const raw = q.condiciones.toUpperCase();
      if (raw.includes('CREDITO') || raw.includes('CRÉDITO')) {
        setTipoCondicionPago('CREDITO');
        const match = q.condiciones.match(/(\d+)\s*(?:días|dias)/i);
        if (match) setPlazoCreditoDias(Number(match[1]));
      } else if (raw.includes('CONTADO')) {
        setTipoCondicionPago('CONTADO');
      }
      setNotasCondiciones(
        q.condiciones.replace(/^Condición de pago:\s*(?:CONTADO|CR[EÉ]DITO(?:\s*\(\d+\s*d[ií]as\))?)[.\n\r\s]*/i, '').trim()
      );
    } else {
      setTipoCondicionPago('CONTADO');
      setNotasCondiciones('');
    }
    const selStart = q.fechaInicioRenta?.slice(0, 10) || todayStr;
    const selDays =
      rentalDaysBetween(
        q.fechaInicioRenta?.slice(0, 10) || '',
        q.fechaFinRenta?.slice(0, 10) || '',
      ) || 30;
    const selEnd =
      q.fechaFinRenta?.slice(0, 10) || addDaysToDateStr(selStart, selDays);
    setFechaInicioRenta(selStart);
    setCantidadDiasInput(selDays);
    setFechaFinRenta(selEnd);
    lastValidDuration.current = rentalDaysBetween(selStart, selEnd);
    setTipoDescuentoGlobal('MONTO');
    setDescuentoGlobalValor(q.descuento ? String(q.descuento) : '');
    setAplicaIva(inferAplicaIva(q));
    setItems((q.items || []).map(normalizeItem));
    setIsModificationMode(false);
    setVersionSuccessMsg(null);
  };

  // Totals & Discounts Calculation
  const subtotalBruto = items.reduce((acc, item) => {
    const cant = parseFloat(item.cantidad as any) || 0;
    const dur = parseFloat(item.dias as any) || 0;
    const pu = parseFloat(item.precioUnitario as any) || 0;
    return acc + Math.round(cant * dur * pu * 100) / 100;
  }, 0);

  const totalDescuentoItems = items.reduce((acc, item) => acc + (Number(item.descuento) || 0), 0);
  const tieneDescuentoPorItem = totalDescuentoItems > 0.005;

  const numValGlobal = parseFloat(descuentoGlobalValor) || 0;
  const descuentoGlobalMonto = tieneDescuentoPorItem
    ? 0
    : tipoDescuentoGlobal === 'PORCENTAJE'
      ? Math.round(((subtotalBruto * numValGlobal) / 100) * 100) / 100
      : numValGlobal;
  const tieneDescuentoGlobal = descuentoGlobalMonto > 0.005;

  const subtotalItemsConDescuento = items.reduce((acc, item) => acc + (item.subtotal || 0), 0);
  const subtotalNeto = tieneDescuentoPorItem
    ? Math.max(0, Math.round(subtotalItemsConDescuento * 100) / 100)
    : Math.max(0, Math.round((subtotalBruto - descuentoGlobalMonto) * 100) / 100);

  const iva = aplicaIva ? Math.round(subtotalNeto * 0.15 * 100) / 100 : 0;
  const total = Math.round((subtotalNeto + iva) * 100) / 100;
  const subtotal = tieneDescuentoPorItem ? subtotalNeto : subtotalBruto;

  const handleToggleTipoDescuentoGlobal = (nuevoTipo: 'MONTO' | 'PORCENTAJE') => {
    if (tieneDescuentoPorItem) return;
    if (nuevoTipo === tipoDescuentoGlobal) return;
    const currentVal = parseFloat(descuentoGlobalValor) || 0;
    if (currentVal > 0 && subtotalBruto > 0) {
      if (nuevoTipo === 'PORCENTAJE') {
        const pct = Math.round((currentVal / subtotalBruto) * 10000) / 100;
        setDescuentoGlobalValor(pct > 0 ? String(pct) : '');
      } else {
        const monto = Math.round(((subtotalBruto * currentVal) / 100) * 100) / 100;
        setDescuentoGlobalValor(monto > 0 ? String(monto) : '');
      }
    }
    setTipoDescuentoGlobal(nuevoTipo);
  };

  const handleAddItem = () => {
    if (!diasRenta) {
      setError('Selecciona primero las fechas de inicio y fin para consultar la disponibilidad.');
      return;
    }
    setError(null);
    setIsEquipmentModalOpen(true);
  };

  const handleSelectPromotion = (promo: Promocion) => {
    setPromocionId(promo.id);
    setPromocionNombre(promo.nombre);
    setActivePromotion(promo);

    if (promo.items && promo.items.length > 0) {
      const currentRentalDays = diasRenta > 0 ? diasRenta : 1;
      const calc = calculatePromotionQuotationPricing(promo, currentRentalDays);

      const comboItems: DetalleCotizacion[] = calc.lineItems.map(
        ({ item: it, cantidad: cant, unitRate, subtotal: sub }) => {
          const eq = it.equipo;
          const prod = it.producto;
          const nombre = eq ? (eq.descripcion || eq.modelo || 'Equipo en Combo') : (prod?.nombre || 'Equipo en Combo');
          const codigo = eq?.codigo || prod?.codigo;
          const precioDia = Number(eq?.precioRentaDia ?? prod?.precioRentaDia ?? unitRate) || 0;
          const precioHora =
            Number(eq?.precioRentaHora) ||
            (precioDia > 0 ? Math.round((precioDia / 8) * 100) / 100 : unitRate);

          return {
            equipoId: it.equipoId || eq?.id || undefined,
            productoId: it.productoId || prod?.id || undefined,
            equipo: eq
              ? ({
                  ...eq,
                  precioRentaDia: precioDia,
                  precioRentaHora: precioHora,
                } as any)
              : undefined,
            descripcion: `[COMBO] ${codigo ? `[${codigo}] ` : ''}${nombre}`,
            cantidad: cant,
            dias: calc.duracionUnidad,
            horas: calc.isHourly ? calc.duracionUnidad : undefined,
            precioUnitario: unitRate,
            tipoCobro: calc.isHourly ? 'POR_HORA' : 'POR_DIA',
            tipoTarifa: calc.isHourly ? 'HORA' : 'DIA',
            nivelPrecio: 'PRECIO_A',
            descuento: 0,
            subtotal: sub,
          };
        },
      );

      // Conservar equipos adicionales que el vendedor ya había agregado fuera de un combo anterior
      const nonComboExisting = items.filter(
        (existing) => !existing.descripcion?.trim().toUpperCase().startsWith('[COMBO]'),
      );

      setDescuentoPromocional(calc.ahorroTotal);
      if (calc.ahorroTotal > 0) {
        setTipoDescuentoGlobal('MONTO');
        setDescuentoGlobalValor(calc.ahorroTotal.toFixed(2));
      } else {
        setDescuentoGlobalValor('');
      }

      setPromoNotice(
        !calc.meetsMinDays
          ? `Este combo exige un mínimo de ${calc.minDays} días de renta (período actual: ${currentRentalDays} ${currentRentalDays === 1 ? 'día' : 'días'}). Ajusta el Período de Renta para habilitar el descuento y poder crear la cotización.`
          : null,
      );

      setItems([...comboItems, ...nonComboExisting]);
    }
  };

  const handleRemovePromotion = (clearItems = false) => {
    setPromocionId(undefined);
    setPromocionNombre(undefined);
    setActivePromotion(null);
    setPromoNotice(null);
    setDescuentoPromocional(0);
    setDescuentoGlobalValor('');

    if (clearItems) {
      setItems([]);
    } else {
      setItems((prev) =>
        prev.map((it) => ({
          ...it,
          descripcion: it.descripcion.replace(/^\[COMBO\]\s*/i, ''),
        })),
      );
    }
  };

  // Recalcular automáticamente el ahorro del combo si cambian las fechas/días de renta
  useEffect(() => {
    if (!activePromotion || !promocionId || diasRenta <= 0) return;
    const calc = calculatePromotionQuotationPricing(activePromotion, diasRenta);
    setDescuentoPromocional(calc.ahorroTotal);
    if (calc.ahorroTotal > 0) {
      setTipoDescuentoGlobal('MONTO');
      setDescuentoGlobalValor(calc.ahorroTotal.toFixed(2));
    } else {
      setDescuentoGlobalValor('');
    }
    setPromoNotice(
      !calc.meetsMinDays
        ? `Este combo exige un mínimo de ${calc.minDays} días de renta (período actual: ${diasRenta} ${diasRenta === 1 ? 'día' : 'días'}). Ajusta el Período de Renta para habilitar el descuento y poder crear la cotización.`
        : null,
    );
  }, [activePromotion, promocionId, diasRenta]);

  const handleSuggestModification = () => {
    if (!activeQuoteId) return;
    setError(null);
    setIsModificationMode(true);
    setVersionSuccessMsg(
      `Modo modificación activo para v${versionNumber + 1}. Realiza los ajustes y confirma guardando borrador o enviando a autorización (si sales sin guardar, v${versionNumber} permanece sin cambios).`,
    );
  };

  const handleCancelModification = () => {
    setIsModificationMode(false);
    setError(null);
    setVersionSuccessMsg(null);
    const currentFromHistory = versionHistory.find((v) => v.id === activeQuoteId) || initialData;
    if (currentFromHistory) {
      handleSelectVersion(currentFromHistory);
    }
  };

  const handleAcceptOnBehalf = async (data: { medioConfirmacion: string; notas: string }) => {
    if (!activeQuoteId) return;
    setIsLoading(true);
    setError(null);
    try {
      await acceptQuotationOnBehalf(activeQuoteId, data);
      setIsAcceptModalOpen(false);
      onSubmitSuccess();
    } catch (err: any) {
      setError(serverErrorMessage(err, 'No fue posible aceptar la cotización en nombre del cliente.'));
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const handleManualAddItem = () => {
    if (!diasRenta) {
      setError('Selecciona primero las fechas de inicio y fin de la renta.');
      return;
    }
    setError(null);
    setItems([
      ...items,
      {
        descripcion: '',
        tipoCobro: 'POR_DIA',
        tipoTarifa: 'DIA',
        cantidad: 1,
        dias: diasRenta || 1,
        precioUnitario: '' as any,
        tipoDescuento: 'MONTO',
        descuentoInput: '',
        descuento: 0,
        subtotal: 0
      }
    ]);
  };

  const handleStartDateChange = (start: string) => {
    const numDays =
      typeof cantidadDiasInput === 'number'
        ? cantidadDiasInput
        : parseInt(String(cantidadDiasInput), 10);
    const effectiveDays = Number.isFinite(numDays) && numDays > 0 ? numDays : 30;
    const end = start ? addDaysToDateStr(start, effectiveDays) : '';
    handleRentalDatesChange(start, end);
  };

  const handleDaysChange = (daysVal: number | string) => {
    if (cotizacionSoloHora) return;
    setCantidadDiasInput(daysVal);
    const numDays =
      typeof daysVal === 'number'
        ? daysVal
        : parseInt(String(daysVal), 10);
    if (!Number.isFinite(numDays) || numDays <= 0) return;
    const start = fechaInicioRenta || todayStr;
    if (!fechaInicioRenta) {
      setFechaInicioRenta(start);
    }
    const end = addDaysToDateStr(start, numDays);
    handleRentalDatesChange(start, end);
  };

  const handleRentalDatesChange = (start: string, end: string) => {
    if (start && start < todayStr) {
      setError('La fecha de inicio de renta no puede ser anterior a la fecha actual.');
    } else {
      setError(null);
    }
    const previousDays = lastValidDuration.current;
    const nextDays = rentalDaysBetween(start, end);
    setFechaInicioRenta(start);
    setFechaFinRenta(end);
    if (!nextDays) return;
    lastValidDuration.current = nextDays;
    if (!previousDays) return;
    setItems((current) => current.map((item) => {
      if (conservarHorasAlCambiarPeriodo(item)) return item;
      const esHoraria = item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA';
      const isComboLine = Boolean(item.descripcion?.trim().toUpperCase().startsWith('[COMBO]'));
      const unidades = isComboLine
        ? (esHoraria ? nextDays * 8 : nextDays)
        : reescalarDuracion(item.dias, esHoraria, nextDays, previousDays);
      // Duracion vacia o invalida: se deja tal cual la escribio el usuario (no se cambia por un 1) y zod la rechaza al guardar.
      if (!Number.isFinite(unidades)) return item;

      const diasEquiv = esHoraria ? unidades / 8 : unidades;
      let nuevoTier: NivelPrecio = isComboLine ? 'PRECIO_A' : (item.nivelPrecio || 'PRECIO_A');
      if (!isComboLine && item.equipoId && item.nivelPrecio !== 'PRECIO_C') {
        nuevoTier = resolveAutoTier(diasEquiv, item.nivelPrecio);
      }

      let newPrecio = item.precioUnitario;
      if (item.equipo && !item.tarifaPersonalizada) {
        newPrecio = resolveTierPrice({
          precioDia: item.equipo.precioRentaDia,
          precioDiaB: item.equipo.precioDiaB,
          precioDiaC: item.equipo.precioDiaC,
          precioHora: item.equipo.precioRentaHora,
          precioHoraB: item.equipo.precioHoraB,
          precioHoraC: item.equipo.precioHoraC,
          tipoTarifa: esHoraria ? 'HORA' : 'DIA',
          nivelPrecio: nuevoTier,
          precioUnitarioActual: item.precioUnitario,
        });
      }

      return {
        ...item,
        dias: unidades,
        horas: esHoraria ? unidades : item.horas,
        nivelPrecio: nuevoTier,
        precioUnitario: newPrecio,
        ...calcularImporteLinea({ ...item, precioUnitario: newPrecio }, unidades),
      };
    }));
  };

  const toggleItemTarifa = (index: number, newTarifa: 'DIA' | 'HORA') => {
    const newItems = [...items];
    const current = newItems[index];
    const newTipoCobro = newTarifa === 'HORA' ? 'POR_HORA' : 'POR_DIA';
    const newDias = newTarifa === 'HORA' ? 8 : (diasRenta || 1);

    let newPrecio = current.precioUnitario;
    if (current.equipo) {
      newPrecio = resolveTierPrice({
        precioDia: current.equipo.precioRentaDia,
        precioDiaB: current.equipo.precioDiaB,
        precioDiaC: current.equipo.precioDiaC,
        precioHora: current.equipo.precioRentaHora,
        precioHoraB: current.equipo.precioHoraB,
        precioHoraC: current.equipo.precioHoraC,
        tipoTarifa: newTarifa,
        nivelPrecio: current.nivelPrecio || 'PRECIO_A',
        precioUnitarioActual: current.precioUnitario,
      });
    } else {
      // Si es un ítem manual o sin equipo en memoria, convertir proporcionalmente para no multiplicar precio día por horas
      const pActual = Number(current.precioUnitario) || 0;
      if (newTarifa === 'HORA') {
        newPrecio = Math.round((pActual / 8) * 100) / 100;
      } else {
        newPrecio = Math.round(pActual * 8 * 100) / 100;
      }
    }

    const { descuento, subtotal } = calcularImporteLinea({ ...current, dias: newDias, precioUnitario: newPrecio }, newDias);

    newItems[index] = {
      ...current,
      dias: newDias,
      horas: newTarifa === 'HORA' ? newDias : undefined,
      horasEditadas: newTarifa === 'HORA',
      tipoCobro: newTipoCobro,
      tipoTarifa: newTarifa,
      precioUnitario: newPrecio,
      tarifaPersonalizada: false,
      descuento,
      subtotal
    };
    setItems(newItems);
  };

  const handleRemoveItem = (index: number) => {
    const newItems = [...items];
    newItems.splice(index, 1);
    setItems(newItems);
  };

  const updateItem = (index: number, field: keyof DetalleCotizacion, value: any) => {
    const newItems = [...items];
    const item = { ...newItems[index], [field]: value };
    if (field === 'descripcion') item.descripcionRecortada = undefined;
    if (field === 'dias' && (item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA')) {
      item.horas = value;
      item.horasEditadas = true;
    }

    // Si cambió la duración (días/horas) y el ítem proviene de un equipo del inventario
    if (field === 'dias' && item.equipo) {
      const valNum = parseFloat(value) || 0;
      const esHoraria = item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA';
      const diasEquiv = esHoraria ? valNum / 8 : valNum;

      if (item.nivelPrecio !== 'PRECIO_C') {
        const nuevoTier = resolveAutoTier(diasEquiv, item.nivelPrecio);
        if (nuevoTier !== item.nivelPrecio) {
          item.nivelPrecio = nuevoTier;
          if (!item.tarifaPersonalizada) {
            item.precioUnitario = resolveTierPrice({
              precioDia: item.equipo.precioRentaDia,
              precioDiaB: item.equipo.precioDiaB,
              precioDiaC: item.equipo.precioDiaC,
              precioHora: item.equipo.precioRentaHora,
              precioHoraB: item.equipo.precioHoraB,
              precioHoraC: item.equipo.precioHoraC,
              tipoTarifa: esHoraria ? 'HORA' : 'DIA',
              nivelPrecio: nuevoTier,
              precioUnitarioActual: item.precioUnitario,
            });
          }
        }
      }
    }

    if (field === 'precioUnitario' && canEditCatalogTariff && item.equipoId) {
      item.tarifaPersonalizada = true;
    }
    
    // Recalcula el subtotal solo para mostrarlo (un valor vacío cuenta 0 aquí). Lo que se envía no usa estos
    // valores por defecto: zod valida el valor crudo de cada campo al guardar.
    const cantidad = parseFloat(item.cantidad as any) || 0;
    const dias = parseFloat(item.dias as any) || 0;
    const precioUnitario = parseFloat(item.precioUnitario as any) || 0;
    const base = cantidad * dias * precioUnitario;

    if (item.tipoDescuento === 'PORCENTAJE') {
      const pct = parseFloat(item.descuentoInput as any) || 0;
      item.descuento = Math.round(((base * pct) / 100) * 100) / 100;
    } else {
      item.descuento = parseFloat(item.descuentoInput !== undefined ? item.descuentoInput as any : item.descuento as any) || 0;
    }

    item.subtotal = Math.max(0, base - item.descuento);
    
    newItems[index] = item;
    setItems(newItems);
  };

  const changeItemNivelPrecio = (index: number, tier: NivelPrecio) => {
    const newItems = [...items];
    const item = { ...newItems[index] };

    if (tier === 'PRECIO_C') {
      if (!canAuthorizeSpecialPrice) {
        setTierWarning('Precio C (Especial): Requiere autorización de Gerencia o Administración.');
      } else {
        setTierWarning(null);
      }
    }

    item.nivelPrecio = tier;
    item.tarifaPersonalizada = false;
    if (item.equipo) {
      const esHoraria = item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA';
      item.precioUnitario = resolveTierPrice({
        precioDia: item.equipo.precioRentaDia,
        precioDiaB: item.equipo.precioDiaB,
        precioDiaC: item.equipo.precioDiaC,
        precioHora: item.equipo.precioRentaHora,
        precioHoraB: item.equipo.precioHoraB,
        precioHoraC: item.equipo.precioHoraC,
        tipoTarifa: esHoraria ? 'HORA' : 'DIA',
        nivelPrecio: tier,
        precioUnitarioActual: item.precioUnitario,
      });
    }

    const { descuento, subtotal } = calcularImporteLinea(item);
    item.descuento = descuento;
    item.subtotal = subtotal;

    newItems[index] = item;
    setItems(newItems);
  };

  const removeSpecialTierC = (index: number) => {
    const newItems = [...items];
    const item = { ...newItems[index] };
    const esHoraria = item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA';
    const diasVal = parseFloat(item.dias as any) || 0;
    const diasEquiv = esHoraria ? Math.ceil(diasVal / 8) : diasVal;
    const autoTier = resolveAutoTier(diasEquiv, 'PRECIO_A');
    item.nivelPrecio = autoTier;
    item.tarifaPersonalizada = false;

    if (item.equipo) {
      item.precioUnitario = resolveTierPrice({
        precioDia: item.equipo.precioRentaDia,
        precioDiaB: item.equipo.precioDiaB,
        precioDiaC: item.equipo.precioDiaC,
        precioHora: item.equipo.precioRentaHora,
        precioHoraB: item.equipo.precioHoraB,
        precioHoraC: item.equipo.precioHoraC,
        tipoTarifa: esHoraria ? 'HORA' : 'DIA',
        nivelPrecio: autoTier,
        precioUnitarioActual: item.precioUnitario,
      });
    }

    const { descuento, subtotal } = calcularImporteLinea(item);
    item.descuento = descuento;
    item.subtotal = subtotal;

    newItems[index] = item;
    setItems(newItems);

    const hasAnyC = newItems.some((it) => it.nivelPrecio === 'PRECIO_C');
    if (!hasAnyC) {
      setTierWarning(null);
    }
  };

  const toggleItemTipoDescuento = (index: number) => {
    if (tieneDescuentoGlobal) return;
    const newItems = [...items];
    const item = { ...newItems[index] };
    const currentTipo = item.tipoDescuento || 'MONTO';
    const newTipo = currentTipo === 'MONTO' ? 'PORCENTAJE' : 'MONTO';
    
    const cantidad = parseFloat(item.cantidad as any) || 0;
    const dias = parseFloat(item.dias as any) || 0;
    const precioUnitario = parseFloat(item.precioUnitario as any) || 0;
    const base = cantidad * dias * precioUnitario;
    
    const currentVal = parseFloat(item.descuentoInput as any) || 0;
    
    if (currentVal > 0 && base > 0) {
      if (newTipo === 'PORCENTAJE') {
        const pct = Math.round((currentVal / base) * 10000) / 100;
        item.descuentoInput = pct > 0 ? pct : '';
        item.descuento = Math.round(((base * pct) / 100) * 100) / 100;
      } else {
        const monto = Math.round(((base * currentVal) / 100) * 100) / 100;
        item.descuentoInput = monto > 0 ? monto : '';
        item.descuento = monto;
      }
    } else {
      item.descuento = 0;
      item.descuentoInput = '';
    }
    
    item.tipoDescuento = newTipo;
    item.subtotal = Math.max(0, base - item.descuento);
    newItems[index] = item;
    setItems(newItems);
  };

  const handleItemDescuentoChange = (index: number, valStr: string) => {
    if (tieneDescuentoGlobal) return;
    const newItems = [...items];
    const item = { ...newItems[index] };
    item.descuentoInput = valStr;
    
    const cantidad = parseFloat(item.cantidad as any) || 0;
    const dias = parseFloat(item.dias as any) || 0;
    const precioUnitario = parseFloat(item.precioUnitario as any) || 0;
    const base = cantidad * dias * precioUnitario;
    const val = parseFloat(valStr) || 0;
    
    if (item.tipoDescuento === 'PORCENTAJE') {
      const descMonto = Math.round(((base * val) / 100) * 100) / 100;
      item.descuento = descMonto;
    } else {
      item.descuento = val;
    }

    if (val > 0 && descuentoGlobalValor) {
      setDescuentoGlobalValor('');
    }
    
    item.subtotal = Math.max(0, base - item.descuento);
    newItems[index] = item;
    setItems(newItems);
  };

  const handleSubmit = async (estadoFinal: EstadoCotizacion) => {
    if (!clienteId) {
      setError('Debes seleccionar un cliente.');
      return;
    }
    if (items.length === 0) {
      setError('Debes agregar al menos un ítem a la cotización.');
      return;
    }
    if (!fechaInicioRenta || !fechaFinRenta || !diasRenta || diasRenta <= 0) {
      setError('Debes definir el día de inicio y una cantidad válida de días de renta.');
      return;
    }
    if (fechaInicioRenta && fechaInicioRenta < todayStr && (!isEditMode || fechaInicioRenta !== initialStart)) {
      setError('La fecha de inicio de la renta no puede ser anterior a la fecha actual.');
      return;
    }
    if (hasPromoMinDaysError) {
      setError(
        `No es posible guardar: el combo "${promocionNombre || 'seleccionado'}" requiere mínimo ${promoMinDays} días de renta (período actual: ${diasRenta} ${diasRenta === 1 ? 'día' : 'días'}). Ajusta el Período de Renta o quita la promoción.`,
      );
      return;
    }
    if (hasAvailabilityErrors) {
      setError(`No es posible guardar: ${availabilityErrors[0].message}`);
      return;
    }

    setIsLoading(true);
    setError(null);

    const currentUser = getStoredUser<any>();

    // El payload se arma sin valores por defecto y se valida con zod antes de llamar a la API.
    const prepared = prepareQuotationSubmit({
      clienteId,
      proyecto,
      atencion,
      telefono,
      email,
      referencia,
      condiciones,
      validezDias,
      fechaInicioRenta,
      fechaFinRenta,
      descuento: descuentoGlobalMonto,
      subtotal,
      aplicaIva,
      iva,
      total,
      promocionId: promocionId || undefined,
      promocionNombre: promocionNombre || undefined,
      descuentoPromocional: descuentoPromocional || undefined,
      estado: estadoFinal,
      asesorId:
        isEditMode && (initialData?.asesorId || initialData?.asesor?.id)
          ? (initialData?.asesorId || initialData?.asesor?.id)
          : (currentUser?.id || undefined),
      items,
    }, periodAvailability);
    if (!prepared.ok) {
      setError(prepared.error);
      setIsLoading(false);
      return;
    }
    const payload = prepared.payload;

    try {
      // Si el usuario activó Modificar / Sugerir Modificación, creamos v{n+1} SOLO al confirmar/guardar
      if (isModificationMode && activeQuoteId) {
        const nuevaVersion = await createNewVersion(activeQuoteId);
        try {
          await updateQuotation(nuevaVersion.id, payload);
        } catch (updateErr) {
          setActiveQuoteId(nuevaVersion.id);
          setVersionNumber(nuevaVersion.version);
          setEstadoActual(nuevaVersion.estado);
          setTokenPublico(nuevaVersion.tokenPublico || null);
          setIsModificationMode(false);
          throw updateErr;
        }
      } else if (
        // Si estamos modificando una cotización existente que fue devuelta/rechazada o ya estaba en revisión,
        // al hacer clic en "Enviar a Revisión", de manera AUTOMÁTICA genera la Versión v2, v3...
        activeQuoteId &&
        estadoFinal === EstadoCotizacionValues.EN_REVISION &&
        (estadoActual === EstadoCotizacionValues.RECHAZADA || (estadoActual === EstadoCotizacionValues.EN_REVISION && !!notasRevision))
      ) {
        // 1. Guardar primero los cambios de la versión actual
        await updateQuotation(activeQuoteId, payload);

        // 2. Generar automáticamente la nueva versión consecutivo (v2, v3...)
        await createNewVersion(activeQuoteId);
      } else if (activeQuoteId) {
        await updateQuotation(activeQuoteId, payload);
      } else {
        await createQuotation(payload);
      }
      onSubmitSuccess();
    } catch (err: any) {
      setError(serverErrorMessage(err, 'Error al guardar la cotización'));
    } finally {
      setIsLoading(false);
    }
  };

  // Devolver / Solicitar cambios con notas de revisión (Supervisión)
  const handleRejectWithNotes = async (nota: string) => {
    if (!activeQuoteId) return;
    setIsLoading(true);
    setError(null);

    try {
      await updateQuotation(activeQuoteId, {
        estado: EstadoCotizacionValues.RECHAZADA,
        notasRevision: nota
      });
      setIsRevisionModalOpen(false);
      onSubmitSuccess();
    } catch (err: any) {
      setError(serverErrorMessage(err, 'Error al devolver la cotización'));
    } finally {
      setIsLoading(false);
    }
  };

  // Guardar cambios de tarifa/precio directamente en EN_REVISION sin crear nueva versión
  const saveInReviewChanges = async (showSuccessMessage = true): Promise<boolean> => {
    if (!activeQuoteId) return false;
    if (!clienteId) {
      setError('Debes seleccionar un cliente.');
      return false;
    }
    if (items.length === 0) {
      setError('Debes agregar al menos un ítem a la cotización.');
      return false;
    }
    if (!fechaInicioRenta || !fechaFinRenta || !diasRenta || diasRenta <= 0) {
      setError('Debes definir el día de inicio y una cantidad válida de días de renta.');
      return false;
    }
    if (fechaInicioRenta < todayStr && fechaInicioRenta !== initialStart) {
      setError('La fecha de inicio de la renta no puede ser anterior a la fecha actual.');
      return false;
    }
    if (hasPromoMinDaysError) {
      setError(
        `No es posible guardar: el combo "${promocionNombre || 'seleccionado'}" requiere mínimo ${promoMinDays} días de renta (período actual: ${diasRenta} ${diasRenta === 1 ? 'día' : 'días'}). Ajusta el Período de Renta o quita la promoción.`,
      );
      return false;
    }
    if (hasAvailabilityErrors) {
      setError(`No es posible guardar: ${availabilityErrors[0].message}`);
      return false;
    }

    const originalAsesorId = initialData?.asesorId || initialData?.asesor?.id || currentUser?.id || undefined;
    const prepared = prepareQuotationSubmit({
      clienteId,
      proyecto,
      atencion,
      telefono,
      email,
      referencia,
      condiciones,
      validezDias,
      fechaInicioRenta,
      fechaFinRenta,
      descuento: descuentoGlobalMonto,
      subtotal,
      aplicaIva,
      iva,
      total,
      promocionId: promocionId || undefined,
      promocionNombre: promocionNombre || undefined,
      descuentoPromocional: descuentoPromocional || undefined,
      estado: EstadoCotizacionValues.EN_REVISION,
      asesorId: originalAsesorId,
      items,
    }, periodAvailability);
    if (!prepared.ok) {
      setError(prepared.error);
      return false;
    }

    setIsLoading(true);
    setError(null);
    try {
      await updateQuotation(activeQuoteId, prepared.payload);
      if (showSuccessMessage) {
        if (numeroCotizacion) {
          await fetchVersionHistory(numeroCotizacion);
        }
        setVersionSuccessMsg('Cambios de tarifa y totales guardados en la cotización. Ya puedes autorizarla.');
      }
      return true;
    } catch (err: any) {
      setError(serverErrorMessage(err, 'Error al guardar los cambios de la cotización'));
      return false;
    } finally {
      if (showSuccessMessage) {
        setIsLoading(false);
      }
    }
  };

  // Aprobación Interna (Supervisión / Gerencia): marca automáticamente como enviada al cliente
  const handleApproveInternal = async () => {
    if (!activeQuoteId) return;
    if (canEditInReview) {
      const saved = await saveInReviewChanges(false);
      if (!saved) return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const res = await approveInternalQuotation(activeQuoteId);
      setEstadoActual(EstadoCotizacionValues.ENVIADA);
      setTokenPublico(res?.data?.tokenPublico || tokenPublico);
      setNotasRevision(null);
      if (numeroCotizacion) {
        await fetchVersionHistory(numeroCotizacion);
      }
      setVersionSuccessMsg('Cotización aprobada internamente y marcada como enviada al cliente. Ya puedes compartir el enlace de visualización o registrar su aceptación.');
    } catch (e: any) {
      setError(e?.response?.data?.message || 'Error al aprobar internamente la cotización.');
    } finally {
      setIsLoading(false);
    }
  };

  // Presentación ejecutiva (solo UI, sin alterar lógica de negocio)
  const hasSpecialPriceC = items.some((it) => it.nivelPrecio === 'PRECIO_C');
  const totalDescuentoAplicado = tieneDescuentoPorItem ? totalDescuentoItems : descuentoGlobalMonto;
  const showExecutiveReviewPanel =
    !isModificationMode &&
    isEditMode &&
    isLatestVersion &&
    estadoActual === EstadoCotizacionValues.EN_REVISION &&
    canApproveInternal;
  const showEditableActions =
    isFormEditable && (isModificationMode || estadoActual !== EstadoCotizacionValues.EN_REVISION);

  const statusMeta = (() => {
    switch (estadoActual) {
      case EstadoCotizacionValues.BORRADOR:
        return {
          label: 'Borrador',
          dot: 'bg-[#4A5568]',
          badge: 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]',
          subtitle: 'Borrador en preparación',
        };
      case EstadoCotizacionValues.EN_REVISION:
        return {
          label: 'En Revisión',
          dot: 'bg-amber-500',
          badge: 'bg-amber-50 text-amber-800 border-amber-200',
          subtitle: 'En revisión de Gerencia · Pendiente de autorización',
        };
      case EstadoCotizacionValues.PENDIENTE:
        return {
          label: 'Autorizada',
          dot: 'bg-emerald-500',
          badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          subtitle: 'Autorizada por Gerencia · Lista para envío al cliente',
        };
      case EstadoCotizacionValues.ENVIADA:
        return {
          label: 'Enviada',
          dot: 'bg-[#1D2B4E]',
          badge: 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]',
          subtitle: 'Aprobada internamente · Enviada y disponible para el cliente',
        };
      case EstadoCotizacionValues.VISTA:
        return {
          label: 'Vista por Cliente',
          dot: 'bg-[#FDC62B]',
          badge: 'bg-amber-50 text-[#1D2B4E] border-[#FDC62B]/60',
          subtitle: 'Visualizada por el cliente · Pendiente de confirmación',
        };
      case EstadoCotizacionValues.ACEPTADA:
        return {
          label: 'Aceptada',
          dot: 'bg-emerald-500',
          badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          subtitle: 'Aceptada por el cliente · Lista para formalizar contrato',
        };
      case EstadoCotizacionValues.CONVERTIDA_A_CONTRATO:
        return {
          label: 'En Contrato',
          dot: 'bg-emerald-600',
          badge: 'bg-emerald-50 text-emerald-800 border-emerald-300',
          subtitle: 'Formalizada en contrato de renta activo',
        };
      case EstadoCotizacionValues.RECHAZADA:
        return {
          label: 'Devuelta',
          dot: 'bg-amber-600',
          badge: 'bg-amber-50 text-amber-800 border-amber-300',
          subtitle: 'Devuelta por Gerencia con observaciones de corrección',
        };
      case EstadoCotizacionValues.CANCELADA:
        return {
          label: 'Cancelada',
          dot: 'bg-red-500',
          badge: 'bg-red-50 text-red-700 border-red-200',
          subtitle: 'Propuesta cancelada / dada de baja',
        };
      default:
        return {
          label: String(estadoActual),
          dot: 'bg-[#686B76]',
          badge: 'bg-[#F4F6F9] text-[#4A5568] border-[#DCE2EC]',
          subtitle: `Estado actual: ${estadoActual}`,
        };
    }
  })();

  const lifecycleSteps = [
    { num: 1, label: 'Borrador' },
    { num: 2, label: 'Revisión Gerencia' },
    { num: 3, label: 'Enviada al Cliente' },
    { num: 4, label: 'Aceptada / Contrato' },
  ];

  const getLifecycleStepState = (stepIndex: number): 'completed' | 'current' | 'warning' | 'upcoming' | 'cancelled' => {
    if (estadoActual === EstadoCotizacionValues.CANCELADA) {
      return 'cancelled';
    }
    if (!isEditMode || isModificationMode || estadoActual === EstadoCotizacionValues.BORRADOR) {
      return stepIndex === 0 ? 'current' : 'upcoming';
    }
    if (estadoActual === EstadoCotizacionValues.RECHAZADA) {
      if (stepIndex === 0) return 'completed';
      if (stepIndex === 1) return 'warning';
      return 'upcoming';
    }
    if (estadoActual === EstadoCotizacionValues.EN_REVISION) {
      if (stepIndex === 0) return 'completed';
      if (stepIndex === 1) return 'current';
      return 'upcoming';
    }
    if (
      estadoActual === EstadoCotizacionValues.PENDIENTE ||
      estadoActual === EstadoCotizacionValues.ENVIADA ||
      estadoActual === EstadoCotizacionValues.VISTA
    ) {
      if (stepIndex < 2) return 'completed';
      if (stepIndex === 2) return 'current';
      return 'upcoming';
    }
    if (estadoActual === EstadoCotizacionValues.ACEPTADA) {
      return stepIndex < 3 ? 'completed' : 'current';
    }
    if (estadoActual === EstadoCotizacionValues.CONVERTIDA_A_CONTRATO) {
      return 'completed';
    }
    return stepIndex === 0 ? 'current' : 'upcoming';
  };

  // Metadatos computados por ítem (compartidos entre tabla desktop y tarjetas móvil/tablet)
  const computedItemRows = items.map((item, index) => {
    const eqId = item.equipoId;
    const isSerial =
      eqId && periodAvailability[eqId]?.isSerialized !== undefined
        ? Boolean(periodAvailability[eqId].isSerialized)
        : item.equipo?.tipoControl
          ? item.equipo.tipoControl === 'SERIALIZADO'
          : Boolean(item.equipo?.numeroSerie && (item.equipo?.cantidadTotal ?? 1) <= 1);

    const otherLines = items.filter((_, idx) => idx !== index && items[idx].equipoId === eqId);
    const usedByOthers = otherLines.reduce((acc, it) => acc + (Number(it.cantidad) || 0), 0);

    const stockPeriodo =
      eqId && periodAvailability[eqId]?.disponible !== undefined
        ? periodAvailability[eqId].disponible
        : item.equipo?.cantidadDisponiblePeriodo !== undefined
          ? item.equipo.cantidadDisponiblePeriodo
          : item.equipo?.cantidadDisponible;

    const maxPermitido = stockPeriodo !== undefined ? Math.max(0, stockPeriodo - usedByOthers) : undefined;
    const currentQty = Number(item.cantidad) || 0;

    let rowError: string | null = null;
    if (eqId && isFormEditable && !item.requiereRentaExterna) {
      if (isSerial && (currentQty > 1 || otherLines.length > 0)) {
        rowError = 'Equipo serializado: solo puede agregarse 1 unidad una única vez.';
      } else if (stockPeriodo !== undefined && currentQty > (maxPermitido ?? stockPeriodo)) {
        const formatDateNI = (iso: string) => {
          if (!iso) return '';
          const parts = iso.slice(0, 10).split('-');
          return parts.length === 3 ? `${parts[2]}/${parts[1]}` : iso;
        };
        const fInicio = formatDateNI(fechaInicioRenta);
        const fFin = formatDateNI(fechaFinRenta);
        const disp = maxPermitido ?? stockPeriodo;
        const motivo = eqId ? periodAvailability[eqId]?.motivoOcupacion : undefined;
        const motivoTxt = motivo ? ` (${motivo})` : '';
        rowError =
          fInicio && fFin
            ? `Solo hay ${disp} disponible${disp === 1 ? '' : 's'} del ${fInicio} al ${fFin}${motivoTxt}`
            : `Solo hay ${disp} disponible${disp === 1 ? '' : 's'}${motivoTxt}`;
      }
    }

    const isHourly = item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA';
    const hasCatalogTariff = itemHasCatalogTariff(item);
    const hasCatalogInventoryTariff = Boolean(item.equipoId) && hasCatalogTariff;
    const isTariffLocked = isQuotationCatalogTariffLocked({
      equipoId: item.equipoId,
      hasCatalogTariff,
      canEditCatalogTariff,
    });

    const grupo =
      item.equipo?.categoria?.nombre ||
      (item.equipo as any)?.categoriaNombre ||
      (item as any)?.categoriaNombre ||
      (item.equipo?.producto as any)?.nombre ||
      (item as any)?.productoNombre;

    const baseLineAmount =
      Math.round(
        (parseFloat(item.cantidad as any) || 0) *
          (parseFloat(item.dias as any) || 0) *
          (parseFloat(item.precioUnitario as any) || 0) *
          100,
      ) / 100;

    return {
      item,
      index,
      isSerial,
      otherLines,
      stockPeriodo,
      maxPermitido,
      rowError,
      isHourly,
      hasCatalogTariff,
      hasCatalogInventoryTariff,
      isTariffLocked,
      grupo,
      baseLineAmount,
    };
  });

  return (
    <div className="w-full bg-white border border-[#DCE2EC] rounded-2xl shadow-xs overflow-hidden animate-fadeIn font-sans">
      {/* Header Ejecutivo Compacto */}
      <div className="sticky top-0 z-20 flex flex-col xl:flex-row xl:items-center justify-between gap-3 px-4 sm:px-6 py-4 bg-[#F8FAFC]/95 backdrop-blur-md border-b border-[#E5E8EE]">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-xl bg-white hover:bg-[#EEF2F8] text-[#686B76] hover:text-[#1D2B4E] transition-colors border border-[#DCE2EC] shrink-0 cursor-pointer"
            title="Volver al listado de cotizaciones"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#1D2B4E] truncate">
                {isEditMode ? `Cotización ${numeroCotizacion}` : 'Nueva Cotización'}
              </h2>
              {isEditMode && (
                <span className="px-2 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] font-mono text-xs font-semibold border border-[#DCE2EC] tabular-nums">
                  v{versionNumber}
                </span>
              )}
              {isEditMode && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusMeta.badge}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                  <span>{statusMeta.label}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-[#686B76] mt-0.5">
              {isEditMode ? statusMeta.subtitle : 'Completa los datos comerciales para generar la propuesta al cliente'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Enviar al Cliente por correo: disponible para Admin/Gerente Y el vendedor creador tras aprobación */}
          {!isModificationMode &&
            isEditMode &&
            isLatestVersion &&
            canMutateCurrent &&
            (estadoActual === EstadoCotizacionValues.PENDIENTE ||
              estadoActual === EstadoCotizacionValues.ENVIADA ||
              estadoActual === EstadoCotizacionValues.VISTA) && (
              <button
                type="button"
                onClick={() => setIsSendModalOpen(true)}
                disabled={isLoading}
                className="btn-precision-outline text-xs py-2 px-3.5 cursor-pointer"
                title="Enviar cotización aprobada al cliente por correo o enlace"
              >
                <Mail className="w-4 h-4 text-[#1D2B4E]" />
                <span>Enviar al Cliente</span>
              </button>
            )}

          {/* Confirmar Disponibilidad / Renta Externa a Proveedor */}
          {!isModificationMode &&
            isEditMode &&
            isLatestVersion &&
            hasPendingExternalRental &&
            estadoActual !== EstadoCotizacionValues.CANCELADA &&
            estadoActual !== EstadoCotizacionValues.ACEPTADA &&
            estadoActual !== EstadoCotizacionValues.CONVERTIDA_A_CONTRATO &&
            (canConfirmAnyExternal || isQuoteOwner) && (
              <button
                type="button"
                onClick={() => setIsConfirmExternalModalOpen(true)}
                disabled={isLoading}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer tabular-nums"
                title="Confirmar existencia o renta externa a proveedor para desbloquear la generación del contrato"
              >
                <Truck className="w-4 h-4" />
                <span>Confirmar Disponibilidad ({pendingExternalItems.length})</span>
              </button>
            )}

          {/* Aceptación y formalización en contrato: disponible para Admin/Gerente Y el vendedor creador en ENVIADA o VISTA */}
          {!isModificationMode &&
            isEditMode &&
            isLatestVersion &&
            canMutateCurrent &&
            (estadoActual === EstadoCotizacionValues.ENVIADA || estadoActual === EstadoCotizacionValues.VISTA) && (
              <button
                type="button"
                onClick={() => setIsAcceptModalOpen(true)}
                disabled={isLoading || hasPendingExternalRental}
                className={`px-3.5 py-2 font-semibold text-xs rounded-xl transition-colors inline-flex items-center gap-1.5 ${
                  hasPendingExternalRental
                    ? 'bg-[#EEF2F8] text-[#686B76] border border-[#DCE2EC] cursor-not-allowed'
                    : 'bg-[#1D2B4E] hover:bg-[#14203C] text-white shadow-xs cursor-pointer'
                }`}
                title={
                  hasPendingExternalRental
                    ? 'Bloqueado: primero confirma que ya hay existencia o renta externa del proveedor para todos los equipos pendientes'
                    : 'Aceptar cotización y formalizar contrato de renta'
                }
              >
                <CheckCircle2 className={`w-4 h-4 ${hasPendingExternalRental ? 'text-[#686B76]' : 'text-[#FDC62B]'}`} />
                <span>Aceptar y Generar Contrato</span>
              </button>
            )}

          {/* Aprobación directa por Gerencia en BORRADOR o PENDIENTE (en EN_REVISION se presenta en el Panel Ejecutivo sin duplicar) */}
          {!isModificationMode &&
            isEditMode &&
            isLatestVersion &&
            (estadoActual === EstadoCotizacionValues.BORRADOR || estadoActual === EstadoCotizacionValues.PENDIENTE) &&
            canApproveInternal && (
              <button
                type="button"
                onClick={handleApproveInternal}
                disabled={isLoading}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                title="Aprobar internamente y marcar como enviada al cliente sin exigir correo"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Autorizar Cotización</span>
              </button>
            )}

          {/* Sugerir Modificación (Nueva Versión) si ya fue aprobada/enviada pero el cliente solicitó cambios */}
          {!isModificationMode &&
            isEditMode &&
            isLatestVersion &&
            canMutateCurrent &&
            (estadoActual === EstadoCotizacionValues.PENDIENTE ||
              estadoActual === EstadoCotizacionValues.ENVIADA ||
              estadoActual === EstadoCotizacionValues.VISTA) && (
              <button
                type="button"
                onClick={handleSuggestModification}
                disabled={isLoading}
                className="btn-precision-outline text-xs py-2 px-3.5 cursor-pointer"
                title="Entrar en modo modificación; la nueva versión se creará solo al confirmar y guardar"
              >
                <History className="w-4 h-4 text-[#4A5568]" />
                <span>Sugerir Modificación (v{versionNumber + 1})</span>
              </button>
            )}

          {/* Cancelar Cotización después de aprobada/aceptada si el cliente desistió */}
          {canCancelCurrentQuotation && (
            <button
              type="button"
              onClick={() => setIsCancelModalOpen(true)}
              disabled={isLoading}
              className="px-3.5 py-2 bg-white hover:bg-red-50 text-red-700 font-semibold text-xs rounded-xl border border-red-200 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              title="Cancelar cotización porque el cliente ya no desea continuar"
            >
              <XCircle className="w-4 h-4" />
              <span>Cancelar Cotización</span>
            </button>
          )}
        </div>
      </div>

      {/* Stepper Horizontal del Ciclo de Vida y Aprobación */}
      <div className="px-4 sm:px-6 py-3 bg-white border-b border-[#E5E8EE]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <ol className="grid grid-cols-2 sm:flex sm:items-center gap-2 sm:gap-0 flex-1">
            {lifecycleSteps.map((step, idx) => {
              const state = getLifecycleStepState(idx);
              const isLast = idx === lifecycleSteps.length - 1;
              return (
                <li
                  key={step.num}
                  className={`flex items-center ${!isLast ? 'sm:flex-1' : ''}`}
                >
                  <div
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition-colors w-full sm:w-auto ${
                      state === 'current'
                        ? 'bg-[#EEF2F8] border-[#1D2B4E]/25 text-[#1D2B4E] font-semibold'
                        : state === 'completed'
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800 font-semibold'
                          : state === 'warning'
                            ? 'bg-amber-50 border-amber-300 text-amber-800 font-semibold'
                            : state === 'cancelled'
                              ? 'bg-[#F8FAFC] border-[#E5E8EE] text-[#686B76] opacity-70'
                              : 'bg-white border-[#E5E8EE] text-[#686B76]'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full text-[11px] font-bold inline-flex items-center justify-center shrink-0 tabular-nums ${
                        state === 'current'
                          ? 'bg-[#1D2B4E] text-[#FDC62B] ring-2 ring-[#FDC62B]/40'
                          : state === 'completed'
                            ? 'bg-emerald-600 text-white'
                            : state === 'warning'
                              ? 'bg-amber-500 text-white'
                              : 'bg-[#EEF2F8] text-[#686B76]'
                      }`}
                    >
                      {state === 'completed' ? (
                        <Check className="w-3 h-3" />
                      ) : state === 'warning' ? (
                        <AlertTriangle className="w-3 h-3" />
                      ) : (
                        step.num
                      )}
                    </span>
                    <span className="truncate leading-tight">
                      <span className="hidden sm:inline">{step.num}. </span>
                      {step.label}
                    </span>
                  </div>
                  {!isLast && (
                    <div
                      className={`hidden sm:block flex-1 h-[2px] mx-2 rounded-full ${
                        state === 'completed'
                          ? 'bg-emerald-300'
                          : state === 'warning'
                            ? 'bg-amber-300'
                            : 'bg-[#E5E8EE]'
                      }`}
                    />
                  )}
                </li>
              );
            })}
          </ol>

          {estadoActual === EstadoCotizacionValues.RECHAZADA && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-semibold shrink-0 self-start lg:self-auto">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Devuelta para corrección</span>
            </span>
          )}
          {estadoActual === EstadoCotizacionValues.CANCELADA && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold shrink-0 self-start lg:self-auto">
              <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span>Propuesta cancelada</span>
            </span>
          )}
        </div>
      </div>

      {/* Selector de Historial de Versiones (v1, v2, v3...) */}
      {versionHistory.length > 1 && (
        <div className="bg-[#F8FAFC] px-4 sm:px-6 py-2.5 border-b border-[#E5E8EE] flex items-center gap-3 overflow-x-auto">
          <span className="text-[11px] font-semibold text-[#686B76] uppercase tracking-wider flex items-center gap-1.5 shrink-0">
            <History className="w-3.5 h-3.5 text-[#1D2B4E]" /> Historial de Versiones:
          </span>
          <div className="flex items-center gap-2">
            {versionHistory.map((v) => {
              const isSelected = v.id === activeQuoteId;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => handleSelectVersion(v)}
                  className={`px-3 py-1 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 border cursor-pointer shrink-0 tabular-nums ${
                    isSelected
                      ? 'bg-[#1D2B4E] text-white border-[#1D2B4E] shadow-2xs'
                      : 'bg-white text-[#4A5568] border-[#DCE2EC] hover:bg-[#EEF2F8] hover:text-[#1D2B4E]'
                  }`}
                >
                  <span className="font-mono">v{v.version}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-md ${
                      isSelected ? 'bg-white/15 text-[#FDC62B]' : 'bg-[#F4F6F9] text-[#686B76]'
                    }`}
                  >
                    {v.estado}
                  </span>
                  {isSelected && <Check className="w-3 h-3 text-[#FDC62B]" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Panel Ejecutivo de Decisión Gerencial (cuando está EN_REVISION para Gerencia/Admin) */}
      {showExecutiveReviewPanel && (
        <div className="mx-4 sm:mx-6 mt-4 p-4 rounded-2xl bg-[#F8FAFC] border border-[#DCE2EC] border-l-4 border-l-[#FDC62B] shadow-2xs space-y-3 animate-fadeIn">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-[#1D2B4E] text-[#FDC62B] shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1D2B4E]">
                  Decisión Gerencial Pendiente
                </h3>
                <p className="text-xs text-[#686B76] mt-0.5">
                  Verifica el cliente, total, descuentos y tarifas especiales antes de autorizar el envío al cliente.
                  {canEditInReview && (
                    <span className="block text-[#1D2B4E] font-medium mt-0.5">
                      Puedes ajustar la tarifa de los equipos directamente y guardar cambios o autorizar.
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canEditInReview && (
                <button
                  type="button"
                  onClick={() => void saveInReviewChanges(true)}
                  disabled={isLoading || hasAvailabilityErrors || hasPromoMinDaysError}
                  className="btn-precision-outline text-xs py-2 px-3.5 cursor-pointer disabled:opacity-50"
                  title="Guardar ajustes de tarifa y totales manteniendo la cotización en revisión"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar cambios</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleApproveInternal}
                disabled={isLoading}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                title="Aprobar internamente y marcar como enviada al cliente sin exigir correo"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Autorizar Cotización</span>
              </button>

              <button
                type="button"
                onClick={() => setIsRevisionModalOpen(true)}
                disabled={isLoading}
                className="px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-xs rounded-xl border border-amber-300 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                title="Devolver al asesor con observaciones de corrección"
              >
                <XCircle className="w-4 h-4" />
                <span>Devolver para Corrección</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3 border-t border-[#E5E8EE]">
            <div className="bg-white border border-[#E5E8EE] rounded-xl px-3 py-2.5 min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">Cliente</div>
              <div className="text-xs font-semibold text-[#1D2B4E] truncate mt-0.5">
                {clienteNombre || 'Sin cliente seleccionado'}
              </div>
              <div className="text-[11px] text-[#686B76] truncate">
                {proyecto || 'Sin proyecto especificado'}
              </div>
            </div>

            <div className="bg-white border border-[#E5E8EE] rounded-xl px-3 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">Total General</div>
              <div className="text-sm font-bold text-[#1D2B4E] tabular-nums mt-0.5">
                {formatCurrency(total)}
              </div>
              <div className="text-[11px] text-[#686B76] tabular-nums">
                {items.length} {items.length === 1 ? 'ítem' : 'ítems'} · {diasRenta} {diasRenta === 1 ? 'día' : 'días'}
              </div>
            </div>

            <div className="bg-white border border-[#E5E8EE] rounded-xl px-3 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">Condición de Pago</div>
              <div className="text-xs font-semibold text-[#1D2B4E] mt-0.5">
                {tipoCondicionPago === 'CONTADO' ? 'Contado (100%)' : `Crédito (${plazoCreditoDias} días)`}
              </div>
              <div className="text-[11px] text-[#686B76]">
                {hasPendingExternalRental
                  ? `${pendingExternalItems.length} equipo(s) renta externa`
                  : 'Disponibilidad en inventario'}
              </div>
            </div>

            <div className="bg-white border border-[#E5E8EE] rounded-xl px-3 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">Tarifas y Descuentos</div>
              <div className="flex flex-wrap items-center gap-1 mt-1">
                {hasSpecialPriceC && (
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                    Precio C activo
                  </span>
                )}
                {promocionNombre && (
                  <span className="px-1.5 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-[10px] font-semibold truncate max-w-full">
                    Combo: {promocionNombre}
                  </span>
                )}
                {totalDescuentoAplicado > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold tabular-nums">
                    Desc: {formatCurrency(totalDescuentoAplicado)}
                  </span>
                )}
                {!hasSpecialPriceC && !promocionNombre && totalDescuentoAplicado <= 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                    Tarifa estándar sin descuentos
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Aviso de cancelación con motivo registrado */}
      {estadoActual === EstadoCotizacionValues.CANCELADA && (
        <div className="mx-4 sm:mx-6 mt-4 p-4 rounded-xl bg-red-50/70 border border-red-200 text-red-900 space-y-1">
          <div className="flex items-center gap-2 font-semibold text-xs text-red-800">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>Cotización Cancelada</span>
          </div>
          {motivoCancelacion && (
            <p className="text-xs text-red-800/90 leading-relaxed pl-6">
              <strong>Motivo:</strong> {motivoCancelacion}
            </p>
          )}
        </div>
      )}

      {/* Alerta de devolución con notas de supervisión */}
      {notasRevision && isLatestVersion && (
        <div className="mx-4 sm:mx-6 mt-4 p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-1 animate-fadeIn">
          <div className="flex items-center gap-2 font-semibold text-xs text-amber-800">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Cotización devuelta por supervisión (Versión v{versionNumber})</span>
          </div>
          <p className="text-xs font-semibold pl-6 text-[#1D2B4E]">
            Motivo / Observación: "{notasRevision}"
          </p>
          <p className="text-[11px] pl-6 text-[#686B76]">
            Realiza los cambios solicitados. Al hacer clic en <strong>"Enviar a Autorización"</strong>, se creará automáticamente la <strong>Versión v{versionNumber + 1}</strong> para autorización.
          </p>
        </div>
      )}

      {/* Barra de Enlace de Visualización para el Cliente */}
      {isEditMode && isLatestVersion && tokenPublico && (estadoActual === EstadoCotizacionValues.ENVIADA || estadoActual === EstadoCotizacionValues.VISTA) && (
        <div className="mx-4 sm:mx-6 mt-4 p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[#1D2B4E] font-semibold min-w-0">
            <LinkIcon className="w-4 h-4 text-[#1D2B4E] shrink-0" />
            <span className="shrink-0">Enlace de Visualización:</span>
            <span className="font-mono text-[11px] text-[#686B76] truncate">
              {`${typeof window !== 'undefined' ? window.location.origin : ''}/cotizacion/${tokenPublico}`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.open(`/cotizacion/${tokenPublico}`, '_blank', 'noopener,noreferrer')}
              className="px-3 py-1.5 rounded-xl bg-white border border-[#DCE2EC] text-xs font-semibold text-[#1D2B4E] hover:bg-[#EEF2F8] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Ver Cotización</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const url = `${window.location.origin}/cotizacion/${tokenPublico}`;
                try {
                  await navigator.clipboard.writeText(url);
                  setLinkCopied(true);
                  setTimeout(() => setLinkCopied(false), 2500);
                } catch {
                  setError('No fue posible copiar el enlace automáticamente. Selecciónalo desde la barra de visualización.');
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Copy className="w-3.5 h-3.5 text-[#FDC62B]" />
              <span>{linkCopied ? '¡Copiado!' : 'Copiar Enlace'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Banner informativo de Modo Modificación diferida */}
      {isModificationMode && (
        <div className="mx-4 sm:mx-6 mt-4 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-medium flex items-start gap-2.5 animate-fadeIn">
          <History className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            <strong className="font-semibold">Modo modificación activo</strong> (próxima versión <strong className="font-mono">v{versionNumber + 1}</strong>). La versión v{versionNumber} no se modificará ni se creará v{versionNumber + 1} hasta que confirmes con <strong>"Guardar Borrador"</strong> o <strong>"Confirmar y Enviar"</strong>.
          </span>
        </div>
      )}

      {/* Alerta de notificación al crear nueva versión / aprobar */}
      {!isModificationMode && versionSuccessMsg && (
        <div className="mx-4 sm:mx-6 mt-4 p-3.5 rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] text-[#1D2B4E] text-xs font-medium flex items-center justify-between gap-3 animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{versionSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setVersionSuccessMsg(null)}
            className="text-[11px] font-semibold text-[#1D2B4E] underline shrink-0 cursor-pointer"
          >
            Entendido
          </button>
        </div>
      )}

      {isReadOnlyOtherAdvisor && (
        <div className="mx-4 sm:mx-6 mt-4 p-3.5 rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] text-[#1D2B4E] text-xs font-medium flex items-center gap-2.5 animate-fadeIn">
          <Lock className="w-4 h-4 text-[#4A5568] shrink-0" />
          <span>
            Cotización creada por{' '}
            <strong className="font-semibold">
              {initialData?.asesor
                ? `${initialData.asesor.nombre} ${initialData.asesor.apellido}`
                : 'otro asesor'}
            </strong>
            . Modo solo lectura (puedes consultarla e imprimirla, pero solo su creador o Gerencia/Admin pueden modificarla o enviarla).
          </span>
        </div>
      )}

      {externalRentalItems.length > 0 && (
        <div
          className={`mx-4 sm:mx-6 mt-4 p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fadeIn ${
            hasPendingExternalRental
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <Truck
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                hasPendingExternalRental ? 'text-amber-700' : 'text-emerald-700'
              }`}
            />
            <div>
              {hasPendingExternalRental ? (
                <>
                  <div className="font-semibold text-amber-900">
                    Pendiente de renta externa a proveedor ({pendingExternalItems.length} equipo(s)) — No disponible para contrato
                  </div>
                  <p className="text-[11px] mt-0.5 text-amber-800">
                    Puedes guardar, aprobar y enviar esta cotización al cliente, pero la generación de contrato permanecerá bloqueada hasta confirmar existencia o subarriendo con proveedor.
                  </p>
                </>
              ) : (
                <>
                  <div className="font-semibold text-emerald-800">
                    Renta externa / Disponibilidad confirmada — Lista para realizar contrato
                  </div>
                  <p className="text-[11px] mt-0.5 text-emerald-700">
                    Todos los equipos solicitados bajo renta externa ya tienen disponibilidad confirmada.
                  </p>
                </>
              )}
            </div>
          </div>
          {isEditMode &&
            hasPendingExternalRental &&
            estadoActual !== EstadoCotizacionValues.CANCELADA &&
            (canConfirmAnyExternal || isQuoteOwner) && (
              <button
                type="button"
                onClick={() => setIsConfirmExternalModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 cursor-pointer shadow-2xs transition-colors"
              >
                Confirmar Disponibilidad
              </button>
            )}
        </div>
      )}

      {!isLatestVersion && (
        <div className="mx-4 sm:mx-6 mt-4 p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] text-[#4A5568] text-xs font-medium flex items-center gap-2.5 animate-fadeIn">
          <Lock className="w-4 h-4 text-[#686B76] shrink-0" />
          <span>
            Estás consultando la <strong className="text-[#1D2B4E]">Versión Archivada (v{versionNumber})</strong>. Esta versión es de solo lectura. Para realizar cambios o agregar productos, selecciona la versión vigente (<strong className="text-[#1D2B4E]">v{maxVersionInHistory}</strong>) en la barra superior.
          </span>
        </div>
      )}

      {/* Cuerpo Principal del Formulario */}
      <div className="p-4 sm:p-6 space-y-5 w-full">
        {error && (
          <div className="p-3.5 bg-red-50 text-red-800 text-xs font-medium rounded-xl border border-red-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {tierWarning && (
          <div className="p-3.5 bg-amber-50 text-amber-900 text-xs font-medium rounded-xl border border-amber-300 flex items-center justify-between gap-2 animate-fadeIn">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{tierWarning}</span>
            </div>
            <button
              type="button"
              onClick={() => setTierWarning(null)}
              className="text-[11px] text-amber-800 underline font-semibold shrink-0 cursor-pointer"
            >
              Entendido
            </button>
          </div>
        )}

        {/* PASO 1 — Datos del Cliente y Proyecto */}
        <section className="bg-white border border-[#E5E8EE] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#E5E8EE] pb-3">
            <h3 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#1D2B4E] text-[#FDC62B] text-xs font-bold inline-flex items-center justify-center tabular-nums shrink-0">
                1
              </span>
              <User className="w-4 h-4 text-[#1D2B4E] shrink-0" />
              <span>Datos del Cliente y Proyecto</span>
            </h3>
            <span className="text-[11px] text-[#686B76] hidden sm:inline">Campos con * obligatorios</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                Cliente *
              </label>
              <div
                onClick={() => {
                  if (isFormEditable) setIsClientModalOpen(true);
                }}
                className={`flex flex-col sm:flex-row sm:items-center gap-2 p-1.5 rounded-xl border transition-all ${
                  isFormEditable
                    ? clienteNombre
                      ? 'bg-white border-[#DCE2EC] hover:border-[#1D2B4E]/50 cursor-pointer'
                      : 'bg-[#F8FAFC] border-dashed border-[#1D2B4E]/30 hover:border-[#1D2B4E] hover:bg-white cursor-pointer'
                    : 'bg-[#F4F6F9] border-[#E5E8EE]'
                }`}
              >
                <div className="flex items-center gap-2.5 px-2 py-1 flex-1 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      clienteNombre
                        ? 'bg-[#EEF2F8] text-[#1D2B4E]'
                        : 'bg-[#F4F6F9] text-[#686B76]'
                    }`}
                  >
                    <User className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-xs truncate ${
                        clienteNombre
                          ? 'font-semibold text-[#1D2B4E]'
                          : 'font-medium text-[#686B76]'
                      }`}
                    >
                      {clienteNombre || 'Selecciona un cliente del directorio...'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsClientModalOpen(true);
                  }}
                  disabled={!isFormEditable}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    clienteNombre
                      ? 'bg-[#F8FAFC] hover:bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]'
                      : 'bg-[#1D2B4E] hover:bg-[#14203C] text-white shadow-2xs'
                  }`}
                >
                  <Search className={`w-3.5 h-3.5 ${clienteNombre ? 'text-[#1D2B4E]' : 'text-[#FDC62B]'}`} />
                  <span>{clienteNombre ? 'Cambiar Cliente' : 'Buscar Cliente'}</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                Atención (Contacto)
              </label>
              <input
                type="text"
                value={atencion}
                maxLength={QL.atencion}
                onChange={(e) => setAtencion(e.target.value)}
                readOnly={!isFormEditable}
                placeholder="Nombre del contacto en obra"
                className="precision-input text-xs font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                Teléfono
              </label>
              <input
                type="text"
                readOnly={!isFormEditable}
                value={telefono}
                maxLength={QL.telefono}
                onChange={(e) => {
                  setTelefono(e.target.value);
                  setAvisoTelefono(null);
                }}
                placeholder="Solo números, máximo 30 caracteres"
                className="precision-input text-xs font-medium tabular-nums"
              />
              {avisoTelefono && <p className="text-[11px] text-amber-700 font-medium mt-1">{avisoTelefono}</p>}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                Correo de Facturación
              </label>
              <input
                type="email"
                readOnly={!!clienteId}
                value={email}
                maxLength={QL.email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={clienteId ? 'Sin correo registrado' : 'Selecciona un cliente...'}
                className={`precision-input text-xs font-medium ${
                  clienteId ? 'bg-[#F4F6F9] text-[#4A5568] cursor-not-allowed' : ''
                }`}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                Proyecto / Obra
              </label>
              <input
                type="text"
                value={proyecto}
                maxLength={QL.proyecto}
                onChange={(e) => setProyecto(e.target.value)}
                readOnly={!isFormEditable}
                placeholder="Nombre del proyecto o sitio de trabajo"
                className="precision-input text-xs font-medium"
              />
            </div>
          </div>
        </section>

        {/* PASO 2 — Período de Renta y Duración */}
        <section className="bg-[#F8FAFC] border border-[#DCE2EC] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-[#E5E8EE] pb-3">
            <div className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-[#1D2B4E] text-[#FDC62B] text-xs font-bold inline-flex items-center justify-center tabular-nums shrink-0 mt-0.5">
                2
              </span>
              <div>
                <h3 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#1D2B4E] shrink-0" />
                  <span>Período de Renta y Duración</span>
                </h3>
                <p className="text-xs text-[#686B76] mt-0.5">
                  {cotizacionSoloHora
                    ? 'La maquinaria se cobra por hora. La fecha de inicio sigue activa; los días del período no definen el cobro.'
                    : 'Define la fecha de inicio y los días de renta. La fecha de fin se calcula automáticamente.'}
                </p>
              </div>
            </div>
            {diasRenta > 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#1D2B4E] text-white shadow-2xs tabular-nums self-start sm:self-auto shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FDC62B]" />
                <span>
                  {diasRenta} {diasRenta === 1 ? 'día' : 'días'} de renta
                </span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
            {/* 1. Fecha de inicio */}
            <div>
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                Fecha de inicio *
              </label>
              <input
                type="date"
                value={fechaInicioRenta}
                min={todayStr}
                onChange={(e) => handleStartDateChange(e.target.value)}
                disabled={!isFormEditable}
                className="precision-input w-full text-xs font-semibold bg-white h-10 tabular-nums"
                required
              />
              <span className="text-[11px] text-[#686B76] block mt-1">
                Día en que inicia el alquiler
              </span>
            </div>

            {/* 2. Cantidad de días */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <label className="text-[11px] font-semibold text-[#686B76] uppercase tracking-wider">
                  Cantidad de días *
                </label>
                {isFormEditable && (
                  <div className="flex items-center gap-1">
                    {[7, 15, 30, 60].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => handleDaysChange(d)}
                        disabled={cotizacionSoloHora}
                        aria-label={`${d} días`}
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border transition-colors tabular-nums ${
                          cotizacionSoloHora
                            ? 'bg-[#EEF1F5] text-[#686B76] border-[#DCE2EC] cursor-not-allowed'
                            : Number(cantidadDiasInput) === d
                            ? 'bg-[#1D2B4E] text-[#FDC62B] border-[#1D2B4E] cursor-pointer'
                            : 'bg-white text-[#4A5568] border-[#DCE2EC] hover:border-[#1D2B4E] hover:text-[#1D2B4E] cursor-pointer'
                        }`}
                      >
                        {d}d
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="3650"
                  value={cantidadDiasInput}
                  onChange={(e) => handleDaysChange(e.target.value)}
                  disabled={!isFormEditable || cotizacionSoloHora}
                  placeholder="30"
                  aria-label="Cantidad de días"
                  className={`precision-input w-full text-xs font-semibold pr-14 h-10 tabular-nums ${
                    cotizacionSoloHora
                      ? 'bg-[#EEF1F5] text-[#4A5568] border-[#DCE2EC] cursor-not-allowed'
                      : 'bg-white'
                  }`}
                  required
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#686B76] pointer-events-none">
                  días
                </span>
              </div>
              <span className="text-[11px] text-[#686B76] block mt-1">
                {cotizacionSoloHora
                  ? 'Inhabilitado: el cobro lo definen las horas de cada equipo'
                  : 'Duración del contrato'}
              </span>
            </div>

            {/* 3. Fecha fin (Bloqueada / Solo Lectura) */}
            <div>
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                Fecha de fin (Calculada)
              </label>
              <input
                type="date"
                value={fechaFinRenta}
                disabled
                readOnly
                className="precision-input w-full text-xs font-semibold bg-[#EEF1F5] text-[#4A5568] border-[#DCE2EC] cursor-not-allowed h-10 tabular-nums"
                title="Calculada automáticamente a partir del día de inicio y los días de renta"
              />
              <span className="text-[11px] text-[#686B76] block mt-1">
                {cotizacionSoloHora
                  ? 'Cubre las horas cotizadas; no cambia lo que se cobra'
                  : 'Calculada automáticamente por días'}
              </span>
            </div>
          </div>

          {/* Tarjeta de Resumen y Vigencia Oficial del Contrato */}
          {fechaInicioRenta && fechaFinRenta && diasRenta > 0 && (
            <div className="p-3.5 bg-white rounded-xl border border-[#DCE2EC] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Vigencia del Contrato:
                  </span>
                  <span className="text-xs font-semibold text-[#1D2B4E] bg-[#EEF2F8] px-2.5 py-0.5 rounded-md border border-[#DCE2EC] font-mono tabular-nums">
                    Activo del {formatDateDisplay(fechaInicioRenta)} al {formatDateDisplay(fechaFinRenta)}
                  </span>
                </div>
                <p className="text-xs text-[#686B76]">
                  Inicia el <span className="font-semibold text-[#1D2B4E]">{formatDateLong(fechaInicioRenta)}</span> y finaliza el <span className="font-semibold text-[#1D2B4E]">{formatDateLong(fechaFinRenta)}</span> ({diasRenta} {diasRenta === 1 ? 'día' : 'días'} continuos).
                </p>
              </div>

              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>Período verificado</span>
              </span>
            </div>
          )}
        </section>

        {/* PASO 3 — Equipos y Servicios Cotizados (100% Responsivo) */}
        <section className="bg-white border border-[#E5E8EE] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#E5E8EE] pb-3.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#1D2B4E] text-[#FDC62B] text-xs font-bold inline-flex items-center justify-center tabular-nums shrink-0">
                3
              </span>
              <Briefcase className="w-4 h-4 text-[#1D2B4E] shrink-0" />
              <h3 className="text-sm font-semibold text-[#1D2B4E]">
                Equipos y Servicios Cotizados
              </h3>
              <span className="px-2 py-0.5 rounded-md bg-[#F4F6F9] border border-[#DCE2EC] text-[11px] font-semibold text-[#4A5568] tabular-nums">
                {items.length} {items.length === 1 ? 'ítem' : 'ítems'}
              </span>
            </div>

            {isFormEditable && (
              <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full md:w-auto">
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#1D2B4E] hover:bg-[#14203C] active:bg-[#0F182E] text-white border border-[#1D2B4E] shadow-2xs transition-all cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5 text-[#FDC62B] shrink-0" />
                  <span>Buscar en Inventario</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPromoModalOpen(true)}
                  className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                    promocionNombre
                      ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                      : 'bg-[#FEF9E7] hover:bg-[#FEF0C7] text-[#1D2B4E] border-[#FDC62B]/70'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-md inline-flex items-center justify-center shrink-0 ${
                      promocionNombre
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#1D2B4E] text-[#FDC62B]'
                    }`}
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                  </span>
                  <span>{promocionNombre ? 'Cambiar Combo' : 'Promoción / Combo'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleManualAddItem}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-white hover:bg-[#F4F6F9] text-[#4A5568] hover:text-[#1D2B4E] border border-[#DCE2EC] transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0" />
                  <span>Ítem Manual</span>
                </button>
              </div>
            )}
          </div>

          {promocionNombre && (
            <div
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border text-xs animate-fadeIn ${
                hasPromoMinDaysError
                  ? 'bg-red-50/80 border-red-300 text-red-950'
                  : 'bg-[#EEF2F8] border-[#DCE2EC] text-[#1D2B4E]'
              }`}
            >
              <div className="flex items-start sm:items-center gap-2.5">
                <div
                  className={`p-1.5 rounded-lg shrink-0 ${
                    hasPromoMinDaysError
                      ? 'bg-red-600 text-white'
                      : 'bg-[#1D2B4E] text-[#FDC62B]'
                  }`}
                >
                  {hasPromoMinDaysError ? (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  ) : (
                    <Sparkles className="w-4 h-4 shrink-0" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-semibold uppercase tracking-wider text-[10px] ${
                        hasPromoMinDaysError ? 'text-red-700' : 'text-[#686B76]'
                      }`}
                    >
                      {hasPromoMinDaysError ? 'Período insuficiente para el combo' : 'Combo aplicado'}
                    </span>
                    <span className="text-[#1D2B4E] font-bold">{promocionNombre}</span>
                    {!hasPromoMinDaysError && descuentoPromocional > 0 && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 font-mono tabular-nums text-emerald-700 font-semibold text-[11px]">
                        Ahorro combo: {formatCordobas(descuentoPromocional)}
                      </span>
                    )}
                  </div>
                  {promoNotice && (
                    <p
                      className={`text-[11px] font-medium mt-0.5 ${
                        hasPromoMinDaysError ? 'text-red-800' : 'text-amber-700'
                      }`}
                    >
                      {promoNotice}
                    </p>
                  )}
                </div>
              </div>
              {isFormEditable && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {hasPromoMinDaysError && (
                    <button
                      type="button"
                      onClick={() => handleDaysChange(promoMinDays)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1D2B4E] hover:bg-[#14203C] rounded-lg cursor-pointer transition-colors shadow-2xs"
                    >
                      Ajustar período a {promoMinDays} días
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsPromoModalOpen(true)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-[#1D2B4E] bg-white border border-[#DCE2EC] hover:bg-[#F4F6F9] rounded-lg cursor-pointer transition-colors"
                  >
                    Cambiar Combo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemovePromotion(false)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer transition-colors"
                    title="Remover el combo y conservar las máquinas a tarifa estándar"
                  >
                    Quitar Promoción
                  </button>
                </div>
              )}
            </div>
          )}

          {hasAvailabilityErrors && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 space-y-1.5 animate-fadeIn">
              <div className="flex items-center gap-2 font-semibold text-xs text-red-700">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>Conflicto de disponibilidad de inventario ({availabilityErrors.length})</span>
              </div>
              <p className="text-xs text-red-700">
                Algunas líneas exceden el stock disponible para el período de renta seleccionado. Ajusta las cantidades o marca como renta externa antes de guardar o enviar:
              </p>
              <ul className="list-disc list-inside text-xs font-medium space-y-0.5 text-red-900 pl-2">
                {availabilityErrors.map((err, i) => (
                  <li key={i}>{err.message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Vista Desktop y Tablet Horizontal (Tabla con scroll horizontal seguro) */}
          <div className="hidden md:block border border-[#DCE2EC] rounded-xl overflow-x-auto bg-white">
            <table className="w-full min-w-[860px] text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] text-[#686B76] font-semibold uppercase text-[11px] tracking-wider border-b border-[#E5E8EE]">
                  <th className="py-2.5 px-3.5">Descripción de Servicio / Equipo</th>
                  <th className="py-2.5 px-2.5 w-24 text-center">Cant.</th>
                  <th className="py-2.5 px-2.5 w-32 text-center">Duración</th>
                  <th className="py-2.5 px-2.5 w-40 text-right">Tarifa (C$)</th>
                  <th className="py-2.5 px-2.5 w-36 text-right">
                    Desc (C$ / %)
                    {tieneDescuentoGlobal && (
                      <span className="block text-[9px] text-amber-700 font-medium normal-case tracking-normal">
                        Global activo
                      </span>
                    )}
                  </th>
                  <th className="py-2.5 px-3.5 w-32 text-right">Subtotal</th>
                  <th className="py-2.5 px-2 w-11 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE]">
                {items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-[#686B76] text-xs">
                      No has agregado ningún equipo o servicio a la cotización.
                    </td>
                  </tr>
                )}
                {computedItemRows.map(
                  ({
                    item,
                    index,
                    isSerial,
                    otherLines,
                    stockPeriodo,
                    maxPermitido,
                    rowError,
                    isHourly,
                    hasCatalogTariff,
                    hasCatalogInventoryTariff,
                    isTariffLocked,
                    grupo,
                    baseLineAmount,
                  }) => (
                    <tr
                      key={index}
                      className={`transition-colors ${
                        rowError
                          ? 'bg-red-50/70 border-l-4 border-l-red-500 hover:bg-red-50'
                          : 'bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td className="p-2.5 pl-3.5 align-top">
                        <input
                          type="text"
                          readOnly={!isFormEditable}
                          value={item.descripcion}
                          maxLength={QL.item.descripcion}
                          onChange={(e) => updateItem(index, 'descripcion', e.target.value)}
                          placeholder="Descripción del equipo o servicio..."
                          className={`w-full h-9 px-3 py-1.5 border rounded-xl text-xs font-semibold outline-none transition-colors ${
                            !isFormEditable
                              ? 'bg-[#F4F6F9] border-[#E5E8EE] text-[#4A5568] cursor-not-allowed'
                              : rowError
                                ? 'bg-white border-red-300 text-red-950 focus:border-red-600'
                                : 'bg-[#F8FAFC] border-[#DCE2EC] text-[#1D2B4E] focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/30'
                          }`}
                        />
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          {grupo && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] font-semibold text-[10px] border border-[#DCE2EC]">
                              <Layers className="w-2.5 h-2.5 text-[#4A5568]" />
                              <span>Grupo: {grupo}</span>
                            </span>
                          )}
                          {item.equipo?.codigo && (
                            <span className="px-1.5 py-0.5 rounded-md bg-[#F8FAFC] text-[#1D2B4E] font-mono font-semibold text-[10px] border border-[#DCE2EC]">
                              {item.equipo.codigo}
                            </span>
                          )}
                          {item.equipo?.modelo &&
                            item.equipo.modelo !== 'S/M' &&
                            !item.descripcion?.includes(item.equipo.modelo) && (
                              <span className="px-1.5 py-0.5 rounded-md bg-[#F4F6F9] text-[#4A5568] font-medium text-[10px] border border-[#E5E8EE]">
                                Mod: {item.equipo.modelo}
                              </span>
                            )}
                          {isYellowLineEquipment(item) && (
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 font-semibold text-[10px] border border-amber-200">
                              Línea Amarilla (Por Hora)
                            </span>
                          )}
                          {item.requiereRentaExterna && !item.disponibilidadExternaConfirmada && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 font-semibold text-[10px] border border-amber-300">
                              <Truck className="w-2.5 h-2.5 text-amber-700" />
                              <span>Pendiente Renta Externa a Proveedor</span>
                            </span>
                          )}
                          {item.requiereRentaExterna && item.disponibilidadExternaConfirmada && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-semibold text-[10px] border border-emerald-200">
                              <CheckCircle2 className="w-2.5 h-2.5 text-emerald-700" />
                              <span>Disponibilidad Confirmada · {item.proveedorExternoNombre || 'Listo para contrato'}</span>
                            </span>
                          )}
                        </div>
                        {rowError && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-red-700 mt-1.5">
                            <div className="flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                              <span>{rowError}</span>
                            </div>
                            {!(isSerial && otherLines.length > 0) && (
                              <button
                                type="button"
                                onClick={() => updateItem(index, 'requiereRentaExterna', true)}
                                className="px-2 py-0.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-semibold cursor-pointer transition-colors"
                              >
                                Cotizar como Renta Externa
                              </button>
                            )}
                          </div>
                        )}
                        {item.descripcionRecortada !== undefined && (
                          <p className="text-[10px] text-amber-700 font-medium mt-1">
                            Línea {index + 1}: la descripción del catálogo tenía {item.descripcionRecortada} caracteres y se recortó a {QL.item.descripcion}. Revísala y edítala si hace falta.
                          </p>
                        )}
                      </td>

                      <td className="p-2.5 align-top">
                        <input
                          type="number"
                          min="1"
                          max={isSerial ? 1 : maxPermitido}
                          readOnly={Boolean(!isFormEditable || isSerial)}
                          value={item.cantidad ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              updateItem(index, 'cantidad', '');
                              return;
                            }
                            const val = parseInt(raw, 10);
                            if (isSerial) {
                              updateItem(index, 'cantidad', 1);
                            } else {
                              updateItem(index, 'cantidad', isNaN(val) ? '' : val);
                            }
                          }}
                          className={`w-full h-9 px-2 py-1.5 border rounded-xl text-xs text-center font-semibold tabular-nums outline-none transition-colors ${
                            isSerial || !isFormEditable
                              ? 'bg-[#F4F6F9] text-[#686B76] cursor-not-allowed border-[#E5E8EE]'
                              : rowError
                                ? 'bg-red-100/60 border-red-400 text-red-900 focus:border-red-600'
                                : 'bg-[#F8FAFC] border-[#DCE2EC] text-[#1D2B4E] focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/30'
                          }`}
                          title={
                            isSerial
                              ? 'Equipo serializado individual (máx: 1 unidad)'
                              : maxPermitido !== undefined
                                ? `Máximo disponible para el período: ${maxPermitido} u.`
                                : undefined
                          }
                        />
                        {!isSerial && stockPeriodo !== undefined && (
                          <div className={`text-[10px] text-center mt-1 font-medium tabular-nums ${rowError ? 'text-red-700' : 'text-[#686B76]'}`}>
                            Máx: {maxPermitido ?? stockPeriodo}
                          </div>
                        )}
                      </td>

                      <td className="p-2.5 align-top">
                        <div className="flex items-center gap-1 h-9">
                          <div className="relative w-full h-full flex items-center">
                            <input
                              type="number"
                              min={isHourly ? '0.01' : '1'}
                              step={isHourly ? '0.01' : '1'}
                              aria-label={isHourly ? 'Horas totales' : 'Días'}
                              readOnly={!isHourly || !isFormEditable}
                              value={item.dias ?? ''}
                              onChange={(e) => {
                                if (!isHourly || !isFormEditable) return;
                                updateItem(index, 'dias', e.target.value);
                              }}
                              className={`w-full h-full pl-2 py-1.5 border rounded-xl text-xs text-center font-mono font-semibold tabular-nums outline-none ${
                                isHourly && isFormEditable
                                  ? 'pr-2 bg-white border-[#DCE2EC] text-[#1D2B4E] focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/30'
                                  : 'pr-6 bg-[#F4F6F9] border-[#E5E8EE] text-[#4A5568] cursor-not-allowed select-none'
                              }`}
                              title={
                                isHourly
                                  ? 'Horas que se cobran. Puede indicar una cantidad exacta, por ejemplo 5.'
                                  : `Período de renta fijado por las fechas de la cotización (${diasRenta || 1} días)`
                              }
                            />
                            {!(isHourly && isFormEditable) && (
                              <Lock className="w-3 h-3 text-[#686B76] absolute right-2 pointer-events-none opacity-60" />
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={!isFormEditable}
                            onClick={() => toggleItemTarifa(index, isHourly ? 'DIA' : 'HORA')}
                            title={isFormEditable ? `Alternar modalidad a ${isHourly ? 'DÍAS' : 'HORAS'}` : undefined}
                            className={`h-full text-[10px] font-semibold px-2 py-1 rounded-xl shrink-0 border transition-colors ${
                              isFormEditable ? 'cursor-pointer hover:opacity-85' : 'cursor-default'
                            } ${
                              isHourly
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                            }`}
                          >
                            {isHourly ? 'hrs' : 'días'}
                          </button>
                        </div>
                        {isHourly && (
                          <span className="text-[10px] text-[#686B76] block text-center mt-1">Horas totales</span>
                        )}
                      </td>

                      <td className="p-2.5 align-top">
                        <div className="relative flex items-center h-9">
                          <input
                            type="number"
                            step="any"
                            readOnly={!isFormEditable || isTariffLocked}
                            value={item.precioUnitario === 0 || (item.precioUnitario as any) === '0' ? '' : item.precioUnitario ?? ''}
                            onChange={(e) => updateItem(index, 'precioUnitario', e.target.value)}
                            placeholder="0.00"
                            aria-label="Tarifa"
                            title={
                              canEditCatalogTariff && hasCatalogInventoryTariff
                                ? 'Tarifa de esta cotización. No modifica el precio del inventario.'
                                : undefined
                            }
                            className={`w-full h-full px-2.5 py-1.5 border rounded-xl text-xs text-right font-mono font-semibold tabular-nums outline-none transition-colors ${
                              isTariffLocked
                                ? 'bg-[#F4F6F9] border-[#E5E8EE] text-[#1D2B4E] cursor-not-allowed pr-6'
                                : !hasCatalogTariff
                                  ? 'bg-amber-50/70 border-amber-300 text-[#1D2B4E] focus:bg-white focus:border-amber-500'
                                  : 'bg-[#F8FAFC] border-[#DCE2EC] text-[#1D2B4E] focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/30'
                            }`}
                          />
                          {isTariffLocked && (
                            <Lock className="w-3 h-3 text-[#686B76] absolute right-2 pointer-events-none" />
                          )}
                        </div>
                        {!hasCatalogTariff && (
                          <div className="mt-1 text-[10px] font-semibold text-amber-700 leading-tight">
                            Sin tarifa en catálogo (editable)
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-1 mt-1.5 text-[10px]">
                          <div className="flex items-center gap-1">
                            {item.nivelPrecio === 'PRECIO_C' ? (
                              <span
                                className="px-1.5 py-0.5 rounded font-bold bg-amber-50 text-amber-800 border border-amber-300"
                                title="Precio C (Especial - requiere autorización)"
                              >
                                C
                              </span>
                            ) : item.nivelPrecio === 'PRECIO_B' ? (
                              <span
                                className="px-1.5 py-0.5 rounded font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                                title="Precio B"
                              >
                                B
                              </span>
                            ) : (
                              <span
                                className="px-1.5 py-0.5 rounded font-bold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]"
                                title="Precio A"
                              >
                                A
                              </span>
                            )}

                            {hasCatalogInventoryTariff &&
                              (item.nivelPrecio === 'PRECIO_C' ? (
                                <button
                                  type="button"
                                  disabled={!isFormEditable}
                                  onClick={() => removeSpecialTierC(index)}
                                  title="Volver a tarifa automática"
                                  className="px-1.5 py-0.5 rounded font-semibold bg-[#F4F6F9] text-[#4A5568] hover:bg-[#EEF2F8] border border-[#DCE2EC] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  Quitar C
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!isFormEditable}
                                  onClick={() => changeItemNivelPrecio(index, 'PRECIO_C')}
                                  title="Seleccionar Precio C (requiere autorización)"
                                  className="px-1.5 py-0.5 rounded font-semibold bg-[#F4F6F9] text-[#1D2B4E] hover:bg-amber-50 hover:text-amber-800 hover:border-amber-300 border border-[#DCE2EC] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  Precio C
                                </button>
                              ))}
                          </div>

                          <span className="text-[#686B76] font-mono tabular-nums">
                            {isHourly ? 'C$/hr' : 'C$/día'}
                          </span>
                        </div>
                      </td>

                      <td className="p-2.5 align-top">
                        <div className="flex items-center gap-1 justify-end h-9">
                          <button
                            type="button"
                            disabled={!isFormEditable || tieneDescuentoGlobal}
                            onClick={() => toggleItemTipoDescuento(index)}
                            title={
                              tieneDescuentoGlobal
                                ? 'Bloqueado: se ha aplicado un descuento global a la cotización'
                                : isFormEditable
                                  ? `Clic para alternar a ${item.tipoDescuento === 'PORCENTAJE' ? 'Córdobas (C$)' : 'Porcentaje (%)'}`
                                  : undefined
                            }
                            className={`h-full text-[10px] font-semibold px-2 py-1 rounded-xl shrink-0 border transition-colors ${
                              tieneDescuentoGlobal
                                ? 'bg-[#F4F6F9] text-[#686B76] border-[#E5E8EE] cursor-not-allowed opacity-60'
                                : isFormEditable
                                  ? 'cursor-pointer hover:opacity-85'
                                  : 'cursor-default'
                            } ${
                              !tieneDescuentoGlobal && item.tipoDescuento === 'PORCENTAJE'
                                ? 'bg-amber-50 text-amber-800 border-amber-300'
                                : !tieneDescuentoGlobal
                                  ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                                  : ''
                            }`}
                          >
                            {item.tipoDescuento === 'PORCENTAJE' ? '%' : 'C$'}
                          </button>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max={item.tipoDescuento === 'PORCENTAJE' ? '100' : undefined}
                            disabled={!isFormEditable || tieneDescuentoGlobal}
                            readOnly={!isFormEditable}
                            value={item.descuentoInput === 0 || (item.descuentoInput as any) === '0' ? '' : item.descuentoInput ?? ''}
                            onChange={(e) => handleItemDescuentoChange(index, e.target.value)}
                            placeholder="0.00"
                            title={tieneDescuentoGlobal ? 'Bloqueado: se ha aplicado un descuento global a la cotización' : undefined}
                            className={`w-20 h-full px-2 py-1.5 border rounded-xl text-xs text-right font-mono font-semibold tabular-nums outline-none transition-colors ${
                              tieneDescuentoGlobal
                                ? 'bg-[#F4F6F9] border-[#E5E8EE] text-[#686B76] cursor-not-allowed'
                                : 'bg-[#F8FAFC] border-[#DCE2EC] text-[#1D2B4E] focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/30'
                            }`}
                          />
                        </div>
                        {item.tipoDescuento === 'PORCENTAJE' && (item.descuento || 0) > 0 && !tieneDescuentoGlobal && (
                          <span className="text-[10px] text-amber-700 font-semibold block text-right mt-1 font-mono tabular-nums">
                            -{formatCurrency(item.descuento)}
                          </span>
                        )}
                      </td>

                      <td className="p-2.5 pr-3.5 align-top text-right">
                        <div className="h-9 flex items-center justify-end text-xs sm:text-sm font-bold text-[#1D2B4E] tabular-nums">
                          {formatCurrency(item.subtotal)}
                        </div>
                        {(item.descuento || 0) > 0 && (
                          <div className="text-[10px] text-[#686B76] line-through mt-1 tabular-nums">
                            {formatCurrency(baseLineAmount)}
                          </div>
                        )}
                      </td>

                      <td className="p-2.5 align-top text-center">
                        {isFormEditable && (
                          <div className="h-9 flex items-center justify-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(index)}
                              className="p-1.5 text-[#686B76] hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                              title="Eliminar ítem"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>

          {/* Vista Móvil y Tablet Vertical (Tarjetas 100% Responsivas) */}
          <div className="md:hidden space-y-3">
            {items.length === 0 ? (
              <div className="p-6 text-center rounded-xl border border-dashed border-[#DCE2EC] bg-[#F8FAFC] text-xs text-[#686B76]">
                No has agregado ningún equipo o servicio a la cotización.
              </div>
            ) : (
              computedItemRows.map(
                ({
                  item,
                  index,
                  isSerial,
                  otherLines,
                  stockPeriodo,
                  maxPermitido,
                  rowError,
                  isHourly,
                  hasCatalogTariff,
                  hasCatalogInventoryTariff,
                  isTariffLocked,
                  grupo,
                  baseLineAmount,
                }) => (
                  <div
                    key={index}
                    className={`rounded-xl border p-3.5 space-y-3 ${
                      rowError
                        ? 'bg-red-50/60 border-red-300 border-l-4 border-l-red-500'
                        : 'bg-[#F8FAFC]/60 border-[#DCE2EC]'
                    }`}
                  >
                    {/* Cabecera de Tarjeta + Descripción */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#686B76] uppercase tracking-wider tabular-nums">
                          Ítem #{index + 1}
                        </span>
                        {item.equipo?.codigo && (
                          <span className="px-1.5 py-0.5 rounded-md bg-white text-[#1D2B4E] font-mono font-semibold text-[10px] border border-[#DCE2EC]">
                            {item.equipo.codigo}
                          </span>
                        )}
                      </div>

                      <input
                        type="text"
                        readOnly={!isFormEditable}
                        value={item.descripcion}
                        maxLength={QL.item.descripcion}
                        onChange={(e) => updateItem(index, 'descripcion', e.target.value)}
                        placeholder="Descripción del equipo o servicio..."
                        className={`w-full h-9 px-3 py-1.5 border rounded-xl text-xs font-semibold outline-none transition-colors ${
                          !isFormEditable
                            ? 'bg-[#F4F6F9] border-[#E5E8EE] text-[#4A5568] cursor-not-allowed'
                            : rowError
                              ? 'bg-white border-red-300 text-red-950 focus:border-red-600'
                              : 'bg-white border-[#DCE2EC] text-[#1D2B4E] focus:border-[#1D2B4E]'
                        }`}
                      />

                      <div className="flex flex-wrap items-center gap-1.5">
                        {grupo && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] font-semibold text-[10px] border border-[#DCE2EC]">
                            <Layers className="w-2.5 h-2.5 text-[#4A5568]" />
                            <span>Grupo: {grupo}</span>
                          </span>
                        )}
                        {item.equipo?.modelo &&
                          item.equipo.modelo !== 'S/M' &&
                          !item.descripcion?.includes(item.equipo.modelo) && (
                            <span className="px-1.5 py-0.5 rounded-md bg-white text-[#4A5568] font-medium text-[10px] border border-[#E5E8EE]">
                              Mod: {item.equipo.modelo}
                            </span>
                          )}
                        {isYellowLineEquipment(item) && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 font-semibold text-[10px] border border-amber-200">
                            Línea Amarilla (Por Hora)
                          </span>
                        )}
                        {item.requiereRentaExterna && !item.disponibilidadExternaConfirmada && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 font-semibold text-[10px] border border-amber-300">
                            <Truck className="w-2.5 h-2.5 text-amber-700" />
                            <span>Pendiente Renta Externa</span>
                          </span>
                        )}
                        {item.requiereRentaExterna && item.disponibilidadExternaConfirmada && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-semibold text-[10px] border border-emerald-200">
                            <CheckCircle2 className="w-2.5 h-2.5 text-emerald-700" />
                            <span>Disp. Confirmada · {item.proveedorExternoNombre || 'Listo'}</span>
                          </span>
                        )}
                      </div>

                      {rowError && (
                        <div className="space-y-1.5 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">
                          <div className="flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                            <span>{rowError}</span>
                          </div>
                          {!(isSerial && otherLines.length > 0) && (
                            <button
                              type="button"
                              onClick={() => updateItem(index, 'requiereRentaExterna', true)}
                              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-semibold cursor-pointer"
                            >
                              Cotizar como Renta Externa
                            </button>
                          )}
                        </div>
                      )}
                      {item.descripcionRecortada !== undefined && (
                        <p className="text-[10px] text-amber-700 font-medium">
                          Línea {index + 1}: descripción recortada de {item.descripcionRecortada} a {QL.item.descripcion} caracteres.
                        </p>
                      )}
                    </div>

                    {/* Grid 1: Cantidad y Duración */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                          Cantidad
                        </label>
                        <input
                          type="number"
                          min="1"
                          max={isSerial ? 1 : maxPermitido}
                          readOnly={Boolean(!isFormEditable || isSerial)}
                          value={item.cantidad ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              updateItem(index, 'cantidad', '');
                              return;
                            }
                            const val = parseInt(raw, 10);
                            if (isSerial) {
                              updateItem(index, 'cantidad', 1);
                            } else {
                              updateItem(index, 'cantidad', isNaN(val) ? '' : val);
                            }
                          }}
                          className={`w-full h-9 px-2.5 py-1.5 border rounded-xl text-xs text-center font-semibold tabular-nums outline-none ${
                            isSerial || !isFormEditable
                              ? 'bg-[#F4F6F9] text-[#686B76] cursor-not-allowed border-[#E5E8EE]'
                              : rowError
                                ? 'bg-red-100/60 border-red-400 text-red-900'
                                : 'bg-white border-[#DCE2EC] text-[#1D2B4E] focus:border-[#1D2B4E]'
                          }`}
                        />
                        {!isSerial && stockPeriodo !== undefined && (
                          <div className={`text-[10px] mt-1 font-medium tabular-nums ${rowError ? 'text-red-700' : 'text-[#686B76]'}`}>
                            Máx disponible: {maxPermitido ?? stockPeriodo}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                          Duración
                        </label>
                        <div className="flex items-center gap-1 h-9">
                          <div className="relative flex-1 h-full flex items-center">
                            <input
                              type="number"
                              min={isHourly ? '0.01' : '1'}
                              step={isHourly ? '0.01' : '1'}
                              aria-label={isHourly ? 'Horas totales' : 'Días'}
                              readOnly={!isHourly || !isFormEditable}
                              value={item.dias ?? ''}
                              onChange={(e) => {
                                if (!isHourly || !isFormEditable) return;
                                updateItem(index, 'dias', e.target.value);
                              }}
                              className={`w-full h-full pl-2 py-1.5 border rounded-xl text-xs text-center font-mono font-semibold tabular-nums outline-none ${
                                isHourly && isFormEditable
                                  ? 'pr-2 bg-white border-[#DCE2EC] text-[#1D2B4E] focus:border-[#1D2B4E]'
                                  : 'pr-6 bg-[#F4F6F9] border-[#E5E8EE] text-[#4A5568] cursor-not-allowed'
                              }`}
                            />
                            {!(isHourly && isFormEditable) && (
                              <Lock className="w-3 h-3 text-[#686B76] absolute right-2 pointer-events-none opacity-60" />
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={!isFormEditable}
                            onClick={() => toggleItemTarifa(index, isHourly ? 'DIA' : 'HORA')}
                            className={`h-full text-[10px] font-semibold px-2.5 rounded-xl shrink-0 border ${
                              isHourly
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                            }`}
                          >
                            {isHourly ? 'hrs' : 'días'}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Grid 2: Tarifa y Descuento */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[10px] font-semibold text-[#686B76] uppercase tracking-wider">
                            Tarifa ({isHourly ? 'C$/hr' : 'C$/día'})
                          </label>
                        </div>
                        <div className="relative flex items-center h-9">
                          <input
                            type="number"
                            step="any"
                            readOnly={!isFormEditable || isTariffLocked}
                            value={item.precioUnitario === 0 || (item.precioUnitario as any) === '0' ? '' : item.precioUnitario ?? ''}
                            onChange={(e) => updateItem(index, 'precioUnitario', e.target.value)}
                            placeholder="0.00"
                            aria-label="Tarifa"
                            title={
                              canEditCatalogTariff && hasCatalogInventoryTariff
                                ? 'Tarifa de esta cotización. No modifica el precio del inventario.'
                                : undefined
                            }
                            className={`w-full h-full px-2.5 py-1.5 border rounded-xl text-xs text-right font-mono font-semibold tabular-nums outline-none ${
                              isTariffLocked
                                ? 'bg-[#F4F6F9] border-[#E5E8EE] text-[#1D2B4E] cursor-not-allowed pr-6'
                                : !hasCatalogTariff
                                  ? 'bg-amber-50/70 border-amber-300 text-[#1D2B4E] focus:bg-white'
                                  : 'bg-white border-[#DCE2EC] text-[#1D2B4E] focus:border-[#1D2B4E]'
                            }`}
                          />
                          {isTariffLocked && (
                            <Lock className="w-3 h-3 text-[#686B76] absolute right-2 pointer-events-none" />
                          )}
                        </div>
                        {!hasCatalogTariff && (
                          <div className="mt-1 text-[10px] font-semibold text-amber-700 leading-tight">
                            Sin tarifa en catálogo (editable)
                          </div>
                        )}
                        <div className="flex items-center gap-1 mt-1.5 text-[10px]">
                          {item.nivelPrecio === 'PRECIO_C' ? (
                            <span className="px-1.5 py-0.5 rounded font-bold bg-amber-50 text-amber-800 border border-amber-300">C</span>
                          ) : item.nivelPrecio === 'PRECIO_B' ? (
                            <span className="px-1.5 py-0.5 rounded font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">B</span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded font-bold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">A</span>
                          )}
                          {hasCatalogInventoryTariff &&
                            (item.nivelPrecio === 'PRECIO_C' ? (
                              <button
                                type="button"
                                disabled={!isFormEditable}
                                onClick={() => removeSpecialTierC(index)}
                                className="px-1.5 py-0.5 rounded font-semibold bg-white text-[#4A5568] border border-[#DCE2EC] disabled:opacity-50"
                              >
                                Quitar C
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={!isFormEditable}
                                onClick={() => changeItemNivelPrecio(index, 'PRECIO_C')}
                                className="px-1.5 py-0.5 rounded font-semibold bg-white text-[#1D2B4E] border border-[#DCE2EC] disabled:opacity-50"
                              >
                                Precio C
                              </button>
                            ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                          Desc (C$ / %)
                        </label>
                        <div className="flex items-center gap-1 h-9">
                          <button
                            type="button"
                            disabled={!isFormEditable || tieneDescuentoGlobal}
                            onClick={() => toggleItemTipoDescuento(index)}
                            className={`h-full text-[10px] font-semibold px-2 rounded-xl shrink-0 border ${
                              tieneDescuentoGlobal
                                ? 'bg-[#F4F6F9] text-[#686B76] border-[#E5E8EE] opacity-60'
                                : item.tipoDescuento === 'PORCENTAJE'
                                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                                  : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                            }`}
                          >
                            {item.tipoDescuento === 'PORCENTAJE' ? '%' : 'C$'}
                          </button>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max={item.tipoDescuento === 'PORCENTAJE' ? '100' : undefined}
                            disabled={!isFormEditable || tieneDescuentoGlobal}
                            readOnly={!isFormEditable}
                            value={item.descuentoInput === 0 || (item.descuentoInput as any) === '0' ? '' : item.descuentoInput ?? ''}
                            onChange={(e) => handleItemDescuentoChange(index, e.target.value)}
                            placeholder="0.00"
                            className={`w-full h-full px-2 py-1.5 border rounded-xl text-xs text-right font-mono font-semibold tabular-nums outline-none ${
                              tieneDescuentoGlobal
                                ? 'bg-[#F4F6F9] border-[#E5E8EE] text-[#686B76]'
                                : 'bg-white border-[#DCE2EC] text-[#1D2B4E] focus:border-[#1D2B4E]'
                            }`}
                          />
                        </div>
                        {item.tipoDescuento === 'PORCENTAJE' && (item.descuento || 0) > 0 && !tieneDescuentoGlobal && (
                          <span className="text-[10px] text-amber-700 font-semibold block text-right mt-1 font-mono tabular-nums">
                            -{formatCurrency(item.descuento)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Pie de Tarjeta: Subtotal y Eliminar */}
                    <div className="flex items-center justify-between pt-2.5 border-t border-[#E5E8EE]">
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                          Subtotal
                        </span>
                        <div className="flex items-baseline gap-2">
                          <span className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                            {formatCurrency(item.subtotal)}
                          </span>
                          {(item.descuento || 0) > 0 && (
                            <span className="text-[10px] text-[#686B76] line-through tabular-nums">
                              {formatCurrency(baseLineAmount)}
                            </span>
                          )}
                        </div>
                      </div>

                      {isFormEditable && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(index)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors cursor-pointer"
                          title="Eliminar ítem"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Quitar</span>
                        </button>
                      )}
                    </div>
                  </div>
                ),
              )
            )}
          </div>
        </section>

        {/* PASO 4 — Condiciones Comerciales y Resumen Financiero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Condiciones Comerciales (7 cols) */}
          <div className="lg:col-span-7 bg-white border border-[#E5E8EE] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E8EE] pb-3">
              <h3 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-[#1D2B4E] text-[#FDC62B] text-xs font-bold inline-flex items-center justify-center tabular-nums shrink-0">
                  4
                </span>
                <CreditCard className="w-4 h-4 text-[#1D2B4E] shrink-0" />
                <span>Condiciones Comerciales y Pago</span>
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase font-mono border tabular-nums ${
                  tipoCondicionPago === 'CONTADO'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                }`}
              >
                {tipoCondicionPago === 'CONTADO' ? 'CONTADO' : `CRÉDITO (${plazoCreditoDias}D)`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={!isFormEditable}
                onClick={() => setTipoCondicionPago('CONTADO')}
                className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  tipoCondicionPago === 'CONTADO'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                    : 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC] hover:bg-[#EEF2F8] hover:text-[#1D2B4E]'
                }`}
              >
                <DollarSign className="w-4 h-4" />
                <span>Venta de CONTADO</span>
              </button>

              <button
                type="button"
                disabled={!isFormEditable}
                onClick={() => setTipoCondicionPago('CREDITO')}
                className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  tipoCondicionPago === 'CREDITO'
                    ? 'bg-[#1D2B4E] text-white border-[#1D2B4E] shadow-2xs'
                    : 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC] hover:bg-[#EEF2F8] hover:text-[#1D2B4E]'
                }`}
              >
                <CreditCard className={`w-4 h-4 ${tipoCondicionPago === 'CREDITO' ? 'text-[#FDC62B]' : ''}`} />
                <span>Venta a CRÉDITO</span>
              </button>
            </div>

            {tipoCondicionPago === 'CREDITO' && (
              <div className="p-3.5 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#1D2B4E]">Plazo de Crédito:</span>
                  <div className="flex items-center gap-1">
                    {[15, 30, 45, 60].map((dias) => (
                      <button
                        key={dias}
                        type="button"
                        disabled={!isFormEditable}
                        onClick={() => setPlazoCreditoDias(dias)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors tabular-nums ${
                          plazoCreditoDias === dias
                            ? 'bg-[#1D2B4E] text-[#FDC62B] border-[#1D2B4E]'
                            : 'bg-white text-[#4A5568] border-[#DCE2EC] hover:border-[#1D2B4E]'
                        }`}
                      >
                        {dias}d
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-[#686B76]">Días de plazo:</span>
                  <input
                    type="number"
                    min="1"
                    max="365"
                    value={plazoCreditoDias}
                    onChange={(e) => setPlazoCreditoDias(Math.max(1, parseInt(e.target.value) || 1))}
                    disabled={!isFormEditable}
                    className="precision-input text-xs w-20 py-1 px-2.5 font-semibold font-mono tabular-nums bg-white"
                  />
                  <span className="text-[11px] text-[#686B76]">días para cancelación de factura</span>
                </div>
              </div>
            )}

            {tipoCondicionPago === 'CONTADO' && (
              <div className="p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-xl text-[11px] text-emerald-800 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Pago del 100% de contado al inicio del período o formalización del contrato.</span>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                Notas y Cláusulas Particulares
              </label>
              <textarea
                rows={3}
                value={notasCondiciones}
                maxLength={QL.condiciones}
                onChange={(e) => setNotasCondiciones(e.target.value)}
                readOnly={!isFormEditable}
                placeholder="Ej. El equipo no incluye operador ni combustible, entrega en patio..."
                className="precision-input text-xs resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                  Referencia
                </label>
                <input
                  type="text"
                  value={referencia}
                  maxLength={QL.referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  readOnly={!isFormEditable}
                  placeholder="Opcional"
                  className="precision-input text-xs font-medium"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1.5">
                  Validez de Propuesta (Días)
                </label>
                <input
                  type="number"
                  value={validezDias}
                  onChange={(e) => setValidezDias(parseInt(e.target.value))}
                  readOnly={!isFormEditable}
                  className="precision-input text-xs font-semibold tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Resumen Financiero (5 cols) */}
          <div className="lg:col-span-5 bg-[#F8FAFC] border border-[#DCE2EC] rounded-2xl p-4 sm:p-5 space-y-3 lg:sticky lg:top-24">
            <div className="flex items-center justify-between border-b border-[#E5E8EE] pb-2.5">
              <h3 className="text-sm font-semibold text-[#1D2B4E]">Resumen Financiero</h3>
              <span className="px-2 py-0.5 rounded-md bg-white border border-[#DCE2EC] text-[10px] font-semibold text-[#686B76]">
                Córdobas (C$)
              </span>
            </div>

            {/* Subtotal Bruto (Catálogo) */}
            <div className="flex justify-between items-center text-xs text-[#686B76]">
              <span className="font-medium">Subtotal Bruto (Catálogo)</span>
              <span className="font-mono font-semibold text-[#1D2B4E] text-sm tabular-nums">
                {formatCurrency(subtotalBruto)}
              </span>
            </div>

            {/* Descuento por Ítems */}
            {tieneDescuentoPorItem && (
              <div className="flex justify-between items-center text-xs text-amber-800 font-semibold bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                <div className="flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-amber-700" />
                  <span>Descuento por Productos</span>
                </div>
                <span className="font-mono tabular-nums">-{formatCurrency(totalDescuentoItems)}</span>
              </div>
            )}

            {/* Descuento Global */}
            <div className={`border-y border-[#E5E8EE] py-3 space-y-1.5 ${tieneDescuentoPorItem ? 'opacity-60' : ''}`}>
              <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-[#686B76]">
                <div className="flex items-center gap-2">
                  <span className="font-medium">Descuento Global</span>
                  <div className="inline-flex rounded-lg p-0.5 bg-[#E5E8EE] text-[10px]">
                    <button
                      type="button"
                      disabled={!isFormEditable || tieneDescuentoPorItem}
                      onClick={() => handleToggleTipoDescuentoGlobal('MONTO')}
                      className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                        tipoDescuentoGlobal === 'MONTO'
                          ? 'bg-white text-[#1D2B4E] shadow-2xs'
                          : 'text-[#686B76] hover:text-[#1D2B4E]'
                      } ${tieneDescuentoPorItem ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      C$
                    </button>
                    <button
                      type="button"
                      disabled={!isFormEditable || tieneDescuentoPorItem}
                      onClick={() => handleToggleTipoDescuentoGlobal('PORCENTAJE')}
                      className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                        tipoDescuentoGlobal === 'PORCENTAJE'
                          ? 'bg-[#1D2B4E] text-[#FDC62B] shadow-2xs'
                          : 'text-[#686B76] hover:text-[#1D2B4E]'
                      } ${tieneDescuentoPorItem ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      %
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-amber-700 font-mono font-semibold text-xs">
                    {tipoDescuentoGlobal === 'PORCENTAJE' ? '%' : 'C$'}
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    max={tipoDescuentoGlobal === 'PORCENTAJE' ? '100' : undefined}
                    value={descuentoGlobalValor === '0' ? '' : descuentoGlobalValor}
                    onChange={(e) => {
                      if (!tieneDescuentoPorItem) {
                        setDescuentoGlobalValor(e.target.value);
                      }
                    }}
                    disabled={!isFormEditable || tieneDescuentoPorItem}
                    placeholder="0.00"
                    title={tieneDescuentoPorItem ? 'Deshabilitado: ya existen descuentos aplicados por producto' : undefined}
                    className="w-24 px-2.5 py-1.5 bg-white border border-[#DCE2EC] rounded-lg text-right font-mono text-xs font-semibold tabular-nums text-amber-800 outline-none focus:border-[#1D2B4E] disabled:bg-[#EEF1F5] disabled:cursor-not-allowed"
                  />
                </div>
              </div>
              {tieneDescuentoPorItem && (
                <div className="text-[11px] text-amber-700">
                  Bloqueado: ya existen descuentos aplicados a productos individuales.
                </div>
              )}
              {tipoDescuentoGlobal === 'PORCENTAJE' && descuentoGlobalMonto > 0 && !tieneDescuentoPorItem && (
                <div className="flex justify-end text-[11px] text-amber-700 font-mono font-semibold tabular-nums">
                  Equivalente: -{formatCurrency(descuentoGlobalMonto)}
                </div>
              )}
            </div>

            {/* Subtotal Neto (Base Imponible) */}
            <div className="flex justify-between items-center text-xs text-[#1D2B4E] font-semibold bg-white px-3.5 py-2.5 rounded-xl border border-[#DCE2EC]">
              <span className="uppercase text-[11px] tracking-wider text-[#4A5568]">Subtotal Neto</span>
              <span className="font-mono text-sm font-bold tabular-nums">{formatCurrency(subtotalNeto)}</span>
            </div>

            {/* Aplicación de IVA: Con IVA (15%) vs Sin IVA (Exento) */}
            <div className="bg-white border border-[#DCE2EC] rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4A5568]">
                  Aplicación de IVA
                </span>
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                    aplicaIva
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {aplicaIva ? '15%' : 'Exento'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!isFormEditable}
                  aria-pressed={aplicaIva}
                  onClick={() => setAplicaIva(true)}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    aplicaIva
                      ? 'bg-[#1D2B4E] text-white border-[#1D2B4E] shadow-2xs'
                      : 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC] hover:bg-[#EEF2F8] hover:text-[#1D2B4E]'
                  }`}
                >
                  Con IVA (15%)
                </button>
                <button
                  type="button"
                  disabled={!isFormEditable}
                  aria-pressed={!aplicaIva}
                  onClick={() => setAplicaIva(false)}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    !aplicaIva
                      ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                      : 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC] hover:bg-[#EEF2F8] hover:text-[#1D2B4E]'
                  }`}
                >
                  Sin IVA (Exento)
                </button>
              </div>
            </div>

            <div className="flex justify-between items-center text-xs text-[#686B76] px-1">
              <span className="font-medium">{aplicaIva ? 'IVA (15%)' : 'IVA (Sin IVA / 0%)'}</span>
              <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums">{formatCurrency(iva)}</span>
            </div>

            {/* Bloque Destacado: Total General */}
            <div className="bg-[#1D2B4E] text-white rounded-xl px-4 py-3.5 flex items-center justify-between gap-2 shadow-xs">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/80 block">
                  Total General
                </span>
                <span className="text-[10px] text-white/60">
                  {aplicaIva ? 'Incluye IVA 15%' : 'Sin IVA (Exento)'}
                </span>
              </div>
              <span className="text-lg sm:text-xl font-bold text-[#FDC62B] font-mono tabular-nums">
                {formatCurrency(total)}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Barra de Acciones Inferior (Footer Móvil / Desktop para guardar sin hacer scroll arriba) */}
      {showEditableActions && (
        <div className="border-t border-[#E5E8EE] bg-[#F8FAFC] px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center justify-between sm:justify-start gap-4">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                Total Cotizado
              </span>
              <span className="text-base sm:text-lg font-bold text-[#1D2B4E] font-mono tabular-nums">
                {formatCurrency(total)}
              </span>
            </div>
            <div className="text-xs text-[#686B76] border-l border-[#DCE2EC] pl-4 tabular-nums">
              <div>{items.length} {items.length === 1 ? 'ítem' : 'ítems'}</div>
              <div>{diasRenta > 0 ? `${diasRenta} ${diasRenta === 1 ? 'día' : 'días'}` : 'Sin período'}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {isModificationMode && (
              <button
                type="button"
                onClick={handleCancelModification}
                disabled={isLoading}
                className="px-3.5 py-2.5 bg-white hover:bg-[#EEF2F8] text-[#4A5568] font-semibold text-xs rounded-xl border border-[#DCE2EC] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                <span>Cancelar Modificación</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSubmit(EstadoCotizacionValues.BORRADOR)}
              disabled={isLoading || hasAvailabilityErrors || hasPromoMinDaysError}
              className={`btn-precision-outline text-xs py-2.5 px-4 flex-1 sm:flex-none ${hasAvailabilityErrors || hasPromoMinDaysError ? 'opacity-50 cursor-not-allowed' : ''}`}
              title={
                hasPromoMinDaysError
                  ? `Ajusta el período de renta a mínimo ${promoMinDays} días para usar este combo`
                  : hasAvailabilityErrors
                    ? 'Corrige las líneas con exceso de cantidad sobre el disponible antes de guardar'
                    : undefined
              }
            >
              <Save className="w-4 h-4" />
              <span>{isModificationMode ? `Guardar Borrador (v${versionNumber + 1})` : 'Guardar Borrador'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSubmit(EstadoCotizacionValues.EN_REVISION)}
              disabled={isLoading || hasAvailabilityErrors || hasPromoMinDaysError}
              className={`btn-precision-primary text-xs py-2.5 px-4 flex-1 sm:flex-none ${hasAvailabilityErrors || hasPromoMinDaysError ? 'opacity-50 cursor-not-allowed' : ''}`}
              title={
                hasPromoMinDaysError
                  ? `Ajusta el período de renta a mínimo ${promoMinDays} días para usar este combo`
                  : hasAvailabilityErrors
                    ? 'Corrige las líneas con exceso de cantidad sobre el disponible antes de enviar'
                    : undefined
              }
            >
              <Send className="w-4 h-4" />
              <span>
                {isModificationMode
                  ? `Confirmar y Enviar (v${versionNumber + 1})`
                  : isEditMode && (estadoActual === EstadoCotizacionValues.RECHAZADA || notasRevision)
                    ? `Enviar a Autorización (v${versionNumber + 1})`
                    : 'Solicitar Autorización'}
              </span>
            </button>
          </div>
        </div>
      )}

      {!showEditableActions && canEditInReview && (
        <div className="border-t border-[#E5E8EE] bg-[#F8FAFC] px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center justify-between sm:justify-start gap-4">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                Total Cotizado
              </span>
              <span className="text-base sm:text-lg font-bold text-[#1D2B4E] font-mono tabular-nums">
                {formatCurrency(total)}
              </span>
            </div>
            <div className="text-xs text-[#686B76] border-l border-[#DCE2EC] pl-4 tabular-nums">
              <div>{items.length} {items.length === 1 ? 'ítem' : 'ítems'}</div>
              <div>{diasRenta > 0 ? `${diasRenta} ${diasRenta === 1 ? 'día' : 'días'}` : 'Sin período'}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => void saveInReviewChanges(true)}
              disabled={isLoading || hasAvailabilityErrors || hasPromoMinDaysError}
              className="btn-precision-outline text-xs py-2.5 px-4 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>Guardar cambios</span>
            </button>
            <button
              type="button"
              onClick={handleApproveInternal}
              disabled={isLoading || hasAvailabilityErrors || hasPromoMinDaysError}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Autorizar Cotización</span>
            </button>
          </div>
        </div>
      )}

      <ClientSearchModal 
        isOpen={isClientModalOpen}
        onClose={() => setIsClientModalOpen(false)}
        onSelect={(client) => {
          setClienteId(client.id);
          setClienteNombre(client.nombre);

          // Capturar cualquiera de los 3 teléfonos que tenga registrados el cliente
          const { telefono: telefonoCliente, omitidos } = composeClientPhone(client);
          setTelefono(telefonoCliente);
          setAvisoTelefono(
            omitidos.length > 0
              ? `No cupieron en ${QL.telefono} caracteres y se omitieron: ${omitidos.join(', ')}. Puedes editar el teléfono.`
              : null
          );
          setEmail(client.emailFacturacion || '');
          if (client.contactos && (client.contactos as any).length > 0 && !atencion) {
            setAtencion((client.contactos as any)[0].nombre);
          }
          if (client.condicionPago) {
            const raw = client.condicionPago.toUpperCase();
            if (raw.includes('CREDITO') || raw.includes('CRÉDITO') || raw.includes('DIAS') || raw.includes('DÍAS')) {
              setTipoCondicionPago('CREDITO');
              const match = client.condicionPago.match(/(\d+)\s*(?:días|dias)/i);
              if (match) setPlazoCreditoDias(Number(match[1]));
            } else if (raw.includes('CONTADO')) {
              setTipoCondicionPago('CONTADO');
            }
          }
        }}
      />

      <EquipmentSearchModal
        isOpen={isEquipmentModalOpen}
        fechaInicioRenta={fechaInicioRenta || undefined}
        fechaFinRenta={fechaFinRenta || undefined}
        excludeCotizacionId={activeQuoteId || undefined}
        currentItems={items}
        onClose={() => setIsEquipmentModalOpen(false)}
        onSelect={(equipment, cantidadAAgregar = 1, selectOptions) => {
          const isExternalReq = Boolean(selectOptions?.requiereRentaExterna);
          const existingIndex = items.findIndex(
            (it) => it.equipoId === equipment.id || (equipment.productoId && (it.equipo as any)?.productoId === equipment.productoId)
          );

          if (existingIndex >= 0) {
            // El producto ya está en la cotización: no crear otra línea duplicada, sumar a la existente
            const updated = [...items];
            const existing = updated[existingIndex];
            const currentQty = Number(existing.cantidad) || 0;
            const newQty = currentQty + (cantidadAAgregar || 1);
            const { descuento, subtotal: sub } = calcularImporteLinea({
              ...existing,
              cantidad: newQty,
            });

            updated[existingIndex] = {
              ...existing,
              cantidad: newQty,
              descuento,
              subtotal: sub,
              ...(isExternalReq ? { requiereRentaExterna: true, disponibilidadExternaConfirmada: false } : {}),
            };
            setItems(updated);
            return;
          }

          const precioDia = Number(equipment.precioRentaDia) || 0;
          const precioHora = Number(equipment.precioRentaHora) || (precioDia > 0 ? Math.round((precioDia / 8) * 100) / 100 : 0);

          const isYellow = isYellowLineEquipment(equipment);
          const explicitHourly = equipment.modelo?.toUpperCase().includes('[POR HORA]') || equipment.descripcion?.toUpperCase().includes('[POR HORA]');
          const explicitDaily = equipment.modelo?.toUpperCase().includes('[POR DIA]') || equipment.descripcion?.toUpperCase().includes('[POR DIA]');

          // Prioridad estricta de modalidad: SOLO_DIA tiene preferencia sobre cualquier detección de Línea Amarilla
          let isHourly = false;
          if (explicitDaily || equipment.modalidadRenta === 'SOLO_DIA') {
            isHourly = false;
          } else if (explicitHourly || equipment.modalidadRenta === 'SOLO_HORA') {
            isHourly = true;
          } else if (isYellow) {
            isHourly = true;
          } else {
            isHourly = precioHora > 0 && precioDia <= 0;
          }

          const duracion = isHourly ? 8 : (diasRenta || 1);
          const diasEquiv = isHourly ? duracion / 8 : duracion;
          const initialTier: NivelPrecio = resolveAutoTier(diasEquiv);

          const defaultPrice = resolveTierPrice({
            precioDia,
            precioDiaB: equipment.precioDiaB,
            precioDiaC: equipment.precioDiaC,
            precioHora,
            precioHoraB: equipment.precioHoraB,
            precioHoraC: equipment.precioHoraC,
            tipoTarifa: isHourly ? 'HORA' : 'DIA',
            nivelPrecio: initialTier,
          });

          const { descripcion: descFinal, largoOriginal } = buildCatalogDescription(equipment);

          const initialQty = cantidadAAgregar || 1;
          const initialLine = {
            cantidad: initialQty,
            dias: duracion,
            precioUnitario: defaultPrice,
            tipoDescuento: 'MONTO' as const,
            descuentoInput: '',
            descuento: 0,
          };
          const { descuento: initialDesc, subtotal: initialSub } = calcularImporteLinea(initialLine);

          setItems([
            ...items,
            {
              equipoId: equipment.id,
              equipo: {
                ...equipment,
                precioRentaDia: precioDia,
                precioRentaHora: precioHora,
              },
              descripcion: descFinal,
              descripcionRecortada: largoOriginal ?? undefined,
              cantidad: initialQty,
              dias: duracion,
              horas: isHourly ? duracion : undefined,
              horasEditadas: isHourly ? true : undefined,
              nivelPrecio: initialTier,
              precioUnitario: defaultPrice,
              tipoDescuento: 'MONTO',
              descuentoInput: '',
              descuento: initialDesc,
              subtotal: initialSub,
              tipoCobro: isHourly ? 'POR_HORA' : 'POR_DIA',
              tipoTarifa: isHourly ? 'HORA' : 'DIA',
              ...(isExternalReq
                ? {
                    requiereRentaExterna: true,
                    disponibilidadExternaConfirmada: false,
                  }
                : {}),
            }
          ]);
        }}
      />

      <RevisionNoteModal
        isOpen={isRevisionModalOpen}
        onClose={() => setIsRevisionModalOpen(false)}
        onSubmit={handleRejectWithNotes}
        isLoading={isLoading}
      />

      <AcceptOnBehalfModal
        isOpen={isAcceptModalOpen}
        onClose={() => setIsAcceptModalOpen(false)}
        quotation={initialData || null}
        onConfirm={handleAcceptOnBehalf}
        isLoading={isLoading}
      />

      <CancelQuotationModal
        isOpen={isCancelModalOpen}
        onClose={() => setIsCancelModalOpen(false)}
        quotation={
          activeQuoteId
            ? ({
                ...(initialData || {}),
                id: activeQuoteId,
                numeroCotizacion,
                version: versionNumber,
                estado: estadoActual,
                cliente: initialData?.cliente || ({ nombre: clienteNombre } as any),
                total: initialData?.total ?? 0,
              } as Cotizacion)
            : null
        }
        onConfirm={handleCancelQuotation}
        isLoading={isLoading}
      />

      <ApplyPromotionModal
        isOpen={isPromoModalOpen}
        onClose={() => setIsPromoModalOpen(false)}
        onSelectPromotion={handleSelectPromotion}
        onRemovePromotion={() => handleRemovePromotion(false)}
        selectedPromotionId={promocionId}
        diasRenta={diasRenta > 0 ? diasRenta : 1}
        periodAvailability={periodAvailability}
      />

      <SendQuotationModal
        isOpen={isSendModalOpen}
        quotation={
          activeQuoteId
            ? ({
                ...(initialData || {}),
                id: activeQuoteId,
                numeroCotizacion,
                version: versionNumber,
                estado: estadoActual,
                email,
                tokenPublico: tokenPublico || '',
                cliente: initialData?.cliente || ({ nombre: clienteNombre, emailFacturacion: email } as any),
              } as Cotizacion)
            : null
        }
        onClose={() => setIsSendModalOpen(false)}
        onConfirm={handleSendEmailToClient}
        isLoading={isLoading}
      />

      <ConfirmExternalAvailabilityModal
        isOpen={isConfirmExternalModalOpen}
        quotation={
          activeQuoteId
            ? ({
                ...(initialData || {}),
                id: activeQuoteId,
                numeroCotizacion,
                version: versionNumber,
                estado: estadoActual,
                cliente: initialData?.cliente || ({ nombre: clienteNombre } as any),
                items,
              } as Cotizacion)
            : null
        }
        onClose={() => setIsConfirmExternalModalOpen(false)}
        onConfirm={handleConfirmExternal}
        isLoading={isLoading}
      />
    </div>
  );
};
