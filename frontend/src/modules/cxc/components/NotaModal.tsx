import React, { useState, useEffect, useMemo } from 'react';
import type { DocumentoCarteraItem } from '../types/cxc.types';
import { numberingApi } from '../../numbering/services/numbering.api';
import { cxcApi } from '../services/cxc.api';
import { CxcClientPicker } from './CxcClientPicker';
import {
  X,
  Check,
  AlertCircle,
  AlertTriangle,
  FileDiff,
  BookOpen,
  Loader2,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react';

interface NotaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  clientes: Array<{ id: string; nombre: string; rfc: string }>;
  tipoCambioBcn?: number;
}

type OrigenNotaTipo =
  | 'RETORNO_DANO'
  | 'PENALIDAD_ARREGLO'
  | 'INTERES_MORA'
  | 'AJUSTE'
  | 'DEVOLUCION_EQUIPO';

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

const getDefaultFechaVence = () =>
  new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

export const NotaModal: React.FC<NotaModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  clientes,
  tipoCambioBcn,
}) => {
  const [tipoNota, setTipoNota] = useState<'DEBITO' | 'CREDITO'>('DEBITO');
  const [clienteId, setClienteId] = useState('');
  const [sucursales, setSucursales] = useState<Array<{ id: string; nombre: string; codigo: string }>>([]);
  const [sucursalId, setSucursalId] = useState('');
  const [origen, setOrigen] = useState<OrigenNotaTipo>('RETORNO_DANO');
  const [condicionPago, setCondicionPago] = useState<'CREDITO' | 'CONTADO'>('CREDITO');
  const [subtotal, setSubtotal] = useState<number>(0);
  const [aplicaIva, setAplicaIva] = useState(false);
  const [fechaVence, setFechaVence] = useState(getDefaultFechaVence);
  const [concepto, setConcepto] = useState('');

  // Facturas pendientes para Nota de Crédito
  const [facturasPendientes, setFacturasPendientes] = useState<DocumentoCarteraItem[]>([]);
  const [cargandoFacturas, setCargandoFacturas] = useState(false);
  const [facturaReferenciaId, setFacturaReferenciaId] = useState('');

  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  // Cargar sucursales una vez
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
        console.warn('Error cargando sucursales para notas:', err);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Reset limpio al abrir
  useEffect(() => {
    if (!isOpen) return;
    setTipoNota('DEBITO');
    setClienteId('');
    setSucursalId(sucursales[0]?.id || '');
    setOrigen('RETORNO_DANO');
    setCondicionPago('CREDITO');
    setSubtotal(0);
    setAplicaIva(false);
    setFechaVence(getDefaultFechaVence());
    setConcepto('');
    setFacturasPendientes([]);
    setCargandoFacturas(false);
    setFacturaReferenciaId('');
    setError('');
  }, [isOpen, sucursales]);

  // Cierre con tecla Escape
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

  // Cargar facturas pendientes cuando tipoNota === 'CREDITO' y hay cliente seleccionado
  useEffect(() => {
    if (!isOpen || tipoNota !== 'CREDITO' || !clienteId) {
      setFacturasPendientes([]);
      setFacturaReferenciaId('');
      return;
    }

    let active = true;
    const cargarFacturas = async () => {
      setCargandoFacturas(true);
      setFacturaReferenciaId('');
      try {
        const data = await cxcApi.getAntiguedad({ clienteId, monedaVisualizacion: 'NIO' });
        if (!active) return;
        const grupo =
          data.clientes.find((c) => c.clienteId === clienteId) || data.clientes[0];
        const facs = (grupo?.documentos || [])
          .filter(
            (d) =>
              d.tipoDocumento === 'FACTURA' && Number(d.saldoPendienteCordobas) > 0.009,
          )
          .sort(
            (a, b) => new Date(a.fechaVence).getTime() - new Date(b.fechaVence).getTime(),
          );
        setFacturasPendientes(facs);
      } catch {
        if (!active) return;
        setFacturasPendientes([]);
      } finally {
        if (active) setCargandoFacturas(false);
      }
    };

    cargarFacturas();
    return () => {
      active = false;
    };
  }, [isOpen, tipoNota, clienteId]);

  const iva = aplicaIva ? round2(subtotal * 0.15) : 0;
  const total = round2(subtotal + iva);

  const facturaSeleccionada = useMemo(
    () => facturasPendientes.find((f) => f.id === facturaReferenciaId) || null,
    [facturasPendientes, facturaReferenciaId],
  );

  const excedeSaldoFactura =
    tipoNota === 'CREDITO' &&
    facturaSeleccionada !== null &&
    total > round2(facturaSeleccionada.saldoPendienteCordobas) + 0.01;

  const handleCambiarTipoNota = (nextTipo: 'DEBITO' | 'CREDITO') => {
    setTipoNota(nextTipo);
    if (nextTipo === 'CREDITO') {
      if (origen === 'RETORNO_DANO') setOrigen('DEVOLUCION_EQUIPO');
      setCondicionPago('CREDITO');
    } else {
      setFacturaReferenciaId('');
      if (origen === 'DEVOLUCION_EQUIPO') setOrigen('RETORNO_DANO');
    }
  };

  const handleAplicarSaldoFactura = () => {
    if (!facturaSeleccionada) return;
    const saldo = round2(facturaSeleccionada.saldoPendienteCordobas);
    if (aplicaIva) {
      setSubtotal(round2(saldo / 1.15));
    } else {
      setSubtotal(saldo);
    }
  };

  // Líneas de vista previa contable sincronizadas con cxc-notas.service.ts
  const lineasAsientoPreview = useMemo(() => {
    if (total <= 0) return [];
    if (tipoNota === 'DEBITO') {
      const lineas: Array<{ codigo: string; nombre: string; debe: number; haber: number }> = [
        condicionPago === 'CREDITO'
          ? {
              codigo: '110301',
              nombre: 'CUENTAS POR COBRAR CLIENTES',
              debe: total,
              haber: 0,
            }
          : {
              codigo: '110101',
              nombre: 'CAJA GENERAL (COBRO CONTADO)',
              debe: total,
              haber: 0,
            },
        {
          codigo: '410401',
          nombre: 'OTROS INGRESOS',
          debe: 0,
          haber: round2(subtotal),
        },
      ];
      if (iva > 0) {
        lineas.push({
          codigo: '210201',
          nombre: 'IVA 15% POR PAGAR',
          debe: 0,
          haber: iva,
        });
      }
      return lineas;
    }

    // NOTA DE CRÉDITO
    const lineas: Array<{ codigo: string; nombre: string; debe: number; haber: number }> = [
      {
        codigo: '410103',
        nombre: 'DESCUENTOS Y DEVOLUCIONES SOBRE VENTAS',
        debe: round2(subtotal),
        haber: 0,
      },
    ];
    if (iva > 0) {
      lineas.push({
        codigo: '210201',
        nombre: 'IVA 15% POR PAGAR',
        debe: iva,
        haber: 0,
      });
    }
    lineas.push({
      codigo: '110301',
      nombre: 'CUENTAS POR COBRAR CLIENTES',
      debe: 0,
      haber: total,
    });
    return lineas;
  }, [tipoNota, condicionPago, subtotal, iva, total]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!clienteId) {
      setError('Seleccione un cliente para emitir la nota.');
      return;
    }
    if (subtotal <= 0) {
      setError('El subtotal debe ser mayor a C$ 0.00.');
      return;
    }
    if (!concepto.trim()) {
      setError('Ingrese el concepto o justificación de la nota.');
      return;
    }

    setGuardando(true);
    try {
      await cxcApi.crearNota({
        clienteId,
        sucursalId: sucursalId || undefined,
        tipoNota,
        origen,
        condicionPago: tipoNota === 'CREDITO' ? 'CREDITO' : condicionPago,
        subtotal: round2(subtotal),
        iva,
        total,
        fechaVence,
        moneda: 'NIO',
        tipoCambioEmision: tipoCambioBcn,
        concepto: concepto.trim(),
        facturaReferenciaId:
          tipoNota === 'CREDITO' && facturaReferenciaId ? facturaReferenciaId : undefined,
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(normalizeErrorMessage(err, 'Error al emitir la nota.'));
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
      aria-labelledby="nota-modal-title"
    >
      <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden border border-[#DCE2EC] shadow-xl">
        {/* Header Unificado BM */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#1D2B4E] text-white border-b-2 border-[#FDC62B] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FDC62B]/15 border border-[#FDC62B]/40 flex items-center justify-center shrink-0">
              <FileDiff className="w-4.5 h-4.5 text-[#FDC62B]" />
            </div>
            <div className="min-w-0">
              <h2 id="nota-modal-title" className="text-sm sm:text-base font-bold tracking-tight truncate">
                Emitir {tipoNota === 'DEBITO' ? 'Nota de Débito (ND)' : 'Nota de Crédito (NC)'}
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Cargos o abonos extraordinarios a cartera en C$ con póliza contable automática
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

        {/* Formulario Scrollable */}
        <form id="nota-cxc-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">{error}</span>
            </div>
          )}

          {/* Switch BM: Nota de Débito vs Nota de Crédito */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#F4F6F9] border border-[#DCE2EC] rounded-xl">
            <button
              type="button"
              onClick={() => handleCambiarTipoNota('DEBITO')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                tipoNota === 'DEBITO'
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-white/70'
              }`}
            >
              <ArrowUpRight
                className={`w-4 h-4 ${tipoNota === 'DEBITO' ? 'text-[#FDC62B]' : 'text-amber-600'}`}
              />
              <span>Nota de Débito (Cargo)</span>
            </button>

            <button
              type="button"
              onClick={() => handleCambiarTipoNota('CREDITO')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                tipoNota === 'CREDITO'
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-white/70'
              }`}
            >
              <ArrowDownLeft
                className={`w-4 h-4 ${tipoNota === 'CREDITO' ? 'text-[#FDC62B]' : 'text-emerald-600'}`}
              />
              <span>Nota de Crédito (Abono)</span>
            </button>
          </div>

          {/* Cliente y Sucursal */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Cliente *
              </label>
              <CxcClientPicker
                clientes={clientes}
                value={clienteId}
                onChange={(id) => setClienteId(id)}
                placeholder="Buscar cliente para emitir nota..."
                defaultFilter="ALL"
                title="Seleccionar Cliente — Nota Débito / Crédito"
                subtitle="Busca por nombre comercial, razón social o RUC / Cédula"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Sucursal Emisora *
              </label>
              <select
                value={sucursalId}
                onChange={(e) => setSucursalId(e.target.value)}
                required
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

          {/* Selector Opcional de Factura de Referencia (Solo Nota de Crédito) */}
          {tipoNota === 'CREDITO' && clienteId && (
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E]">
                  Factura de Referencia (opcional)
                </label>
                {cargandoFacturas && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#686B76]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D2B4E]" />
                    Buscando facturas...
                  </span>
                )}
              </div>

              <select
                value={facturaReferenciaId}
                onChange={(e) => setFacturaReferenciaId(e.target.value)}
                disabled={cargandoFacturas}
                className="precision-input py-2 text-xs bg-white"
              >
                <option value="">
                  {facturasPendientes.length > 0
                    ? '-- Sin factura específica (abono general a cartera) --'
                    : '-- El cliente no tiene facturas pendientes de cobro --'}
                </option>
                {facturasPendientes.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.folio} · Vence {formatFecha(f.fechaVence)} · Saldo {formatCordobas(f.saldoPendienteCordobas)}
                  </option>
                ))}
              </select>

              {facturaSeleccionada && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white px-3 py-2 rounded-lg border border-[#E5E8EE]">
                  <span className="text-[#686B76] tabular-nums">
                    Saldo actual de <strong className="font-mono text-[#1D2B4E]">{facturaSeleccionada.folio}</strong>:{' '}
                    <strong className="font-mono text-[#1D2B4E]">
                      {formatCordobas(facturaSeleccionada.saldoPendienteCordobas)}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={handleAplicarSaldoFactura}
                    className="text-[11px] font-semibold text-[#1D2B4E] underline decoration-[#FDC62B] decoration-2 underline-offset-2 hover:text-[#14203C] cursor-pointer"
                  >
                    Aplicar saldo exacto
                  </button>
                </div>
              )}

              {excedeSaldoFactura && facturaSeleccionada && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                  <span>
                    El total de la Nota de Crédito (<strong className="font-mono tabular-nums">{formatCordobas(total)}</strong>) supera el saldo pendiente de la factura{' '}
                    <strong className="font-mono">{facturaSeleccionada.folio}</strong> (<strong className="font-mono tabular-nums">{formatCordobas(facturaSeleccionada.saldoPendienteCordobas)}</strong>). La factura quedará saldada en C$ 0.00.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Origen y Condición de Pago */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Origen / Causa *
              </label>
              <select
                value={origen}
                onChange={(e) => setOrigen(e.target.value as OrigenNotaTipo)}
                className="precision-input py-2 text-xs font-medium"
              >
                <option value="RETORNO_DANO">Daño en Retorno de Equipo</option>
                <option value="PENALIDAD_ARREGLO">Penalidad por Incumplimiento</option>
                <option value="INTERES_MORA">Intereses Moratorios</option>
                <option value="AJUSTE">Ajuste / Gastos Administrativos</option>
                <option value="DEVOLUCION_EQUIPO">Devolución / Descuento</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Condición de Pago
              </label>
              <select
                value={tipoNota === 'CREDITO' ? 'CREDITO' : condicionPago}
                onChange={(e) => setCondicionPago(e.target.value as 'CREDITO' | 'CONTADO')}
                disabled={tipoNota === 'CREDITO'}
                className="precision-input py-2 text-xs font-medium"
              >
                <option value="CREDITO">Crédito (Afecta Cartera CxC)</option>
                <option value="CONTADO">Contado (Cobro directo en Caja)</option>
              </select>
            </div>
          </div>

          {/* Importes y Vencimiento */}
          <div className="p-4 bg-[#F8FAFC] rounded-xl border border-[#DCE2EC] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Subtotal (C$) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={subtotal || ''}
                  onChange={(e) => setSubtotal(parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  className="precision-input py-2 text-xs font-semibold font-mono tabular-nums bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Fecha Vencimiento
                </label>
                <input
                  type="date"
                  value={fechaVence}
                  onChange={(e) => setFechaVence(e.target.value)}
                  className="precision-input py-2 text-xs tabular-nums bg-white"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-[#E5E8EE] flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-[#1D2B4E]">
                <input
                  type="checkbox"
                  checked={aplicaIva}
                  onChange={(e) => setAplicaIva(e.target.checked)}
                  className="rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B]"
                />
                <span className="tabular-nums">
                  Aplica IVA 15% ({formatCordobas(iva)})
                </span>
              </label>

              <div className="text-right">
                <span className="text-[11px] text-[#686B76] mr-1.5">Total Nota:</span>
                <span className="text-base font-bold font-mono text-[#1D2B4E] tabular-nums">
                  {formatCordobas(total)}
                </span>
              </div>
            </div>
          </div>

          {/* Vista Previa Compacta del Asiento Contable */}
          {lineasAsientoPreview.length > 0 && (
            <div className="rounded-xl border border-[#DCE2EC] bg-white overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-3.5 h-3.5 text-[#1D2B4E]" />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    Vista Previa del Asiento Contable
                  </span>
                </div>
                <span className="text-[10px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] border border-[#DCE2EC] px-2 py-0.5 rounded-full">
                  {tipoNota === 'DEBITO'
                    ? condicionPago === 'CREDITO'
                      ? 'ND Crédito'
                      : 'ND Contado'
                    : 'NC Abono'}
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
                    {lineasAsientoPreview.map((l, idx) => (
                      <tr key={`${l.codigo}-${idx}`}>
                        <td className={`py-1.5 px-3 ${l.haber > 0 ? 'pl-6' : ''}`}>
                          <span className="font-mono font-semibold">{l.codigo}</span>{' '}
                          <span className="text-[#686B76]">· {l.nombre}</span>
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium">
                          {l.debe > 0 ? formatCordobas(l.debe) : '—'}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium">
                          {l.haber > 0 ? formatCordobas(l.haber) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-[#F8FAFC] border-t border-[#DCE2EC] font-semibold text-[#1D2B4E]">
                    <tr>
                      <td className="py-1.5 px-3 uppercase tracking-wider text-[10px] text-[#686B76]">
                        Totales Cuadrados
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                        {formatCordobas(total)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                        {formatCordobas(total)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* Concepto */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
              Concepto / Justificación *
            </label>
            <textarea
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              required
              rows={2}
              placeholder={
                tipoNota === 'DEBITO'
                  ? 'Ej. Cobro por reparación de marco de andamio dañado en retorno según acta de devolución...'
                  : 'Ej. Descuento o ajuste por devolución anticipada de equipo en obra...'
              }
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
            form="nota-cxc-form"
            disabled={guardando || subtotal <= 0}
            className="btn-precision-primary py-2 text-xs w-full sm:w-auto cursor-pointer"
          >
            {guardando ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Emitiendo nota...
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                {tipoNota === 'DEBITO' ? 'Emitir Nota de Débito' : 'Emitir Nota de Crédito'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
