import React, { useState, useEffect, useRef } from 'react';
import type { Cotizacion, DetalleCotizacion } from '../types/quotation.types';
import type { EstadoCotizacion } from '../types/quotation.types';
import { EstadoCotizacionValues } from '../types/quotation.types';
import { createQuotation, updateQuotation, createNewVersion, getQuotationVersions, acceptQuotationOnBehalf, approveInternalQuotation, cancelQuotation, sendQuotationEmail, confirmExternalAvailability, type ConfirmExternalItemPayload } from '../services/quotations.api';
import { formatCurrency } from '../../../shared/utils/formatters';
import { getStoredUser } from '../../../shared/utils/auth-storage';
import { ArrowLeft, Save, Send, Plus, Trash2, Search, User, Briefcase, History, Check, AlertTriangle, XCircle, Lock, Tag, DollarSign, CreditCard, CheckCircle2, Layers, Sparkles, Link as LinkIcon, Copy, Truck, Mail } from 'lucide-react';
import { ClientSearchModal } from './ClientSearchModal';
import { EquipmentSearchModal } from './EquipmentSearchModal';
import { RevisionNoteModal } from './RevisionNoteModal';
import { AcceptOnBehalfModal } from './AcceptOnBehalfModal';
import { CancelQuotationModal } from './CancelQuotationModal';
import { ConfirmExternalAvailabilityModal } from './ConfirmExternalAvailabilityModal';
import { SendQuotationModal } from './SendQuotationModal';
import { ApplyPromotionModal } from './ApplyPromotionModal';
import type { Promocion } from '../../promotions/types/promotion.types';
import { LIMITS } from '../../../shared/validation/limits';
import type { StockDisponibilidadReferencia } from '../validators/quotation.validator';
import { getEquipmentPeriodAvailability } from '../../availability/services/availability.api';
import {
  buildCatalogDescription,
  composeClientPhone,
  prepareQuotationSubmit,
  reescalarDuracion,
  calcularImporteLinea,
  isYellowLineEquipment,
  resolveTierPrice,
  resolveAutoTier,
  rentalDaysBetween,
  addDaysToDateStr,
  formatDateDisplay,
  formatDateLong,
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
  const isFormEditable =
    canMutateCurrent &&
    (isModificationMode ||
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
  const [isPromoModalOpen, setIsPromoModalOpen] = useState(false);

  const normalizeItem = (it: DetalleCotizacion): DetalleCotizacion => {
    const isHourly = it.tipoCobro === 'POR_HORA' || it.tipoTarifa === 'HORA' || it.descripcion?.toUpperCase().includes('[POR HORA]') || isYellowLineEquipment(it);
    const desc = it.descuento ? Number(it.descuento) : 0;
    return {
      ...it,
      nivelPrecio: it.nivelPrecio || 'PRECIO_A',
      tipoCobro: isHourly ? 'POR_HORA' : 'POR_DIA',
      tipoTarifa: isHourly ? 'HORA' : 'DIA',
      tipoDescuento: it.tipoDescuento || 'MONTO',
      descuentoInput: it.descuentoInput !== undefined ? it.descuentoInput : (desc > 0 ? desc : ''),
      descuento: desc,
    };
  };

  const [items, setItems] = useState<DetalleCotizacion[]>((initialData?.items || []).map(normalizeItem));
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

  const iva = Math.round(subtotalNeto * 0.15 * 100) / 100;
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

    if (promo.items && promo.items.length > 0) {
      const duracion = diasRenta > 0 ? diasRenta : (promo.diasMinimos || 1);
      const isHourly = promo.tipoCobro === 'POR_HORA';

      const newItems: DetalleCotizacion[] = promo.items.map((it) => {
        const eq = it.equipo;
        const prod = it.producto;
        const nombre = eq ? (eq.descripcion || eq.modelo) : (prod?.nombre || 'Equipo en Combo');
        const codigo = eq?.codigo || prod?.codigo;
        const precioUnitario =
          Number(it.precioUnitarioSugerido) ||
          Number(eq?.precioRentaDia) ||
          Number(prod?.precioRentaDia) ||
          0;
        const cant = it.cantidad || 1;
        const sub = cant * duracion * precioUnitario;

        return {
          equipoId: it.equipoId || eq?.id || undefined,
          productoId: it.productoId || prod?.id || undefined,
          descripcion: `[COMBO] ${codigo ? `[${codigo}] ` : ''}${nombre}`,
          cantidad: cant,
          dias: duracion,
          horas: isHourly ? duracion : undefined,
          precioUnitario,
          tipoCobro: isHourly ? 'POR_HORA' : 'POR_DIA',
          tipoTarifa: isHourly ? 'HORA' : 'DIA',
          nivelPrecio: 'PRECIO_A',
          descuento: 0,
          subtotal: sub,
        };
      });

      const subtotalEstandar = newItems.reduce((acc, i) => acc + (Number(i.subtotal) || 0), 0);
      const precioComboTotal = (Number(promo.precioCombo) || 0) * (duracion / (promo.diasMinimos || 1));
      const ahorro = Math.max(0, subtotalEstandar - precioComboTotal);

      setDescuentoPromocional(ahorro);
      if (ahorro > 0) {
        setTipoDescuentoGlobal('MONTO');
        setDescuentoGlobalValor(ahorro.toFixed(2));
      }

      setItems(newItems);
    }
  };

  const handleRemovePromotion = (clearItems = false) => {
    setPromocionId(undefined);
    setPromocionNombre(undefined);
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
      const esHoraria = item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA';
      const unidades = reescalarDuracion(item.dias, esHoraria, nextDays, previousDays);
      // Duracion vacia o invalida: se deja tal cual la escribio el usuario (no se cambia por un 1) y zod la rechaza al guardar.
      if (!Number.isFinite(unidades)) return item;

      const diasEquiv = esHoraria ? unidades / 8 : unidades;
      let nuevoTier: NivelPrecio = item.nivelPrecio || 'PRECIO_A';
      if (item.equipoId && item.nivelPrecio !== 'PRECIO_C') {
        nuevoTier = resolveAutoTier(diasEquiv, item.nivelPrecio);
      }

      let newPrecio = item.precioUnitario;
      if (item.equipo) {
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
    const newDias = newTarifa === 'HORA' ? (diasRenta || 1) * 8 : (diasRenta || 1);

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
      tipoCobro: newTipoCobro,
      tipoTarifa: newTarifa,
      precioUnitario: newPrecio,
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

    // Si cambió la duración (días/horas) y el ítem proviene de un equipo del inventario
    if (field === 'dias' && item.equipo) {
      const valNum = parseFloat(value) || 0;
      const esHoraria = item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA';
      const diasEquiv = esHoraria ? valNum / 8 : valNum;

      if (item.nivelPrecio !== 'PRECIO_C') {
        const nuevoTier = resolveAutoTier(diasEquiv, item.nivelPrecio);
        if (nuevoTier !== item.nivelPrecio) {
          item.nivelPrecio = nuevoTier;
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
    if (fechaInicioRenta && fechaInicioRenta < todayStr) {
      setError('La fecha de inicio de la renta no puede ser anterior a la fecha actual.');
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
      iva,
      total,
      promocionId: promocionId || undefined,
      promocionNombre: promocionNombre || undefined,
      descuentoPromocional: descuentoPromocional || undefined,
      estado: estadoFinal,
      asesorId: currentUser?.id || undefined,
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

  // Aprobación Interna (Supervisión / Gerencia): marca automáticamente como enviada al cliente
  const handleApproveInternal = async () => {
    if (!activeQuoteId) return;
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

  return (
    <div className="bg-white border border-[#E5E8EE] rounded-3xl shadow-xs overflow-hidden animate-fadeIn pb-24 font-sans">
      {/* Header Fijo */}
      <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-md border-b border-[#E5E8EE] p-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button onClick={onCancel} className="p-2 rounded-xl hover:bg-[#F4F6F9] text-[#747780] hover:text-[#1B1D22] transition-colors border border-[#E5E8EE]">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="font-black text-[#1B1D22] text-lg flex items-center gap-2">
              {isEditMode ? `Cotización ${numeroCotizacion}` : 'Nueva Cotización'}
              {isEditMode && (
                <span className="px-2 py-0.5 rounded-full bg-[#E8F0FE] text-[#1A73E8] text-xs font-black border border-[#1A73E8]/20">
                  v{versionNumber}
                </span>
              )}
            </h2>
            <p className="text-xs text-[#747780] font-medium mt-0.5">
              {isEditMode ? (
                estadoActual === EstadoCotizacionValues.PENDIENTE
                  ? 'Estado: Autorizada por Gerencia · Lista para Envío al Cliente'
                  : estadoActual === EstadoCotizacionValues.EN_REVISION
                    ? 'Estado: En Revisión de Gerencia · Pendiente de Autorización'
                    : estadoActual === EstadoCotizacionValues.BORRADOR
                      ? 'Estado: Borrador en Preparación'
                      : estadoActual === EstadoCotizacionValues.ACEPTADA
                        ? 'Estado: Aceptada por el Cliente · Lista para Contrato'
                        : estadoActual === EstadoCotizacionValues.CONVERTIDA_A_CONTRATO
                          ? 'Estado: Formalizada en Contrato Activo'
                          : estadoActual === EstadoCotizacionValues.ENVIADA
                            ? 'Estado: Aprobada Internamente · Enviada / Disponible para Visualización'
                            : estadoActual === EstadoCotizacionValues.VISTA
                              ? 'Estado: Vista por el Cliente'
                              : estadoActual === EstadoCotizacionValues.RECHAZADA
                                ? 'Estado: Devuelta con Observaciones'
                                : estadoActual === EstadoCotizacionValues.CANCELADA
                                  ? 'Estado: Cancelada · Propuesta dada de baja'
                                  : `Estado actual: ${estadoActual}`
              ) : 'Completa los datos para generar la propuesta comercial'}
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
                className="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                title="Enviar cotización aprobada al cliente por correo o enlace"
              >
                <Mail className="w-4 h-4" />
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
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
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
                className={`px-3.5 py-2 font-extrabold text-xs rounded-xl transition-all flex items-center gap-1.5 ${
                  hasPendingExternalRental
                    ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    : 'bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-600/20 cursor-pointer'
                }`}
                title={
                  hasPendingExternalRental
                    ? 'Bloqueado: primero confirma que ya hay existencia o renta externa del proveedor para todos los equipos pendientes'
                    : 'Aceptar cotización y formalizar contrato de renta'
                }
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Aceptar y Generar Contrato</span>
              </button>
            )}

          {/* Aprobación por Gerencia: BORRADOR, PENDIENTE o EN_REVISION para ADMIN / GERENTE */}
          {!isModificationMode && isEditMode && isLatestVersion && (estadoActual === EstadoCotizacionValues.EN_REVISION || estadoActual === EstadoCotizacionValues.BORRADOR || estadoActual === EstadoCotizacionValues.PENDIENTE) && canApproveInternal && (
            <>
              <button
                type="button"
                onClick={handleApproveInternal}
                disabled={isLoading}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl shadow-md shadow-emerald-600/20 transition-all flex items-center gap-1.5 cursor-pointer"
                title="Aprobar internamente y marcar como enviada al cliente sin exigir correo"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Autorizar Cotización</span>
              </button>

              {estadoActual === EstadoCotizacionValues.EN_REVISION && (
                <button
                  type="button"
                  onClick={() => setIsRevisionModalOpen(true)}
                  disabled={isLoading}
                  className="px-3.5 py-2 bg-[#C55500]/10 text-[#C55500] hover:bg-[#C55500]/20 font-extrabold text-xs rounded-xl border border-[#C55500]/20 transition-all flex items-center gap-1.5 cursor-pointer"
                  title="Devolver al asesor con observaciones de corrección"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Devolver para Corrección</span>
                </button>
              )}
            </>
          )}

          {/* Sugerir Modificación (Nueva Versión) si ya fue aprobada/enviada pero el cliente solicitó cambios */}
          {!isModificationMode && isEditMode && isLatestVersion && canMutateCurrent && (estadoActual === EstadoCotizacionValues.PENDIENTE || estadoActual === EstadoCotizacionValues.ENVIADA || estadoActual === EstadoCotizacionValues.VISTA) && (
            <button
              type="button"
              onClick={handleSuggestModification}
              disabled={isLoading}
              className="btn-precision-outline text-xs py-2 px-3.5 cursor-pointer flex items-center gap-1.5"
              title="Entrar en modo modificación; la nueva versión se creará solo al confirmar y guardar"
            >
              <History className="w-4 h-4" />
              <span>Sugerir Modificación (v{versionNumber + 1})</span>
            </button>
          )}

          {/* Cancelar Cotización después de aprobada/aceptada si el cliente desistió */}
          {canCancelCurrentQuotation && (
            <button
              type="button"
              onClick={() => setIsCancelModalOpen(true)}
              disabled={isLoading}
              className="px-3.5 py-2 bg-white hover:bg-red-50 text-red-700 font-bold text-xs rounded-xl border border-red-200 transition-all flex items-center gap-1.5 cursor-pointer"
              title="Cancelar cotización porque el cliente ya no desea continuar"
            >
              <XCircle className="w-4 h-4" />
              <span>Cancelar Cotización</span>
            </button>
          )}

          {isModificationMode && (
            <button
              type="button"
              onClick={handleCancelModification}
              disabled={isLoading}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs rounded-xl border border-slate-300 transition-all flex items-center gap-1.5 cursor-pointer"
              title="Salir del modo modificación sin crear una nueva versión"
            >
              <XCircle className="w-4 h-4" />
              <span>Cancelar Modificación</span>
            </button>
          )}

          {/* Guardar Borrador y Solicitar Autorización (para asesor o en modo modificación) */}
          {isFormEditable && (isModificationMode || estadoActual !== EstadoCotizacionValues.EN_REVISION) && (
            <>
              <button
                onClick={() => handleSubmit(EstadoCotizacionValues.BORRADOR)}
                disabled={isLoading || hasAvailabilityErrors}
                className={`btn-precision-outline text-xs py-2 px-3.5 ${hasAvailabilityErrors ? 'opacity-50 cursor-not-allowed' : ''}`}
                title={hasAvailabilityErrors ? 'Corrige las líneas con exceso de cantidad sobre el disponible antes de guardar' : undefined}
              >
                <Save className="w-4 h-4" />
                <span>{isModificationMode ? `Guardar Borrador (v${versionNumber + 1})` : 'Guardar Borrador'}</span>
              </button>

              <button
                onClick={() => handleSubmit(EstadoCotizacionValues.EN_REVISION)}
                disabled={isLoading || hasAvailabilityErrors}
                className={`btn-precision-primary text-xs py-2 px-3.5 ${hasAvailabilityErrors ? 'opacity-50 cursor-not-allowed' : ''}`}
                title={hasAvailabilityErrors ? 'Corrige las líneas con exceso de cantidad sobre el disponible antes de enviar' : undefined}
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
            </>
          )}
        </div>
      </div>

      {/* Selector de Historial de Versiones (v1, v2, v3...) */}
      {versionHistory.length > 1 && (
        <div className="bg-[#F4F6F9] px-6 py-3 border-b border-[#E5E8EE] flex items-center gap-3 overflow-x-auto">
          <span className="text-xs font-extrabold text-[#747780] uppercase tracking-wider flex items-center gap-1 shrink-0">
            <History className="w-4 h-4 text-[#1A73E8]" /> Historial de Versiones:
          </span>
          <div className="flex items-center gap-2">
            {versionHistory.map((v) => {
              const isSelected = v.id === activeQuoteId;
              return (
                <button
                  key={v.id}
                  onClick={() => handleSelectVersion(v)}
                  className={`px-3 py-1 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 border ${
                    isSelected
                      ? 'bg-[#1A73E8] text-white border-[#1A73E8] shadow-xs'
                      : 'bg-white text-[#37474F] border-[#E5E8EE] hover:bg-[#E8F0FE] hover:text-[#1A73E8]'
                  }`}
                >
                  <span>v{v.version}</span>
                  <span className={`text-[9px] px-1.5 py-0.2 rounded-md ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-[#F4F6F9] text-[#747780]'
                  }`}>
                    {v.estado}
                  </span>
                  {isSelected && <Check className="w-3 h-3" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Aviso de cancelación con motivo registrado */}
      {estadoActual === EstadoCotizacionValues.CANCELADA && (
        <div className="mx-6 mt-4 p-4 rounded-xl bg-red-50/70 border border-red-200 text-red-900 space-y-1">
          <div className="flex items-center gap-2 font-bold text-xs text-red-800">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>Cotización Cancelada</span>
          </div>
          {motivoCancelacion && (
            <p className="text-xs text-red-800/90 leading-relaxed">
              <strong>Motivo:</strong> {motivoCancelacion}
            </p>
          )}
        </div>
      )}

      {/* Alerta de devolución con notas de supervisión */}
      {notasRevision && isLatestVersion && (
        <div className="mx-6 mt-4 p-4 rounded-2xl bg-[#FDF2E9] border border-[#C55500]/30 text-[#C55500] space-y-1 animate-fadeIn">
          <div className="flex items-center gap-2 font-black text-xs">
            <AlertTriangle className="w-4 h-4 text-[#C55500]" />
            <span>COTIZACIÓN DEVUELTA POR SUPERVISIÓN (Versión v{versionNumber})</span>
          </div>
          <p className="text-xs font-bold pl-6 text-[#1B1D22]">
            Motivo / Observación: "{notasRevision}"
          </p>
          <p className="text-[11px] font-medium pl-6 text-[#747780]">
            Realiza los cambios solicitados. Al hacer clic en <strong>"Enviar a Revisión"</strong>, se creará automáticamente la <strong>Versión v{versionNumber + 1}</strong> para autorización.
          </p>
        </div>
      )}

      {/* Barra de Enlace de Visualización para el Cliente */}
      {isEditMode && isLatestVersion && tokenPublico && (estadoActual === EstadoCotizacionValues.ENVIADA || estadoActual === EstadoCotizacionValues.VISTA) && (
        <div className="mx-6 mt-4 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-700 font-bold min-w-0">
            <LinkIcon className="w-4 h-4 text-[#1A73E8] shrink-0" />
            <span className="shrink-0">Enlace de Visualización:</span>
            <span className="font-mono text-[11px] text-slate-600 truncate">
              {`${typeof window !== 'undefined' ? window.location.origin : ''}/cotizacion/${tokenPublico}`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.open(`/cotizacion/${tokenPublico}`, '_blank', 'noopener,noreferrer')}
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-[#1A73E8] hover:bg-[#E8F0FE] cursor-pointer"
            >
              Ver Cotización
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
                  window.prompt('Copia el enlace de visualización:', url);
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-[#1A73E8] text-white text-xs font-bold hover:bg-blue-700 flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {linkCopied ? '¡Copiado!' : 'Copiar Enlace'}
            </button>
          </div>
        </div>
      )}

      {/* Banner informativo de Modo Modificación diferida */}
      {isModificationMode && (
        <div className="mx-6 mt-4 p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold flex items-center justify-between gap-3 animate-fadeIn">
          <span>
            Modo modificación activo (próxima versión <strong>v{versionNumber + 1}</strong>). La versión v{versionNumber} no se modificará ni se creará v{versionNumber + 1} hasta que confirmes con <strong>"Guardar Borrador"</strong> o <strong>"Confirmar y Enviar"</strong>.
          </span>
        </div>
      )}

      {/* Alerta de notificación al crear nueva versión */}
      {!isModificationMode && versionSuccessMsg && (
        <div className="mx-6 mt-4 p-4 rounded-2xl bg-[#E8F0FE] border border-[#1A73E8]/30 text-[#1A73E8] text-xs font-bold flex items-center justify-between animate-fadeIn">
          <span>{versionSuccessMsg}</span>
          <button onClick={() => setVersionSuccessMsg(null)} className="text-[10px] underline">Entendido</button>
        </div>
      )}

      {isReadOnlyOtherAdvisor && (
        <div className="mx-6 mt-4 p-4 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-bold flex items-center gap-2 animate-fadeIn">
          <Lock className="w-4 h-4 text-blue-600 shrink-0" />
          <span>
            Cotización creada por{' '}
            <strong>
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
          className={`mx-6 mt-4 p-4 rounded-2xl border text-xs font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fadeIn ${
            hasPendingExternalRental
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-emerald-50 border-emerald-300 text-emerald-950'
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
                  <div className="font-black">
                    PENDIENTE DE RENTA EXTERNA A PROVEEDOR ({pendingExternalItems.length} equipo(s)) — NO DISPONIBLE PARA CONTRATO
                  </div>
                  <p className="text-[11px] font-medium mt-0.5 text-amber-900">
                    Puedes guardar, aprobar y enviar esta cotización al cliente, pero la generación de contrato permanecerá bloqueada hasta confirmar existencia o subarriendo con proveedor.
                  </p>
                </>
              ) : (
                <>
                  <div className="font-black">
                    RENTA EXTERNA / DISPONIBILIDAD CONFIRMADA — LISTA PARA REALIZAR CONTRATO
                  </div>
                  <p className="text-[11px] font-medium mt-0.5 text-emerald-800">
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
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold shrink-0 cursor-pointer shadow-xs"
              >
                Confirmar Disponibilidad
              </button>
            )}
        </div>
      )}

      {!isLatestVersion && (
        <div className="mx-6 mt-4 p-4 rounded-2xl bg-[#F4F6F9] border border-[#E5E8EE] text-[#37474F] text-xs font-bold flex items-center gap-2 animate-fadeIn">
          <Lock className="w-4 h-4 text-[#747780] shrink-0" />
          <span>
             Estás consultando la <strong>Versión Archivada (v{versionNumber})</strong>. Esta versión es de solo lectura. Para realizar cambios o agregar productos, selecciona la versión vigente (<strong>v{maxVersionInHistory}</strong>) en la barra superior.
          </span>
        </div>
      )}

      <div className="p-6 space-y-8 w-full mt-2">
        {error && (
          <div className="p-4 bg-[#FDF2E9] text-[#C55500] text-xs font-bold rounded-2xl border border-[#C55500]/20">
            {error}
          </div>
        )}

        {tierWarning && (
          <div className="p-4 bg-amber-50 text-amber-850 text-xs font-bold rounded-2xl border border-amber-300 flex items-center justify-between animate-fadeIn">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{tierWarning}</span>
            </div>
            <button
              type="button"
              onClick={() => setTierWarning(null)}
              className="text-[10px] text-amber-700 underline font-black ml-2 cursor-pointer"
            >
              Entendido
            </button>
          </div>
        )}

        {/* Sección: Datos Generales */}
        <div className="space-y-4">
          <h3 className="text-sm font-black text-[#1B1D22] flex items-center gap-2 border-b border-[#E5E8EE] pb-2">
            <User className="w-4 h-4 text-[#1A73E8]" /> Datos del Cliente y Proyecto
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            
            <div className="col-span-1 lg:col-span-2">
              <label className="block text-[10px] font-extrabold text-[#747780] uppercase mb-1">Cliente *</label>
              <div className="flex gap-2">
                <input 
                  readOnly 
                  value={clienteNombre || 'Selecciona un cliente...'}
                  className="precision-input bg-[#F4F6F9] font-bold text-xs cursor-not-allowed"
                />
                <button 
                  type="button"
                  onClick={() => setIsClientModalOpen(true)}
                  disabled={!isFormEditable}
                  className="btn-precision-secondary text-xs py-2 px-4"
                >
                  <Search className="w-4 h-4" /> Buscar
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-extrabold text-[#747780] uppercase mb-1">Atención (Contacto)</label>
              <input 
                type="text" 
                value={atencion} 
                maxLength={QL.atencion}
                onChange={(e) => setAtencion(e.target.value)}
                readOnly={!isFormEditable}
                placeholder="Nombre del contacto en obra"
                className="precision-input text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-[10px] font-extrabold text-[#747780] uppercase mb-1">Teléfono</label>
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
                className="precision-input text-xs font-bold"
              />
              {avisoTelefono && <p className="text-[10px] text-amber-700 font-bold mt-1">{avisoTelefono}</p>}
            </div>

            <div>
              <label className="block text-[10px] font-extrabold text-[#747780] uppercase mb-1">Correo de Facturación</label>
              <input 
                type="email" 
                readOnly={!!clienteId}
                value={email} 
                maxLength={QL.email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={clienteId ? "Sin correo registrado" : "Selecciona un cliente..."}
                className={`precision-input text-xs font-bold ${
                  clienteId ? 'bg-[#F4F6F9] text-[#37474F] cursor-not-allowed' : ''
                }`}
              />
            </div>
            
            <div>
              <label className="block text-[10px] font-extrabold text-[#747780] uppercase mb-1">Proyecto / Obra</label>
              <input 
                type="text" 
                value={proyecto} 
                maxLength={QL.proyecto}
                onChange={(e) => setProyecto(e.target.value)}
                readOnly={!isFormEditable}
                placeholder="Nombre del proyecto o sitio de trabajo"
                className="precision-input text-xs font-bold"
              />
            </div>
          </div>
        </div>



        <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200/60 pb-3">
            <div>
              <label className="text-xs font-black text-[#1B1D22] uppercase tracking-wider block">
                Período de Renta y Duración del Contrato
              </label>
              <p className="text-xs text-[#37474F] mt-0.5">
                Define la fecha de inicio y la cantidad de días de renta. La fecha de fin se calcula automáticamente.
              </p>
            </div>
            {diasRenta > 0 && (
              <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-black bg-[#1A73E8] text-white shadow-xs font-mono">
                {diasRenta} {diasRenta === 1 ? 'DÍA' : 'DÍAS'} DE RENTA
              </span>
            )}
          </div>

          {/* Entradas principales alineadas: Fecha de inicio | Cantidad de días | Fecha de fin (Bloqueada) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            {/* 1. Fecha de inicio */}
            <div>
              <label className="text-xs font-bold text-[#37474F] block mb-1.5">
                Fecha de inicio *
              </label>
              <input
                type="date"
                value={fechaInicioRenta}
                min={todayStr}
                onChange={(e) => handleStartDateChange(e.target.value)}
                disabled={!isFormEditable}
                className="precision-input w-full text-xs font-bold bg-white h-10"
                required
              />
              <span className="text-[10px] text-slate-500 block mt-1">
                Día en que inicia el alquiler
              </span>
            </div>

            {/* 2. Cantidad de días */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-[#37474F]">
                  Cantidad de días *
                </label>
                {isFormEditable && (
                  <div className="flex items-center gap-1">
                    {[7, 15, 30, 60].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => handleDaysChange(d)}
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded border transition-all cursor-pointer ${
                          Number(cantidadDiasInput) === d
                            ? 'bg-[#1A73E8] text-white border-[#1A73E8]'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400'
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
                  disabled={!isFormEditable}
                  placeholder="30"
                  className="precision-input w-full text-xs font-bold bg-white pr-14 h-10"
                  required
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 pointer-events-none">
                  días
                </span>
              </div>
              <span className="text-[10px] text-slate-500 block mt-1">
                Duración del contrato
              </span>
            </div>

            {/* 3. Fecha fin (Bloqueada / Solo Lectura) */}
            <div>
              <label className="text-xs font-bold text-[#37474F] block mb-1.5">
                Fecha de fin (Calculada)
              </label>
              <input
                type="date"
                value={fechaFinRenta}
                disabled
                readOnly
                className="precision-input w-full text-xs font-bold bg-slate-100 text-slate-600 border-slate-300 cursor-not-allowed h-10"
                title="Calculada automáticamente a partir del día de inicio y los días de renta"
              />
              <span className="text-[10px] text-slate-400 block mt-1">
                Calculada automáticamente por días
              </span>
            </div>
          </div>

          {/* Tarjeta de Resumen y Vigencia Oficial del Contrato */}
          {fechaInicioRenta && fechaFinRenta && diasRenta > 0 && (
            <div className="p-3.5 bg-white rounded-xl border border-blue-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                    Vigencia del Contrato:
                  </span>
                  <span className="text-xs font-black text-[#1A73E8] bg-blue-50 px-2.5 py-0.5 rounded-md border border-blue-200 font-mono">
                    Activo del {formatDateDisplay(fechaInicioRenta)} al {formatDateDisplay(fechaFinRenta)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 font-medium">
                  Inicia el <span className="font-bold text-slate-900">{formatDateLong(fechaInicioRenta)}</span> y finaliza el <span className="font-bold text-slate-900">{formatDateLong(fechaFinRenta)}</span> ({diasRenta} {diasRenta === 1 ? 'día' : 'días'} continuos).
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                  Período verificado
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Sección: Ítems y Equipos Cotizados */}
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E8EE] pb-2">
            <h3 className="text-sm font-black text-[#1B1D22] flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#1A73E8]" /> Equipos y Servicios Cotizados
            </h3>
            {isFormEditable && (
              <div className="flex items-center gap-2">
                <button 
                  type="button"
                  onClick={handleManualAddItem}
                  className="btn-precision-outline text-xs py-1.5 px-3"
                >
                  <Plus className="w-3.5 h-3.5" /> Ítem Manual
                </button>
                <button 
                  type="button"
                  onClick={handleAddItem}
                  className="btn-precision-primary text-xs py-1.5 px-3"
                >
                  <Search className="w-3.5 h-3.5" /> Buscar en Inventario
                </button>
                <button
                  type="button"
                  onClick={() => setIsPromoModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-all"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {promocionNombre ? 'Cambiar Combo' : '🏷️ Promoción / Combo'}
                </button>
              </div>
            )}
          </div>

          {promocionNombre && (
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs animate-fadeIn shadow-xs">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700">
                  <Sparkles className="w-4 h-4 shrink-0" />
                </div>
                <div>
                  <span className="font-bold text-emerald-950">🌟 Promoción / Combo Aplicado: </span>
                  <span className="text-slate-900 font-black">{promocionNombre}</span>
                  {descuentoPromocional > 0 && (
                    <span className="ml-2 font-mono text-emerald-700 font-black">
                      (Ahorro combo: ${descuentoPromocional.toFixed(2)})
                    </span>
                  )}
                </div>
              </div>
              {isFormEditable && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPromoModalOpen(true)}
                    className="px-2.5 py-1 text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors"
                  >
                    Cambiar Combo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemovePromotion(false)}
                    className="px-2.5 py-1 text-xs font-bold text-red-700 bg-red-100 hover:bg-red-200 border border-red-200 rounded-lg cursor-pointer transition-colors"
                    title="Remover el combo y conservar las máquinas a tarifa estándar"
                  >
                    Quitar Promoción
                  </button>
                </div>
              )}
            </div>
          )}

          {hasAvailabilityErrors && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-red-800 space-y-1.5 animate-fadeIn">
              <div className="flex items-center gap-2 font-black text-xs text-red-700">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>CONFLICTO DE DISPONIBILIDAD DE INVENTARIO ({availabilityErrors.length})</span>
              </div>
              <p className="text-xs font-medium text-red-700">
                Algunas líneas exceden el stock disponible para el período de renta seleccionado. Ajusta las cantidades o elimina los equipos agotados antes de guardar o enviar la cotización:
              </p>
              <ul className="list-disc list-inside text-xs font-bold space-y-0.5 text-red-900 pl-2">
                {availabilityErrors.map((err, i) => (
                  <li key={i}>{err.message}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="border border-[#E5E8EE] rounded-2xl overflow-hidden bg-white shadow-xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F4F6F9] text-[#747780] font-black uppercase text-[10px] tracking-wider border-b border-[#E5E8EE]">
                  <th className="p-3.5">Descripción de Servicio / Equipo</th>
                  <th className="p-3.5 w-24 text-center">Cant.</th>
                  <th className="p-3.5 w-32 text-center">Duración (Días/Hrs)</th>
                  <th className="p-3.5 w-36 text-right">Tarifa (C$)</th>
                  <th className="p-3.5 w-36 text-right">
                    Desc (C$ / %)
                    {tieneDescuentoGlobal && (
                      <span className="block text-[8px] text-amber-600 font-bold normal-case">
                         Global activo
                      </span>
                    )}
                  </th>
                  <th className="p-3.5 w-32 text-right">Subtotal</th>
                  <th className="p-3.5 w-12 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE]">
                {items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-[#747780] font-medium">
                      No has agregado ningún equipo o servicio a la cotización.
                    </td>
                  </tr>
                )}
                {items.map((item, index) => {
                  const eqId = item.equipoId;
                  const isSerial =
                    (eqId && periodAvailability[eqId]?.isSerialized !== undefined)
                      ? Boolean(periodAvailability[eqId].isSerialized)
                      : (item.equipo?.tipoControl
                          ? item.equipo.tipoControl === 'SERIALIZADO'
                          : Boolean(item.equipo?.numeroSerie && (item.equipo?.cantidadTotal ?? 1) <= 1));

                  const otherLines = items.filter((_, idx) => idx !== index && items[idx].equipoId === eqId);
                  const usedByOthers = otherLines.reduce((acc, it) => acc + (Number(it.cantidad) || 0), 0);

                  const stockPeriodo =
                    eqId && periodAvailability[eqId]?.disponible !== undefined
                      ? periodAvailability[eqId].disponible
                      : (item.equipo?.cantidadDisponiblePeriodo !== undefined
                          ? item.equipo.cantidadDisponiblePeriodo
                          : item.equipo?.cantidadDisponible);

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
                      rowError = fInicio && fFin
                        ? `Solo hay ${disp} disponible${disp === 1 ? '' : 's'} del ${fInicio} al ${fFin}${motivoTxt}`
                        : `Solo hay ${disp} disponible${disp === 1 ? '' : 's'}${motivoTxt}`;
                    }
                  }

                  return (
                    <tr
                      key={index}
                      className={`transition-colors border-b border-[#E5E8EE] ${
                        rowError
                          ? 'bg-red-50/70 border-l-4 border-l-red-500 hover:bg-red-100/50'
                          : 'bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td className="p-2.5 align-top">
                        <input 
                          type="text" 
                          readOnly={!isFormEditable}
                          value={item.descripcion}
                          maxLength={QL.item.descripcion}
                          onChange={(e) => updateItem(index, 'descripcion', e.target.value)}
                          placeholder="Descripción del equipo o servicio..."
                          className={`w-full h-9 px-3 py-1.5 border rounded-xl text-xs font-bold transition-all ${
                            !isFormEditable
                              ? 'bg-[#F4F6F9] border-[#E5E8EE] text-[#37474F] cursor-not-allowed' 
                              : rowError
                                ? 'bg-white border-red-300 text-red-950 focus:border-red-600'
                                : 'bg-[#F8FAFC] border-[#E5E8EE] text-[#1B1D22] focus:bg-white focus:border-[#1A73E8]'
                          }`}
                        />
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          {(() => {
                            const grupo =
                              item.equipo?.categoria?.nombre ||
                              (item.equipo as any)?.categoriaNombre ||
                              (item as any)?.categoriaNombre ||
                              (item.equipo?.producto as any)?.nombre ||
                              (item as any)?.productoNombre;
                            if (!grupo) return null;
                            return (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-900 font-extrabold text-[9px] border border-indigo-200">
                                <Layers className="w-2.5 h-2.5 text-indigo-600" />
                                <span>Grupo: {grupo}</span>
                              </span>
                            );
                          })()}
                          {item.equipo?.codigo && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-mono font-bold text-[9px] border border-blue-200">
                              {item.equipo.codigo}
                            </span>
                          )}
                          {item.equipo?.modelo && item.equipo.modelo !== 'S/M' && !item.descripcion?.includes(item.equipo.modelo) && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[9px] border border-slate-200">
                              Mod: {item.equipo.modelo}
                            </span>
                          )}
                          {isYellowLineEquipment(item) && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[9px] border border-amber-300">
                              Línea Amarilla (Por Hora)
                            </span>
                          )}
                          {item.requiereRentaExterna && !item.disponibilidadExternaConfirmada && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-950 font-black text-[9.5px] border border-amber-300">
                              <Truck className="w-2.5 h-2.5 text-amber-700" />
                              Pendiente Renta Externa a Proveedor (Sin disp. para contrato)
                            </span>
                          )}
                          {item.requiereRentaExterna && item.disponibilidadExternaConfirmada && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-black text-[9.5px] border border-emerald-300">
                              <CheckCircle2 className="w-2.5 h-2.5 text-emerald-700" />
                              Disponibilidad Confirmada · {item.proveedorExternoNombre || 'Listo para contrato'}
                            </span>
                          )}
                        </div>
                        {rowError && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-black text-red-600 mt-1.5">
                            <div className="flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                              <span>{rowError}</span>
                            </div>
                            {!(isSerial && otherLines.length > 0) && (
                              <button
                                type="button"
                                onClick={() => updateItem(index, 'requiereRentaExterna', true)}
                                className="px-2 py-0.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-extrabold cursor-pointer"
                              >
                                Cotizar como Renta Externa
                              </button>
                            )}
                          </div>
                        )}
                        {item.descripcionRecortada !== undefined && (
                          <p className="text-[10px] text-amber-700 font-bold mt-1">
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
                          className={`w-full h-9 px-2 py-1.5 border rounded-xl text-xs text-center font-bold outline-none transition-all ${
                            isSerial || !isFormEditable
                              ? 'bg-[#F4F6F9] text-[#747780] cursor-not-allowed border-[#E5E8EE]'
                              : rowError
                                ? 'bg-red-100/60 border-red-400 text-red-900 focus:border-red-600 focus:ring-1 focus:ring-red-600'
                                : 'bg-[#F8FAFC] border-[#E5E8EE] text-[#1B1D22] focus:bg-white focus:border-[#1A73E8]'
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
                          <div className={`text-[9px] text-center mt-1.5 font-bold ${rowError ? 'text-red-700' : 'text-slate-400'}`}>
                            Máx: {maxPermitido ?? stockPeriodo}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 align-top">
                        <div className="flex items-center gap-1 h-9">
                          <div className="relative w-full h-full flex items-center">
                            <input 
                              type="number" 
                              min={item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA' ? '0.01' : '1'}
                              step={item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA' ? '0.01' : '1'}
                              aria-label={item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA' ? 'Horas totales' : 'Días'}
                              readOnly={true}
                              value={item.dias ?? ''}
                              className="w-full h-full pl-2 pr-6 py-1.5 bg-[#F4F6F9] border border-[#E5E8EE] rounded-xl text-xs text-center font-mono font-bold text-[#37474F] cursor-not-allowed outline-none select-none"
                              title={`Período de renta fijado por las fechas de la cotización (${diasRenta || 1} días)`}
                            />
                            <Lock className="w-3 h-3 text-[#747780] absolute right-2 pointer-events-none opacity-60" />
                          </div>
                          {(() => {
                            const isHourly = item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA';
                            return (
                              <button
                                type="button"
                                disabled={!isFormEditable}
                                onClick={() => toggleItemTarifa(index, isHourly ? 'DIA' : 'HORA')}
                                title={isFormEditable ? `Alternar modalidad a ${isHourly ? 'DÍAS' : 'HORAS'}` : undefined}
                                className={`h-full text-[9px] font-black px-2 py-1 rounded-xl shrink-0 border transition-all ${
                                  isFormEditable ? 'cursor-pointer hover:opacity-80 active:scale-95' : 'cursor-default'
                                } ${
                                  isHourly
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300' 
                                    : 'bg-blue-100 text-blue-800 border-blue-300'
                                }`}
                              >
                                {isHourly ? 'hrs' : 'días'}
                              </button>
                            );
                          })()}
                        </div>
                        {(item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA') && (
                          <span className="text-[9px] text-[#747780] font-bold block text-center mt-1.5">Horas totales</span>
                        )}
                      </td>
                      <td className="p-2.5 align-top">
                        {(() => {
                          const hasCatalogTariff =
                            !item.equipoId ||
                            Number(item.equipo?.precioRentaDia || 0) > 0 ||
                            Number(item.equipo?.precioRentaHora || 0) > 0;
                          const isTariffLocked = Boolean(item.equipoId) && hasCatalogTariff;

                          return (
                            <>
                              <div className="relative flex items-center h-9">
                                <input 
                                  type="number" 
                                  step="any"
                                  readOnly={!isFormEditable || isTariffLocked}
                                  value={item.precioUnitario === 0 || (item.precioUnitario as any) === '0' ? '' : item.precioUnitario ?? ''}
                                  onChange={(e) => updateItem(index, 'precioUnitario', e.target.value)}
                                  placeholder="0.00"
                                  className={`w-full h-full px-2.5 py-1.5 border rounded-xl text-xs text-right font-mono font-extrabold outline-none transition-all ${
                                    isTariffLocked
                                      ? 'bg-[#F4F6F9] border-[#E5E8EE] text-[#1B1D22] cursor-not-allowed pr-6'
                                      : !hasCatalogTariff
                                        ? 'bg-amber-50/70 border-amber-300 text-[#1B1D22] focus:bg-white focus:border-amber-500'
                                        : 'bg-[#F8FAFC] border-[#E5E8EE] text-[#1B1D22] focus:bg-white focus:border-[#1A73E8]'
                                  }`}
                                />
                                {isTariffLocked && (
                                  <Lock className="w-3 h-3 text-[#747780] absolute right-2 pointer-events-none" />
                                )}
                              </div>
                              {!hasCatalogTariff && (
                                <div className="mt-1 text-[9px] font-bold text-amber-700 leading-tight">
                                  Sin tarifa en catálogo (editable)
                                </div>
                              )}
                              <div className="flex items-center justify-between gap-1 mt-1.5 text-[9px]">
                                <div className="flex items-center gap-1">
                                  {/* Símbolo de Precio: A, B o C */}
                                  {item.nivelPrecio === 'PRECIO_C' ? (
                                    <span 
                                      className="px-1.5 py-0.5 rounded text-[9px] font-black bg-amber-100 text-amber-800 border border-amber-300"
                                      title="Precio C (Especial - requiere autorización)"
                                    >
                                      C
                                    </span>
                                  ) : item.nivelPrecio === 'PRECIO_B' ? (
                                    <span 
                                      className="px-1.5 py-0.5 rounded text-[9px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300"
                                      title="Precio B"
                                    >
                                      B
                                    </span>
                                  ) : (
                                    <span 
                                      className="px-1.5 py-0.5 rounded text-[9px] font-black bg-blue-100 text-blue-800 border border-blue-300"
                                      title="Precio A"
                                    >
                                      A
                                    </span>
                                  )}

                                  {/* Control para activar o remover Precio C */}
                                  {isTariffLocked && (
                                    item.nivelPrecio === 'PRECIO_C' ? (
                                      <button
                                        type="button"
                                        disabled={!isFormEditable}
                                        onClick={() => removeSpecialTierC(index)}
                                        title="Volver a tarifa automática"
                                        className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200 transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                                      >
                                        Quitar C
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={!isFormEditable}
                                        onClick={() => changeItemNivelPrecio(index, 'PRECIO_C')}
                                        title="Seleccionar Precio C (requiere autorización)"
                                        className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-700 hover:bg-amber-100 hover:text-amber-800 border border-slate-200 transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                                      >
                                        Precio C
                                      </button>
                                    )
                                  )}
                                </div>

                                <span className="text-[#747780] font-bold font-mono">
                                  {(item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA') ? 'C$/hr' : 'C$/día'}
                                </span>
                              </div>
                            </>
                          );
                        })()}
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
                            className={`h-full text-[9px] font-black px-2 py-1 rounded-xl shrink-0 border transition-all ${
                              tieneDescuentoGlobal
                                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                : isFormEditable
                                  ? 'cursor-pointer hover:opacity-80 active:scale-95'
                                  : 'cursor-default'
                            } ${
                              !tieneDescuentoGlobal && item.tipoDescuento === 'PORCENTAJE'
                                ? 'bg-amber-100 text-amber-900 border-amber-300'
                                : !tieneDescuentoGlobal
                                  ? 'bg-slate-100 text-slate-700 border-slate-300'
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
                            className={`w-20 h-full px-2 py-1.5 border border-[#E5E8EE] rounded-xl text-xs text-right font-mono font-extrabold outline-none transition-all ${
                              tieneDescuentoGlobal
                                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                : 'bg-[#F8FAFC] text-[#1B1D22] focus:bg-white focus:border-[#1A73E8]'
                            }`}
                          />
                        </div>
                        {item.tipoDescuento === 'PORCENTAJE' && (item.descuento || 0) > 0 && !tieneDescuentoGlobal && (
                          <span className="text-[9px] text-[#C55500] font-bold block text-right mt-1.5 font-mono">
                            -{formatCurrency(item.descuento)}
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 align-top text-right font-black text-[#1A73E8]">
                        <div className="h-9 flex items-center justify-end text-sm">
                          {formatCurrency(item.subtotal)}
                        </div>
                        {(item.descuento || 0) > 0 && (
                          <div className="text-[10px] text-[#747780] font-normal line-through mt-1.5">
                            {formatCurrency(Math.round((parseFloat(item.cantidad as any) || 0) * (parseFloat(item.dias as any) || 0) * (parseFloat(item.precioUnitario as any) || 0) * 100) / 100)}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 align-top text-center">
                        {isFormEditable && (
                          <div className="h-9 flex items-center justify-center">
                            <button 
                              type="button" 
                              onClick={() => handleRemoveItem(index)}
                              className="p-2 text-[#C55500] hover:bg-[#FDF2E9] rounded-xl transition-colors cursor-pointer"
                              title="Eliminar ítem"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Sección: Totales y Condiciones */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="space-y-4">
            {/* Selector de Condición Comercial de Pago (CONTADO vs CRÉDITO) */}
            <div className="bg-white p-3.5 rounded-2xl border border-[#E5E8EE] shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-[#1B1D22] uppercase tracking-wide flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-[#1A73E8]" /> Condición Comercial de Pago
                </label>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase font-mono border ${
                  tipoCondicionPago === 'CONTADO'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : 'bg-blue-50 text-blue-800 border-blue-300'
                }`}>
                  {tipoCondicionPago === 'CONTADO' ? 'CONTADO' : `CRÉDITO (${plazoCreditoDias}D)`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!isFormEditable}
                  onClick={() => setTipoCondicionPago('CONTADO')}
                  className={`p-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    tipoCondicionPago === 'CONTADO'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-[#F4F6F9] text-[#747780] border-[#E5E8EE] hover:bg-slate-100'
                  }`}
                >
                  <DollarSign className="w-4 h-4" />
                  <span>Venta de CONTADO</span>
                </button>

                <button
                  type="button"
                  disabled={!isFormEditable}
                  onClick={() => setTipoCondicionPago('CREDITO')}
                  className={`p-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    tipoCondicionPago === 'CREDITO'
                      ? 'bg-[#1A73E8] text-white border-[#1A73E8] shadow-xs'
                      : 'bg-[#F4F6F9] text-[#747780] border-[#E5E8EE] hover:bg-slate-100'
                  }`}
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Venta a CRÉDITO</span>
                </button>
              </div>

              {tipoCondicionPago === 'CREDITO' && (
                <div className="p-2.5 bg-blue-50/60 border border-blue-200/80 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#1B1D22]">Plazo de Crédito:</span>
                    <div className="flex items-center gap-1">
                      {[15, 30, 45, 60].map((dias) => (
                        <button
                          key={dias}
                          type="button"
                          disabled={!isFormEditable}
                          onClick={() => setPlazoCreditoDias(dias)}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-all ${
                            plazoCreditoDias === dias
                              ? 'bg-[#1A73E8] text-white border-[#1A73E8]'
                              : 'bg-white text-[#747780] border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {dias}d
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[#747780]">Días de plazo:</span>
                    <input
                      type="number"
                      min="1"
                      max="365"
                      value={plazoCreditoDias}
                      onChange={(e) => setPlazoCreditoDias(Math.max(1, parseInt(e.target.value) || 1))}
                      disabled={!isFormEditable}
                      className="precision-input text-xs w-20 py-0.5 px-2 font-bold font-mono"
                    />
                    <span className="text-[11px] text-[#747780]">días para cancelación de factura</span>
                  </div>
                </div>
              )}

              {tipoCondicionPago === 'CONTADO' && (
                <div className="p-2 bg-emerald-50/60 border border-emerald-200/80 rounded-xl text-[11px] text-emerald-900 font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Pago del 100% de contado al inicio del período o formalización del contrato.</span>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-extrabold text-[#747780] uppercase mb-1">Notas y Cláusulas Particulares</label>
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
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-extrabold text-[#747780] uppercase mb-1">Referencia</label>
                <input 
                  type="text" 
                  value={referencia} 
                  maxLength={QL.referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  readOnly={!isFormEditable}
                  className="precision-input text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-extrabold text-[#747780] uppercase mb-1">Validez (Días)</label>
                <input 
                  type="number" 
                  value={validezDias} 
                  onChange={(e) => setValidezDias(parseInt(e.target.value))}
                  readOnly={!isFormEditable}
                  className="precision-input text-xs font-bold"
                />
              </div>
            </div>
          </div>

          <div className="bg-[#F4F6F9] p-6 rounded-2xl border border-[#E5E8EE] space-y-3 shadow-xs">
            {/* Subtotal Bruto (Catálogo) */}
            <div className="flex justify-between items-center text-xs text-[#747780] font-bold">
              <span>Subtotal Bruto (Catálogo)</span>
              <span className="font-mono text-[#1B1D22] text-sm">{formatCurrency(subtotalBruto)}</span>
            </div>

            {/* Descuento por Ítems */}
            {tieneDescuentoPorItem && (
              <div className="flex justify-between items-center text-xs text-[#C55500] font-bold bg-amber-50/80 p-2.5 rounded-xl border border-amber-200">
                <div className="flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-[#C55500]" />
                  <span>Descuento por Productos</span>
                </div>
                <span className="font-mono font-black">-{formatCurrency(totalDescuentoItems)}</span>
              </div>
            )}
            
            {/* Descuento Global */}
            <div className={`border-y border-[#E5E8EE] py-2.5 space-y-1.5 ${tieneDescuentoPorItem ? 'opacity-60' : ''}`}>
              <div className="flex justify-between items-center text-xs text-[#747780] font-bold">
                <div className="flex items-center gap-1.5">
                  <span>Descuento Global</span>
                  <div className="inline-flex rounded-lg p-0.5 bg-[#E5E8EE] text-[9px]">
                    <button
                      type="button"
                      disabled={!isFormEditable || tieneDescuentoPorItem}
                      onClick={() => handleToggleTipoDescuentoGlobal('MONTO')}
                      className={`px-1.5 py-0.5 rounded font-black transition-all ${
                        tipoDescuentoGlobal === 'MONTO'
                          ? 'bg-white text-[#1B1D22] shadow-xs'
                          : 'text-[#747780] hover:text-[#1B1D22]'
                      } ${tieneDescuentoPorItem ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      C$
                    </button>
                    <button
                      type="button"
                      disabled={!isFormEditable || tieneDescuentoPorItem}
                      onClick={() => handleToggleTipoDescuentoGlobal('PORCENTAJE')}
                      className={`px-1.5 py-0.5 rounded font-black transition-all ${
                        tipoDescuentoGlobal === 'PORCENTAJE'
                          ? 'bg-[#1A73E8] text-white shadow-xs'
                          : 'text-[#747780] hover:text-[#1B1D22]'
                      } ${tieneDescuentoPorItem ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      %
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[#C55500] font-mono font-bold text-xs">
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
                    className="w-24 px-2 py-1 bg-white border border-[#E5E8EE] rounded-lg text-right font-mono text-xs font-bold text-[#C55500] outline-none focus:border-[#1A73E8] disabled:bg-slate-200/50 disabled:cursor-not-allowed"
                  />
                </div>
              </div>
              {tieneDescuentoPorItem && (
                <div className="text-[10px] text-amber-700 italic font-medium">
                   Bloqueado: Ya existen descuentos aplicados a productos individuales.
                </div>
              )}
              {tipoDescuentoGlobal === 'PORCENTAJE' && descuentoGlobalMonto > 0 && !tieneDescuentoPorItem && (
                <div className="flex justify-end text-[10px] text-[#C55500] font-mono font-bold">
                  Equivalente: -{formatCurrency(descuentoGlobalMonto)}
                </div>
              )}
            </div>

            {/* Subtotal Neto (Base Imponible) */}
            <div className="flex justify-between items-center text-xs text-[#1B1D22] font-black bg-white p-2.5 rounded-xl border border-[#E5E8EE] shadow-2xs">
              <span className="uppercase text-[11px] tracking-wide">Subtotal Neto</span>
              <span className="font-mono text-sm">{formatCurrency(subtotalNeto)}</span>
            </div>
            
            <div className="flex justify-between items-center text-xs text-[#747780] font-bold">
              <span>IVA (15%)</span>
              <span className="font-mono text-[#1B1D22]">{formatCurrency(iva)}</span>
            </div>
            
            <div className="flex justify-between items-center pt-3 mt-3 border-t-2 border-[#E5E8EE] text-sm">
              <span className="font-black text-[#1B1D22] uppercase">Total General</span>
              <span className="font-black text-[#1A73E8] text-lg">{formatCurrency(total)}</span>
            </div>
          </div>
        </div>
      </div>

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

          const duracion = isHourly ? 8 * (diasRenta || 1) : (diasRenta || 1);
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
