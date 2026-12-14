import React, { useState, useEffect, useCallback, useMemo } from 'react';
import type {
  DocumentoCarteraItem,
  MonedaTipo,
  SimulacionArregloResponse,
} from '../types/cxc.types';
import { cxcApi } from '../services/cxc.api';
import { CxcClientPicker } from './CxcClientPicker';
import { numberingApi } from '../../numbering/services/numbering.api';
import type { SucursalOption } from '../../numbering/types/numbering.types';
import {
  X,
  Calculator,
  Check,
  AlertCircle,
  Building2,
  FileText,
  BookOpenCheck,
  Loader2,
  ShieldAlert,
  Calendar,
} from 'lucide-react';

interface SimuladorArregloModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  clientes: Array<{ id: string; nombre: string; rfc: string }>;
  moneda?: MonedaTipo;
  tipoCambioBcn?: number;
}

type FrecuenciaPago = 'SEMANAL' | 'QUINCENAL' | 'MENSUAL';

interface CuotaSimuladaExtendida {
  numeroCuota: number;
  fechaVencimiento: string;
  capital: number;
  interes: number;
  gastosAdmin: number;
  iva?: number;
  totalCuota: number;
  saldoRestante: number;
}

interface SimulacionExtendida extends Omit<SimulacionArregloResponse, 'resumen' | 'tablaAmortizacion'> {
  resumen: SimulacionArregloResponse['resumen'] & {
    montoIva?: number;
    numeroCuotas?: number;
    frecuencia?: string;
    metodoAmortizacion?: string;
  };
  tablaAmortizacion: CuotaSimuladaExtendida[];
}

const formatCordobas = (valor: number | string | null | undefined): string => {
  const num = Number(valor ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `C$ ${safe.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const formatFecha = (fecha: string): string => {
  if (!fecha) return '—';
  const raw = fecha.length === 10 ? `${fecha}T12:00:00` : fecha;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return fecha;
  return parsed.toLocaleDateString('es-NI', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const getDefaultPrimeraCuota = (): string => {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString().slice(0, 10);
};

export const SimuladorArregloModal: React.FC<SimuladorArregloModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  clientes,
  moneda: _moneda = 'NIO',
  tipoCambioBcn = 36.6243,
}) => {
  const [clienteId, setClienteId] = useState('');
  const [sucursales, setSucursales] = useState<SucursalOption[]>([]);
  const [loadingSucursales, setLoadingSucursales] = useState(false);
  const [sucursalId, setSucursalId] = useState('');

  const [facturasDisponibles, setFacturasDisponibles] = useState<DocumentoCarteraItem[]>([]);
  const [loadingFacturas, setLoadingFacturas] = useState(false);
  const [facturasSeleccionadas, setFacturasSeleccionadas] = useState<string[]>([]);

  const [tasaInteresAnual, setTasaInteresAnual] = useState<number>(12);
  const [porcentajeGastosAdmin, setPorcentajeGastosAdmin] = useState<number>(5);
  const [numeroCuotas, setNumeroCuotas] = useState<number>(6);
  const [frecuencia, setFrecuencia] = useState<FrecuenciaPago>('MENSUAL');
  const [fechaPrimeraCuota, setFechaPrimeraCuota] = useState<string>(getDefaultPrimeraCuota);
  const [penalidadUsd, setPenalidadUsd] = useState<number>(100);
  const [justificacion, setJustificacion] = useState('');

  const [simulacion, setSimulacion] = useState<SimulacionExtendida | null>(null);
  const [simulacionDesactualizada, setSimulacionDesactualizada] = useState(false);
  const [loadingSim, setLoadingSim] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const montoConsolidado = useMemo(() => {
    const total = facturasDisponibles
      .filter((f) => facturasSeleccionadas.includes(f.id))
      .reduce((acc, f) => acc + Number(f.saldoPendienteCordobas || 0), 0);
    return Math.round(total * 100) / 100;
  }, [facturasDisponibles, facturasSeleccionadas]);

  const gastosAdminEstimados = useMemo(() => {
    return Math.round(montoConsolidado * (porcentajeGastosAdmin / 100) * 100) / 100;
  }, [montoConsolidado, porcentajeGastosAdmin]);

  const penalidadEquivalenteCordobas = useMemo(() => {
    const tc = Number(tipoCambioBcn) > 0 ? Number(tipoCambioBcn) : 36.6243;
    return Math.round((Number(penalidadUsd) || 0) * tc * 100) / 100;
  }, [penalidadUsd, tipoCambioBcn]);

  const invalidarSimulacion = useCallback(() => {
    setSimulacion((prev) => {
      if (prev) setSimulacionDesactualizada(true);
      return null;
    });
  }, []);

  const handleClose = useCallback(() => {
    if (guardando || loadingSim) return;
    onClose();
  }, [guardando, loadingSim, onClose]);

  // Cierre con Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  // Cargar sucursales reales al abrir modal
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const cargarSucursales = async () => {
      setLoadingSucursales(true);
      try {
        const list = await numberingApi.getSucursales();
        if (!active) return;
        setSucursales(list);
        setSucursalId((prev) => {
          if (prev && list.some((s) => s.id === prev)) return prev;
          return list[0]?.id || '';
        });
      } catch (err) {
        console.error('Error cargando sucursales:', err);
        if (active) setError('No se pudieron cargar las sucursales activas.');
      } finally {
        if (active) setLoadingSucursales(false);
      }
    };
    cargarSucursales();
    return () => {
      active = false;
    };
  }, [isOpen]);

  // Limpiar errores/estados al cerrar
  useEffect(() => {
    if (!isOpen) {
      setError(null);
      setSimulacionDesactualizada(false);
    }
  }, [isOpen]);

  // Cargar únicamente documentos tipo FACTURA del cliente seleccionado
  useEffect(() => {
    if (!isOpen) return;
    if (!clienteId) {
      setFacturasDisponibles([]);
      setFacturasSeleccionadas([]);
      setSimulacion(null);
      setSimulacionDesactualizada(false);
      return;
    }

    let active = true;
    const cargarFacturasCliente = async () => {
      setLoadingFacturas(true);
      setError(null);
      setSimulacion(null);
      setSimulacionDesactualizada(false);
      try {
        const data = await cxcApi.getAntiguedad({ clienteId });
        if (!active) return;
        const grupoCliente = data.clientes.find((cl) => cl.clienteId === clienteId);
        const soloFacturas = (grupoCliente?.documentos || []).filter(
          (doc) => doc.tipoDocumento === 'FACTURA' && Number(doc.saldoPendienteCordobas) > 0,
        );
        setFacturasDisponibles(soloFacturas);
        setFacturasSeleccionadas(soloFacturas.map((d) => d.id));
      } catch (err) {
        console.error('Error cargando facturas del cliente:', err);
        if (active) {
          setFacturasDisponibles([]);
          setFacturasSeleccionadas([]);
          setError('No se pudieron cargar las facturas pendientes del cliente.');
        }
      } finally {
        if (active) setLoadingFacturas(false);
      }
    };

    cargarFacturasCliente();
    return () => {
      active = false;
    };
  }, [clienteId, isOpen]);

  const handleToggleFactura = (docId: string) => {
    setFacturasSeleccionadas((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId],
    );
    invalidarSimulacion();
  };

  const handleToggleTodas = () => {
    if (facturasSeleccionadas.length === facturasDisponibles.length) {
      setFacturasSeleccionadas([]);
    } else {
      setFacturasSeleccionadas(facturasDisponibles.map((f) => f.id));
    }
    invalidarSimulacion();
  };

  const handleSimular = async () => {
    if (!clienteId || facturasSeleccionadas.length === 0 || montoConsolidado <= 0) {
      setError('Seleccione un cliente y al menos una factura con saldo pendiente para simular.');
      return;
    }
    if (!fechaPrimeraCuota) {
      setError('Defina la fecha del primer vencimiento.');
      return;
    }

    setLoadingSim(true);
    setError(null);
    try {
      const res: SimulacionExtendida = await cxcApi.simularArreglo({
        montoCapital: montoConsolidado,
        tasaInteresAnual: Number(tasaInteresAnual) || 0,
        porcentajeGastosAdmin: Number(porcentajeGastosAdmin) || 0,
        numeroCuotas: Math.max(1, Number(numeroCuotas) || 1),
        frecuencia,
        fechaPrimeraCuota,
      });
      setSimulacion(res);
      setSimulacionDesactualizada(false);
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setError(
        Array.isArray(msg)
          ? msg.join('. ')
          : msg || 'Error al ejecutar la simulación de amortización.',
      );
    } finally {
      setLoadingSim(false);
    }
  };

  const handleFormalizar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simulacion) {
      setError('Debe calcular la simulación vigente antes de formalizar el arreglo de pago.');
      return;
    }
    if (!sucursalId) {
      setError('Seleccione una sucursal válida para emitir el consecutivo del acuerdo.');
      return;
    }
    if (facturasSeleccionadas.length === 0) {
      setError('Seleccione al menos una factura para incorporar al acuerdo.');
      return;
    }

    setGuardando(true);
    setError(null);
    try {
      await cxcApi.formalizarArreglo({
        clienteId,
        sucursalId,
        facturasIds: facturasSeleccionadas,
        porcentajeGastosAdmin: Number(porcentajeGastosAdmin) || 0,
        tasaInteresAnual: Number(tasaInteresAnual) || 0,
        numeroCuotas: Math.max(1, Number(numeroCuotas) || 1),
        frecuencia,
        fechaPrimeraCuota,
        penalidadIncumplimientoUsd: Number(penalidadUsd) || 0,
        observaciones: justificacion.trim() || undefined,
      });
      // Resetear formulario tras éxito
      setClienteId('');
      setFacturasDisponibles([]);
      setFacturasSeleccionadas([]);
      setSimulacion(null);
      setSimulacionDesactualizada(false);
      setJustificacion('');
      onSuccess();
      onClose();
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setError(
        Array.isArray(msg)
          ? msg.join('. ')
          : msg || 'Error al formalizar el acuerdo de pago.',
      );
    } finally {
      setGuardando(false);
    }
  };

  if (!isOpen) return null;

  const tieneIva = Number(simulacion?.resumen?.montoIva || 0) > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1D2B4E]/55 backdrop-blur-xs font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="simulador-arreglo-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="bg-white w-full sm:max-w-4xl max-h-[92vh] sm:max-h-[90vh] rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-xl flex flex-col overflow-hidden">
        {/* Cabecera Unificada BM */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="simulador-arreglo-title"
                className="text-sm sm:text-base font-bold text-[#1D2B4E] tracking-tight"
              >
                Simulador y Formalización de Arreglo de Pago (ARR)
              </h2>
              <p className="text-xs text-[#686B76] mt-0.5">
                Consolida facturas a crédito vencidas con cálculo de intereses, gastos administrativos y calendario de cuotas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={guardando || loadingSim}
            aria-label="Cerrar simulador"
            className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cuerpo Scrollable */}
        <form id="simulador-arreglo-form" onSubmit={handleFormalizar} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">{error}</span>
            </div>
          )}

          {/* Sección 1: Cliente y Sucursal */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="arr-cliente"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5"
              >
                Cliente Deudor *
              </label>
              <CxcClientPicker
                id="arr-cliente"
                clientes={clientes}
                value={clienteId}
                onChange={(id) => setClienteId(id)}
                placeholder="Buscar cliente con cartera vencida..."
                defaultFilter="WITH_BALANCE"
                title="Seleccionar Cliente — Arreglo de Pago"
                subtitle="Filtra clientes con saldo pendiente para consolidar facturas en cuotas"
              />
            </div>

            <div>
              <label
                htmlFor="arr-sucursal"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5"
              >
                Sucursal Emisora *
              </label>
              <div className="relative">
                <select
                  id="arr-sucursal"
                  value={sucursalId}
                  onChange={(e) => setSucursalId(e.target.value)}
                  disabled={loadingSucursales || sucursales.length === 0}
                  required
                  className="precision-input py-2 text-xs font-medium"
                >
                  {loadingSucursales ? (
                    <option value="">Cargando sucursales...</option>
                  ) : sucursales.length === 0 ? (
                    <option value="">Sin sucursales configuradas</option>
                  ) : (
                    sucursales.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombre} ({s.codigo})
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </div>

          {/* Sección 2: Facturas elegibles (solo FACTURA) */}
          {clienteId && (
            <div className="rounded-xl border border-[#DCE2EC] bg-white overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#1D2B4E]" />
                  <span className="text-xs font-semibold text-[#1D2B4E]">
                    Facturas Elegibles a Consolidar ({facturasSeleccionadas.length} de {facturasDisponibles.length})
                  </span>
                </div>
                {facturasDisponibles.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleTodas}
                    className="text-[11px] font-semibold text-[#1D2B4E] hover:underline"
                  >
                    {facturasSeleccionadas.length === facturasDisponibles.length
                      ? 'Deseleccionar todas'
                      : 'Seleccionar todas'}
                  </button>
                )}
              </div>

              {loadingFacturas ? (
                <div className="p-6 text-center text-xs text-[#686B76] flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#1D2B4E]" />
                  <span>Consultando facturas a crédito pendientes...</span>
                </div>
              ) : facturasDisponibles.length === 0 ? (
                <div className="p-5 text-center text-xs text-[#686B76]">
                  Este cliente no tiene documentos tipo <strong>FACTURA</strong> con saldo pendiente elegibles para arreglo de pago.
                </div>
              ) : (
                <>
                  <div className="max-h-44 overflow-y-auto divide-y divide-[#E5E8EE]">
                    {facturasDisponibles.map((f) => {
                      const isChecked = facturasSeleccionadas.includes(f.id);
                      return (
                        <label
                          key={f.id}
                          className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs cursor-pointer transition-colors ${
                            isChecked ? 'bg-[#EEF2F8]/55' : 'hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleFactura(f.id)}
                              className="w-4 h-4 rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B]"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                  {f.folio}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#DCE2EC] text-[10px] font-medium text-[#686B76]">
                                  {f.tramoNombre}
                                </span>
                                {f.diasMora > 0 && (
                                  <span className="text-[10px] font-semibold text-amber-700 tabular-nums">
                                    {f.diasMora} días mora
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#686B76] mt-0.5 tabular-nums">
                                Vence: {formatFecha(f.fechaVence)}
                              </div>
                            </div>
                          </div>
                          <span className="font-semibold text-[#1D2B4E] tabular-nums shrink-0">
                            {formatCordobas(f.saldoPendienteCordobas)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="px-4 py-2 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#686B76]">
                      Las facturas seleccionadas pasarán a estado <strong className="text-[#1D2B4E]">EN_ARREGLO</strong> al formalizar.
                    </span>
                    <span className="font-semibold text-[#1D2B4E] tabular-nums">
                      Capital Consolidado: {formatCordobas(montoConsolidado)}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Sección 3: Parámetros Financieros */}
          <div className="rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#1D2B4E]" />
                <h3 className="text-xs font-semibold text-[#1D2B4E] uppercase tracking-wider">
                  Parámetros Financieros de Amortización
                </h3>
              </div>
              <button
                type="button"
                onClick={handleSimular}
                disabled={loadingSim || montoConsolidado <= 0}
                className="btn-precision-tertiary py-1.5 px-3.5 text-xs"
              >
                {loadingSim ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Calculando...
                  </>
                ) : (
                  <>
                    <Calculator className="w-3.5 h-3.5" />
                    Calcular Simulación
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] mb-1">
                  Capital Consolidado
                </label>
                <div className="px-3 py-2 text-xs font-bold text-[#1D2B4E] bg-[#EEF2F8] border border-[#DCE2EC] rounded-xl tabular-nums truncate">
                  {formatCordobas(montoConsolidado)}
                </div>
              </div>

              <div>
                <label htmlFor="arr-interes" className="block text-[11px] font-semibold text-[#686B76] mb-1">
                  Interés Anual (%)
                </label>
                <input
                  id="arr-interes"
                  type="number"
                  step="0.1"
                  min="0"
                  value={tasaInteresAnual}
                  onChange={(e) => {
                    setTasaInteresAnual(Math.max(0, parseFloat(e.target.value) || 0));
                    invalidarSimulacion();
                  }}
                  className="precision-input py-2 px-3 text-xs font-semibold bg-white tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="arr-gastos" className="block text-[11px] font-semibold text-[#686B76] mb-1">
                  Gastos Administrativos (%)
                </label>
                <input
                  id="arr-gastos"
                  type="number"
                  step="0.1"
                  min="0"
                  value={porcentajeGastosAdmin}
                  onChange={(e) => {
                    setPorcentajeGastosAdmin(Math.max(0, parseFloat(e.target.value) || 0));
                    invalidarSimulacion();
                  }}
                  className="precision-input py-2 px-3 text-xs font-semibold bg-white tabular-nums"
                />
                {montoConsolidado > 0 && (
                  <p className="text-[10px] text-[#686B76] mt-1 tabular-nums">
                    Est. {formatCordobas(gastosAdminEstimados)}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="arr-cuotas" className="block text-[11px] font-semibold text-[#686B76] mb-1">
                  No. Cuotas
                </label>
                <input
                  id="arr-cuotas"
                  type="number"
                  min="1"
                  max="60"
                  value={numeroCuotas}
                  onChange={(e) => {
                    setNumeroCuotas(Math.max(1, parseInt(e.target.value, 10) || 1));
                    invalidarSimulacion();
                  }}
                  className="precision-input py-2 px-3 text-xs font-semibold bg-white tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="arr-frecuencia" className="block text-[11px] font-semibold text-[#686B76] mb-1">
                  Frecuencia
                </label>
                <select
                  id="arr-frecuencia"
                  value={frecuencia}
                  onChange={(e) => {
                    setFrecuencia(e.target.value as FrecuenciaPago);
                    invalidarSimulacion();
                  }}
                  className="precision-input py-2 px-2.5 text-xs font-semibold bg-white"
                >
                  <option value="SEMANAL">Semanal</option>
                  <option value="QUINCENAL">Quincenal</option>
                  <option value="MENSUAL">Mensual</option>
                </select>
              </div>

              <div>
                <label htmlFor="arr-primera-cuota" className="block text-[11px] font-semibold text-[#686B76] mb-1">
                  1er Vencimiento
                </label>
                <input
                  id="arr-primera-cuota"
                  type="date"
                  value={fechaPrimeraCuota}
                  onChange={(e) => {
                    setFechaPrimeraCuota(e.target.value);
                    invalidarSimulacion();
                  }}
                  className="precision-input py-2 px-2.5 text-xs font-semibold bg-white tabular-nums"
                />
              </div>
            </div>

            {simulacionDesactualizada && !simulacion && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                <span>
                  Modificaste las facturas o parámetros financieros. Presiona <strong>Calcular Simulación</strong> nuevamente para actualizar la tabla antes de formalizar.
                </span>
              </div>
            )}
          </div>

          {/* Sección 4: Resultado de Simulación */}
          {simulacion && (
            <div className="space-y-3">
              {/* KPIs de la simulación */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                <div className="px-3.5 py-2.5 rounded-xl bg-white border border-[#DCE2EC]">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Capital Original
                  </div>
                  <div className="text-sm font-bold text-[#1D2B4E] mt-0.5 tabular-nums">
                    {formatCordobas(simulacion.resumen.capitalOriginal)}
                  </div>
                </div>

                <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/70 border border-amber-200">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">
                    Total Intereses
                  </div>
                  <div className="text-sm font-bold text-amber-800 mt-0.5 tabular-nums">
                    {formatCordobas(simulacion.resumen.montoIntereses)}
                  </div>
                </div>

                <div className="px-3.5 py-2.5 rounded-xl bg-white border border-[#DCE2EC]">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Gastos Admin {tieneIva ? '+ IVA' : ''}
                  </div>
                  <div className="text-sm font-bold text-[#1D2B4E] mt-0.5 tabular-nums">
                    {formatCordobas(
                      Number(simulacion.resumen.montoGastosAdmin || 0) +
                        Number(simulacion.resumen.montoIva || 0),
                    )}
                  </div>
                  {tieneIva && (
                    <div className="text-[10px] text-[#686B76] tabular-nums">
                      IVA: {formatCordobas(simulacion.resumen.montoIva)}
                    </div>
                  )}
                </div>

                <div className="px-3.5 py-2.5 rounded-xl bg-[#EEF2F8] border border-[#DCE2EC]">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    Cuota Promedio
                  </div>
                  <div className="text-sm font-bold text-[#1D2B4E] mt-0.5 tabular-nums">
                    {formatCordobas(simulacion.resumen.cuotaPromedio)}
                  </div>
                </div>

                <div className="px-3.5 py-2.5 rounded-xl bg-[#1D2B4E] border border-[#1D2B4E] text-white col-span-2 sm:col-span-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#FDC62B]">
                    Gran Total ARR
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5 tabular-nums">
                    {formatCordobas(simulacion.resumen.granTotalArreglo)}
                  </div>
                </div>
              </div>

              {/* Tabla de amortización Desktop */}
              <div className="hidden sm:block max-h-52 overflow-y-auto bg-white rounded-xl border border-[#DCE2EC]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#686B76] text-[11px] font-semibold uppercase tracking-wider border-b border-[#E5E8EE] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">Cuota</th>
                      <th className="py-2.5 px-3">Vencimiento</th>
                      <th className="py-2.5 px-3 text-right">Capital</th>
                      <th className="py-2.5 px-3 text-right">Interés</th>
                      <th className="py-2.5 px-3 text-right">Gastos Admin</th>
                      {tieneIva && <th className="py-2.5 px-3 text-right">IVA</th>}
                      <th className="py-2.5 px-3 text-right">Total Cuota</th>
                      <th className="py-2.5 px-3 text-right">Saldo Restante</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E8EE] text-[#1D2B4E]">
                    {simulacion.tablaAmortizacion.map((c) => (
                      <tr key={c.numeroCuota} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-2 px-3 font-mono text-[11px] font-semibold tabular-nums">
                          #{c.numeroCuota}/{numeroCuotas}
                        </td>
                        <td className="py-2 px-3 text-[#686B76] tabular-nums">
                          {formatFecha(c.fechaVencimiento)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {formatCordobas(c.capital)}
                        </td>
                        <td className="py-2 px-3 text-right text-amber-700 font-medium tabular-nums">
                          {formatCordobas(c.interes)}
                        </td>
                        <td className="py-2 px-3 text-right text-[#686B76] tabular-nums">
                          {formatCordobas(c.gastosAdmin)}
                        </td>
                        {tieneIva && (
                          <td className="py-2 px-3 text-right text-[#686B76] tabular-nums">
                            {formatCordobas(c.iva ?? 0)}
                          </td>
                        )}
                        <td className="py-2 px-3 text-right font-semibold text-[#1D2B4E] tabular-nums">
                          {formatCordobas(c.totalCuota)}
                        </td>
                        <td className="py-2 px-3 text-right text-[#686B76] tabular-nums">
                          {formatCordobas(c.saldoRestante)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Lista de amortización Móvil */}
              <div className="sm:hidden max-h-56 overflow-y-auto space-y-2">
                {simulacion.tablaAmortizacion.map((c) => (
                  <div
                    key={c.numeroCuota}
                    className="p-3 rounded-xl border border-[#DCE2EC] bg-white space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] tabular-nums">
                        Cuota #{c.numeroCuota} / {numeroCuotas}
                      </span>
                      <span className="text-[11px] text-[#686B76] tabular-nums">
                        {formatFecha(c.fechaVencimiento)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      <div className="text-[#686B76]">
                        Capital: <span className="font-medium text-[#1D2B4E] tabular-nums">{formatCordobas(c.capital)}</span>
                      </div>
                      <div className="text-[#686B76] text-right">
                        Interés: <span className="font-medium text-amber-700 tabular-nums">{formatCordobas(c.interes)}</span>
                      </div>
                      <div className="text-[#686B76]">
                        Gastos: <span className="font-medium text-[#1D2B4E] tabular-nums">{formatCordobas(c.gastosAdmin)}</span>
                      </div>
                      <div className="text-[#686B76] text-right">
                        Saldo: <span className="font-medium text-[#1D2B4E] tabular-nums">{formatCordobas(c.saldoRestante)}</span>
                      </div>
                    </div>
                    <div className="pt-1.5 border-t border-[#E5E8EE] flex items-center justify-between">
                      <span className="text-[11px] text-[#686B76]">Total Cuota</span>
                      <span className="font-bold text-[#1D2B4E] tabular-nums">
                        {formatCordobas(c.totalCuota)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sección 5: Cláusula Penal y Observaciones */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="arr-penalidad"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5"
              >
                Cláusula Penal por Incumplimiento (USD)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                  US$
                </span>
                <input
                  id="arr-penalidad"
                  type="number"
                  step="1"
                  min="0"
                  value={penalidadUsd}
                  onChange={(e) => setPenalidadUsd(Math.max(0, parseFloat(e.target.value) || 0))}
                  className="precision-input py-2 pl-10 pr-3 text-xs font-semibold tabular-nums"
                />
              </div>
              <p className="text-[11px] text-[#686B76] mt-1 tabular-nums flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>
                  Equivalente estimado: <strong className="text-[#1D2B4E]">{formatCordobas(penalidadEquivalenteCordobas)}</strong> (TC BCN {Number(tipoCambioBcn).toFixed(4)}).
                </span>
              </p>
            </div>

            <div>
              <label
                htmlFor="arr-observaciones"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5"
              >
                Justificación / Observaciones del Acuerdo
              </label>
              <input
                id="arr-observaciones"
                type="text"
                placeholder="Ej. Aprobado por Gerencia General tras renegociación con cliente"
                value={justificacion}
                onChange={(e) => setJustificacion(e.target.value)}
                className="precision-input py-2 text-xs"
              />
              <p className="text-[11px] text-[#686B76] mt-1 flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span>Se registrará en la bitácora del acuerdo formalizado.</span>
              </p>
            </div>
          </div>

          {/* Aviso de Asiento Contable Automático CXC_ARREGLO */}
          <div className="p-3.5 rounded-xl bg-[#EEF2F8]/80 border border-[#DCE2EC] flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0 mt-0.5">
              <BookOpenCheck className="w-4 h-4" />
            </div>
            <div className="text-xs leading-relaxed">
              <div className="font-semibold text-[#1D2B4E]">
                Asiento Contable Automático <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white border border-[#DCE2EC] ml-1">CXC_ARREGLO</span>
              </div>
              <p className="text-[#686B76] mt-0.5">
                Al formalizar el arreglo se reclasifican las facturas seleccionadas a estado <strong>EN_ARREGLO</strong> y el motor contable genera automáticamente el asiento <strong>CXC_ARREGLO</strong> reconociendo los intereses devengados, gastos administrativos e IVA aplicable según la configuración CxC vigente.
              </p>
            </div>
          </div>
        </form>

        {/* Footer Fijo BM */}
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            disabled={guardando}
            className="btn-precision-outline py-2 px-4 text-xs"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="simulador-arreglo-form"
            disabled={guardando || !simulacion || !sucursalId}
            className="btn-precision-primary py-2 px-5 text-xs"
          >
            {guardando ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Formalizando Acuerdo...
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                Formalizar y Activar Arreglo
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
