import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowUpRight,
  RefreshCw,
  AlertTriangle,
  X,
  ArrowRight,
  Search,
  Plus,
  Trash2,
  Printer,
  Check,
  Loader2,
} from 'lucide-react';
import type { Insumo, RegistrarMovimientoPayload } from '../types/insumo.types';
import {
  getInsumos,
  registrarMovimientoInsumo,
  registrarSalidaMasivaInsumos,
} from '../services/insumo.api';
import { salidaMasivaToPrint } from '../utils/kardex-print';
import type { InventarioPrintDocument } from '../../purchases/components/CompraTransaccionPrintView';
import { formatCurrency, formatUnitCost } from '../../../shared/utils/formatters';
import { ModalShell, inputCls, labelCls, btnOutlineCls, btnPrimaryCls } from './ModalShell';

export interface MovimientoSuccessResult {
  printDoc?: InventarioPrintDocument;
  openPrintNow?: boolean;
  count?: number;
  referencia?: string;
}

interface RegistrarMovimientoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (result?: MovimientoSuccessResult) => void;
  insumos: Insumo[];
  initialInsumo?: Insumo | null;
}

interface SalidaLine {
  insumoId: string;
  cantidad: string;
}

const DESTINOS_RAPIDOS = [
  'Despacho a Cuadrilla en Obra',
  'Uso General de Taller Central',
  'Entrega / Venta Directa a Cliente',
  'Merma / Avería / Pérdida',
  'Reabastecimiento de Vehículo de Servicio',
];

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const RegistrarMovimientoModal: React.FC<RegistrarMovimientoModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  insumos,
  initialInsumo,
}) => {
  const [tipo, setTipo] = useState<'SALIDA' | 'AJUSTE'>('SALIDA');

  // Estado modo SALIDA (masivo: 1 o varios insumos con búsqueda AJAX)
  const [salidaLines, setSalidaLines] = useState<SalidaLine[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [ajaxResults, setAjaxResults] = useState<Insumo[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [knownInsumos, setKnownInsumos] = useState<Map<string, Insumo>>(() => {
    const m = new Map<string, Insumo>();
    insumos.forEach((i) => m.set(i.id, i));
    if (initialInsumo) m.set(initialInsumo.id, initialInsumo);
    return m;
  });
  const requestSeqRef = useRef(0);
  const [equipoRef, setEquipoRef] = useState('');

  // Estado modo AJUSTE (individual: conteo físico)
  const [selectedInsumoId, setSelectedInsumoId] = useState<string>(
    initialInsumo?.id || (insumos[0]?.id ?? ''),
  );
  const [cantidadAjuste, setCantidadAjuste] = useState<number | ''>('');

  // Campos compartidos
  const [motivo, setMotivo] = useState('');
  const [destino, setDestino] = useState(DESTINOS_RAPIDOS[0]);
  const [referencia, setReferencia] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTipo('SALIDA');
      if (initialInsumo) {
        setSelectedInsumoId(initialInsumo.id);
        setSalidaLines([
          {
            insumoId: initialInsumo.id,
            cantidad: Number(initialInsumo.stockActual) >= 1 ? '1' : '',
          },
        ]);
      } else {
        setSelectedInsumoId(insumos[0]?.id ?? '');
        setSalidaLines([]);
      }
      setSearchTerm('');
      setSearchError(null);
      setAjaxResults([]);
      setKnownInsumos(() => {
        const m = new Map<string, Insumo>();
        insumos.forEach((i) => m.set(i.id, i));
        if (initialInsumo) m.set(initialInsumo.id, initialInsumo);
        return m;
      });
      setEquipoRef('');
      setCantidadAjuste('');
      setMotivo('');
      setDestino(DESTINOS_RAPIDOS[0]);
      setReferencia('');
      setError(null);
    }
  }, [isOpen, initialInsumo, insumos]);

  // Búsqueda AJAX real contra el servidor (GET /insumos?activo=true&search=...)
  useEffect(() => {
    if (!isOpen || tipo !== 'SALIDA') return;

    const seq = ++requestSeqRef.current;
    const term = searchTerm.trim();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const data = await getInsumos({
          activo: true,
          search: term || undefined,
        });
        if (seq !== requestSeqRef.current) return;
        const sorted = [...data]
          .sort((a, b) => {
            const aStock = Number(a.stockActual) > 0 ? 0 : 1;
            const bStock = Number(b.stockActual) > 0 ? 0 : 1;
            if (aStock !== bStock) return aStock - bStock;
            return a.nombre.localeCompare(b.nombre);
          })
          .slice(0, 40);
        setAjaxResults(sorted);
        setKnownInsumos((prev) => {
          const next = new Map(prev);
          for (const item of data) {
            next.set(item.id, item);
          }
          return next;
        });
      } catch {
        if (seq !== requestSeqRef.current) return;
        setSearchError('No se pudo consultar el catálogo en el servidor.');
      } finally {
        if (seq === requestSeqRef.current) {
          setIsSearching(false);
        }
      }
    }, term ? 250 : 0);

    return () => window.clearTimeout(timer);
  }, [isOpen, tipo, searchTerm]);

  const selectedIdsSet = useMemo(
    () => new Set(salidaLines.map((l) => l.insumoId)),
    [salidaLines],
  );

  const displayedResults = useMemo(() => {
    if (ajaxResults.length > 0 || isSearching || searchError || searchTerm.trim()) {
      return ajaxResults;
    }
    return insumos.filter((item) => item.activo !== false).slice(0, 40);
  }, [ajaxResults, isSearching, searchError, searchTerm, insumos]);

  if (!isOpen) return null;

  // --- Cálculos SALIDA MASIVA ---
  const evaluatedLines = salidaLines.map((line) => {
    const insumo = knownInsumos.get(line.insumoId) || null;
    const stockActual = insumo ? Number(insumo.stockActual) : 0;
    const costoUnitario = insumo ? Number(insumo.costoUnitario) || 0 : 0;
    const qty = Number(line.cantidad);
    const hasValidQty = line.cantidad.trim() !== '' && Number.isFinite(qty) && qty > 0;
    const exceedsStock = hasValidQty && qty > stockActual;
    const stockResultante = hasValidQty ? round2(stockActual - qty) : stockActual;
    const subtotal = hasValidQty ? round2(qty * costoUnitario) : 0;
    return { line, insumo, stockActual, costoUnitario, qty: hasValidQty ? qty : 0, hasValidQty, exceedsStock, stockResultante, subtotal };
  });

  const hasAnyLineError = evaluatedLines.some((l) => !l.insumo || !l.hasValidQty || l.exceedsStock);
  const totalUnidadesSalida = round2(evaluatedLines.reduce((s, l) => s + l.qty, 0));
  const totalValorSalida = round2(evaluatedLines.reduce((s, l) => s + l.subtotal, 0));
  const salidaBlocked = salidaLines.length === 0 || hasAnyLineError;

  // --- Cálculos AJUSTE ---
  const currentInsumo =
    insumos.find((item) => item.id === selectedInsumoId) || initialInsumo || null;
  const stockActualAjuste = currentInsumo ? Number(currentInsumo.stockActual) : 0;
  const costoUnitarioAjuste = currentInsumo ? Number(currentInsumo.costoUnitario) || 0 : 0;
  const unidadAjuste = currentInsumo?.unidadMedida || 'und';
  const cantNumAjuste = Number(cantidadAjuste) || 0;
  const hasQtyAjuste = cantidadAjuste !== '' && cantNumAjuste > 0;
  const stockResultanteAjuste = hasQtyAjuste ? round2(cantNumAjuste) : stockActualAjuste;
  const diferenciaAjuste = round2(stockResultanteAjuste - stockActualAjuste);
  const valorDiferenciaAjuste = round2(diferenciaAjuste * costoUnitarioAjuste);
  const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '-' : '');
  const ajusteBlocked = !selectedInsumoId || !hasQtyAjuste;

  const blocked = tipo === 'SALIDA' ? salidaBlocked : ajusteBlocked;

  const addInsumoLine = (item: Insumo) => {
    if (selectedIdsSet.has(item.id)) return;
    if (Number(item.stockActual) <= 0) {
      setError(`"${item.nombre}" no tiene existencias disponibles en bodega.`);
      return;
    }
    setError(null);
    setKnownInsumos((prev) => {
      const next = new Map(prev);
      next.set(item.id, item);
      return next;
    });
    setSalidaLines((prev) => [
      ...prev,
      {
        insumoId: item.id,
        cantidad: Number(item.stockActual) >= 1 ? '1' : String(Number(item.stockActual)),
      },
    ]);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const firstAvailable = displayedResults.find(
      (item) => !selectedIdsSet.has(item.id) && Number(item.stockActual) > 0,
    );
    if (firstAvailable) {
      addInsumoLine(firstAvailable);
      setSearchTerm('');
    }
  };

  const updateLineCantidad = (insumoId: string, value: string) => {
    setSalidaLines((prev) =>
      prev.map((l) => (l.insumoId === insumoId ? { ...l, cantidad: value } : l)),
    );
  };

  const removeLine = (insumoId: string) => {
    setSalidaLines((prev) => prev.filter((l) => l.insumoId !== insumoId));
  };

  const submitSalida = async (openPrintNow: boolean) => {
    if (salidaLines.length === 0) {
      setError('Agrega al menos un insumo para registrar la salida de bodega.');
      return;
    }
    const invalidQty = evaluatedLines.find((l) => !l.hasValidQty);
    if (invalidQty) {
      setError(
        `Ingresa una cantidad mayor que cero para "${invalidQty.insumo?.nombre || 'el insumo'}".`,
      );
      return;
    }
    const overStock = evaluatedLines.find((l) => l.exceedsStock);
    if (overStock) {
      setError(
        `Stock insuficiente para "${overStock.insumo?.nombre || 'el insumo'}". Stock actual: ${overStock.stockActual} ${overStock.insumo?.unidadMedida || 'und'}.`,
      );
      return;
    }
    if (!motivo.trim()) {
      setError('El motivo o justificación del movimiento es obligatorio.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const res = await registrarSalidaMasivaInsumos({
        items: evaluatedLines.map((l) => ({
          insumoId: l.line.insumoId,
          cantidad: round2(l.qty),
        })),
        motivo: motivo.trim(),
        destino: destino.trim() || undefined,
        referencia: referencia.trim() || undefined,
        equipo: equipoRef.trim() || undefined,
      });

      const printDoc = salidaMasivaToPrint(res.movimientos || [], {
        referencia: res.referencia,
        equipo: res.equipo || equipoRef.trim() || '',
      });

      onSuccess({
        printDoc,
        openPrintNow,
        count: res.movimientos?.length || salidaLines.length,
        referencia: res.referencia,
      });
      onClose();
    } catch (err: any) {
      setError(
        err.response?.data?.message || 'Error al registrar la salida masiva en bodega.',
      );
    } finally {
      setSaving(false);
    }
  };

  const submitAjuste = async () => {
    if (!selectedInsumoId) {
      setError('Por favor selecciona un insumo de la bodega.');
      return;
    }
    if (!cantidadAjuste || Number(cantidadAjuste) <= 0) {
      setError('La cantidad debe ser mayor que cero.');
      return;
    }
    if (!motivo.trim()) {
      setError('El motivo o justificación del movimiento es obligatorio.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const payload: RegistrarMovimientoPayload = {
        insumoId: selectedInsumoId,
        tipo: 'AJUSTE',
        cantidad: Number(cantidadAjuste),
        motivo: motivo.trim(),
        referencia: referencia.trim() || undefined,
      };
      await registrarMovimientoInsumo(payload);
      onSuccess({ count: 1 });
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Error al registrar el movimiento en bodega.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tipo === 'SALIDA') {
      await submitSalida(false);
    } else {
      await submitAjuste();
    }
  };

  const tipoBtn = (active: boolean) =>
    `p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
      active
        ? 'border-[#1D2B4E] bg-[#1D2B4E] text-white'
        : 'border-[#DCE2EC] bg-white text-[#1D2B4E] hover:bg-[#F8FAFC]'
    }`;

  return (
    <ModalShell
      title={tipo === 'SALIDA' ? 'Salida Manual de Bodega' : 'Ajuste de Conteo Físico'}
      subtitle={
        tipo === 'SALIDA'
          ? 'Despacho directo de insumos sin requerir orden de mantenimiento'
          : 'Corrección de existencias por conteo físico con asiento contable'
      }
      badge={
        tipo === 'SALIDA'
          ? `${salidaLines.length} ${salidaLines.length === 1 ? 'ítem' : 'ítems'}`
          : 'Conteo'
      }
      icon={
        tipo === 'SALIDA' ? (
          <ArrowUpRight className="w-4 h-4" />
        ) : (
          <RefreshCw className="w-4 h-4" />
        )
      }
      onClose={onClose}
      widthClass={tipo === 'SALIDA' ? 'sm:max-w-3xl' : 'sm:max-w-lg'}
    >
      {error && (
        <div className="mx-4 sm:mx-5 mt-4 p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-lg flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Descartar error"
            className="text-red-500 hover:text-red-800 ml-2 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Selector de tipo de movimiento */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setTipo('SALIDA');
                setError(null);
              }}
              className={tipoBtn(tipo === 'SALIDA')}
            >
              <ArrowUpRight className="w-4 h-4" />
              <span>Salida Manual (Varios Insumos)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTipo('AJUSTE');
                setError(null);
              }}
              className={tipoBtn(tipo === 'AJUSTE')}
            >
              <RefreshCw className="w-4 h-4" />
              <span>Ajuste de Conteo</span>
            </button>
          </div>

          {tipo === 'SALIDA' ? (
            <>
              {/* Buscador AJAX en vivo para agregar varios insumos */}
              <div className="rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E] flex items-center gap-1.5">
                    <span>Agregar Insumos al Despacho</span>
                    {isSearching && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D2B4E]" />
                    )}
                  </label>
                  <span className="text-[11px] text-[#686B76] tabular-nums">
                    {isSearching
                      ? 'Buscando en servidor...'
                      : `${displayedResults.length} resultado${displayedResults.length === 1 ? '' : 's'}`}
                  </span>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76]" />
                  <input
                    type="text"
                    placeholder="Buscar en línea por código, nombre, descripción o categoría (Enter para agregar)..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    className={`${inputCls} pl-8 pr-8 bg-white`}
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {searchError && (
                  <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                    {searchError}
                  </div>
                )}

                <div className="max-h-44 overflow-y-auto rounded-lg border border-[#E5E8EE] bg-white divide-y divide-[#E5E8EE]">
                  {isSearching && displayedResults.length === 0 ? (
                    <div className="p-4 text-center text-xs text-[#686B76] flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Buscando insumos en bodega...</span>
                    </div>
                  ) : displayedResults.length === 0 ? (
                    <div className="p-3 text-center text-xs text-[#686B76]">
                      No hay insumos que coincidan con &ldquo;{searchTerm}&rdquo;.
                    </div>
                  ) : (
                    displayedResults.map((item) => {
                      const alreadyAdded = selectedIdsSet.has(item.id);
                      const stock = Number(item.stockActual);
                      const outOfStock = stock <= 0;

                      return (
                        <div
                          key={item.id}
                          onClick={() => {
                            if (!alreadyAdded && !outOfStock) addInsumoLine(item);
                          }}
                          className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                            !alreadyAdded && !outOfStock
                              ? 'hover:bg-[#EEF2F8]/70 cursor-pointer'
                              : 'hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#1D2B4E] truncate">
                              {item.codigo && (
                                <span className="font-mono text-[10px] font-bold bg-[#EEF2F8] px-1.5 py-0.5 rounded mr-1.5">
                                  {item.codigo}
                                </span>
                              )}
                              {item.nombre}
                            </div>
                            <div className="text-[11px] text-[#686B76] tabular-nums">
                              {item.categoria && (
                                <span className="mr-1.5 font-medium">{item.categoria} ·</span>
                              )}
                              Stock:{' '}
                              <strong className={outOfStock ? 'text-red-600' : 'text-[#1D2B4E]'}>
                                {stock} {item.unidadMedida}
                              </strong>{' '}
                              · Costo: {formatUnitCost(Number(item.costoUnitario))}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={alreadyAdded || outOfStock}
                            onClick={(e) => {
                              e.stopPropagation();
                              addInsumoLine(item);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors ${
                              alreadyAdded
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                                : outOfStock
                                ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                                : 'bg-[#1D2B4E] text-white hover:bg-[#14203C] cursor-pointer'
                            }`}
                          >
                            {alreadyAdded ? (
                              <>
                                <Check className="w-3 h-3" /> Agregado
                              </>
                            ) : outOfStock ? (
                              'Agotado'
                            ) : (
                              <>
                                <Plus className="w-3 h-3" /> Agregar
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Lista / Tabla de insumos seleccionados */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className={labelCls}>
                    Insumos a Despachar <span className="text-red-600">*</span>
                  </span>
                  {salidaLines.length > 0 && (
                    <span className="text-[11px] font-semibold text-[#1D2B4E] tabular-nums">
                      {salidaLines.length} {salidaLines.length === 1 ? 'insumo' : 'insumos'} ·{' '}
                      {totalUnidadesSalida} u. · Est.: {formatCurrency(totalValorSalida)}
                    </span>
                  )}
                </div>

                {salidaLines.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#DCE2EC] p-5 text-center text-xs text-[#686B76] bg-white">
                    Selecciona uno o varios insumos en el buscador superior para armar la salida de bodega.
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#DCE2EC] overflow-hidden bg-white">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                          <tr>
                            <th className="px-3 py-2">Insumo</th>
                            <th className="px-2 py-2 text-right">Stock</th>
                            <th className="px-2 py-2 text-right w-28">Cantidad</th>
                            <th className="px-2 py-2 text-right">Queda</th>
                            <th className="px-2 py-2 text-right">Costo Unit.</th>
                            <th className="px-2 py-2 text-right">Subtotal</th>
                            <th className="px-2 py-2 text-center w-10" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E8EE]">
                          {evaluatedLines.map(
                            ({
                              line,
                              insumo,
                              stockActual,
                              costoUnitario,
                              exceedsStock,
                              stockResultante,
                              subtotal,
                            }) => (
                              <tr key={line.insumoId} className={exceedsStock ? 'bg-red-50/60' : ''}>
                                <td className="px-3 py-2">
                                  <div className="font-semibold text-[#1D2B4E]">
                                    {insumo?.nombre || line.insumoId}
                                  </div>
                                  <div className="text-[10px] text-[#686B76] font-mono">
                                    {insumo?.codigo || '—'} · {insumo?.unidadMedida || 'UND'}
                                  </div>
                                </td>
                                <td className="px-2 py-2 text-right tabular-nums text-[#686B76]">
                                  {stockActual}
                                </td>
                                <td className="px-2 py-2 text-right">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    aria-label={`Cantidad para ${insumo?.nombre || line.insumoId}`}
                                    value={line.cantidad}
                                    onChange={(e) => updateLineCantidad(line.insumoId, e.target.value)}
                                    placeholder="0.00"
                                    className={`w-24 px-2 py-1 text-right text-xs font-semibold tabular-nums rounded-md border focus:outline-hidden ${
                                      exceedsStock
                                        ? 'border-red-400 bg-red-50 text-red-800'
                                        : 'border-[#DCE2EC] bg-white text-[#1D2B4E] focus:border-[#FDC62B]'
                                    }`}
                                  />
                                </td>
                                <td
                                  className={`px-2 py-2 text-right tabular-nums font-semibold ${
                                    exceedsStock ? 'text-red-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {stockResultante}
                                </td>
                                <td className="px-2 py-2 text-right tabular-nums text-[#686B76]">
                                  {formatUnitCost(costoUnitario)}
                                </td>
                                <td className="px-2 py-2 text-right tabular-nums font-semibold text-[#1D2B4E]">
                                  {formatCurrency(subtotal)}
                                </td>
                                <td className="px-2 py-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => removeLine(line.insumoId)}
                                    aria-label={`Quitar ${insumo?.nombre || line.insumoId}`}
                                    className="p-1 text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ),
                          )}
                        </tbody>
                        <tfoot className="bg-[#F8FAFC] border-t border-[#DCE2EC] text-xs font-bold text-[#1D2B4E]">
                          <tr>
                            <td colSpan={5} className="px-3 py-2 text-right uppercase text-[10px] tracking-wider text-[#686B76]">
                              Total estimado del despacho
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums">
                              {formatCurrency(totalValorSalida)}
                            </td>
                            <td />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Datos compartidos del vale */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className={labelCls}>Destino / Área Receptora</label>
                  <input
                    type="text"
                    list="destinos-sugeridos"
                    placeholder="Ej. Cuadrilla en Bypass / Taller Central"
                    value={destino}
                    onChange={(e) => setDestino(e.target.value)}
                    className={inputCls}
                  />
                  <datalist id="destinos-sugeridos">
                    {DESTINOS_RAPIDOS.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-1">
                  <label className={labelCls}>Equipo (opcional)</label>
                  <input
                    type="text"
                    placeholder="Ej. ALLANADORA 02-116"
                    value={equipoRef}
                    onChange={(e) => setEquipoRef(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className={labelCls}>
                    Motivo o Justificación <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Mantenimiento preventivo / Despacho a obra"
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div className="space-y-1">
                  <label className={labelCls}>Referencia / No. Vale (opcional)</label>
                  <input
                    type="text"
                    placeholder="Automático si se deja vacío (ej. SAL-20261223-...)"
                    value={referencia}
                    onChange={(e) => setReferencia(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              {/* MODO AJUSTE (CONTEO FÍSICO INDIVIDUAL) */}
              <div className="space-y-1">
                <label className={labelCls}>
                  Insumo de Bodega <span className="text-red-600">*</span>
                </label>
                <select
                  value={selectedInsumoId}
                  onChange={(e) => setSelectedInsumoId(e.target.value)}
                  className={`${inputCls} cursor-pointer`}
                  required
                >
                  {insumos.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.codigo ? `[${item.codigo}] ` : ''}
                      {item.nombre} — Stock: {Number(item.stockActual)} {item.unidadMedida}
                    </option>
                  ))}
                </select>
              </div>

              {currentInsumo && (
                <div className="rounded-lg border border-[#DCE2EC] bg-[#F8FAFC] divide-y divide-[#E5E8EE] text-xs">
                  <div className="p-3 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] uppercase tracking-wider font-semibold text-[#686B76] block">
                        Stock actual
                      </span>
                      <span className="font-bold text-[#1D2B4E] text-sm tabular-nums">
                        {stockActualAjuste} {unidadAjuste}
                      </span>
                    </div>

                    <ArrowRight className="w-4 h-4 text-[#686B76] shrink-0" />

                    <div className="text-right">
                      <span className="text-[11px] uppercase tracking-wider font-semibold text-[#686B76] block">
                        Stock resultante
                      </span>
                      <span
                        className={`font-bold text-sm tabular-nums ${
                          hasQtyAjuste && diferenciaAjuste > 0
                            ? 'text-emerald-700'
                            : 'text-[#1D2B4E]'
                        }`}
                      >
                        {stockResultanteAjuste} {unidadAjuste}
                      </span>
                    </div>
                  </div>

                  {hasQtyAjuste && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <span className="text-[#686B76]">
                        Diferencia vs. stock actual
                        <span
                          className={`ml-2 font-semibold tabular-nums ${
                            diferenciaAjuste > 0
                              ? 'text-emerald-700'
                              : diferenciaAjuste < 0
                              ? 'text-red-700'
                              : 'text-[#686B76]'
                          }`}
                        >
                          {sign(diferenciaAjuste)}
                          {Math.abs(diferenciaAjuste)} {unidadAjuste}
                        </span>
                      </span>
                      <span
                        className={`font-semibold tabular-nums ${
                          diferenciaAjuste > 0
                            ? 'text-emerald-700'
                            : diferenciaAjuste < 0
                            ? 'text-red-700'
                            : 'text-[#686B76]'
                        }`}
                      >
                        {sign(valorDiferenciaAjuste)}
                        {formatCurrency(Math.abs(valorDiferenciaAjuste))}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1">
                <label className={labelCls}>
                  Nuevo Stock Físico Contado ({unidadAjuste}){' '}
                  <span className="text-red-600">*</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={cantidadAjuste}
                  onChange={(e) =>
                    setCantidadAjuste(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className={`${inputCls} font-semibold tabular-nums`}
                />
              </div>

              <div className="space-y-1">
                <label className={labelCls}>
                  Motivo o Justificación <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Conteo físico mensual de bodega / Regularización de merma"
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div className="space-y-1">
                <label className={labelCls}>Referencia / No. Documento (opcional)</label>
                <input
                  type="text"
                  placeholder="Ej. Vale #045, Remisión #881"
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  className={inputCls}
                />
              </div>
            </>
          )}
        </div>

        {/* Footer Fijo */}
        <div className="flex flex-wrap items-center justify-end gap-2 px-4 sm:px-5 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] shrink-0">
          <button type="button" onClick={onClose} disabled={saving} className={btnOutlineCls}>
            Cancelar
          </button>

          {tipo === 'SALIDA' && (
            <button
              type="button"
              onClick={() => void submitSalida(true)}
              disabled={saving || blocked}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-[#1D2B4E] bg-[#FDC62B] hover:bg-[#EAB308] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{saving ? 'Guardando...' : 'Guardar e Imprimir'}</span>
            </button>
          )}

          <button type="submit" disabled={saving || blocked} className={btnPrimaryCls}>
            {saving
              ? 'Registrando...'
              : tipo === 'SALIDA'
              ? 'Confirmar Salida de Bodega'
              : 'Confirmar Ajuste de Conteo'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
