import React, { useState, useEffect, useMemo } from 'react';
import { X, Plus, Trash2, ShoppingBag, AlertTriangle, Package, FileText } from 'lucide-react';
import type { Provider } from '../../providers/types/provider.types';
import type { Insumo } from '../../insumos/types/insumo.types';
import { createCompraInsumo, getSaldosCuentasPago } from '../services/purchases.api';
import { formatCurrency } from '../../../shared/utils/formatters';
import {
  UNIT_COST_INPUT_STEP,
  cashBalanceCovers,
  documentTotalGap,
  documentTotalsMatch,
  roundMoney2,
  unitCostExceedsPrecision,
} from '../utils/compra-insumo-cost';

interface CompraInsumoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  providers: Provider[];
  insumos: Insumo[];
}

interface LineDraft {
  insumoId: string;
  cantidad: string;
  costoUnitario: string;
  incluyeIva: boolean;
}

function costInputValue(costo: number | string | null | undefined): string {
  return Number(costo || 0) > 0 ? String(Number(costo)) : '';
}

function draftLine(insumo: Insumo | undefined): LineDraft[] {
  if (!insumo) return [];
  return [
    {
      insumoId: insumo.id,
      cantidad: '1',
      costoUnitario: costInputValue(insumo.costoUnitario),
      incluyeIva: insumo.costoIncluyeIva !== false,
    },
  ];
}

function TotalDocumentoField({
  value,
  onChange,
  invalid,
}: {
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
}) {
  return (
    <div>
      <label
        htmlFor="compra-total-documento"
        className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5"
      >
        Total del documento <span className="text-red-600">*</span>
      </label>
      <input
        id="compra-total-documento"
        type="number"
        step="0.01"
        min="0"
        inputMode="decimal"
        required
        placeholder="0.00"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid}
        aria-describedby="compra-total-documento-ayuda"
        className={`precision-input tabular-nums text-right ${
          invalid ? 'border-red-400 focus:border-red-500' : ''
        }`}
      />
      <p id="compra-total-documento-ayuda" className="mt-1 text-[10px] leading-snug text-[#686B76]">
        Total impreso en la factura del proveedor, IVA incluido.
      </p>
    </div>
  );
}

export const CUENTAS_EGRESO = [
  { codigo: '110201', label: '110201 - LA FISE 750-100-489' },
  { codigo: '110202', label: '110202 - LA FISE 133-023-603' },
  { codigo: '110203', label: '110203 - BANPRO 701-279-700' },
  { codigo: '110205', label: '110205 - BANPRO US 711-279-691' },
  { codigo: '110102', label: '110102 - CAJA CHICA' },
  { codigo: '110101', label: '110101 - CAJA GENERAL' },
];

export const CompraInsumoModal: React.FC<CompraInsumoModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  providers,
  insumos,
}) => {
  const [proveedorId, setProveedorId] = useState('');
  const [proveedorNombre, setProveedorNombre] = useState('');
  const [numeroFactura, setNumeroFactura] = useState('');
  const [fechaCompra, setFechaCompra] = useState(() => new Date().toISOString().slice(0, 10));
  const [condicionPago, setCondicionPago] = useState<'CONTADO' | 'CREDITO'>('CONTADO');
  const [plazoCreditoDias, setPlazoCreditoDias] = useState('30');
  const [metodoPago, setMetodoPago] = useState('TRANSFERENCIA');
  const [cuentaPagoCodigo, setCuentaPagoCodigo] = useState('110201');
  const [aplicaIva, setAplicaIva] = useState(true);
  const [recibirInmediato, setRecibirInmediato] = useState(true);
  const [notas, setNotas] = useState('');
  const [totalDocumento, setTotalDocumento] = useState('');
  const [lines, setLines] = useState<LineDraft[]>(() =>
    isOpen ? draftLine(insumos[0]) : [],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saldosPago, setSaldosPago] = useState<Record<string, number>>({});
  const [saldosLoaded, setSaldosLoaded] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const firstProv = providers.find((p) => p.activo) || providers[0];
      setProveedorId(firstProv?.id || '');
      setProveedorNombre(firstProv?.nombre || '');
      setNumeroFactura('');
      setFechaCompra(new Date().toISOString().slice(0, 10));
      setCondicionPago(firstProv?.condicionPago === 'CREDITO' ? 'CREDITO' : 'CONTADO');
      setPlazoCreditoDias(String(firstProv?.plazoCreditoDias || 30));
      setMetodoPago('TRANSFERENCIA');
      setCuentaPagoCodigo('110201');
      setAplicaIva(true);
      setRecibirInmediato(true);
      setNotas('');
      setTotalDocumento('');
      setLines(draftLine(insumos[0]));
      setError(null);
      setSaldosPago({});
      setSaldosLoaded(false);
    }
  }, [isOpen, providers, insumos]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    getSaldosCuentasPago()
      .then((rows) => {
        if (cancelled) return;
        const map: Record<string, number> = {};
        for (const row of rows) map[row.codigo] = Number(row.saldoDisponible || 0);
        setSaldosPago(map);
        setSaldosLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setSaldosLoaded(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, saving, onClose]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let iva = 0;
    for (const l of lines) {
      const sub = roundMoney2((Number(l.cantidad) || 0) * (Number(l.costoUnitario) || 0));
      const lineIva = aplicaIva && l.incluyeIva ? roundMoney2(sub * 0.15) : 0;
      subtotal = roundMoney2(subtotal + sub);
      iva = roundMoney2(iva + lineIva);
    }
    return {
      subtotal,
      iva,
      total: roundMoney2(subtotal + iva),
    };
  }, [lines, aplicaIva]);

  const totalDocumentoNumero = useMemo(() => {
    const raw = totalDocumento.trim().replace(',', '.');
    if (raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }, [totalDocumento]);

  const diferenciaDocumento =
    totalDocumentoNumero === null ? null : roundMoney2(totalDocumentoNumero - totals.total);
  const documentoDescuadrado =
    totalDocumentoNumero !== null && !documentTotalsMatch(totalDocumentoNumero, totals.total);
  const saldoCuenta = saldosPago[cuentaPagoCodigo];
  const saldoConocido = condicionPago === 'CONTADO' && saldosLoaded;
  const sinSaldo =
    saldoConocido && !cashBalanceCovers(saldoCuenta ?? 0, totals.total);
  const cuentaSeleccionada = CUENTAS_EGRESO.find((c) => c.codigo === cuentaPagoCodigo);

  if (!isOpen) return null;

  const handleProviderChange = (id: string) => {
    setProveedorId(id);
    const found = providers.find((p) => p.id === id);
    if (found) {
      setProveedorNombre(found.nombre);
      setCondicionPago(found.condicionPago === 'CREDITO' ? 'CREDITO' : 'CONTADO');
      setPlazoCreditoDias(String(found.plazoCreditoDias || 30));
    }
  };

  const handleAddLine = () => {
    const first = insumos[0];
    if (!first) return;
    setLines((prev) => [
      ...prev,
      {
        insumoId: first.id,
        cantidad: '1',
        costoUnitario: costInputValue(first.costoUnitario),
        incluyeIva: first.costoIncluyeIva !== false,
      },
    ]);
  };

  const handleLineChange = (idx: number, patch: Partial<LineDraft>) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.insumoId) {
          const ins = insumos.find((x) => x.id === patch.insumoId);
          if (ins) {
            next.costoUnitario = costInputValue(ins.costoUnitario);
            next.incluyeIva = ins.costoIncluyeIva !== false;
          }
        }
        return next;
      }),
    );
  };

  const handleRemoveLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proveedorId && !proveedorNombre.trim()) {
      setError('Selecciona o indica un proveedor para la compra.');
      return;
    }
    if (lines.length === 0) {
      setError('Agrega al menos un insumo en la orden de compra.');
      return;
    }
    for (const l of lines) {
      if (
        !l.insumoId ||
        Number(l.cantidad) <= 0 ||
        l.costoUnitario.trim() === '' ||
        Number.isNaN(Number(l.costoUnitario)) ||
        Number(l.costoUnitario) < 0 ||
        unitCostExceedsPrecision(l.costoUnitario)
      ) {
        setError(
          'Verifica que cada línea tenga insumo, cantidad > 0 y un costo unitario válido de hasta 5 decimales.',
        );
        return;
      }
    }
    if (totalDocumentoNumero === null || totalDocumentoNumero < 0) {
      setError('Indica el total del documento del proveedor, IVA incluido.');
      return;
    }
    if (documentoDescuadrado) {
      const diferencia = documentTotalGap(totalDocumentoNumero, totals.total);
      setError(
        `El total de las líneas (${formatCurrency(totals.total)}) no coincide con el total del documento (${formatCurrency(totalDocumentoNumero)}). Diferencia: ${formatCurrency(diferencia)}. Ajusta las líneas o el total antes de confirmar. La tolerancia es de C$ 0.01.`,
      );
      return;
    }
    if (condicionPago === 'CONTADO' && saldosLoaded && sinSaldo) {
      setError(
        `No hay saldo suficiente en ${cuentaSeleccionada?.label || cuentaPagoCodigo} para registrar esta compra de contado. Saldo disponible: ${formatCurrency(saldoCuenta ?? 0)}. Total de la compra: ${formatCurrency(totals.total)}.`,
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await createCompraInsumo({
        proveedorId: proveedorId || undefined,
        proveedorNombre: proveedorNombre.trim() || undefined,
        numeroFactura: numeroFactura.trim() || undefined,
        fechaCompra,
        condicionPago,
        plazoCreditoDias: condicionPago === 'CREDITO' ? Number(plazoCreditoDias) || 0 : 0,
        metodoPago,
        cuentaPagoCodigo,
        aplicaIva,
        recibirInmediato,
        notas: notas.trim() || undefined,
        totalDocumento: roundMoney2(totalDocumentoNumero),
        items: lines.map((l) => ({
          insumoId: l.insumoId,
          cantidad: Number(l.cantidad),
          costoUnitario: Number(l.costoUnitario),
          incluyeIva: l.incluyeIva,
        })),
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      const raw = err.response?.data?.message;
      const text = Array.isArray(raw) ? raw.filter(Boolean).join(' ') : raw;
      setError(text || 'Error al registrar la compra de insumos.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1D2B4E]/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compra-insumo-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#DCE2EC] flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header Unificado BM */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="compra-insumo-modal-title"
                className="text-sm sm:text-base font-bold text-[#1D2B4E] leading-tight"
              >
                Nueva Compra de Insumos y Repuestos
              </h2>
              <p className="text-xs text-[#686B76] mt-0.5 truncate">
                Factura multi-línea con ingreso automático a Bodega, Kardex, Asiento Contable y CxP
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar modal de compra de insumos"
            className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1 text-xs">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span className="font-medium">{error}</span>
              </div>
            )}

            {/* Sección 1: Proveedor, Factura y Condiciones */}
            <section className="p-4 bg-white rounded-xl border border-[#E5E8EE] space-y-3.5">
              <div className="flex items-center gap-2 border-b border-[#E5E8EE] pb-2">
                <FileText className="w-3.5 h-3.5 text-[#1D2B4E]" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Datos de Facturación y Condición de Pago
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div className={!proveedorId ? 'sm:col-span-2' : undefined}>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Proveedor <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={proveedorId}
                    onChange={(e) => handleProviderChange(e.target.value)}
                    className="precision-input"
                  >
                    <option value="">-- Otro / Manual --</option>
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} ({p.tipo})
                      </option>
                    ))}
                  </select>
                  {!proveedorId && (
                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label
                          htmlFor="compra-proveedor-manual"
                          className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5"
                        >
                          Nombre del proveedor <span className="text-red-600">*</span>
                        </label>
                        <input
                          id="compra-proveedor-manual"
                          type="text"
                          placeholder="Nombre del proveedor"
                          value={proveedorNombre}
                          onChange={(e) => setProveedorNombre(e.target.value)}
                          className="precision-input"
                        />
                      </div>
                      <TotalDocumentoField
                        value={totalDocumento}
                        onChange={setTotalDocumento}
                        invalid={documentoDescuadrado}
                      />
                    </div>
                  )}
                </div>

                {proveedorId && (
                  <TotalDocumentoField
                    value={totalDocumento}
                    onChange={setTotalDocumento}
                    invalid={documentoDescuadrado}
                  />
                )}

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Nº Factura / Documento
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. FAC-001428"
                    value={numeroFactura}
                    onChange={(e) => setNumeroFactura(e.target.value)}
                    className="precision-input font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Fecha de Compra <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="date"
                    value={fechaCompra}
                    onChange={(e) => setFechaCompra(e.target.value)}
                    className="precision-input tabular-nums"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Condición de Pago
                  </label>
                  <select
                    value={condicionPago}
                    onChange={(e) => setCondicionPago(e.target.value as 'CONTADO' | 'CREDITO')}
                    className="precision-input"
                  >
                    <option value="CONTADO">CONTADO (Pago inmediato)</option>
                    <option value="CREDITO">CRÉDITO (Cuenta por Pagar 210101)</option>
                  </select>
                </div>

                {condicionPago === 'CREDITO' ? (
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                      Plazo de Crédito (días)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={plazoCreditoDias}
                      onChange={(e) => setPlazoCreditoDias(e.target.value)}
                      className="precision-input tabular-nums"
                    />
                  </div>
                ) : (
                  <div className="sm:col-span-2 lg:col-span-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                      Forma y Cuenta de Pago
                    </label>
                    <select
                      value={cuentaPagoCodigo}
                      onChange={(e) => {
                        const code = e.target.value;
                        setCuentaPagoCodigo(code);
                        setMetodoPago(code.startsWith('1101') ? 'EFECTIVO' : 'TRANSFERENCIA');
                      }}
                      className="precision-input"
                    >
                      {CUENTAS_EGRESO.map((c) => (
                        <option key={c.codigo} value={c.codigo}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <p
                      className={`mt-1 text-[10px] leading-snug ${
                        sinSaldo ? 'text-red-700 font-semibold' : 'text-[#686B76]'
                      }`}
                    >
                      {saldosLoaded
                        ? `Saldo disponible en libros: ${formatCurrency(saldoCuenta ?? 0)}`
                        : 'El saldo de esta cuenta se confirma al guardar.'}
                      {sinSaldo
                        ? ` No alcanza para el total de la compra (${formatCurrency(totals.total)}).`
                        : ''}
                    </p>
                  </div>
                )}
              </div>

              <div className="bg-[#F8FAFC] border border-[#E5E8EE] rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-x-6 gap-y-2">
                <label className="flex items-center gap-2 font-medium text-[#1D2B4E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aplicaIva}
                    onChange={(e) => setAplicaIva(e.target.checked)}
                    className="rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B]"
                  />
                  <span>Calcular IVA 15% acreditable (110702)</span>
                </label>
                <label className="flex items-center gap-2 font-medium text-[#1D2B4E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recibirInmediato}
                    onChange={(e) => setRecibirInmediato(e.target.checked)}
                    className="rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B]"
                  />
                  <span>Recibir ahora (sumar stock + Kardex)</span>
                </label>
              </div>
            </section>

            {/* Sección 2: Detalle de Insumos (Tabla Desktop + Tarjetas Móvil) */}
            <section className="border border-[#DCE2EC] rounded-xl overflow-hidden bg-white">
              <div className="bg-[#F8FAFC] px-4 py-2.5 border-b border-[#E5E8EE] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Package className="w-4 h-4 text-[#1D2B4E]" />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    Detalle de Insumos a Comprar
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#EEF2F8] text-[#1D2B4E] tabular-nums">
                    {lines.length} {lines.length === 1 ? 'línea' : 'líneas'}
                  </span>
                  <span
                    className={`text-[11px] font-semibold tabular-nums ${
                      documentoDescuadrado ? 'text-red-700' : 'text-[#686B76]'
                    }`}
                  >
                    {diferenciaDocumento === null
                      ? `Calculado ${formatCurrency(totals.total)}`
                      : `Calculado ${formatCurrency(totals.total)} · Diferencia ${formatCurrency(Math.abs(diferenciaDocumento))}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAddLine}
                  disabled={insumos.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#FDC62B]" />
                  <span>Agregar Línea</span>
                </button>
              </div>

              {insumos.length === 0 ? (
                <div className="p-6 text-center text-xs text-amber-800 bg-amber-50 border-t border-amber-200/60">
                  No hay insumos registrados en el catálogo de Bodega. Crea primero los insumos en
                  Bodega de Insumos.
                </div>
              ) : (
                <>
                  {/* Vista Desktop: Tabla B2B Limpia */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                          <th className="py-2.5 px-3.5">Insumo / Repuesto</th>
                          <th className="py-2.5 px-3 w-28 text-right">Cantidad</th>
                          <th className="py-2.5 px-3 w-36 text-right">Costo Unit. (C$)</th>
                          <th className="py-2.5 px-3 w-20 text-center">IVA</th>
                          <th className="py-2.5 px-3.5 w-36 text-right">Total Línea</th>
                          <th className="py-2.5 px-2.5 w-10 text-right" aria-label="Quitar" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E8EE]">
                        {lines.map((line, idx) => {
                          const sub = roundMoney2(
                            (Number(line.cantidad) || 0) * (Number(line.costoUnitario) || 0),
                          );
                          const iva = aplicaIva && line.incluyeIva ? roundMoney2(sub * 0.15) : 0;
                          return (
                            <tr key={idx} className="hover:bg-[#F8FAFC]/80">
                              <td className="py-2.5 px-3.5">
                                <select
                                  value={line.insumoId}
                                  onChange={(e) =>
                                    handleLineChange(idx, { insumoId: e.target.value })
                                  }
                                  className="w-full px-2.5 py-2 bg-[#F8FAFC] border border-[#DCE2EC] rounded-lg text-xs text-[#1D2B4E] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                                >
                                  {insumos.map((ins) => (
                                    <option key={ins.id} value={ins.id}>
                                      {ins.codigo ? `[${ins.codigo}] ` : ''}
                                      {ins.nombre} ({ins.unidadMedida} · Stock:{' '}
                                      {Number(ins.stockActual)})
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2.5 px-3">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  placeholder="Cant."
                                  value={line.cantidad}
                                  onChange={(e) =>
                                    handleLineChange(idx, { cantidad: e.target.value })
                                  }
                                  className="w-full px-2.5 py-2 bg-[#F8FAFC] border border-[#DCE2EC] rounded-lg text-xs text-[#1D2B4E] text-right tabular-nums focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <input
                                  type="number"
                                  step={UNIT_COST_INPUT_STEP}
                                  min="0"
                                  placeholder="0.00000"
                                  inputMode="decimal"
                                  value={line.costoUnitario}
                                  onChange={(e) =>
                                    handleLineChange(idx, { costoUnitario: e.target.value })
                                  }
                                  className="w-full px-2.5 py-2 bg-[#F8FAFC] border border-[#DCE2EC] rounded-lg text-xs text-[#1D2B4E] text-right tabular-nums focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                                />
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <label className="inline-flex items-center justify-center gap-1 text-[11px] text-[#686B76] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    disabled={!aplicaIva}
                                    checked={aplicaIva && line.incluyeIva}
                                    onChange={(e) =>
                                      handleLineChange(idx, { incluyeIva: e.target.checked })
                                    }
                                    className="rounded border-[#DCE2EC]"
                                  />
                                  <span>15%</span>
                                </label>
                              </td>
                              <td className="py-2.5 px-3.5 text-right font-semibold text-[#1D2B4E] tabular-nums">
                                {formatCurrency(sub + iva)}
                              </td>
                              <td className="py-2.5 px-2.5 text-right">
                                {lines.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveLine(idx)}
                                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                    title="Eliminar línea"
                                    aria-label={`Eliminar línea ${idx + 1}`}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Vista Móvil: Tarjetas Táctiles */}
                  <div className="md:hidden divide-y divide-[#E5E8EE]">
                    {lines.map((line, idx) => {
                      const sub = roundMoney2(
                        (Number(line.cantidad) || 0) * (Number(line.costoUnitario) || 0),
                      );
                      const iva = aplicaIva && line.incluyeIva ? roundMoney2(sub * 0.15) : 0;
                      return (
                        <div key={idx} className="p-3.5 space-y-3 bg-white">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] tabular-nums">
                              Línea #{idx + 1}
                            </span>
                            {lines.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveLine(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Quitar</span>
                              </button>
                            )}
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-[#686B76] mb-1">
                              Insumo / Repuesto
                            </label>
                            <select
                              value={line.insumoId}
                              onChange={(e) => handleLineChange(idx, { insumoId: e.target.value })}
                              className="precision-input py-2 text-xs"
                            >
                              {insumos.map((ins) => (
                                <option key={ins.id} value={ins.id}>
                                  {ins.codigo ? `[${ins.codigo}] ` : ''}
                                  {ins.nombre} ({ins.unidadMedida} · Stock: {Number(ins.stockActual)})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-[#686B76] mb-1">
                                Cantidad
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                placeholder="0"
                                value={line.cantidad}
                                onChange={(e) =>
                                  handleLineChange(idx, { cantidad: e.target.value })
                                }
                                className="precision-input py-2 text-xs text-right tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[#686B76] mb-1">
                                Costo Unit. (C$)
                              </label>
                              <input
                                type="number"
                                step={UNIT_COST_INPUT_STEP}
                                min="0"
                                placeholder="0.00000"
                                inputMode="decimal"
                                value={line.costoUnitario}
                                onChange={(e) =>
                                  handleLineChange(idx, { costoUnitario: e.target.value })
                                }
                                className="precision-input py-2 text-xs text-right tabular-nums"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-[#E5E8EE]">
                            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1D2B4E] cursor-pointer">
                              <input
                                type="checkbox"
                                disabled={!aplicaIva}
                                checked={aplicaIva && line.incluyeIva}
                                onChange={(e) =>
                                  handleLineChange(idx, { incluyeIva: e.target.checked })
                                }
                                className="rounded border-[#DCE2EC]"
                              />
                              <span>Aplica IVA (15%)</span>
                            </label>
                            <div className="text-right">
                              <span className="text-[10px] uppercase tracking-wider text-[#686B76] block">
                                Total Línea
                              </span>
                              <span className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                                {formatCurrency(sub + iva)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>

            {/* Sección 3: Notas y Resumen Financiero */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className="lg:col-span-6 flex flex-col">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                  Notas / Observaciones
                </label>
                <textarea
                  rows={3}
                  placeholder="Ej. Reposición quincenal de lubricantes y filtros para taller central"
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  className="precision-input resize-none flex-1"
                />
              </div>

              <div className="lg:col-span-6 rounded-xl border border-[#DCE2EC] overflow-hidden flex flex-col justify-between bg-white">
                <div className="p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[#686B76]">
                    <span>Subtotal Neto:</span>
                    <span className="font-semibold text-[#1D2B4E] tabular-nums">
                      {formatCurrency(totals.subtotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#686B76]">
                    <span>IVA Acreditable (15%)</span>
                    <span className="font-semibold text-[#1D2B4E] tabular-nums">
                      {formatCurrency(totals.iva)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#686B76]">
                    <span>Total del documento</span>
                    <span className="font-semibold text-[#1D2B4E] tabular-nums">
                      {totalDocumentoNumero === null
                        ? '—'
                        : formatCurrency(totalDocumentoNumero)}
                    </span>
                  </div>
                  <div
                    className={`flex items-center justify-between ${
                      diferenciaDocumento === null
                        ? 'text-[#686B76]'
                        : documentoDescuadrado
                          ? 'text-red-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    <span>Diferencia</span>
                    <span className="font-semibold tabular-nums">
                      {diferenciaDocumento === null
                        ? '—'
                        : formatCurrency(Math.abs(diferenciaDocumento))}
                    </span>
                  </div>
                  {documentoDescuadrado && diferenciaDocumento !== null && (
                    <p className="text-[11px] leading-snug text-red-700">
                      {diferenciaDocumento > 0
                        ? `Las líneas están ${formatCurrency(diferenciaDocumento)} por debajo del documento.`
                        : `Las líneas superan el documento por ${formatCurrency(Math.abs(diferenciaDocumento))}.`}{' '}
                      La tolerancia es de C$ 0.01.
                    </p>
                  )}
                  {totalDocumentoNumero !== null && !documentoDescuadrado && (
                    <p className="text-[11px] leading-snug text-emerald-700">
                      El total de las líneas coincide con el documento.
                    </p>
                  )}
                </div>
                <div className="px-4 py-3 bg-[#1D2B4E] text-white flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    TOTAL COMPRA:
                  </span>
                  <span className="text-base sm:text-lg font-bold text-[#FDC62B] tabular-nums">
                    {formatCurrency(totals.total)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Footer Fijo */}
          <div className="px-5 sm:px-6 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="btn-precision-outline w-full sm:w-auto cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={
                saving ||
                insumos.length === 0 ||
                totalDocumentoNumero === null ||
                totalDocumentoNumero < 0 ||
                documentoDescuadrado ||
                sinSaldo
              }
              className="btn-precision-primary w-full sm:w-auto cursor-pointer disabled:opacity-50"
            >
              {saving
                ? 'Guardando...'
                : recibirInmediato
                  ? 'Confirmar Compra e Ingresar a Bodega'
                  : 'Guardar como Borrador'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
