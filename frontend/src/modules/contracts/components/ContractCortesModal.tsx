import React, { useState, useEffect, useCallback, useMemo } from 'react';
import type { Contract, CorteFacturacion, HorasPorDiaItem } from '../../operations/services/operations.api';
import {
  getCortes,
  createManualCorte,
  generateCortes,
  updateCorte,
  deleteCorte,
  getContractById,
  extendContract,
  consolidateContractCortes,
} from '../../operations/services/operations.api';
import { getContractCortes } from '../../billing/services/billing.api';
import { isContractContado } from '../utils/contractCondition';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import {
  addDaysToIsoDate,
  getContractEffectiveEndDate,
  projectContractExtension,
  toIsoDateInput,
} from '../utils/contractExtension';

import type { CorteFacturacionResumen } from '../../billing/types/billing.types';
import { amountForCumulativeDays, calendarDays, dailyGrossRate, getItemUnitsPerDay } from '../utils/cutPricing';
import { horasPorDiaSugeridas } from '../utils/hourly-package';
import {
  X,
  CreditCard,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Plus,
  AlertCircle,
  Check,
  Receipt,
  Layers,
  Settings2,
  DollarSign,
  ChevronDown,
  ChevronUp,
  Edit2,
  Trash2,
  Save,
  ArrowRight,
} from 'lucide-react';

interface ContractCortesModalProps {
  contract: Contract;
  initialMode?: 'cortes' | 'extend';
  onClose: () => void;
  onUpdate?: () => void;
}

export const ContractCortesModal: React.FC<ContractCortesModalProps> = ({
  contract,
  initialMode = 'cortes',
  onClose,
  onUpdate,
}) => {
  const [currentContract, setCurrentContract] = useState<Contract>(contract);
  const [cortes, setCortes] = useState<CorteFacturacion[]>([]);
  const [billingResumenList, setBillingResumenList] = useState<CorteFacturacionResumen[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setCurrentContract(contract);
  }, [contract]);

  // Estado para Reconfigurar Plan de Cortes
  const [showConfigPlan, setShowConfigPlan] = useState(false);
  // Inputs basados en string para permitir borrar completamente con Backspace sin trabarse en 1
  const [cortesInput, setCortesInput] = useState<string>('4');
  const [diasInput, setDiasInput] = useState<string>('20');
  const [isApplyingPlan, setIsApplyingPlan] = useState(false);

  // Estado para Ampliación de Contrato (prórroga de fecha fin + nuevos cortes + sincronización Operaciones)
  const [showExtendPanel, setShowExtendPanel] = useState(initialMode === 'extend');
  const currentEndDateObj = useMemo(
    () => getContractEffectiveEndDate(currentContract),
    [currentContract],
  );
  const currentEndIso = useMemo(
    () => toIsoDateInput(currentEndDateObj),
    [currentEndDateObj],
  );
  const minExtendEndIso = useMemo(
    () => addDaysToIsoDate(currentEndIso, 1),
    [currentEndIso],
  );
  const [extendNuevaFechaFin, setExtendNuevaFechaFin] = useState<string>(() =>
    addDaysToIsoDate(toIsoDateInput(getContractEffectiveEndDate(contract)), 7),
  );
  const [extendModoCorte, setExtendModoCorte] = useState<'UNICO' | 'PERIODICO'>(() =>
    isContractContado(contract) ? 'UNICO' : 'PERIODICO',
  );
  const [extendPeriodoDiasInput, setExtendPeriodoDiasInput] = useState<string>('15');
  const [extendMotivo, setExtendMotivo] = useState<string>('');
  const [extendInPlace, setExtendInPlace] = useState<boolean>(true);
  const [isExtending, setIsExtending] = useState(false);
  const [confirmingConsolidate, setConfirmingConsolidate] = useState(false);
  const [isConsolidating, setIsConsolidating] = useState(false);

  useEffect(() => {
    setExtendNuevaFechaFin((prev) => {
      if (!prev || prev <= currentEndIso) {
        return addDaysToIsoDate(currentEndIso, 7);
      }
      return prev;
    });
  }, [currentEndIso]);

  // Edición en línea de un corte específico
  const [editingCorteId, setEditingCorteId] = useState<string | null>(null);
  const [editFechaInicio, setEditFechaInicio] = useState<string>('');
  const [editFechaFin, setEditFechaFin] = useState<string>('');
  const [editMonto, setEditMonto] = useState<string>('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [deletingCorteId, setDeletingCorteId] = useState<string | null>(null);

  // Formulario de Corte Manual / Fecha Mañana
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const [fechaCorte, setFechaCorte] = useState(tomorrow.toISOString().split('T')[0]);
  const [montoManual, setMontoManual] = useState<string>('');
  const [isCreatingManual, setIsCreatingManual] = useState(false);

  const startDate = useMemo(() => new Date(currentContract.fechaInicio), [currentContract.fechaInicio]);

  // Configuración editable de horas estimadas por día para cada ítem tarifado por HORA
  const [horasPorDiaMap, setHorasPorDiaMap] = useState<Record<string, number>>(() => {
    const days = calendarDays(new Date(contract.fechaInicio), new Date(contract.fechaFin)) || 1;
    const initialMap: Record<string, number> = {};
    (contract.items || []).forEach((item) => {
      if (item.tipoTarifa === 'HORA') {
        const pactadas = Number(item.horasPactadas || 0);
        if (item.horasPorDia && Number(item.horasPorDia) > 0) {
          initialMap[item.id] = Number(item.horasPorDia);
        } else if (pactadas > 0) {
          initialMap[item.id] = horasPorDiaSugeridas(pactadas, days);
        } else {
          initialMap[item.id] = 8;
        }
      }
    });
    return initialMap;
  });

  const handleHorasPorDiaChange = (itemId: string, valueStr: string) => {
    const val = parseFloat(valueStr);
    setHorasPorDiaMap((prev) => ({
      ...prev,
      [itemId]: isNaN(val) || val <= 0 ? 0 : val,
    }));
  };

  const perDay = useMemo(() => dailyGrossRate(currentContract, horasPorDiaMap), [currentContract, horasPorDiaMap]);

  // Valores numéricos seguros derivados del texto
  const planCortesCount = useMemo(() => {
    const val = parseInt(cortesInput, 10);
    return isNaN(val) || val < 1 ? 1 : val;
  }, [cortesInput]);

  const planPeriodoDias = useMemo(() => {
    const val = parseInt(diasInput, 10);
    return isNaN(val) || val < 1 ? 1 : val;
  }, [diasInput]);

  const extendPeriodoDias = useMemo(() => {
    if (extendModoCorte === 'UNICO') return undefined;
    const val = parseInt(extendPeriodoDiasInput, 10);
    return isNaN(val) || val < 1 ? 1 : val;
  }, [extendModoCorte, extendPeriodoDiasInput]);

  const extensionPreview = useMemo(
    () =>
      projectContractExtension(
        currentContract,
        cortes,
        extendNuevaFechaFin,
        extendPeriodoDias,
        horasPorDiaMap,
      ),
    [currentContract, cortes, extendNuevaFechaFin, extendPeriodoDias, horasPorDiaMap],
  );

  const canExtendContract = currentContract.estado === 'ACTIVO';

  // Precio base vendido del contrato / cotización
  const totalAmount = useMemo(() => {
    if (perDay !== null) return Math.round(perDay * calendarDays(startDate, new Date(currentContract.fechaFin)) * 100) / 100;
    if (currentContract.cotizacion?.total) return Number(currentContract.cotizacion.total);
    const diffDays = calendarDays(startDate, new Date(currentContract.fechaFin));
    return (currentContract.items || []).reduce(
      (acc, it) => acc + Number(it.precioRenta) * (it.cantidad || 1) * getItemUnitsPerDay(it, diffDays, horasPorDiaMap) * diffDays,
      0,
    );
  }, [currentContract, startDate, perDay, horasPorDiaMap]);

  // Cortes ya facturados y saldo restante
  const facturadosList = useMemo(() => {
    return cortes.filter((c) => c.estado === 'FACTURADO');
  }, [cortes]);

  const montoFacturado = useMemo(() => {
    return facturadosList.reduce((acc, c) => acc + Number(c.monto), 0);
  }, [facturadosList]);

  const montoRestante = useMemo(() => {
    if (perDay !== null) {
      const lastEnd = facturadosList.length > 0 ? new Date(facturadosList[facturadosList.length - 1].fechaFin) : startDate;
      return Math.round(perDay * calendarDays(lastEnd, new Date(currentContract.fechaFin)) * 100) / 100;
    }
    return Math.max(0, totalAmount - montoFacturado);
  }, [totalAmount, montoFacturado, perDay, facturadosList, startDate, currentContract.fechaFin]);

  // Proyección interactiva de cortes para la vista previa
  const projectedPlan = useMemo(() => {
    const dias = Math.max(1, planPeriodoDias);

    // Si ya hay cortes facturados, proyectar el saldo restante
    const montoAProyectar = facturadosList.length > 0 ? montoRestante : totalAmount;
    const list: {
      numero: number;
      inicio: Date;
      fin: Date;
      monto: number;
    }[] = [];

    // Inicio a partir del último facturado o del inicio del contrato
    let currentStart = new Date(startDate);
    if (facturadosList.length > 0) {
      const lastFacturado = facturadosList[facturadosList.length - 1];
      currentStart = new Date(lastFacturado.fechaFin);
    }
    const targetEnd = new Date(currentContract.fechaFin);
    const numCortes = perDay !== null
      ? Math.ceil(calendarDays(currentStart, targetEnd) / dias)
      : Math.max(1, planCortesCount);
    const totalCentavos = Math.round(montoAProyectar * 100);
    const baseCentavos = Math.floor(totalCentavos / Math.max(1, numCortes));
    let remCentavos = totalCentavos - baseCentavos * numCortes;
    let elapsedDays = 0;

    const startOffset = facturadosList.length;

    for (let i = 1; i <= numCortes; i++) {
      const currentEnd = new Date(currentStart);
      currentEnd.setDate(currentEnd.getDate() + dias);
      if (perDay !== null && (currentEnd > targetEnd || i === numCortes)) currentEnd.setTime(targetEnd.getTime());
      const cutDays = calendarDays(currentStart, currentEnd);

      const corteCentavos = baseCentavos + (remCentavos > 0 ? 1 : 0);
      if (remCentavos > 0) remCentavos--;

      list.push({
        numero: startOffset + i,
        inicio: new Date(currentStart),
        fin: new Date(currentEnd),
        monto: perDay !== null
          ? amountForCumulativeDays(perDay, elapsedDays, cutDays)
          : Math.round(corteCentavos) / 100,
      });
      elapsedDays += cutDays;

      currentStart = new Date(currentEnd);
    }
    return list;
  }, [planCortesCount, planPeriodoDias, totalAmount, montoRestante, facturadosList, startDate, currentContract.fechaFin, perDay]);

  const loadCortes = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [data, updatedContract, billingCortes] = await Promise.all([
        getCortes(currentContract.id),
        getContractById(currentContract.id).catch(() => null),
        getContractCortes().catch(() => []),
      ]);
      setCortes(data);
      if (updatedContract) {
        setCurrentContract(updatedContract);
      }
      if (billingCortes && billingCortes.length > 0) {
        setBillingResumenList(billingCortes);
      }

      // Si ya existen cortes en el contrato, tomar en cuenta los cortes existentes
      if (data.length > 0) {
        setCortesInput(String(data.length));
        if (data[0].fechaInicio && data[0].fechaFin) {
          const d1 = new Date(data[0].fechaInicio);
          const d2 = new Date(data[0].fechaFin);
          const diffDays = Math.max(1, Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)));
          setDiasInput(String(diffDays));
        }
      } else if (initialMode !== 'extend') {
        // Si no hay cortes, abrir el configurador
        setShowConfigPlan(true);
      }
    } catch {
      setError('Error al cargar la lista de cortes de facturación');
    } finally {
      setIsLoading(false);
    }
  }, [currentContract.id]);

  useEffect(() => {
    void loadCortes();
  }, [loadCortes]);

  const handleApplyNewPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (perDay === null && planCortesCount < 1) {
      setError('El número de cortes debe ser al menos 1');
      return;
    }
    if (planPeriodoDias < 1) {
      setError('El intervalo de días debe ser al menos 1');
      return;
    }
    if (projectedPlan.length === 0) {
      setError('No quedan días pendientes por programar.');
      return;
    }

    // Validar horas por día en líneas horarias
    for (const item of currentContract.items || []) {
      if (item.tipoTarifa === 'HORA') {
        const hpd = horasPorDiaMap[item.id];
        if (hpd === undefined || hpd <= 0) {
          setError(`Especifique las horas de operación diaria para el equipo: ${item.equipo?.modelo || 'equipo horario'}.`);
          return;
        }
      }
    }

    setIsApplyingPlan(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const horasPorDiaPayload: HorasPorDiaItem[] = (currentContract.items || [])
        .filter((it) => it.tipoTarifa === 'HORA')
        .map((it) => ({
          detalleContratoId: it.id,
          horasPorDia: Number(horasPorDiaMap[it.id] || 8),
        }));

      const updated = await generateCortes(
        currentContract.id,
        planPeriodoDias,
        projectedPlan.length,
        horasPorDiaPayload.length > 0 ? horasPorDiaPayload : undefined,
      );
      setCortes(updated);
      setSuccessMsg(
        `¡Plan de facturación actualizado con éxito! Se proyectaron ${projectedPlan.length} cortes cada ${planPeriodoDias} días.`,
      );
      setShowConfigPlan(false);
      onUpdate?.();
    } catch (err: any) {
      setError(
        err?.response?.data?.message || 'Error al aplicar el plan de cortes de facturación.',
      );
    } finally {
      setIsApplyingPlan(false);
    }
  };

  const handleConfirmExtendContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extensionPreview || extensionPreview.diasAdicionales < 1) {
      setError('Seleccione una nueva fecha de finalización posterior a la fecha pactada actual.');
      return;
    }

    setIsExtending(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const horasPorDiaPayload: HorasPorDiaItem[] = (currentContract.items || [])
        .filter((it) => it.tipoTarifa === 'HORA')
        .map((it) => ({
          detalleContratoId: it.id,
          horasPorDia: Number(horasPorDiaMap[it.id] || it.horasPorDia || 8),
        }));

      const ultimoCorteActual = cortes.length > 0 ? cortes[cortes.length - 1] : null;
      const ultimoCorteEsPendienteSinFactura = Boolean(
        ultimoCorteActual &&
          ultimoCorteActual.estado === 'PENDIENTE' &&
          !(ultimoCorteActual.facturas || []).some((f: any) => f.estado !== 'CANCELADA'),
      );

      const res = await extendContract(currentContract.id, {
        nuevaFechaFin: extendNuevaFechaFin,
        periodoDias:
          extendModoCorte === 'UNICO'
            ? extensionPreview.diasCortes
            : extendPeriodoDias,
        motivo: extendMotivo.trim() || undefined,
        horasPorDiaPorItem: horasPorDiaPayload.length > 0 ? horasPorDiaPayload : undefined,
        extenderCortePendiente: ultimoCorteEsPendienteSinFactura && extendInPlace,
      });

      const corteExt = res.ampliacionResumen?.corteExtendido;
      const nuevosCount = res.ampliacionResumen?.cortesCreados?.length ?? extensionPreview.cortes.length;
      setSuccessMsg(
        corteExt
          ? `¡Contrato ampliado +${extensionPreview.diasAdicionales} día(s) hasta ${formatDate(extensionPreview.nuevaFechaFin)}! Se sumó al Corte #${corteExt.numeroCorte} pendiente (${formatCurrency(corteExt.montoNuevo)}) para facturarlo consolidado.`
          : `¡Contrato ampliado +${extensionPreview.diasAdicionales} día(s) hasta ${formatDate(extensionPreview.nuevaFechaFin)}! Se agregaron ${nuevosCount} corte(s) pendiente(s) y se actualizó la fecha pactada en Operaciones y Disponibilidad.`,
      );
      setExtendMotivo('');
      setShowExtendPanel(false);
      await loadCortes();
      onUpdate?.();
    } catch (err: any) {
      setError(
        err?.response?.data?.message || 'No se pudo ampliar el contrato.',
      );
    } finally {
      setIsExtending(false);
    }
  };

  const handleConsolidatePendingCortes = async () => {
    setIsConsolidating(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await consolidateContractCortes(currentContract.id);
      setConfirmingConsolidate(false);
      setSuccessMsg(
        `¡${res.totalCortesUnificados} cortes pendientes consolidados en 1 solo corte (${formatCurrency(Number(res.corteConsolidado.monto))}) listo para emitir en una única factura!`,
      );
      await loadCortes();
      onUpdate?.();
    } catch (err: any) {
      setError(
        err?.response?.data?.message || 'No se pudieron consolidar los cortes pendientes.',
      );
    } finally {
      setIsConsolidating(false);
    }
  };

  const handleStartEditCorte = (corte: CorteFacturacion) => {
    setEditingCorteId(corte.id);
    setEditFechaInicio(new Date(corte.fechaInicio).toISOString().split('T')[0]);
    setEditFechaFin(new Date(corte.fechaFin).toISOString().split('T')[0]);
    setEditMonto(String(corte.monto));
  };

  const handleCancelEditCorte = () => {
    setEditingCorteId(null);
    setEditFechaInicio('');
    setEditFechaFin('');
    setEditMonto('');
  };

  const handleSaveEditCorte = async (corteId: string) => {
    setIsSavingEdit(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const montoNum = editMonto ? parseFloat(editMonto) : undefined;
      await updateCorte(currentContract.id, corteId, {
        fechaInicio: editFechaInicio ? new Date(editFechaInicio).toISOString() : undefined,
        fechaFin: editFechaFin ? new Date(editFechaFin).toISOString() : undefined,
        monto: montoNum,
      });

      setSuccessMsg('¡Corte de facturación modificado exitosamente!');
      handleCancelEditCorte();
      loadCortes();
      onUpdate?.();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Error al actualizar el corte de facturación');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteCorte = async (corteId: string) => {
    if (!window.confirm('¿Estás seguro de eliminar este corte de facturación?')) return;

    setDeletingCorteId(corteId);
    setError(null);
    setSuccessMsg(null);

    try {
      await deleteCorte(currentContract.id, corteId);
      setSuccessMsg('¡Corte de facturación eliminado exitosamente!');
      loadCortes();
      onUpdate?.();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Error al eliminar el corte de facturación');
    } finally {
      setDeletingCorteId(null);
    }
  };

  const handleCreateManualCorte = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreatingManual(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const montoNum = montoManual ? Number(montoManual) : undefined;
      await createManualCorte(currentContract.id, fechaCorte, montoNum);
      setSuccessMsg(`¡Corte personalizado para la fecha ${fechaCorte} generado exitosamente!`);
      setMontoManual('');
      loadCortes();
      onUpdate?.();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Error al generar el corte manual');
    } finally {
      setIsCreatingManual(false);
    }
  };

  const formatDate = (dateStr: string | Date) => {
    const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
    return d.toLocaleDateString('es-NI', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatCurrency = (amount: number) => {
    const val = isNaN(Number(amount)) ? 0 : Number(amount);
    return `C$ ${val.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div className="fixed inset-0 bg-[#37474F]/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn font-sans">
      <div className="bg-white rounded-3xl border border-[#E5E8EE] shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-6 bg-[#37474F] text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-white/10">
              <CreditCard className="w-6 h-6 text-[#1A73E8]" />
            </div>
            <div>
              <h3 className="text-lg font-black tracking-tight">
                Cortes de Facturación — Contrato {currentContract.codigo}
              </h3>
              <p className="text-xs text-white/80 font-medium">
                Cliente: {currentContract.cliente?.nombre} | Ciclos de cobro periódicos
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tarjeta de Resumen con Precio Base */}
        <div className="bg-linear-to-r from-blue-50/80 to-slate-50 border-b border-[#E5E8EE] px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <DollarSign className="w-4 h-4 text-[#1A73E8]" />
            <div>
              <span className="text-[10px] font-black uppercase text-[#747780] block">
                {currentContract?.cotizacion ? 'Monto Total' : 'Precio Total'}
              </span>
              <span className="text-base font-black font-mono text-[#1B1D22]">
                {formatCurrency(totalAmount)}
              </span>
              {facturadosList.length > 0 && (
                <span className="text-[10px] text-emerald-700 font-bold block">
                  Facturado: {formatCurrency(montoFacturado)} | Restante: {formatCurrency(montoRestante)}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div>
              <span className="text-[10px] font-bold text-[#747780] uppercase block">
                Inicio
              </span>
              <span className="font-extrabold text-[#1B1D22]">{formatDate(startDate)}</span>
            </div>

            <div>
              <span className="text-[10px] font-bold text-[#747780] uppercase block">
                Fin Pactado
              </span>
              <span className="font-extrabold text-[#1D2B4E]">{formatDate(currentEndDateObj)}</span>
            </div>

            {canExtendContract && (
              <button
                type="button"
                onClick={() => {
                  const next = !showExtendPanel;
                  setShowExtendPanel(next);
                  if (next) setShowConfigPlan(false);
                }}
                className={`text-xs px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer border ${
                  showExtendPanel
                    ? 'bg-[#1D2B4E] text-white border-[#1D2B4E]'
                    : 'bg-[#FFFDF5] text-[#1D2B4E] border-[#D99B00] hover:bg-[#FFF5D6]'
                }`}
              >
                <CalendarPlus className="w-3.5 h-3.5 text-[#D99B00]" />
                {showExtendPanel ? 'Ocultar Ampliación' : 'Ampliar Contrato'}
              </button>
            )}

            {isContractContado(currentContract) ? (
              <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs font-black flex items-center gap-1.5 shadow-xs">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Venta de Contado
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const next = !showConfigPlan;
                  setShowConfigPlan(next);
                  if (next) setShowExtendPanel(false);
                }}
                className="btn-precision-outline text-xs px-3 py-1.5 border-[#1A73E8] text-[#1A73E8] hover:bg-[#E8F0FE] flex items-center gap-1.5 font-bold shadow-xs cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                {showConfigPlan ? 'Ocultar Configuración' : 'Replanificar Cortes'}
                {showConfigPlan ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            )}
          </div>
        </div>


        {/* Notificaciones de Éxito / Error */}
        <div className="px-6 pt-3 space-y-2">
          {error && (
            <div className="p-3 bg-[#FDF2E9] border border-[#C55500]/30 text-[#C55500] text-xs font-bold rounded-2xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold rounded-2xl flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        {/* Contenido Principal */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Aviso informativo de separación de facturación */}
          <div className="bg-blue-50/70 border border-blue-200/80 rounded-2xl p-3.5 text-xs text-[#1A73E8] flex items-start gap-2.5">
            <Receipt className="w-4 h-4 text-[#1A73E8] shrink-0 mt-0.5" />
            <div className="text-[#37474F]">
              <span className="font-bold text-[#1A73E8]">Control de Períodos:</span> En esta ventana se programan y gestionan los cortes del contrato ({isContractContado(currentContract) ? 'Condición: Contado' : 'Condición: Crédito'}). La emisión de facturas oficiales y la cobranza se realizan exclusivamente desde el <strong>Módulo de Facturación</strong>.
            </div>
          </div>
          {/* PANEL DE AMPLIACIÓN / PRÓRROGA DE CONTRATO */}
          {showExtendPanel && canExtendContract && (
            <form
              onSubmit={handleConfirmExtendContract}
              className="bg-white border border-[#DCE2EC] rounded-2xl shadow-md overflow-hidden animate-fadeIn"
            >
              {/* Cabecera BM */}
              <div className="bg-[#1D2B4E] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-[#FDC62B]/15 border border-[#FDC62B]/30 text-[#FDC62B]">
                    <CalendarPlus className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold tracking-tight">
                      Ampliar plazo · {currentContract.codigo}
                    </h4>
                    <p className="text-[11px] text-white/75">
                      Vencimiento actual: <span className="font-semibold text-white">{formatDate(currentEndDateObj)}</span>
                    </p>
                  </div>
                </div>

                {extensionPreview && (
                  <div className="flex items-center gap-2 bg-white/10 border border-white/15 rounded-xl px-3 py-1.5 text-xs">
                    <span className="text-white/80 font-medium">{formatDate(currentEndDateObj)}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#FDC62B]" />
                    <span className="font-bold text-white">{formatDate(extensionPreview.nuevaFechaFin)}</span>
                    <span className="ml-1 px-2 py-0.5 rounded-full bg-[#FDC62B] text-[#1D2B4E] text-[10px] font-black tabular-nums">
                      +{extensionPreview.diasAdicionales}d
                    </span>
                  </div>
                )}
              </div>

              {/* Cuerpo del formulario */}
              <div className="p-5 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Nueva fecha de finalización */}
                  <div className="bg-[#F8FAFC] border border-[#E5E8EE] rounded-2xl p-4 space-y-2.5">
                    <label
                      htmlFor="extend-nueva-fecha-fin"
                      className="text-[11px] font-bold text-[#1D2B4E] uppercase tracking-wider block"
                    >
                      Nueva fecha de finalización
                    </label>
                    <input
                      id="extend-nueva-fecha-fin"
                      type="date"
                      min={minExtendEndIso}
                      value={extendNuevaFechaFin}
                      onChange={(e) => setExtendNuevaFechaFin(e.target.value)}
                      required
                      className="precision-input w-full bg-white text-sm font-bold font-mono text-[#1D2B4E]"
                    />
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {[
                        { dias: 3, label: '+3 días' },
                        { dias: 7, label: '+7 días' },
                        { dias: 15, label: '+15 días' },
                        { dias: 30, label: '+30 días' },
                      ].map((preset) => {
                        const presetIso = addDaysToIsoDate(currentEndIso, preset.dias);
                        const active = extendNuevaFechaFin === presetIso;
                        return (
                          <button
                            key={preset.dias}
                            type="button"
                            onClick={() => setExtendNuevaFechaFin(presetIso)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                              active
                                ? 'bg-[#1D2B4E] text-[#FDC62B] border-[#1D2B4E] shadow-xs'
                                : 'bg-white text-[#37474F] border-[#DCE2EC] hover:border-[#1D2B4E]/40 hover:bg-slate-50'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Frecuencia de nuevos cortes */}
                  <div className="bg-[#F8FAFC] border border-[#E5E8EE] rounded-2xl p-4 space-y-2.5">
                    {(() => {
                      const ultimoCorteActual = cortes.length > 0 ? cortes[cortes.length - 1] : null;
                      const puedeExtenderPendiente = Boolean(
                        ultimoCorteActual &&
                          ultimoCorteActual.estado === 'PENDIENTE' &&
                          !(ultimoCorteActual.facturas || []).some((f: any) => f.estado !== 'CANCELADA'),
                      );
                      return (
                        <>
                          {puedeExtenderPendiente && ultimoCorteActual && (
                            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#FFFDF5] border border-[#FDC62B]/60 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={extendInPlace}
                                onChange={(e) => setExtendInPlace(e.target.checked)}
                                className="mt-0.5 rounded border-[#DCE2EC] text-[#1D2B4E]"
                              />
                              <span className="text-[11px] leading-snug text-[#1D2B4E]">
                                <strong className="block">
                                  Sumar días al Corte #{ultimoCorteActual.numeroCorte} pendiente (1 factura consolidada)
                                </strong>
                                <span className="text-[#5F6672]">
                                  Extiende el corte sin facturar actual hasta la nueva fecha fin en lugar de crear un corte adicional.
                                </span>
                              </span>
                            </label>
                          )}
                          {(!puedeExtenderPendiente || !extendInPlace) && (
                            <>
                              <label className="text-[11px] font-bold text-[#1D2B4E] uppercase tracking-wider block">
                                Modalidad de cortes adicionales
                              </label>
                              <div className="grid grid-cols-2 gap-1.5 p-1 bg-white rounded-xl border border-[#DCE2EC]">
                                <button
                                  type="button"
                                  onClick={() => setExtendModoCorte('UNICO')}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                    extendModoCorte === 'UNICO'
                                      ? 'bg-[#1D2B4E] text-white shadow-xs'
                                      : 'text-[#5F6672] hover:text-[#1D2B4E] hover:bg-slate-50'
                                  }`}
                                >
                                  1 corte único
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setExtendModoCorte('PERIODICO')}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                    extendModoCorte === 'PERIODICO'
                                      ? 'bg-[#1D2B4E] text-white shadow-xs'
                                      : 'text-[#5F6672] hover:text-[#1D2B4E] hover:bg-slate-50'
                                  }`}
                                >
                                  Cada N días
                                </button>
                              </div>

                              {extendModoCorte === 'PERIODICO' ? (
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      value={extendPeriodoDiasInput}
                                      onChange={(e) => setExtendPeriodoDiasInput(e.target.value.replace(/\D/g, ''))}
                                      onBlur={() => {
                                        if (!extendPeriodoDiasInput || parseInt(extendPeriodoDiasInput, 10) < 1) {
                                          setExtendPeriodoDiasInput('15');
                                        }
                                      }}
                                      className="precision-input bg-white w-16 text-center text-sm font-bold font-mono text-[#1D2B4E]"
                                    />
                                    <span className="text-xs font-medium text-[#5F6672]">días</span>
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {[7, 15, 20, 30].map((d) => (
                                      <button
                                        key={d}
                                        type="button"
                                        onClick={() => setExtendPeriodoDiasInput(String(d))}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                                          Number(extendPeriodoDiasInput) === d
                                            ? 'bg-[#1A73E8] text-white border-[#1A73E8]'
                                            : 'bg-white text-[#37474F] border-[#DCE2EC] hover:bg-slate-50'
                                        }`}
                                      >
                                        {d}d
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              ) : (
                                <p className="text-xs text-[#5F6672] pt-1">
                                  Un solo corte pendiente por todo el período extendido.
                                </p>
                              )}
                            </>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>

                {/* Motivo opcional */}
                <div>
                  <label className="text-[11px] font-bold text-[#37474F] uppercase tracking-wider block mb-1.5">
                    Motivo u observación <span className="font-normal normal-case text-[#747780]">(opcional)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={extendMotivo}
                    onChange={(e) => setExtendMotivo(e.target.value)}
                    placeholder="Ej. Extensión de trabajos en obra solicitada por el cliente"
                    className="precision-input w-full text-xs bg-white"
                  />
                </div>

                {/* Vista previa en vivo */}
                {extensionPreview ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="bg-[#F8FAFC] rounded-xl border border-[#DCE2EC] border-l-4 border-l-[#1D2B4E] px-3.5 py-3">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#686B76] block">
                          Tiempo adicional
                        </span>
                        <span className="text-lg font-black text-[#1D2B4E] tabular-nums">
                          +{extensionPreview.diasAdicionales} día{extensionPreview.diasAdicionales === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="bg-[#F8FAFC] rounded-xl border border-[#DCE2EC] border-l-4 border-l-emerald-600 px-3.5 py-3">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#686B76] block">
                          Monto adicional (IVA incl.)
                        </span>
                        <span className="text-lg font-black font-mono text-emerald-700 tabular-nums">
                          {formatCurrency(extensionPreview.montoAdicional)}
                        </span>
                        {extensionPreview.tarifaDiaria !== null && (
                          <span className="text-[10px] text-[#686B76] font-mono block">
                            {formatCurrency(extensionPreview.tarifaDiaria)} / día
                          </span>
                        )}
                      </div>
                      <div className="bg-[#F8FAFC] rounded-xl border border-[#DCE2EC] border-l-4 border-l-[#D99B00] px-3.5 py-3">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#686B76] block">
                          Cortes a generar
                        </span>
                        <span className="text-lg font-black text-[#1D2B4E] tabular-nums">
                          {extensionPreview.cortes.length} pendiente{extensionPreview.cortes.length === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>

                    {extensionPreview.cortes.length > 0 && (
                      <div className="border border-[#DCE2EC] rounded-xl overflow-hidden bg-white">
                        <div className="px-3.5 py-2 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#686B76]">
                          <span>Detalle de nuevos cortes</span>
                          <span>Importe proyectado</span>
                        </div>
                        <div className="divide-y divide-[#EEF1F6] max-h-40 overflow-y-auto">
                          {extensionPreview.cortes.map((c) => (
                            <div key={c.numero} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50/70">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono font-bold text-[10px] bg-[#1D2B4E]/10 text-[#1D2B4E] px-2 py-0.5 rounded-md">
                                  Corte #{c.numero}
                                </span>
                                <span className="text-[#37474F] font-semibold">
                                  {formatDate(c.inicio)} → {formatDate(c.fin)}
                                </span>
                                <span className="text-[11px] text-[#747780] font-medium">
                                  ({c.dias} día{c.dias === 1 ? '' : 's'})
                                </span>
                              </div>
                              <span className="font-mono font-bold text-[#1D2B4E] tabular-nums">
                                {formatCurrency(c.monto)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" />
                    <span>La nueva fecha debe ser posterior al vencimiento actual ({formatDate(currentEndDateObj)}).</span>
                  </div>
                )}
              </div>

              {/* Pie de acciones */}
              <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowExtendPanel(false)}
                  className="btn-precision-outline text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isExtending || !extensionPreview}
                  className="bg-[#1D2B4E] hover:bg-[#14203C] disabled:opacity-50 text-white rounded-xl text-xs py-2.5 px-5 flex items-center justify-center gap-2 font-bold shadow-xs cursor-pointer transition-all w-full sm:w-auto"
                >
                  <CalendarPlus className="w-4 h-4 text-[#FDC62B]" />
                  {isExtending
                    ? 'Ampliando contrato...'
                    : extensionPreview
                      ? `Confirmar Ampliación (+${extensionPreview.diasAdicionales} día${extensionPreview.diasAdicionales === 1 ? '' : 's'})`
                      : 'Confirmar Ampliación'}
                </button>
              </div>
            </form>
          )}

          {/* Historial de ampliaciones previas */}
          {(currentContract.ampliaciones || []).length > 0 && (
            <div className="bg-[#FFFDF5] border border-[#FDC62B]/60 rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-black text-[#1D2B4E] uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                  <CalendarPlus className="w-3.5 h-3.5 text-[#D99B00]" />
                  Ampliaciones Registradas ({currentContract.ampliaciones?.length})
                </span>
              </div>
              <div className="space-y-1.5">
                {(currentContract.ampliaciones || []).map((amp) => (
                  <div
                    key={amp.id}
                    className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-[#E5E8EE]"
                  >
                    <div>
                      <span className="font-bold text-[#1D2B4E]">
                        {amp.fechaFinAnterior ? formatDate(amp.fechaFinAnterior) : '—'} → {amp.fechaFinNueva ? formatDate(amp.fechaFinNueva) : '—'}
                      </span>
                      <span className="ml-2 text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                        +{amp.diasAdicionales}d
                      </span>
                      {amp.motivo && (
                        <p className="text-[11px] text-[#5F6672] mt-0.5">{amp.motivo}</p>
                      )}
                    </div>
                    <span className="font-mono font-bold text-emerald-700">
                      +{formatCurrency(amp.montoAdicional)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* PANEL DE CONFIGURACIÓN FLEXIBLE DE CORTES (NÚMERO DE CORTES Y FRECUENCIA EN DÍAS) */}
          {showConfigPlan && (
            <form
              onSubmit={handleApplyNewPlan}
              className="bg-linear-to-br from-[#F8FAFC] to-[#EFF6FF] border-2 border-[#1A73E8]/30 rounded-3xl p-5 space-y-4 shadow-sm animate-fadeIn"
            >
              <div className="flex items-center justify-between border-b border-[#E5E8EE] pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-[#1A73E8] text-white rounded-lg">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-[#1B1D22] uppercase tracking-wider">
                      Configuración del Plan de Cortes de Facturación
                    </h4>
                    <p className="text-[11px] text-[#747780]">
                      {perDay !== null
                        ? `La cantidad de cortes se calcula con la fecha final y la frecuencia. Tarifa diaria: ${formatCurrency(perDay)}.`
                        : `Define en cuántos cortes se divide el monto (${formatCurrency(facturadosList.length > 0 ? montoRestante : totalAmount)}) y la frecuencia en días.`}
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[#1A73E8] text-white uppercase">
                  Replanificación
                </span>
              </div>

              {/* Sección de Equipos y Unidades de Cobro Contratadas (para contratos mixtos) */}
              {(currentContract.items || []).length > 0 && (
                <div className="bg-white border border-[#E5E8EE] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-[#E5E8EE] pb-2">
                    <span className="text-xs font-black text-[#1B1D22] uppercase tracking-wider flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-[#1A73E8]" /> Equipos y Tarifas Contratadas
                    </span>
                    <span className="text-[10px] font-black uppercase text-[#1A73E8] bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                      {currentContract.items?.length} línea(s)
                    </span>
                  </div>

                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {currentContract.items?.map((item) => {
                      const isHora = item.tipoTarifa === 'HORA';
                      const currentHpd = horasPorDiaMap[item.id] ?? 8;
                      return (
                        <div
                          key={item.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 bg-gray-50 rounded-xl border border-[#E5E8EE] text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider border ${
                                  isHora
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-blue-50 text-blue-800 border-blue-200'
                                }`}
                              >
                                {isHora ? 'Tarifa hora' : 'Tarifa día'}
                              </span>
                              <span className="font-extrabold text-[#1B1D22]">
                                {formatEquipmentFullName(item.equipo, { includeCode: true })}
                              </span>
                              <span className="text-[11px] text-[#747780] font-bold">
                                ({item.cantidad || 1} un.)
                              </span>
                            </div>
                            <span className="text-[10px] text-[#747780] font-mono block">
                              Tarifa: {formatCurrency(item.precioRenta)} / {isHora ? 'hora' : 'día'}
                            </span>
                          </div>

                          {isHora ? (
                            <div className="flex items-center gap-2 self-start sm:self-auto">
                              <span className="text-[10px] font-extrabold text-amber-900 uppercase">
                                Horas/día:
                              </span>
                              <input
                                type="number"
                                min="0.5"
                                step="0.5"
                                value={currentHpd || ''}
                                onChange={(e) => handleHorasPorDiaChange(item.id, e.target.value)}
                                className="precision-input w-16 text-center font-mono font-black text-xs py-1 bg-white border-amber-300"
                              />
                              <span className="text-[10px] text-amber-800 font-bold">hrs/d</span>
                            </div>
                          ) : (
                            <span className="text-[10px] font-bold text-gray-500">
                              Día completo
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Pregunta 1: Número de cortes */}
                {perDay !== null ? <div className="bg-white border border-[#E5E8EE] rounded-2xl p-3.5 space-y-2">
                  <label className="text-xs font-black text-[#1B1D22] uppercase tracking-wider block">Cantidad automática de cortes</label>
                  <p className="text-lg font-black text-[#1A73E8]">{projectedPlan.length}</p>
                  <p className="text-xs text-[#37474F]">Cada corte cobra sus días reales. El último termina en la fecha final del contrato.</p>
                </div> : <div className="bg-white border border-[#E5E8EE] rounded-2xl p-3.5 space-y-2">
                  <label className="text-xs font-black text-[#1B1D22] uppercase tracking-wider block">
                    ¿En cuántos cortes se va a realizar?
                  </label>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={cortesInput}
                      onChange={(e) => {
                        // Permite borrar todo el campo sin forzar número fijo
                        const val = e.target.value.replace(/\D/g, '');
                        setCortesInput(val);
                      }}
                      onBlur={() => {
                        if (!cortesInput || parseInt(cortesInput, 10) < 1) {
                          setCortesInput('1');
                        }
                      }}
                      className="precision-input w-24 text-center text-sm font-black font-mono"
                      placeholder="1"
                    />
                    <span className="text-xs font-bold text-[#37474F]">
                      {planCortesCount === 1 ? 'Corte único' : 'Cortes de facturación'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[1, 2, 3, 4, 6].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setCortesInput(String(num))}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-black border transition-all cursor-pointer ${
                          planCortesCount === num
                            ? 'bg-[#1A73E8] text-white border-[#1A73E8]'
                            : 'bg-white text-[#37474F] border-[#E5E8EE] hover:bg-gray-100'
                        }`}
                      >
                        {num} {num === 1 ? 'corte' : 'cortes'}
                      </button>
                    ))}
                  </div>
                </div>}

                {/* Pregunta 2: Días por corte */}
                <div className="bg-white border border-[#E5E8EE] rounded-2xl p-3.5 space-y-2">
                  <label className="text-xs font-black text-[#1B1D22] uppercase tracking-wider block">
                    ¿Cada cuántos días se realizará la factura?
                  </label>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={diasInput}
                      onChange={(e) => {
                        // Permite borrar todo el campo sin forzar número fijo
                        const val = e.target.value.replace(/\D/g, '');
                        setDiasInput(val);
                      }}
                      onBlur={() => {
                        if (!diasInput || parseInt(diasInput, 10) < 1) {
                          setDiasInput('1');
                        }
                      }}
                      className="precision-input w-24 text-center text-sm font-black font-mono"
                      placeholder="1"
                    />
                    <span className="text-xs font-bold text-[#37474F]">
                      Días por corte
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[
                      { dias: 7, label: '7d' },
                      { dias: 15, label: '15d' },
                      { dias: 20, label: '20d' },
                      { dias: 30, label: '30d' },
                    ].map((item) => (
                      <button
                        key={item.dias}
                        type="button"
                        onClick={() => setDiasInput(String(item.dias))}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-black border transition-all cursor-pointer ${
                          planPeriodoDias === item.dias
                            ? 'bg-[#1A73E8] text-white border-[#1A73E8]'
                            : 'bg-white text-[#37474F] border-[#E5E8EE] hover:bg-gray-100'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Vista previa de los cortes proyectados con fechas y montos */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-[#1B1D22] flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#1A73E8]" />
                    Vista Previa ({projectedPlan.length} cortes · cada {planPeriodoDias} días):
                  </span>
                  <span className="font-black text-[#1A73E8] font-mono">
                    {perDay !== null
                      ? `Total pendiente: ${formatCurrency(projectedPlan.reduce((sum, corte) => sum + corte.monto, 0))}`
                      : `~${formatCurrency((facturadosList.length > 0 ? montoRestante : totalAmount) / planCortesCount)} / corte`}
                  </span>
                </div>

                <div className="border border-[#E5E8EE] rounded-xl overflow-hidden divide-y divide-[#E5E8EE] max-h-36 overflow-y-auto bg-white">
                  {projectedPlan.map((c) => (
                    <div key={c.numero} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-[10px] bg-blue-50 text-[#1A73E8] px-2 py-0.5 rounded">
                          Corte #{c.numero}
                        </span>
                        <span className="text-[#37474F] text-[11px] font-bold">
                          {formatDate(c.inicio)} → {formatDate(c.fin)} ({calendarDays(c.inicio, c.fin)} días)
                        </span>
                      </div>
                      <span className="font-mono font-black text-[#1B1D22]">
                        {formatCurrency(c.monto)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setShowConfigPlan(false)}
                  className="btn-precision-outline text-xs py-1.5 px-3"
                >
                  Cancelar
                </button>

                <button
                  type="submit"
                  disabled={isApplyingPlan}
                  className="btn-precision-primary bg-emerald-600 hover:bg-emerald-700 text-xs py-2 px-4 flex items-center gap-2 font-bold shadow-xs cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  {isApplyingPlan
                    ? 'Aplicando plan...'
                    : `Aplicar Plan (${projectedPlan.length} cortes cada ${planPeriodoDias} días)`}
                </button>
              </div>
            </form>
          )}

          {/* Listado de Cortes Proyectados / Actuales */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-black text-[#1B1D22] uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#1A73E8]" />
                Historial de Cortes Proyectados del Contrato ({cortes.length})
              </h4>
              <div className="flex flex-wrap items-center gap-3">
                {(() => {
                  const pendientes = cortes.filter(
                    (c) =>
                      c.estado === 'PENDIENTE' &&
                      !(c.facturas || []).some((f: any) => f.estado !== 'CANCELADA'),
                  );
                  const sonContiguos =
                    pendientes.length >= 2 &&
                    pendientes
                      .map((p) => cortes.findIndex((c) => c.id === p.id))
                      .every((idx, i, arr) => i === 0 || idx === arr[i - 1] + 1);
                  if (!sonContiguos) return null;
                  if (confirmingConsolidate) {
                    const suma = pendientes.reduce((s, c) => s + Number(c.monto || 0), 0);
                    return (
                      <div className="flex items-center gap-2 bg-[#FFFDF5] border border-[#FDC62B] rounded-xl px-2.5 py-1 text-[11px]">
                        <span className="font-semibold text-[#1D2B4E]">
                          ¿Unir {pendientes.length} cortes ({formatCurrency(suma)})?
                        </span>
                        <button
                          type="button"
                          disabled={isConsolidating}
                          onClick={handleConsolidatePendingCortes}
                          className="px-2 py-0.5 rounded-lg bg-[#1D2B4E] text-white font-bold hover:bg-[#14203C] cursor-pointer disabled:opacity-50"
                        >
                          {isConsolidating ? 'Uniendo...' : 'Sí, consolidar'}
                        </button>
                        <button
                          type="button"
                          disabled={isConsolidating}
                          onClick={() => setConfirmingConsolidate(false)}
                          className="px-2 py-0.5 rounded-lg border border-[#DCE2EC] bg-white text-[#5F6672] font-semibold cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    );
                  }
                  return (
                    <button
                      type="button"
                      onClick={() => setConfirmingConsolidate(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1D2B4E] hover:bg-[#14203C] text-white text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 text-[#FDC62B]" />
                      Consolidar {pendientes.length} pendientes en 1 factura
                    </button>
                  );
                })()}
                {!showConfigPlan && !isContractContado(currentContract) && (
                  <button
                    type="button"
                    onClick={() => setShowConfigPlan(true)}
                    className="text-xs text-[#1A73E8] font-bold hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5" /> Reconfigurar Cortes
                  </button>
                )}
              </div>
            </div>

            {isLoading ? (
              <div className="p-8 text-center text-xs font-bold text-[#747780]">Cargando plan de cortes...</div>
            ) : cortes.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-[#747780] bg-gray-50 rounded-2xl border border-[#E5E8EE]">
                No hay cortes de facturación proyectados. Utiliza el configurador superior para planificar los cortes.
              </div>
            ) : (
              <div className="space-y-3">
                {cortes.map((corte) => {
                  const isEditing = editingCorteId === corte.id;

                  if (isEditing) {
                    return (
                      <div
                        key={corte.id}
                        className="p-4 rounded-2xl border-2 border-[#1A73E8] bg-blue-50/40 space-y-3 shadow-md animate-fadeIn"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black text-[#1A73E8] font-mono">
                            Editando Corte #{corte.numeroCorte}
                          </span>
                          <span className="text-[10px] text-[#747780] font-bold">
                            Modifica fechas o importe
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="text-[10px] font-extrabold text-[#747780] uppercase block mb-1">
                              Fecha Inicio
                            </label>
                            <input
                              type="date"
                              value={editFechaInicio}
                              onChange={(e) => setEditFechaInicio(e.target.value)}
                              className="precision-input text-xs font-bold"
                            />
                          </div>

                          <div>
                            <label className="text-[10px] font-extrabold text-[#747780] uppercase block mb-1">
                              Fecha Fin
                            </label>
                            <input
                              type="date"
                              value={editFechaFin}
                              onChange={(e) => setEditFechaFin(e.target.value)}
                              className="precision-input text-xs font-bold"
                            />
                          </div>

                          <div>
                            <label className="text-[10px] font-extrabold text-[#747780] uppercase block mb-1">
                              Monto a Facturar (C$)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={editMonto}
                              onChange={(e) => setEditMonto(e.target.value)}
                              className="precision-input text-xs font-mono font-bold"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleCancelEditCorte}
                            className="btn-precision-outline text-xs py-1.5 px-3 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditCorte(corte.id)}
                            disabled={isSavingEdit}
                            className="btn-precision-primary bg-[#1A73E8] text-xs py-1.5 px-3 flex items-center gap-1.5 cursor-pointer font-bold"
                          >
                            <Save className="w-3.5 h-3.5" />
                            {isSavingEdit ? 'Guardando...' : 'Guardar Cambios'}
                          </button>
                        </div>
                      </div>
                    );
                  }

                  const isBilled = corte.estado === 'FACTURADO' || (corte.facturas && corte.facturas.length > 0);
                  const billingInfo = billingResumenList.find((b) => b.id === corte.id);

                  let statusBadgeText = 'Programado';
                  if (isBilled) {
                    statusBadgeText = 'Facturado';
                  } else if (billingInfo?.disponibleParaFacturar) {
                    statusBadgeText = 'Pendiente en Facturación';
                  }

                  const activeFactura = (corte.facturas || []).find((f: any) => f.estado !== 'CANCELADA') ?? corte.facturas?.[0];
                  const displayMonto = isBilled
                    ? activeFactura?.total !== undefined && activeFactura?.total !== null
                      ? Number(activeFactura.total)
                      : Number(corte.monto)
                    : (billingInfo?.monto ?? corte.monto);

                  return (
                    <div
                      key={corte.id}
                      className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                        isBilled
                          ? 'bg-emerald-50/40 border-emerald-200'
                          : 'bg-white border-[#E5E8EE] hover:border-[#1A73E8] shadow-xs'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-[#1B1D22] font-mono bg-white px-2.5 py-0.5 rounded-md border border-[#E5E8EE]">
                            Corte #{corte.numeroCorte}
                          </span>
                          {isBilled ? (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                              <Check className="w-3 h-3" /> Facturado
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-blue-100 text-blue-800 border border-blue-300 flex items-center gap-1">
                              <Clock className="w-3 h-3" /> {statusBadgeText}
                            </span>
                          )}
                        </div>

                        <div className="text-xs font-bold text-[#37474F] flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-gray-500" />
                          <span>
                            Período: <strong>{formatDate(corte.fechaInicio)}</strong> al{' '}
                            <strong>{formatDate(corte.fechaFin)}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 pt-2 sm:pt-0 border-[#E5E8EE]">
                        <div className="text-right">
                          <span className="text-[9px] font-extrabold text-[#747780] uppercase block">
                            {perDay !== null && !isBilled ? 'Monto calculado' : 'Monto de corte'}
                          </span>
                          <span className="text-base font-black font-mono text-[#1B1D22]">
                            {formatCurrency(displayMonto)}
                          </span>
                        </div>

                        {!isBilled ? (
                          <div className="flex items-center gap-2">
                            {perDay === null && (
                              <button
                                type="button"
                                onClick={() => handleStartEditCorte(corte)}
                                title="Modificar fechas o monto de este corte"
                                className="p-2 rounded-xl bg-gray-100 hover:bg-blue-50 text-[#37474F] hover:text-[#1A73E8] transition-all cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleDeleteCorte(corte.id)}
                              disabled={deletingCorteId === corte.id}
                              title="Eliminar este corte"
                              className="p-2 rounded-xl bg-gray-100 hover:bg-rose-50 text-gray-400 hover:text-rose-600 transition-all cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>

                            <span
                              className="text-xs font-bold text-[#5F6368] bg-gray-100 px-3 py-1.5 rounded-xl border border-gray-200 flex items-center gap-1.5"
                              title="La emisión de facturas y cobros se gestionan en el Módulo de Facturación"
                            >
                              <Receipt className="w-3.5 h-3.5 text-gray-400" />
                              Facturar en Módulo Facturación
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs font-extrabold text-emerald-700 bg-white px-3 py-1.5 rounded-xl border border-emerald-300 flex items-center gap-1.5">
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            Factura Emitida
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Panel para Generar Corte Personalizado (Bajo Demanda) */}
          {perDay === null && <form
            onSubmit={handleCreateManualCorte}
            className="bg-[#F8FAFC] border border-[#E5E8EE] rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#E5E8EE] pb-2">
              <span className="text-xs font-black text-[#1B1D22] uppercase tracking-wider flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#1A73E8]" /> Generar Corte Adicional / Manual
              </span>
              <span className="text-[10px] text-[#747780] font-bold">Corte Bajo Demanda</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="text-[10px] font-extrabold text-[#747780] uppercase block mb-1">
                  Fecha de Corte
                </label>
                <input
                  type="date"
                  value={fechaCorte}
                  onChange={(e) => setFechaCorte(e.target.value)}
                  className="precision-input text-xs font-bold"
                  required
                />
              </div>

              <div>
                <label className="text-[10px] font-extrabold text-[#747780] uppercase block mb-1">
                  Monto del Corte (C$ Opcional)
                </label>
                <input
                  type="number"
                  placeholder="Calculado automático"
                  value={montoManual}
                  onChange={(e) => setMontoManual(e.target.value)}
                  className="precision-input text-xs font-mono font-bold"
                />
              </div>

              <button
                type="submit"
                disabled={isCreatingManual}
                className="btn-precision-primary bg-[#1A73E8] text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
              >
                {isCreatingManual ? (
                  <span>Generando...</span>
                ) : (
                  <>
                    <Plus className="w-4 h-4" /> Crear Corte Manual
                  </>
                )}
              </button>
            </div>
          </form>}
        </div>

        {/* Footer */}
        <div className="p-4 bg-[#F8FAFC] border-t border-[#E5E8EE] flex items-center justify-between text-xs text-[#747780]">
          <span>
            Cortes registrados: <strong className="text-[#1B1D22]">{cortes.length}</strong>
          </span>
          <button onClick={onClose} className="btn-precision-outline text-xs cursor-pointer">
            Cerrar Ventana
          </button>
        </div>
      </div>
    </div>
  );
};
