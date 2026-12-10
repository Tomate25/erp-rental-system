import { LoadingState } from '../../../shared/components/LoadingState';
import { ErrorAlert } from '../../../shared/components/ErrorAlert';
import React, { useState, useEffect, useMemo } from 'react';
import type { Contract } from '../services/operations.api';
import { getContracts, getContractById, getDespachos, getRetornos, getSolicitudesDespacho, getSolicitudesRetorno, createSolicitudDespacho, scheduleSolicitudDespacho, createSolicitudRetorno, confirmarEntregaEnObra } from '../services/operations.api';
import type { SolicitudDespacho, SolicitudRetorno } from '../services/operations.api';
import { DespachoForm } from '../components/DespachoForm';
import { RetornoForm } from '../components/RetornoForm';
import { ActaEntregaPrintView } from '../components/ActaEntregaPrintView';
import { ActaRecepcionPrintView } from '../components/ActaRecepcionPrintView';
import { OperationsBoard } from '../components/OperationsBoard';
import { SwapEquipmentModal } from '../components/SwapEquipmentModal';
import { Truck, RotateCcw, LayoutDashboard, CheckCircle2, X } from 'lucide-react';
import { FilterTabs } from '../../../shared/components/FilterTabs';
import { DispatchHistory, ReturnHistory } from '../components/OperationsLists';
import { getStoredUser } from '../../../shared/utils/auth-storage';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { useModuleAccess } from '../../../shared/context/ModuleAccessContext';

type OperationsTab = 'kanban' | 'despachos' | 'retornos';
const readTab = (): OperationsTab => {
  const value = new URLSearchParams(window.location.search).get('vista');
  return value === 'despachos' || value === 'retornos' ? value : 'kanban';
};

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
  const [isSavingDelivery, setIsSavingDelivery] = useState(false);

  const openConfirmDeliveryModal = (despacho: any) => {
    const now = new Date();
    const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setDeliveryDateTime(localIso);
    setDeliveryReceivedBy(despacho.actaEntregaData?.recibidoPor || despacho.contrato?.cliente?.nombre || '');
    setDeliveryNotes('');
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
    setIsSavingDelivery(true);
    setError(null);
    try {
      const horometrosEntrega = Object.entries(deliveryHorometros)
        .filter(([, val]) => val !== '' && !Number.isNaN(Number(val)))
        .map(([equipoId, val]) => ({ equipoId, horometroEntrega: Number(val) }));
      await confirmarEntregaEnObra(confirmingDelivery.id, {
        fechaEntregaObra: deliveryDateTime ? new Date(deliveryDateTime).toISOString() : new Date().toISOString(),
        recibidoPor: deliveryReceivedBy.trim() || undefined,
        observaciones: deliveryNotes.trim() || undefined,
        horometrosEntrega: horometrosEntrega.length > 0 ? horometrosEntrega : undefined,
      });
      setConfirmingDelivery(null);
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
        getContracts(),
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
    } else if (hora) {
      fechaProgramada = new Date(`${fecha}T${hora}:00`).toISOString();
    } else {
      fechaProgramada = new Date(`${fecha}T12:00:00`).toISOString();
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
    } else if (hora) {
      fechaProgramada = new Date(`${fecha}T${hora}:00`).toISOString();
    } else {
      fechaProgramada = new Date(`${fecha}T12:00:00`).toISOString();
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-precision-neutral-border pb-3">
        <div className="flex items-center gap-3.5">
          <div className="p-3 rounded-2xl bg-precision-primary text-white shadow-md shadow-precision-primary/20">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-black text-precision-neutral-dark tracking-tight">Operaciones, Despachos y Retornos</h2>
          </div>
        </div>
      </div>

      <FilterTabs<OperationsTab> label="Vistas de operaciones" value={activeTab} onChange={selectTab} options={[
        { value: 'kanban', label: 'Control', icon: LayoutDashboard },
        { value: 'despachos', label: 'Despachos', count: despachos.length, icon: Truck },
        { value: 'retornos', label: 'Retornos', count: retornos.length, icon: RotateCcw },
      ]} />

      {/* Loading state */}
      {isLoading ? (
        <LoadingState message="Cargando flujo operativo..." />
      ) : (
        <>
          {error && <ErrorAlert message={error} />}
          {/* TAB 0: TABLERO KANBAN DE AGENDA OPERATIVA DE PATIO */}
          {activeTab === 'kanban' && (
            <div className="space-y-4">
              {(() => {
                const inTransitDispatches = despachos.filter(
                  (d) => d.estadoEntrega === 'EN_TRANSITO' && !d.fechaEntregaObra,
                );
                if (inTransitDispatches.length === 0) return null;
                return (
                  <div className="rounded-2xl border border-[#FDC62B] bg-[#FFFDF5] p-4 shadow-xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1D2B4E]">
                          Equipos en tránsito a obra ({inTransitDispatches.length}) — Cobro pausado hasta confirmar llegada
                        </h3>
                        <p className="text-[11px] text-[#6E6E6E]">
                          Confirma la hora exacta de entrega en obra para activar el reloj de cobro y control de horas.
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {inTransitDispatches.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white border border-[#DCE2EC]"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#1D2B4E] truncate">
                              {d.contrato?.codigo || 'Contrato'} · {d.contrato?.cliente?.nombre || 'Cliente'}
                            </p>
                            <p className="text-[11px] text-[#6E6E6E] truncate">
                              Acta {d.codigo || '—'} · Salida patio:{' '}
                              {d.fechaDespacho ? new Date(d.fechaDespacho).toLocaleString('es-NI', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }) : '—'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => openConfirmDeliveryModal(d)}
                            className="btn-precision-primary text-xs py-1.5 px-3 shrink-0 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#FDC62B]" />
                            Confirmar en obra
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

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


          {activeTab === 'despachos' && <DispatchHistory
            despachos={despachos} pendingUnitsByContract={pendingUnitsByContract}
            openingRetornoId={openingRetornoId} onOpenRetorno={id => void openRetorno(id)}
            onOpenSwap={canSwapEquipment ? id => void openSwapByContractId(id) : undefined}
            onConfirmDelivery={d => openConfirmDeliveryModal(d)}
            onPrint={d => setSelectedForActaEntrega({ despacho: d, contrato: d.contrato })} />}
          {activeTab === 'retornos' && <ReturnHistory
            retornos={retornos}
            onPrint={r => setSelectedForActaRecepcion({ retorno: r, contrato: r.contrato })} />}
        </>
      )}

      {confirmingDelivery && (
        <div
          className="fixed inset-0 z-50 bg-[#0F182E]/50 flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setConfirmingDelivery(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#DCE2EC] shadow-2xl max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1D2B4E] text-white border-b-2 border-[#FDC62B] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#FDC62B]" />
                  Confirmar Entrega en Obra
                </h3>
                <p className="text-[11px] text-slate-300">
                  {confirmingDelivery.codigo} · {confirmingDelivery.contrato?.codigo} ({confirmingDelivery.contrato?.cliente?.nombre})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmingDelivery(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmDeliverySubmit} className="p-5 space-y-4 text-xs">
              <p className="text-[#6E6E6E] leading-relaxed">
                A partir de la <strong>fecha y hora exacta de entrega en obra</strong> comenzará a correr el cobro de renta y el cálculo de horas.
              </p>

              <div>
                <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">
                  Fecha y hora de llegada / entrega en obra *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={deliveryDateTime}
                  onChange={(e) => setDeliveryDateTime(e.target.value)}
                  className="precision-input text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">
                  Recibido en obra por *
                </label>
                <input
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
                  <span className="text-[11px] font-bold text-[#1D2B4E] block">
                    Horómetro de inicio en obra (confirmar lectura)
                  </span>
                  {(confirmingDelivery.items || [])
                    .filter((it: any) => deliveryHorometros[it.equipoId] !== undefined)
                    .map((it: any) => (
                      <div key={it.equipoId} className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#37474F] truncate flex-1">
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
                          className="precision-input w-28 py-1 text-xs font-mono text-right"
                        />
                      </div>
                    ))}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-[#1D2B4E] mb-1">
                  Observaciones de entrega (opcional)
                </label>
                <textarea
                  rows={2}
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  placeholder="Ej. Equipo descargado en frente norte, operando normal..."
                  className="precision-input text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E9F0]">
                <button
                  type="button"
                  onClick={() => setConfirmingDelivery(null)}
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

    </div>
  );
};

