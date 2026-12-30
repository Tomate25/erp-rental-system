import { LoadingState } from '../../../shared/components/LoadingState';
import { ErrorAlert } from '../../../shared/components/ErrorAlert';
import React, { useState, useEffect, useMemo } from 'react';
import type { Contract } from '../services/operations.api';
import { getContracts, getContractById, getDespachos, getRetornos, getSolicitudesDespacho, getSolicitudesRetorno, createSolicitudDespacho, scheduleSolicitudDespacho, createSolicitudRetorno, confirmarEntregaEnObra, getCanVoidOperationActas } from '../services/operations.api';
import type { SolicitudDespacho, SolicitudRetorno } from '../services/operations.api';
import { DespachoForm } from '../components/DespachoForm';
import { RetornoForm } from '../components/RetornoForm';
import { ActaEntregaPrintView } from '../components/ActaEntregaPrintView';
import { ActaRecepcionPrintView } from '../components/ActaRecepcionPrintView';
import { OperationsBoard } from '../components/OperationsBoard';
import { InTransitDispatchesSection } from '../components/InTransitDispatchesSection';
import { SwapEquipmentModal } from '../components/SwapEquipmentModal';
import { VoidOperationActaModal } from '../components/VoidOperationActaModal';
import { Truck, RotateCcw, LayoutDashboard, CheckCircle2, X, Clock, ArrowRight, AlertCircle, Package } from 'lucide-react';
import { FilterTabs } from '../../../shared/components/FilterTabs';
import { DispatchHistory, ReturnHistory } from '../components/OperationsLists';
import { getStoredUser } from '../../../shared/utils/auth-storage';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { useModuleAccess } from '../../../shared/context/ModuleAccessContext';

type OperationsTab = 'kanban' | 'transito' | 'despachos' | 'retornos';
const readTab = (): OperationsTab => {
  const value = new URLSearchParams(window.location.search).get('vista');
  return value === 'transito' || value === 'despachos' || value === 'retornos' ? value : 'kanban';
};

const getCurrentLocalDateTimeInput = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const formatDispatchDateTime = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString('es-NI', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    : '—';

export const OperationsPage: React.FC = () => {
  const { canWrite } = useModuleAccess();
  const currentUser = getStoredUser<any>();
  const userRoles: string[] = (currentUser?.roles || []).map((role: any) =>
    String(typeof role === 'string' ? role : role?.nombre || role?.rol?.nombre || '').toUpperCase(),
  );
  const canSwapEquipment =
    canWrite &&
    (Boolean(currentUser?.permisosModulosPersonalizados) ||
      userRoles.some((role) =>
        ['ADMIN', 'GERENTE', 'OPERACIONES', 'MANTENIMIENTO', 'LOGISTICA', 'BODEGA', 'SUPERVISOR'].includes(role),
      ));
  const [canVoidActas, setCanVoidActas] = useState<boolean>(() =>
    userRoles.some((role) => ['ADMIN', 'ANULAR_ACTAS'].includes(role)),
  );
  const [actaToVoid, setActaToVoid] = useState<{ type: 'despacho' | 'retorno'; record: any } | null>(null);
  const [voidSuccessNotice, setVoidSuccessNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getCanVoidOperationActas()
      .then((allowed) => {
        if (active) setCanVoidActas(allowed);
      })
      .catch(() => {
        // Mantener valor local derivado del token si falla la consulta auxiliar
      });
    return () => {
      active = false;
    };
  }, []);
  const [activeTab, setActiveTab] = useState<OperationsTab>(readTab);
  const selectTab = (tab: OperationsTab) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set('vista', tab);
    window.history.pushState({}, '', url);
  };
  useEffect(() => {
    const onPopState = () => setActiveTab(readTab());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [despachos, setDespachos] = useState<any[]>([]);
  const [retornos, setRetornos] = useState<any[]>([]);
  const [solicitudesDespacho, setSolicitudesDespacho] = useState<SolicitudDespacho[]>([]);
  const [solicitudesRetorno, setSolicitudesRetorno] = useState<SolicitudRetorno[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Vistas de Pantalla Completa (Formularios Operativos)
  const [selectedContractForDespacho, setSelectedContractForDespacho] = useState<Contract | null>(null);
  const [selectedContractForRetorno, setSelectedContractForRetorno] = useState<Contract | null>(null);
  const [selectedContractForSwap, setSelectedContractForSwap] = useState<Contract | null>(null);
  const [openingRetornoId, setOpeningRetornoId] = useState<string | null>(null);
  const [confirmingDelivery, setConfirmingDelivery] = useState<any | null>(null);
  const [deliveryDateTime, setDeliveryDateTime] = useState('');
  const [deliveryReceivedBy, setDeliveryReceivedBy] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [deliveryHorometros, setDeliveryHorometros] = useState<Record<string, string>>({});
  const [deliveryValidationError, setDeliveryValidationError] = useState<string | null>(null);
  const [isSavingDelivery, setIsSavingDelivery] = useState(false);

  const inTransitDispatches = useMemo(
    () => despachos.filter((d) => d.estadoEntrega === 'EN_TRANSITO' && !d.fechaEntregaObra),
    [despachos],
  );

  useEffect(() => {
    if (!confirmingDelivery) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSavingDelivery) {
        setConfirmingDelivery(null);
        setDeliveryValidationError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmingDelivery, isSavingDelivery]);

  const closeConfirmDeliveryModal = () => {
    if (isSavingDelivery) return;
    setConfirmingDelivery(null);
    setDeliveryValidationError(null);
  };

  const openConfirmDeliveryModal = (despacho: any) => {
    setDeliveryDateTime(getCurrentLocalDateTimeInput());
    setDeliveryReceivedBy(despacho.actaEntregaData?.recibidoPor || despacho.contrato?.cliente?.nombre || '');
    setDeliveryNotes('');
    setDeliveryValidationError(null);
    const horos: Record<string, string> = {};
    for (const it of despacho.items || []) {
      if (it.equipo?.tieneHorometro || Number(it.horometroInicial) > 0) {
        horos[it.equipoId] = String(it.horometroInicial ?? it.equipo?.horometro ?? 0);
      }
    }
    setDeliveryHorometros(horos);
    setConfirmingDelivery(despacho);
  };

  const handleConfirmDeliverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmingDelivery) return;

    const selectedDate = deliveryDateTime ? new Date(deliveryDateTime) : new Date();
    if (Number.isNaN(selectedDate.getTime())) {
      setDeliveryValidationError('Ingresa una fecha y hora de entrega válida.');
      return;
    }

    let finalDeliveryIso = selectedDate.toISOString();
    if (confirmingDelivery.fechaDespacho) {
      const dispatchMs = new Date(confirmingDelivery.fechaDespacho).getTime();
      const selectedMs = selectedDate.getTime();
      if (!Number.isNaN(dispatchMs)) {
        if (Math.floor(selectedMs / 60000) < Math.floor(dispatchMs / 60000)) {
          setDeliveryValidationError(
            `La fecha y hora de entrega en obra no puede ser anterior a la salida de patio (${formatDispatchDateTime(confirmingDelivery.fechaDespacho)}).`,
          );
          return;
        }
        if (selectedMs < dispatchMs) {
          finalDeliveryIso = new Date(dispatchMs).toISOString();
        }
      }
    }

    setDeliveryValidationError(null);
    setIsSavingDelivery(true);
    setError(null);
    try {
      const horometrosEntrega = Object.entries(deliveryHorometros)
        .filter(([, val]) => val !== '' && !Number.isNaN(Number(val)))
        .map(([equipoId, val]) => ({ equipoId, horometroEntrega: Number(val) }));
      await confirmarEntregaEnObra(confirmingDelivery.id, {
        fechaEntregaObra: finalDeliveryIso,
        recibidoPor: deliveryReceivedBy.trim() || undefined,
        observaciones: deliveryNotes.trim() || undefined,
        horometrosEntrega: horometrosEntrega.length > 0 ? horometrosEntrega : undefined,
      });
      setConfirmingDelivery(null);
      setDeliveryValidationError(null);
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'No se pudo confirmar la entrega en obra.');
    } finally {
      setIsSavingDelivery(false);
    }
  };

  // Vistas de Impresión Oficial de Actas
  const [selectedForActaEntrega, setSelectedForActaEntrega] = useState<any | null>(null);
  const [selectedForActaRecepcion, setSelectedForActaRecepcion] = useState<any | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [cData, dData, rData, sData, srData] = await Promise.all([
        getContracts({ excludeHistorical: true }),
        getDespachos(),
        getRetornos(),
        getSolicitudesDespacho(),
        getSolicitudesRetorno().catch(() => []),
      ]);
      setContracts(cData);
      setDespachos(dData);
      setRetornos(rData);
      setSolicitudesDespacho(sData);
      setSolicitudesRetorno(srData || []);
    } catch {
      setError('Error al cargar la información operativa');
    } finally {
      setIsLoading(false);
    }
  };

  // Cálculo en tiempo real de unidades pendientes de retornar por cada contrato
  const pendingUnitsByContract = useMemo(() => {
    const map = new Map<string, number>();

    // 1. Recorrer todos los despachos para mapear salidas por contrato y equipo
    const salidasPorContrato = new Map<string, Map<string, number>>();
    for (const d of despachos) {
      const cId = d.contratoId || d.contrato?.id;
      if (!cId) continue;
      if (!salidasPorContrato.has(cId)) {
        salidasPorContrato.set(cId, new Map<string, number>());
      }
      const eqMap = salidasPorContrato.get(cId)!;
      for (const it of d.items || []) {
        const eqId = it.equipoId || it.equipo?.id || (it as any).equipo_id;
        if (eqId) {
          eqMap.set(eqId, (eqMap.get(eqId) || 0) + (Number(it.cantidad) || 1));
        }
      }
    }

    // 2. Descontar las devoluciones registradas (unidades retornadas y perdidas)
    for (const r of retornos) {
      const cId = r.contratoId || r.contrato?.id;
      if (!cId || !salidasPorContrato.has(cId)) continue;
      const eqMap = salidasPorContrato.get(cId)!;
      for (const it of r.items || []) {
        const eqId = it.equipoId || it.equipo?.id || (it as any).equipo_id;
        if (eqId && eqMap.has(eqId)) {
          const retCount = (Number(it.cantidadRetornada) || 0) + (Number(it.cantidadPerdida) || 0);
          eqMap.set(eqId, Math.max(0, (eqMap.get(eqId) || 0) - retCount));
        }
      }
    }

    // 3. Consolidar el total de unidades pendientes de retorno por contrato
    for (const [cId, eqMap] of salidasPorContrato.entries()) {
      let totalPendiente = 0;
      for (const cant of eqMap.values()) {
        totalPendiente += cant;
      }
      map.set(cId, totalPendiente);
    }

    return map;
  }, [despachos, retornos]);

  const openSwapByContractId = async (contractId: string) => {
    const existing = contracts.find((c) => c.id === contractId);
    if (existing?.items?.length) {
      setSelectedContractForSwap(existing);
      return;
    }
    try {
      const fullContract = await getContractById(contractId);
      setSelectedContractForSwap(fullContract);
    } catch {
      setError('No se pudo cargar el detalle del contrato para sustituir el equipo.');
    }
  };

  useEffect(() => {
    loadData();
  }, []);



  const programarSalida = async (contract: Contract, fecha: string, hora?: string) => {
    let fechaProgramada: string;
    if (fecha.includes('T')) {
      fechaProgramada = new Date(fecha).toISOString();
    } else if (hora && hora.trim()) {
      fechaProgramada = new Date(`${fecha}T${hora.trim()}:00`).toISOString();
    } else {
      fechaProgramada = `${fecha}T12:00:00.000Z`;
    }
    const solicitud = solicitudesDespacho.find(s =>
      s.contratoId === contract.id && !['COMPLETADA', 'CANCELADA', 'RECHAZADA'].includes(s.estado)
    );
    if (solicitud) await scheduleSolicitudDespacho(solicitud.id, fechaProgramada);
    else await createSolicitudDespacho({ contratoId: contract.id, fechaProgramada });
    await loadData();
  };

  const programarRetorno = async (contract: Contract, fecha: string, hora?: string) => {
    let fechaProgramada: string;
    if (fecha.includes('T')) {
      fechaProgramada = new Date(fecha).toISOString();
    } else if (hora && hora.trim()) {
      fechaProgramada = new Date(`${fecha}T${hora.trim()}:00`).toISOString();
    } else {
      fechaProgramada = `${fecha}T12:00:00.000Z`;
    }
    await createSolicitudRetorno({ contratoId: contract.id, fechaProgramada });
    await loadData();
  };

  const openRetorno = async (contractId: string) => {
    setOpeningRetornoId(contractId);
    setError(null);
    try {
      const contract = await getContractById(contractId);
      const pendientes = new Map<string, number>();
      for (const despacho of contract.despachos || []) {
        for (const item of despacho.items || []) {
          const eqId = item.equipoId || item.equipo?.id || (item as any).equipo_id;
          if (eqId) {
            pendientes.set(eqId, (pendientes.get(eqId) || 0) + Number(item.cantidad || 1));
          }
        }
      }
      for (const devolucion of contract.devoluciones || []) {
        for (const item of devolucion.items || []) {
          const eqId = item.equipoId || item.equipo?.id || (item as any).equipo_id;
          if (eqId) {
            pendientes.set(
              eqId,
              (pendientes.get(eqId) || 0) -
                Number(item.cantidadRetornada || 0) -
                Number(item.cantidadPerdida || 0),
            );
          }
        }
      }
      const items = (contract.items || [])
        .filter((item) => {
          const eqId = item.equipoId || item.equipo?.id || (item as any).equipo_id;
          return eqId && (pendientes.get(eqId) || 0) > 0;
        })
        .map((item) => {
          const eqId = item.equipoId || item.equipo?.id || (item as any).equipo_id;
          return { ...item, cantidad: pendientes.get(eqId)! };
        });
      if (items.length === 0) {
        setError('Este contrato no tiene equipos despachados pendientes de retorno.');
        return;
      }
      setSelectedContractForRetorno({ ...contract, items });
    } catch {
      setError('No se pudo cargar el contrato y sus equipos para registrar el retorno.');
    } finally {
      setOpeningRetornoId(null);
    }
  };

  // 1. Vista Pantalla Completa: Formulario Orden de Entrega (Despacho)
  if (selectedContractForDespacho) {
    const contractDespachos = despachos.filter(
      (d: any) => d.contratoId === selectedContractForDespacho.id || d.contrato?.id === selectedContractForDespacho.id
    );
    const enrichedContract = {
      ...selectedContractForDespacho,
      despachos: contractDespachos
    };
    return (
      <DespachoForm
        contract={enrichedContract}
        onBack={() => setSelectedContractForDespacho(null)}
        onSuccess={(result: any) => {
          const currentContract = selectedContractForDespacho;
          setSelectedContractForDespacho(null);
          loadData();
          setSelectedForActaEntrega({
            despacho: result?.despacho || result,
            contrato: currentContract,
            actaData: result?.actaData
          });
        }}
      />
    );
  }

  // 2. Vista Pantalla Completa: Formulario Orden de Retorno
  if (selectedContractForRetorno) {
    return (
      <RetornoForm
        contract={selectedContractForRetorno}
        onBack={() => setSelectedContractForRetorno(null)}
        onSuccess={(createdRetorno) => {
          const currentContract = selectedContractForRetorno;
          setSelectedContractForRetorno(null);
          loadData();
          setSelectedForActaRecepcion({ retorno: createdRetorno, contrato: currentContract });
        }}
      />
    );
  }

  // 3. Vista Impresión Acta de Entrega
  if (selectedForActaEntrega) {
    return (
      <ActaEntregaPrintView
        despacho={selectedForActaEntrega.despacho}
        contrato={selectedForActaEntrega.contrato}
        actaData={selectedForActaEntrega.actaData}
        onBack={() => setSelectedForActaEntrega(null)}
      />
    );
  }

  // 4. Vista Impresión Acta de Recepción
  if (selectedForActaRecepcion) {
    return (
      <ActaRecepcionPrintView
        retorno={selectedForActaRecepcion.retorno}
        contrato={selectedForActaRecepcion.contrato}
        onBack={() => setSelectedForActaRecepcion(null)}
      />
    );
  }

  return (
    <div className="space-y-4 animate-fadeIn font-sans w-full">
      
      {/* Header del Módulo Operativo */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#DCE2EC] pb-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-[#1D2B4E] text-[#FDC62B] shadow-2xs">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#1D2B4E] tracking-tight">
              Operaciones, Despachos y Retornos
            </h2>
            <p className="text-xs text-[#686B76]">
              Control operativo de patio, seguimiento en ruta y actas de entrega/recepción
            </p>
          </div>
        </div>
      </div>

      <FilterTabs<OperationsTab> label="Vistas de operaciones" value={activeTab} onChange={selectTab} options={[
        { value: 'kanban', label: 'Control', icon: LayoutDashboard },
        { value: 'transito', label: 'En tránsito', count: inTransitDispatches.length, icon: Clock },
        { value: 'despachos', label: 'Despachos', count: despachos.length, icon: Truck },
        { value: 'retornos', label: 'Retornos', count: retornos.length, icon: RotateCcw },
      ]} />

      {/* Loading state */}
      {isLoading ? (
        <LoadingState message="Cargando flujo operativo..." />
      ) : (
        <>
          {error && <ErrorAlert message={error} />}
          {voidSuccessNotice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-900">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{voidSuccessNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setVoidSuccessNotice(null)}
                className="p-1 text-emerald-700 hover:bg-emerald-100 rounded cursor-pointer"
                title="Cerrar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {/* TAB 0: TABLERO KANBAN DE AGENDA OPERATIVA DE PATIO */}
          {activeTab === 'kanban' && (
            <div className="space-y-4">
              {inTransitDispatches.length > 0 && (
                <div className="rounded-xl border border-[#FDC62B] bg-[#FFFDF5] px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0 text-xs">
                    <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[#FDC62B] shrink-0" />
                    <p className="text-[#1D2B4E] font-semibold truncate">
                      <span className="tabular-nums">{inTransitDispatches.length}</span>{' '}
                      {inTransitDispatches.length === 1 ? 'despacho' : 'despachos'} en tránsito a obra{' '}
                      <span className="font-normal text-[#686B76]">
                        — Cobro pausado hasta confirmar llegada
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab('transito')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-semibold transition-colors shrink-0 cursor-pointer"
                  >
                    Ir a En tránsito
                    <ArrowRight aria-hidden="true" className="w-3.5 h-3.5 text-[#FDC62B]" />
                  </button>
                </div>
              )}

              <OperationsBoard
                contracts={contracts}
                despachos={despachos}
                retornos={retornos}
                solicitudesDespacho={solicitudesDespacho}
                solicitudesRetorno={solicitudesRetorno}
                onScheduleDespacho={programarSalida}
                onScheduleRetorno={programarRetorno}
                onProcessDespacho={(contract) => setSelectedContractForDespacho(contract)}
                onProcessRetorno={(contract) => void openRetorno(contract.id)}
                onSwapEquipment={canSwapEquipment ? (contract) => void openSwapByContractId(contract.id) : undefined}
              />
            </div>
          )}

          {activeTab === 'transito' && (
            <InTransitDispatchesSection
              dispatches={inTransitDispatches}
              canWrite={canWrite}
              onConfirmDelivery={openConfirmDeliveryModal}
              onPrintActa={(d) => setSelectedForActaEntrega({ despacho: d, contrato: d.contrato })}
            />
          )}


          {activeTab === 'despachos' && <DispatchHistory
            despachos={despachos} pendingUnitsByContract={pendingUnitsByContract}
            openingRetornoId={openingRetornoId} onOpenRetorno={id => void openRetorno(id)}
            onOpenSwap={canSwapEquipment ? id => void openSwapByContractId(id) : undefined}
            onConfirmDelivery={d => openConfirmDeliveryModal(d)}
            onPrint={d => setSelectedForActaEntrega({ despacho: d, contrato: d.contrato })}
            onVoid={canVoidActas ? d => setActaToVoid({ type: 'despacho', record: d }) : undefined} />}
          {activeTab === 'retornos' && <ReturnHistory
            retornos={retornos}
            onPrint={r => setSelectedForActaRecepcion({ retorno: r, contrato: r.contrato })}
            onVoid={canVoidActas ? r => setActaToVoid({ type: 'retorno', record: r }) : undefined} />}
        </>
      )}

      {confirmingDelivery && (
        <div
          className="fixed inset-0 z-50 bg-[#0F182E]/50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
          onClick={closeConfirmDeliveryModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-delivery-modal-title"
            className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 px-5 py-4 bg-[#1D2B4E] text-white border-b-2 border-[#FDC62B] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 id="confirm-delivery-modal-title" className="text-sm font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#FDC62B] shrink-0" />
                  Confirmar Entrega en Obra
                </h3>
                <p className="text-[11px] text-slate-300 truncate">
                  {confirmingDelivery.codigo} · {confirmingDelivery.contrato?.codigo} ({confirmingDelivery.contrato?.cliente?.nombre})
                </p>
              </div>
              <button
                type="button"
                onClick={closeConfirmDeliveryModal}
                disabled={isSavingDelivery}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmDeliverySubmit} className="p-5 space-y-4 text-xs">
              {/* Resumen compacto de salida de patio y equipos que activan cobro */}
              <div className="rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-[#686B76] inline-flex items-center gap-1.5">
                    <Clock aria-hidden="true" className="w-3.5 h-3.5 text-[#1D2B4E]" />
                    Salida de patio
                  </span>
                  <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums">
                    {formatDispatchDateTime(confirmingDelivery.fechaDespacho)}
                  </span>
                </div>

                {(confirmingDelivery.items || []).length > 0 && (
                  <div className="pt-2 border-t border-[#E5E8EE] space-y-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] inline-flex items-center gap-1.5">
                      <Package aria-hidden="true" className="w-3.5 h-3.5 text-[#1D2B4E]" />
                      Equipos que activarán cobro ({(confirmingDelivery.items || []).length})
                    </span>
                    <ul className="space-y-1">
                      {(confirmingDelivery.items || []).map((it: any, index: number) => (
                        <li key={it.id || index} className="flex items-baseline gap-1.5 text-[11px] text-[#1D2B4E]">
                          <span className="font-mono font-semibold tabular-nums text-[#686B76] shrink-0">
                            {Number(it.cantidad) || 1}x
                          </span>
                          <span className="truncate">
                            {formatEquipmentFullName(it.equipo, { includeCode: true, fallback: 'Equipo' })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <p className="text-[#686B76] leading-relaxed">
                A partir de la <strong className="text-[#1D2B4E]">fecha y hora exacta de entrega en obra</strong> comenzará a correr el cobro de renta y el cálculo de horas.
              </p>

              {deliveryValidationError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700"
                >
                  <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{deliveryValidationError}</span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="delivery-datetime-input" className="block text-[11px] font-semibold text-[#1D2B4E]">
                    Fecha y hora de llegada / entrega en obra *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setDeliveryDateTime(getCurrentLocalDateTimeInput());
                      setDeliveryValidationError(null);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2F8] hover:bg-[#DCE2EC] text-[11px] font-semibold text-[#1D2B4E] transition-colors cursor-pointer"
                  >
                    <Clock aria-hidden="true" className="w-3 h-3" />
                    Usar ahora
                  </button>
                </div>
                <input
                  id="delivery-datetime-input"
                  type="datetime-local"
                  required
                  aria-invalid={Boolean(deliveryValidationError)}
                  value={deliveryDateTime}
                  onChange={(e) => {
                    setDeliveryDateTime(e.target.value);
                    if (deliveryValidationError) setDeliveryValidationError(null);
                  }}
                  className="precision-input text-xs font-mono tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="delivery-received-by-input" className="block text-[11px] font-semibold text-[#1D2B4E] mb-1">
                  Recibido en obra por *
                </label>
                <input
                  id="delivery-received-by-input"
                  type="text"
                  required
                  value={deliveryReceivedBy}
                  onChange={(e) => setDeliveryReceivedBy(e.target.value)}
                  placeholder="Nombre del ingeniero, residente o bodeguero en obra"
                  className="precision-input text-xs"
                />
              </div>

              {Object.keys(deliveryHorometros).length > 0 && (
                <div className="space-y-2 p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                  <span className="text-[11px] font-semibold text-[#1D2B4E] block">
                    Horómetro de inicio en obra (opcional)
                  </span>
                  {(confirmingDelivery.items || [])
                    .filter((it: any) => deliveryHorometros[it.equipoId] !== undefined)
                    .map((it: any) => (
                      <div key={it.equipoId} className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#686B76] truncate flex-1">
                          {formatEquipmentFullName(it.equipo, { includeCode: true })}
                        </span>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          value={deliveryHorometros[it.equipoId] ?? ''}
                          onChange={(e) =>
                            setDeliveryHorometros((prev) => ({
                              ...prev,
                              [it.equipoId]: e.target.value,
                            }))
                          }
                          className="precision-input w-28 py-1 text-xs font-mono text-right tabular-nums"
                        />
                      </div>
                    ))}
                </div>
              )}

              <div>
                <label htmlFor="delivery-notes-input" className="block text-[11px] font-semibold text-[#1D2B4E] mb-1">
                  Observaciones de entrega (opcional)
                </label>
                <textarea
                  id="delivery-notes-input"
                  rows={2}
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  placeholder="Ej. Equipo descargado en frente norte, operando normal..."
                  className="precision-input text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
                <button
                  type="button"
                  onClick={closeConfirmDeliveryModal}
                  disabled={isSavingDelivery}
                  className="btn-precision-outline text-xs py-2 px-4 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingDelivery}
                  className="btn-precision-primary text-xs py-2 px-4 cursor-pointer"
                >
                  {isSavingDelivery ? 'Confirmando...' : 'Confirmar entrega e iniciar cobro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedContractForSwap && (
        <SwapEquipmentModal
          contract={selectedContractForSwap}
          onClose={() => setSelectedContractForSwap(null)}
          onSuccess={async (res) => {
            setSelectedContractForSwap(null);
            await loadData();
            if (res?.despacho) {
              setSelectedForActaEntrega({
                despacho: res.despacho,
                contrato: selectedContractForSwap,
              });
            }
          }}
        />
      )}

      {actaToVoid && (
        <VoidOperationActaModal
          type={actaToVoid.type}
          record={actaToVoid.record}
          onClose={() => setActaToVoid(null)}
          onSuccess={async (message) => {
            setActaToVoid(null);
            setVoidSuccessNotice(message);
            await loadData();
          }}
        />
      )}

    </div>
  );
};

