import React, { useState, useEffect } from 'react';
import { ArrowUpRight, RefreshCw, AlertTriangle, X, ArrowRight } from 'lucide-react';
import type { Insumo, RegistrarMovimientoPayload } from '../types/insumo.types';
import { registrarMovimientoInsumo } from '../services/insumo.api';
import { formatCurrency } from '../../../shared/utils/formatters';
import { ModalShell, inputCls, labelCls, btnOutlineCls, btnPrimaryCls } from './ModalShell';

interface RegistrarMovimientoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  insumos: Insumo[];
  initialInsumo?: Insumo | null;
}

const DESTINOS_RAPIDOS = [
  'Despacho a Cuadrilla en Obra',
  'Uso General de Taller Central',
  'Entrega / Venta Directa a Cliente',
  'Merma / Avería / Pérdida',
  'Reabastecimiento de Vehículo de Servicio',
];

export const RegistrarMovimientoModal: React.FC<RegistrarMovimientoModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  insumos,
  initialInsumo,
}) => {
  const [tipo, setTipo] = useState<'SALIDA' | 'AJUSTE'>('SALIDA');
  const [selectedInsumoId, setSelectedInsumoId] = useState<string>(
    initialInsumo?.id || (insumos[0]?.id ?? ''),
  );
  const [cantidad, setCantidad] = useState<number | ''>('');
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
      } else if (insumos.length > 0) {
        setSelectedInsumoId(insumos[0].id);
      }
      setCantidad('');
      setMotivo('');
      setDestino(DESTINOS_RAPIDOS[0]);
      setReferencia('');
      setError(null);
    }
  }, [isOpen, initialInsumo, insumos]);

  if (!isOpen) return null;

  const currentInsumo =
    insumos.find((item) => item.id === selectedInsumoId) || initialInsumo || null;
  const stockActual = currentInsumo ? Number(currentInsumo.stockActual) : 0;
  const costoUnitario = currentInsumo ? Number(currentInsumo.costoUnitario) || 0 : 0;
  const unidad = currentInsumo?.unidadMedida || 'und';

  const cantNum = Number(cantidad) || 0;
  const hasQty = cantidad !== '' && cantNum > 0;
  const exceedsStock = tipo === 'SALIDA' && cantNum > stockActual;

  const stockResultante =
    tipo === 'SALIDA'
      ? Math.round((stockActual - cantNum) * 100) / 100
      : hasQty
      ? Math.round(cantNum * 100) / 100
      : stockActual;

  const diferencia = Math.round((stockResultante - stockActual) * 100) / 100;
  const valorDiferencia = Math.round(diferencia * costoUnitario * 100) / 100;
  const valorSalida = Math.round(cantNum * costoUnitario * 100) / 100;
  const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '-' : '');
  const blocked = !selectedInsumoId || !hasQty || exceedsStock;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInsumoId) {
      setError('Por favor selecciona un insumo de la bodega.');
      return;
    }
    if (!cantidad || Number(cantidad) <= 0) {
      setError('La cantidad debe ser mayor que cero.');
      return;
    }
    if (exceedsStock) {
      setError(
        `Stock insuficiente en bodega. Stock actual: ${stockActual} ${unidad}.`,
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
      const payload: RegistrarMovimientoPayload = {
        insumoId: selectedInsumoId,
        tipo,
        cantidad: Number(cantidad),
        motivo: motivo.trim(),
        destino: tipo === 'SALIDA' ? destino.trim() || undefined : undefined,
        referencia: referencia.trim() || undefined,
      };

      await registrarMovimientoInsumo(payload);
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Error al registrar el movimiento en bodega.');
    } finally {
      setSaving(false);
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
      badge={tipo === 'SALIDA' ? 'Despacho' : 'Conteo'}
      icon={
        tipo === 'SALIDA' ? (
          <ArrowUpRight className="w-4 h-4" />
        ) : (
          <RefreshCw className="w-4 h-4" />
        )
      }
      onClose={onClose}
      widthClass="sm:max-w-lg"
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
              <span>Salida Manual</span>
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

          {/* Selector de Insumo */}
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

          {/* Vista previa en vivo: anterior → nuevo */}
          {currentInsumo && (
            <div className="rounded-lg border border-[#DCE2EC] bg-[#F8FAFC] divide-y divide-[#E5E8EE] text-xs">
              <div className="p-3 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-[#686B76] block">
                    Stock actual
                  </span>
                  <span className="font-bold text-[#1D2B4E] text-sm tabular-nums">
                    {stockActual} {unidad}
                  </span>
                </div>

                <ArrowRight className="w-4 h-4 text-[#686B76] shrink-0" />

                <div className="text-right">
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-[#686B76] block">
                    Stock resultante
                  </span>
                  <span
                    className={`font-bold text-sm tabular-nums ${
                      exceedsStock
                        ? 'text-red-700'
                        : hasQty && tipo === 'AJUSTE' && diferencia > 0
                        ? 'text-emerald-700'
                        : 'text-[#1D2B4E]'
                    }`}
                  >
                    {stockResultante} {unidad}
                  </span>
                </div>
              </div>

              {tipo === 'AJUSTE' && hasQty && (
                <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                  <span className="text-[#686B76]">
                    Diferencia vs. stock actual
                    <span
                      className={`ml-2 font-semibold tabular-nums ${
                        diferencia > 0
                          ? 'text-emerald-700'
                          : diferencia < 0
                          ? 'text-red-700'
                          : 'text-[#686B76]'
                      }`}
                    >
                      {sign(diferencia)}
                      {Math.abs(diferencia)} {unidad}
                    </span>
                  </span>
                  <span
                    className={`font-semibold tabular-nums ${
                      diferencia > 0
                        ? 'text-emerald-700'
                        : diferencia < 0
                        ? 'text-red-700'
                        : 'text-[#686B76]'
                    }`}
                  >
                    {sign(valorDiferencia)}
                    {formatCurrency(Math.abs(valorDiferencia))}
                  </span>
                </div>
              )}

              {tipo === 'SALIDA' && hasQty && !exceedsStock && costoUnitario > 0 && (
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="text-[#686B76]">Costo estimado del despacho</span>
                  <span className="font-semibold text-[#1D2B4E] tabular-nums">
                    {formatCurrency(valorSalida)}
                  </span>
                </div>
              )}
            </div>
          )}

          {exceedsStock && (
            <div className="flex items-center gap-2 p-2.5 bg-red-50 border border-red-200 text-red-800 text-xs rounded-lg">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>
                La salida excede el stock disponible ({stockActual} {unidad}). Reduce la cantidad para continuar.
              </span>
            </div>
          )}

          {/* Cantidad */}
          <div className="space-y-1">
            <label className={labelCls}>
              {tipo === 'SALIDA'
                ? `Cantidad a Retirar / Despachar (${unidad})`
                : `Nuevo Stock Físico Contado (${unidad})`}{' '}
              <span className="text-red-600">*</span>
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="0.00"
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value === '' ? '' : Number(e.target.value))}
              className={`${inputCls} font-semibold tabular-nums`}
            />
          </div>

          {/* Destino (solo para SALIDA) */}
          {tipo === 'SALIDA' && (
            <div className="space-y-1">
              <label className={labelCls}>Destino / Área Receptora</label>
              <input
                type="text"
                list="destinos-sugeridos"
                placeholder="Ej. Cuadrilla en Bypass / Taller Central / Obra San Patricio"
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
          )}

          {/* Motivo */}
          <div className="space-y-1">
            <label className={labelCls}>
              Motivo o Justificación <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              placeholder={
                tipo === 'SALIDA'
                  ? 'Ej. Cambio de aceite en compactadora / Despacho a cuadrilla terracería'
                  : 'Ej. Conteo físico mensual de bodega / Regularización de merma'
              }
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className={inputCls}
            />
          </div>

          {/* Referencia Documental */}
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
        </div>

        {/* Footer Fijo */}
        <div className="flex items-center justify-end gap-2.5 px-4 sm:px-5 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] shrink-0">
          <button type="button" onClick={onClose} disabled={saving} className={btnOutlineCls}>
            Cancelar
          </button>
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
