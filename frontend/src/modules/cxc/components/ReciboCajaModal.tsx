import React, { useState, useEffect, useMemo } from 'react';
import type { DocumentoCarteraItem, MonedaTipo } from '../types/cxc.types';
import { cxcApi } from '../services/cxc.api';
import { CxcClientPicker } from './CxcClientPicker';
import { numberingApi } from '../../numbering/services/numbering.api';
import {
  CUENTAS_BANCARIAS_BM,
  resolveCuentaDestinoLabel,
} from '../../../shared/constants/bank-accounts';
import {
  X,
  Check,
  AlertCircle,
  ShieldCheck,
  Info,
  Receipt,
  Loader2,
  BookOpen,
  Layers,
  ListChecks,
} from 'lucide-react';

interface ReciboCajaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  clientes: Array<{ id: string; nombre: string; rfc: string }>;
  moneda: MonedaTipo;
  tipoCambioBcn: number;
}

type MetodoPagoTipo = 'TRANSFERENCIA' | 'EFECTIVO' | 'CHEQUE' | 'TARJETA' | 'ANTICIPO';

const DEFAULT_BANCO = '110201 - LA FISE 750-100-489';
const DEFAULT_CAJA = '110101 - CAJA GENERAL';

const round2 = (val: number): number => Math.round((Number(val) || 0) * 100) / 100;

const formatCordobas = (valor: number): string =>
  `C$ ${Number(valor || 0).toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatFecha = (fecha?: string | null): string => {
  if (!fecha) return '—';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-NI', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

const normalizeErrorMessage = (err: any, fallback: string): string => {
  const msg = err?.response?.data?.message ?? err?.message;
  if (Array.isArray(msg)) return msg.join(' · ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
};

const getTipoDocLabel = (tipo: DocumentoCarteraItem['tipoDocumento']): string => {
  switch (tipo) {
    case 'FACTURA':
      return 'Factura';
    case 'NOTA_DEBITO':
      return 'Nota Débito';
    case 'CUOTA_ARREGLO':
      return 'Cuota Arreglo';
    default:
      return tipo;
  }
};

export const ReciboCajaModal: React.FC<ReciboCajaModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  clientes,
  moneda: _moneda,
  tipoCambioBcn,
}) => {
  const [clienteId, setClienteId] = useState('');
  const [sucursales, setSucursales] = useState<Array<{ id: string; nombre: string; codigo: string }>>([]);
  const [sucursalId, setSucursalId] = useState('');
  const [fechaEmision, setFechaEmision] = useState(() => new Date().toISOString().slice(0, 10));
  const [metodoPago, setMetodoPago] = useState<MetodoPagoTipo>('TRANSFERENCIA');
  const [banco, setBanco] = useState(DEFAULT_BANCO);
  const [numeroReferencia, setNumeroReferencia] = useState('');
  const [montoEfectivoBancos, setMontoEfectivoBancos] = useState<number>(0);
  const [montoRetencionIr, setMontoRetencionIr] = useState<number>(0);
  const [noConstanciaRetIr, setNoConstanciaRetIr] = useState('');
  const [montoRetencionImi, setMontoRetencionImi] = useState<number>(0);
  const [noConstanciaRetImi, setNoConstanciaRetImi] = useState('');
  const [otrasRetenciones, setOtrasRetenciones] = useState<number>(0);
  const [concepto, setConcepto] = useState('');

  // Aplicación FIFO vs Manual
  const [aplicarAutoFifo, setAplicarAutoFifo] = useState<boolean>(true);
  const [documentosPendientes, setDocumentosPendientes] = useState<DocumentoCarteraItem[]>([]);
  const [montosManuales, setMontosManuales] = useState<Record<string, number>>({});
  const [saldoTotalPendiente, setSaldoTotalPendiente] = useState<number>(0);
  const [esRetenedorCliente, setEsRetenedorCliente] = useState<boolean>(false);
  const [cargandoCartera, setCargandoCartera] = useState<boolean>(false);

  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cargar sucursales una sola vez
  useEffect(() => {
    let mounted = true;
    numberingApi
      .getSucursales()
      .then((data) => {
        if (mounted && Array.isArray(data) && data.length > 0) {
          setSucursales(data);
          setSucursalId((prev) => prev || data[0].id);
        }
      })
      .catch((err) => {
        console.warn('Error al cargar sucursales:', err);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Reset limpio cada vez que se abre el modal
  useEffect(() => {
    if (!isOpen) return;
    setClienteId('');
    setSucursalId(sucursales[0]?.id || '');
    setFechaEmision(new Date().toISOString().slice(0, 10));
    setMetodoPago('TRANSFERENCIA');
    setBanco(DEFAULT_BANCO);
    setNumeroReferencia('');
    setMontoEfectivoBancos(0);
    setMontoRetencionIr(0);
    setNoConstanciaRetIr('');
    setMontoRetencionImi(0);
    setNoConstanciaRetImi('');
    setOtrasRetenciones(0);
    setConcepto('');
    setAplicarAutoFifo(true);
    setDocumentosPendientes([]);
    setMontosManuales({});
    setSaldoTotalPendiente(0);
    setEsRetenedorCliente(false);
    setCargandoCartera(false);
    setError(null);
  }, [isOpen, sucursales]);

  // Cierre con Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !guardando) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, guardando, onClose]);

  // Consultar documentos pendientes reales del cliente al seleccionarlo
  useEffect(() => {
    if (!isOpen || !clienteId) {
      setDocumentosPendientes([]);
      setMontosManuales({});
      setSaldoTotalPendiente(0);
      setEsRetenedorCliente(false);
      return;
    }

    let active = true;
    const cargarCartera = async () => {
      setCargandoCartera(true);
      setMontosManuales({});
      try {
        const [antRes, ecRes] = await Promise.allSettled([
          cxcApi.getAntiguedad({ clienteId, monedaVisualizacion: 'NIO' }),
          cxcApi.getEstadoCuenta(clienteId, { moneda: 'NIO' }),
        ]);

        if (!active) return;

        let docs: DocumentoCarteraItem[] = [];
        let saldoTotal = 0;

        if (antRes.status === 'fulfilled' && antRes.value) {
          const grupo =
            antRes.value.clientes.find((c) => c.clienteId === clienteId) ||
            antRes.value.clientes[0];
          if (grupo) {
            docs = (grupo.documentos || [])
              .filter((d) => Number(d.saldoPendienteCordobas) > 0.009)
              .sort(
                (a, b) =>
                  new Date(a.fechaVence).getTime() - new Date(b.fechaVence).getTime(),
              );
            saldoTotal =
              Number(grupo.saldoTotalCordobas) ||
              docs.reduce((acc, d) => acc + Number(d.saldoPendienteCordobas || 0), 0);
          }
        }

        if (ecRes.status === 'fulfilled' && ecRes.value) {
          setEsRetenedorCliente(Boolean(ecRes.value.cliente?.esRetenedor));
          if (saldoTotal === 0 && Number(ecRes.value.resumen?.saldoActualCordobas) > 0) {
            saldoTotal = Number(ecRes.value.resumen.saldoActualCordobas);
          }
        } else {
          setEsRetenedorCliente(false);
        }

        setDocumentosPendientes(docs);
        setSaldoTotalPendiente(round2(saldoTotal));
      } catch {
        if (!active) return;
        setDocumentosPendientes([]);
        setSaldoTotalPendiente(0);
        setEsRetenedorCliente(false);
      } finally {
        if (active) setCargandoCartera(false);
      }
    };

    cargarCartera();
    return () => {
      active = false;
    };
  }, [clienteId, isOpen]);

  // Totales de liquidación
  const totalLiquidado = round2(
    (montoEfectivoBancos || 0) +
      (montoRetencionIr || 0) +
      (montoRetencionImi || 0) +
      (otrasRetenciones || 0),
  );

  // Aplicaciones manuales seleccionadas
  const aplicacionesManuales = useMemo(() => {
    return documentosPendientes
      .map((doc) => {
        const monto = round2(montosManuales[doc.id] || 0);
        return {
          tipoDocumento: doc.tipoDocumento,
          documentoId: doc.id,
          folio: doc.folio,
          saldoDisponible: round2(doc.saldoPendienteCordobas),
          montoAplicar: monto,
        };
      })
      .filter((a) => a.montoAplicar > 0);
  }, [documentosPendientes, montosManuales]);

  const totalManualAplicado = useMemo(
    () => round2(aplicacionesManuales.reduce((acc, a) => acc + a.montoAplicar, 0)),
    [aplicacionesManuales],
  );

  const manualExcedeLiquidado = !aplicarAutoFifo && totalManualAplicado > totalLiquidado + 0.01;

  // Resumen contable estimado
  const totalAplicadoEstimado = useMemo(() => {
    if (totalLiquidado <= 0) return 0;
    if (!aplicarAutoFifo) {
      return Math.min(totalLiquidado, totalManualAplicado);
    }
    return Math.min(totalLiquidado, saldoTotalPendiente);
  }, [aplicarAutoFifo, totalLiquidado, totalManualAplicado, saldoTotalPendiente]);

  const excedenteAnticipo = round2(Math.max(0, totalLiquidado - totalAplicadoEstimado));

  const cuentaDestino = useMemo(
    () =>
      metodoPago === 'ANTICIPO'
        ? { codigo: '210409', nombre: 'ANTICIPOS DE CLIENTES' }
        : resolveCuentaDestinoLabel(banco, metodoPago),
    [banco, metodoPago],
  );

  // Conteo de documentos por tipo
  const resumenTipos = useMemo(() => {
    const facturas = documentosPendientes.filter((d) => d.tipoDocumento === 'FACTURA').length;
    const notas = documentosPendientes.filter((d) => d.tipoDocumento === 'NOTA_DEBITO').length;
    const cuotas = documentosPendientes.filter((d) => d.tipoDocumento === 'CUOTA_ARREGLO').length;
    return { facturas, notas, cuotas };
  }, [documentosPendientes]);

  const handleMontoManualChange = (doc: DocumentoCarteraItem, rawValue: string) => {
    const parsed = parseFloat(rawValue);
    if (Number.isNaN(parsed) || parsed <= 0) {
      setMontosManuales((prev) => {
        const next = { ...prev };
        delete next[doc.id];
        return next;
      });
      return;
    }
    const capped = Math.min(round2(parsed), round2(doc.saldoPendienteCordobas));
    setMontosManuales((prev) => ({ ...prev, [doc.id]: capped }));
  };

  const handleToggleSaldarDoc = (doc: DocumentoCarteraItem) => {
    const actual = montosManuales[doc.id] || 0;
    if (actual > 0) {
      setMontosManuales((prev) => {
        const next = { ...prev };
        delete next[doc.id];
        return next;
      });
      return;
    }
    const saldoDoc = round2(doc.saldoPendienteCordobas);
    const disponible = round2(Math.max(0, totalLiquidado - totalManualAplicado));
    const asignar =
      totalLiquidado > 0 && disponible > 0 ? Math.min(saldoDoc, disponible) : saldoDoc;
    setMontosManuales((prev) => ({ ...prev, [doc.id]: round2(asignar) }));
  };

  const handleAutocompletarEfectivoDesdeManual = () => {
    const retenciones = round2(
      (montoRetencionIr || 0) + (montoRetencionImi || 0) + (otrasRetenciones || 0),
    );
    const efectivoNecesario = round2(Math.max(0, totalManualAplicado - retenciones));
    setMontoEfectivoBancos(efectivoNecesario);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!clienteId) {
      setError('Seleccione un cliente para emitir el recibo.');
      return;
    }
    if (totalLiquidado <= 0) {
      setError('El monto total liquidado debe ser mayor a C$ 0.00.');
      return;
    }
    if (montoRetencionIr > 0 && !noConstanciaRetIr.trim()) {
      setError('Ingrese el número de constancia DGI para la retención IR 2%.');
      return;
    }
    if (montoRetencionImi > 0 && !noConstanciaRetImi.trim()) {
      setError('Ingrese el número de constancia municipal para la retención IMI 1%.');
      return;
    }
    if (!aplicarAutoFifo) {
      if (aplicacionesManuales.length === 0) {
        setError(
          'En modo manual debe asignar monto a al menos un documento pendiente, o cambiar a Aplicación Automática (FIFO).',
        );
        return;
      }
      if (totalManualAplicado > totalLiquidado + 0.01) {
        setError(
          `El total aplicado manualmente (${formatCordobas(totalManualAplicado)}) supera el total liquidado (${formatCordobas(totalLiquidado)}).`,
        );
        return;
      }
    }

    setGuardando(true);
    try {
      await cxcApi.crearRecibo({
        clienteId,
        sucursalId: sucursalId || undefined,
        fechaRecibo: new Date(`${fechaEmision}T12:00:00`).toISOString(),
        moneda: 'NIO',
        tipoCambioBcn,
        montoEfectivoBancos: round2(montoEfectivoBancos),
        montoRetencionIr: montoRetencionIr > 0 ? round2(montoRetencionIr) : undefined,
        noConstanciaRetencionIr: noConstanciaRetIr.trim() || undefined,
        montoRetencionImi: montoRetencionImi > 0 ? round2(montoRetencionImi) : undefined,
        noConstanciaRetencionImi: noConstanciaRetImi.trim() || undefined,
        otrasRetenciones: otrasRetenciones > 0 ? round2(otrasRetenciones) : undefined,
        metodoPago,
        banco: metodoPago === 'ANTICIPO' ? undefined : banco?.trim() || undefined,
        numeroTransferenciaReferencia: numeroReferencia?.trim() || undefined,
        concepto: concepto?.trim() || undefined,
        aplicarAutoFifo,
        ...(aplicarAutoFifo
          ? {}
          : {
              aplicaciones: aplicacionesManuales.map((a) => ({
                tipoDocumento: a.tipoDocumento,
                documentoId: a.documentoId,
                montoAplicar: a.montoAplicar,
              })),
            }),
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(normalizeErrorMessage(err, 'Error al emitir el recibo de caja.'));
    } finally {
      setGuardando(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1D2B4E]/60 backdrop-blur-[2px] font-sans"
      onClick={(e) => {
        if (e.target === e.currentTarget && !guardando) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="recibo-modal-title"
    >
      <div className="bg-white w-full sm:max-w-3xl rounded-t-2xl sm:rounded-2xl max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden border border-[#DCE2EC] shadow-xl">
        {/* Header Unificado BM */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#1D2B4E] text-white border-b-2 border-[#FDC62B] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FDC62B]/15 border border-[#FDC62B]/40 flex items-center justify-center shrink-0">
              <Receipt className="w-4.5 h-4.5 text-[#FDC62B]" />
            </div>
            <div className="min-w-0">
              <h2 id="recibo-modal-title" className="text-sm sm:text-base font-bold tracking-tight truncate">
                Emitir Recibo de Caja (RC)
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Liquidación de cartera en C$, retenciones fiscales y asiento contable automático
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            aria-label="Cerrar modal"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cuerpo Scrollable */}
        <form id="recibo-caja-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">{error}</span>
            </div>
          )}

          {/* Sección 1: Cliente y Sucursal */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Cliente *
                </label>
                <CxcClientPicker
                  clientes={clientes}
                  value={clienteId}
                  onChange={(id) => setClienteId(id)}
                  placeholder="Buscar cliente para emitir recibo..."
                  defaultFilter="WITH_BALANCE"
                  title="Seleccionar Cliente — Recibo de Caja"
                  subtitle="Clientes con saldo pendiente aparecen primero; usa Todos para registrar anticipos"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Sucursal Emisora
                </label>
                <select
                  value={sucursalId}
                  onChange={(e) => setSucursalId(e.target.value)}
                  className="precision-input py-2 text-xs font-medium"
                >
                  {sucursales.length > 0 ? (
                    sucursales.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombre} ({s.codigo})
                      </option>
                    ))
                  ) : (
                    <option value="">Cargando sucursales...</option>
                  )}
                </select>
              </div>
            </div>

            {/* Banner de Cartera del Cliente */}
            {clienteId && (
              <div className="px-4 py-3 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] flex flex-wrap items-center justify-between gap-3">
                {cargandoCartera ? (
                  <div className="flex items-center gap-2 text-xs text-[#686B76]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#1D2B4E]" />
                    <span>Consultando documentos pendientes del cliente...</span>
                  </div>
                ) : (
                  <>
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                          Saldo Pendiente en Cartera
                        </span>
                        {esRetenedorCliente && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <ShieldCheck className="w-3 h-3" />
                            Agente Retenedor
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <span className="text-base font-bold text-[#1D2B4E] tabular-nums">
                          {formatCordobas(saldoTotalPendiente)}
                        </span>
                        <span className="text-[11px] text-[#686B76] tabular-nums">
                          {documentosPendientes.length} doc(s): {resumenTipos.facturas} Fac ·{' '}
                          {resumenTipos.notas} ND · {resumenTipos.cuotas} Cuotas
                        </span>
                      </div>
                    </div>

                    {saldoTotalPendiente > 0 && (
                      <button
                        type="button"
                        onClick={() => setMontoEfectivoBancos(saldoTotalPendiente)}
                        className="px-3 py-1.5 text-[11px] font-semibold text-[#1D2B4E] bg-white hover:bg-[#EEF2F8] border border-[#DCE2EC] rounded-lg transition-colors cursor-pointer"
                      >
                        Aplicar saldo total
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Sección 2: Datos de Recepción */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Fecha Emisión
              </label>
              <input
                type="date"
                value={fechaEmision}
                onChange={(e) => setFechaEmision(e.target.value)}
                className="precision-input py-2 text-xs tabular-nums"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Forma de Pago
              </label>
              <select
                value={metodoPago}
                onChange={(e) => {
                  const next = e.target.value as MetodoPagoTipo;
                  setMetodoPago(next);
                  if (next === 'EFECTIVO' && !banco.startsWith('1101')) {
                    setBanco(DEFAULT_CAJA);
                  } else if (next !== 'EFECTIVO' && (!banco || banco.startsWith('1101'))) {
                    setBanco(DEFAULT_BANCO);
                  }
                }}
                className="precision-input py-2 text-xs font-semibold"
              >
                <option value="TRANSFERENCIA">Transferencia / Depósito</option>
                <option value="EFECTIVO">Efectivo en Caja</option>
                <option value="CHEQUE">Cheque</option>
                <option value="TARJETA">Tarjeta Débito / Crédito</option>
                <option value="ANTICIPO">Anticipo Previo</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Cuenta Destino
              </label>
              <select
                value={banco}
                onChange={(e) => setBanco(e.target.value)}
                disabled={metodoPago === 'ANTICIPO'}
                className="precision-input py-2 text-xs font-medium"
              >
                {CUENTAS_BANCARIAS_BM.map((cta) => (
                  <option key={cta.codigo} value={cta.value}>
                    {cta.codigo} - {cta.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                No. Referencia
              </label>
              <input
                type="text"
                placeholder="Ej. Ref #88921"
                value={numeroReferencia}
                onChange={(e) => setNumeroReferencia(e.target.value)}
                className="precision-input py-2 text-xs"
              />
            </div>
          </div>

          {/* Sección 3: Monto Recibido y Retenciones */}
          <div className="p-4 bg-[#F8FAFC] rounded-xl border border-[#DCE2EC] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#1D2B4E]">
                Liquidación y Retenciones Fiscales (C$)
              </h3>
              <span className="text-[11px] text-[#686B76] font-medium tabular-nums">
                TC BCN: 1 USD = {Number(tipoCambioBcn || 0).toFixed(4)} NIO
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] mb-1">
                  Efectivo / Banco (C$) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={montoEfectivoBancos || ''}
                  onChange={(e) => setMontoEfectivoBancos(parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  className="precision-input py-2 text-xs font-semibold font-mono tabular-nums bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] mb-1">
                  Retención IR 2% (C$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={montoRetencionIr || ''}
                  onChange={(e) => setMontoRetencionIr(parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  className="precision-input py-2 text-xs font-mono tabular-nums bg-white"
                />
                <input
                  type="text"
                  placeholder="Constancia DGI"
                  value={noConstanciaRetIr}
                  onChange={(e) => setNoConstanciaRetIr(e.target.value)}
                  className="w-full mt-1.5 px-2.5 py-1.5 text-[11px] bg-white border border-[#DCE2EC] rounded-lg text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] mb-1">
                  Retención IMI 1% (C$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={montoRetencionImi || ''}
                  onChange={(e) => setMontoRetencionImi(parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  className="precision-input py-2 text-xs font-mono tabular-nums bg-white"
                />
                <input
                  type="text"
                  placeholder="Constancia ALMA"
                  value={noConstanciaRetImi}
                  onChange={(e) => setNoConstanciaRetImi(e.target.value)}
                  className="w-full mt-1.5 px-2.5 py-1.5 text-[11px] bg-white border border-[#DCE2EC] rounded-lg text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] mb-1">
                  Otras Retenciones (C$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={otrasRetenciones || ''}
                  onChange={(e) => setOtrasRetenciones(parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  className="precision-input py-2 text-xs font-mono tabular-nums bg-white"
                />
                <p className="mt-1.5 text-[10px] text-[#686B76] leading-tight">
                  Opcional (deducciones autorizadas)
                </p>
              </div>
            </div>

            {!esRetenedorCliente && clienteId && (montoRetencionIr > 0 || montoRetencionImi > 0) && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-800 flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                <span>
                  Este cliente no figura como agente retenedor en catálogo; el servidor puede rechazar retenciones IR/IMI.
                </span>
              </div>
            )}

            <div className="pt-2.5 border-t border-[#E5E8EE] flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#686B76]">Total Liquidado en Recibo</span>
              <span className="text-base font-bold text-[#1D2B4E] font-mono tabular-nums">
                {formatCordobas(totalLiquidado)}
              </span>
            </div>
          </div>

          {/* Sección 4: Modo de Aplicación (FIFO vs Manual por Documento) */}
          <div className="rounded-xl border border-[#DCE2EC] overflow-hidden">
            <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="text-xs font-semibold text-[#1D2B4E]">
                  Imputación de Pago a Documentos
                </h3>
                <p className="text-[11px] text-[#686B76]">
                  Elige aplicación automática por antigüedad o distribuye manualmente por documento.
                </p>
              </div>

              <div className="inline-flex p-1 bg-white border border-[#DCE2EC] rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setAplicarAutoFifo(true)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                    aplicarAutoFifo
                      ? 'bg-[#1D2B4E] text-white'
                      : 'text-[#686B76] hover:text-[#1D2B4E]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Automática (FIFO)
                </button>
                <button
                  type="button"
                  onClick={() => setAplicarAutoFifo(false)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                    !aplicarAutoFifo
                      ? 'bg-[#1D2B4E] text-white'
                      : 'text-[#686B76] hover:text-[#1D2B4E]'
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  Manual por Documento
                </button>
              </div>
            </div>

            <div className="p-4 bg-white">
              {!clienteId ? (
                <p className="text-xs text-[#686B76] text-center py-3">
                  Selecciona un cliente para consultar sus facturas, notas de débito y cuotas pendientes.
                </p>
              ) : cargandoCartera ? (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-[#686B76]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#1D2B4E]" />
                  <span>Cargando cartera pendiente...</span>
                </div>
              ) : documentosPendientes.length === 0 ? (
                <p className="text-xs text-[#686B76] text-center py-3">
                  El cliente no tiene documentos con saldo pendiente. Cualquier monto recibido se acreditará como anticipo (210409).
                </p>
              ) : aplicarAutoFifo ? (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-[11px] text-[#686B76] bg-[#F8FAFC] px-3 py-2 rounded-lg border border-[#E5E8EE]">
                    <Info className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0" />
                    <span>
                      El sistema amortizará automáticamente desde el vencimiento más antiguo hasta cubrir{' '}
                      <strong className="text-[#1D2B4E] tabular-nums">{formatCordobas(totalLiquidado)}</strong>.
                    </span>
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-[#E5E8EE] border border-[#E5E8EE] rounded-lg">
                    {documentosPendientes.map((doc) => (
                      <div
                        key={`${doc.tipoDocumento}-${doc.id}`}
                        className="px-3 py-2 flex items-center justify-between gap-3 text-xs hover:bg-[#F8FAFC]"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                            {doc.folio}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#EEF2F8] text-[#1D2B4E]">
                            {getTipoDocLabel(doc.tipoDocumento)}
                          </span>
                          <span className="text-[11px] text-[#686B76] tabular-nums hidden sm:inline">
                            Vence {formatFecha(doc.fechaVence)}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums">
                            {formatCordobas(doc.saldoPendienteCordobas)}
                          </span>
                          {doc.diasMora > 0 && (
                            <span className="ml-2 text-[10px] font-semibold text-red-700 tabular-nums">
                              +{doc.diasMora}d
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="max-h-56 overflow-y-auto divide-y divide-[#E5E8EE] border border-[#E5E8EE] rounded-lg">
                    {documentosPendientes.map((doc) => {
                      const montoAsignado = montosManuales[doc.id] || 0;
                      const seleccionado = montoAsignado > 0;
                      return (
                        <div
                          key={`${doc.tipoDocumento}-${doc.id}`}
                          className={`px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                            seleccionado ? 'bg-[#FEF0C7]/25' : 'hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={seleccionado}
                              onChange={() => handleToggleSaldarDoc(doc)}
                              className="mt-0.5 sm:mt-0 rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B]"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                  {doc.folio}
                                </span>
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#EEF2F8] text-[#1D2B4E]">
                                  {getTipoDocLabel(doc.tipoDocumento)}
                                </span>
                                {doc.diasMora > 0 && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 tabular-nums">
                                    {doc.diasMora}d mora
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[#686B76] tabular-nums">
                                Vence: {formatFecha(doc.fechaVence)} · Saldo:{' '}
                                <strong className="text-[#1D2B4E]">
                                  {formatCordobas(doc.saldoPendienteCordobas)}
                                </strong>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 sm:w-44 shrink-0 pl-6 sm:pl-0">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max={doc.saldoPendienteCordobas}
                              value={montoAsignado || ''}
                              onChange={(e) => handleMontoManualChange(doc, e.target.value)}
                              placeholder="0.00"
                              className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold text-right tabular-nums bg-white border border-[#DCE2EC] rounded-lg text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setMontosManuales((prev) => ({
                                  ...prev,
                                  [doc.id]: round2(doc.saldoPendienteCordobas),
                                }))
                              }
                              className="px-2 py-1.5 text-[10px] font-semibold text-[#1D2B4E] bg-[#F8FAFC] hover:bg-[#EEF2F8] border border-[#DCE2EC] rounded-lg shrink-0 cursor-pointer"
                              title="Asignar saldo completo del documento"
                            >
                              Todo
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Barra de control de suma manual */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E5E8EE] text-xs">
                    <div className="flex flex-wrap items-center gap-3 tabular-nums">
                      <span className="text-[#686B76]">
                        Aplicado:{' '}
                        <strong
                          className={
                            manualExcedeLiquidado ? 'text-red-700' : 'text-[#1D2B4E]'
                          }
                        >
                          {formatCordobas(totalManualAplicado)}
                        </strong>
                      </span>
                      <span className="text-[#686B76]">
                        Liquidado:{' '}
                        <strong className="text-[#1D2B4E]">{formatCordobas(totalLiquidado)}</strong>
                      </span>
                    </div>

                    {totalManualAplicado > 0 && Math.abs(totalManualAplicado - totalLiquidado) > 0.01 && (
                      <button
                        type="button"
                        onClick={handleAutocompletarEfectivoDesdeManual}
                        className="text-[11px] font-semibold text-[#1D2B4E] underline decoration-[#FDC62B] decoration-2 underline-offset-2 hover:text-[#14203C] cursor-pointer"
                      >
                        Igualar Efectivo a lo aplicado
                      </button>
                    )}
                  </div>

                  {manualExcedeLiquidado && (
                    <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-[11px] text-red-700 flex items-center gap-2">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        El monto aplicado manualmente no puede exceder el total liquidado en el recibo.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Alerta de Excedente a Anticipo */}
          {excedenteAnticipo > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800 flex items-start gap-2.5">
              <Info className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
              <span>
                El monto liquidado supera el total aplicado a documentos. El excedente de{' '}
                <strong className="font-mono tabular-nums">{formatCordobas(excedenteAnticipo)}</strong>{' '}
                se acreditará automáticamente a la cuenta <strong>210409 (Anticipos de Clientes)</strong>.
              </span>
            </div>
          )}

          {/* Sección 5: Vista Previa Compacta del Asiento Contable */}
          {totalLiquidado > 0 && (
            <div className="rounded-xl border border-[#DCE2EC] bg-white overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-3.5 h-3.5 text-[#1D2B4E]" />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    Vista Previa del Asiento Contable
                  </span>
                </div>
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  Cuadrado
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-[#F8FAFC]/60 text-[#686B76] border-b border-[#E5E8EE]">
                    <tr>
                      <th className="py-1.5 px-3 font-semibold uppercase tracking-wider">Cuenta Contable</th>
                      <th className="py-1.5 px-3 text-right font-semibold uppercase tracking-wider">Debe</th>
                      <th className="py-1.5 px-3 text-right font-semibold uppercase tracking-wider">Haber</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E8EE] text-[#1D2B4E]">
                    {montoEfectivoBancos > 0 && (
                      <tr>
                        <td className="py-1.5 px-3">
                          <span className="font-mono font-semibold">{cuentaDestino.codigo}</span>{' '}
                          <span className="text-[#686B76]">· {cuentaDestino.nombre}</span>
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium">
                          {formatCordobas(montoEfectivoBancos)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-[#686B76]">—</td>
                      </tr>
                    )}
                    {montoRetencionIr > 0 && (
                      <tr>
                        <td className="py-1.5 px-3">
                          <span className="font-mono font-semibold">110703</span>{' '}
                          <span className="text-[#686B76]">· Retenciones a Cta. de IR Anual (2%)</span>
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium">
                          {formatCordobas(montoRetencionIr)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-[#686B76]">—</td>
                      </tr>
                    )}
                    {montoRetencionImi > 0 && (
                      <tr>
                        <td className="py-1.5 px-3">
                          <span className="font-mono font-semibold">110705</span>{' '}
                          <span className="text-[#686B76]">· Retenciones Anticipos ALMA (IMI 1%)</span>
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium">
                          {formatCordobas(montoRetencionImi)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-[#686B76]">—</td>
                      </tr>
                    )}
                    {otrasRetenciones > 0 && (
                      <tr>
                        <td className="py-1.5 px-3">
                          <span className="font-mono font-semibold">110709</span>{' '}
                          <span className="text-[#686B76]">· Otras Retenciones</span>
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium">
                          {formatCordobas(otrasRetenciones)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-[#686B76]">—</td>
                      </tr>
                    )}
                    {totalAplicadoEstimado > 0 && (
                      <tr>
                        <td className="py-1.5 px-3 pl-6">
                          <span className="font-mono font-semibold">110301</span>{' '}
                          <span className="text-[#686B76]">· Cartera Clientes (CxC)</span>
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-[#686B76]">—</td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium">
                          {formatCordobas(totalAplicadoEstimado)}
                        </td>
                      </tr>
                    )}
                    {excedenteAnticipo > 0 && (
                      <tr>
                        <td className="py-1.5 px-3 pl-6">
                          <span className="font-mono font-semibold">210409</span>{' '}
                          <span className="text-[#686B76]">· Anticipos de Clientes (Excedente)</span>
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-[#686B76]">—</td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium">
                          {formatCordobas(excedenteAnticipo)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="bg-[#F8FAFC] border-t border-[#DCE2EC] font-semibold text-[#1D2B4E]">
                    <tr>
                      <td className="py-1.5 px-3 uppercase tracking-wider text-[10px] text-[#686B76]">
                        Totales del Asiento
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                        {formatCordobas(totalLiquidado)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                        {formatCordobas(totalLiquidado)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* Sección 6: Concepto */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
              Concepto del Recibo (opcional — se genera automáticamente si queda vacío)
            </label>
            <input
              type="text"
              placeholder="Ej. Cancelación de Factura F-0021 y retenciones aplicadas"
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              className="precision-input py-2 text-xs"
            />
          </div>
        </form>

        {/* Footer Fijo */}
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            className="btn-precision-outline py-2 text-xs w-full sm:w-auto cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="recibo-caja-form"
            disabled={guardando || totalLiquidado <= 0 || manualExcedeLiquidado}
            className="btn-precision-primary py-2 text-xs w-full sm:w-auto cursor-pointer"
          >
            {guardando ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Emitiendo Recibo...
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                Emitir Recibo de Caja
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
