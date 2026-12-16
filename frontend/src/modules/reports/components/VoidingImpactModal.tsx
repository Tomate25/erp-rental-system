import { useEffect, useState } from 'react';
import {
  X,
  AlertTriangle,
  ShieldAlert,
  Package,
  Calculator,
  Link2,
  CheckCircle2,
  ArrowRight,
  Ban,
  Info,
  Sparkles,
} from 'lucide-react';
import type {
  ExecuteVoidingResult,
  VoidingImpactPreview,
} from '../types/reports.types';

interface VoidingImpactModalProps {
  preview: VoidingImpactPreview | null;
  loading: boolean;
  canExecute: boolean;
  onClose: () => void;
  onConfirmVoid: (motivo: string) => Promise<ExecuteVoidingResult>;
}

const QUICK_REASONS = [
  'Consolidación de cortes en factura única',
  'Error en tarifa o monto aplicado',
  'Documento duplicado',
  'Cliente desistió antes del despacho',
  'Error en datos del cliente o proveedor',
];

const fmtCurrency = (val: number) =>
  `C$ ${Number(val || 0).toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const fmtShortDate = (value?: string | null) => {
  if (!value) return '—';
  const clean = value.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return value;
};

export function VoidingImpactModal({
  preview,
  loading,
  canExecute,
  onClose,
  onConfirmVoid,
}: VoidingImpactModalProps) {
  const [motivo, setMotivo] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExecuteVoidingResult | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, submitting]);

  if (!loading && !preview) return null;

  const handleExecute = async () => {
    if (!preview || !preview.puedeAnular) return;
    if (motivo.trim().length < 5) {
      setError('Debe indicar un motivo de anulación de al menos 5 caracteres.');
      return;
    }
    if (!confirmed) {
      setError(
        'Marque la casilla de confirmación para autorizar los ajustes en inventario y contabilidad.',
      );
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await onConfirmVoid(motivo.trim());
      setResult(res);
    } catch (e: any) {
      setError(
        e?.response?.data?.message ||
          e?.message ||
          'No se pudo ejecutar la anulación del documento.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1D2B4E]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Anulación de Documento e Impacto en Inventario y Contabilidad"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="bg-white border border-[#DCE2EC] rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header BM Corporativo Navy + Gold */}
        <div className="px-5 sm:px-6 py-4 bg-[#1D2B4E] border-b-2 border-[#FDC62B] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-[#FDC62B] shrink-0">
              <Ban className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold tracking-tight truncate">
                {preview
                  ? preview.puedeAnular
                    ? `Anular ${preview.tipoDocumento.replace(/_/g, ' ')} ${preview.codigo}`
                    : `Detalle de Anulación · ${preview.tipoDocumento.replace(/_/g, ' ')} ${preview.codigo}`
                  : 'Cargando análisis de impacto...'}
              </h2>
              <p className="text-[11px] sm:text-xs text-white/75 truncate">
                Previsualización de efectos reales en Inventario, Cuentas Contables y documentos vinculados
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Cerrar ventana"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 bg-[#F8FAFC]">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm font-medium text-[#686B76]">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-[#1D2B4E] border-t-transparent" />
              <span>Calculando saldos de cuentas contables y reservas de inventario...</span>
            </div>
          ) : result ? (
            <div className="bg-white border border-emerald-200 rounded-2xl p-6 space-y-5 shadow-2xs">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-[#1D2B4E]">
                    Documento {result.codigo} anulado correctamente
                  </h3>
                  <p className="text-xs text-[#686B76] mt-0.5">
                    Registrado en bitácora forense el{' '}
                    {new Date(result.fechaAnulacion).toLocaleString('es-NI')}.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-[#E5E8EE]">
                  <span className="text-[10px] uppercase tracking-wider text-[#686B76] block font-semibold">
                    Motivo registrado
                  </span>
                  <span className="font-semibold text-[#1D2B4E] block mt-1">{result.motivo}</span>
                </div>
                <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-[#E5E8EE]">
                  <span className="text-[10px] uppercase tracking-wider text-[#686B76] block font-semibold">
                    Asiento de Reversión
                  </span>
                  <span className="font-semibold text-[#1D2B4E] block mt-1">
                    {result.asientoReversionNumero || 'Exclusión automática en Libro Diario'}
                  </span>
                </div>
                <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-[#E5E8EE]">
                  <span className="text-[10px] uppercase tracking-wider text-[#686B76] block font-semibold">
                    Ítems de Inventario ajustados
                  </span>
                  <span className="font-semibold text-[#1D2B4E] block mt-1 tabular-nums">
                    {result.impactoAplicado.inventario.items.length} registro(s)
                  </span>
                </div>
              </div>
              <div className="flex justify-end pt-2 border-t border-[#E5E8EE]">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-precision-primary text-xs py-2 px-5 cursor-pointer"
                >
                  Volver al listado
                </button>
              </div>
            </div>
          ) : preview ? (
            <>
              {/* Resumen Ejecutivo del Documento */}
              <div className="bg-white border border-[#DCE2EC] rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-5 gap-4 shadow-2xs">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Documento
                  </span>
                  <p className="text-sm font-bold font-mono text-[#1D2B4E] mt-0.5">
                    {preview.codigo}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Fecha
                  </span>
                  <p className="text-sm font-semibold text-[#1D2B4E] mt-0.5 tabular-nums">
                    {fmtShortDate(preview.fecha)}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Cliente / Tercero
                  </span>
                  <p className="text-sm font-semibold text-[#1D2B4E] mt-0.5 truncate" title={preview.tercero}>
                    {preview.tercero}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Monto
                  </span>
                  <p className="text-sm font-bold text-[#1D2B4E] mt-0.5 tabular-nums">
                    {fmtCurrency(preview.monto)}
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Transición Estado
                  </span>
                  <div className="flex items-center gap-1.5 mt-1 text-[11px] font-semibold flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                      {preview.estadoActual}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#686B76]" />
                    <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
                      {preview.estadoResultante}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bloqueos */}
              {preview.bloqueos.length > 0 && (
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-rose-800 font-bold text-xs uppercase tracking-wider">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    Anulación bloqueada por integridad operativa / contable
                  </div>
                  <ul className="list-disc pl-5 text-xs text-rose-900 space-y-1">
                    {preview.bloqueos.map((b, i) => (
                      <li key={i} className="font-medium">
                        {b}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Advertencias */}
              {preview.advertencias.length > 0 && (
                <div className="bg-[#FFFDF5] border border-[#FDC62B]/70 rounded-2xl p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-[#1D2B4E] font-bold text-xs uppercase tracking-wider">
                    <AlertTriangle className="w-4 h-4 text-[#D99B00] shrink-0" />
                    Consideraciones importantes
                  </div>
                  {preview.advertencias.map((adv, i) => (
                    <p key={i} className="text-xs text-[#4A5568] font-medium">
                      • {adv}
                    </p>
                  ))}
                </div>
              )}

              {/* SECCIÓN 1: COMPORTAMIENTO DEL INVENTARIO */}
              <div className="bg-white border border-[#DCE2EC] rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-5 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-[#1D2B4E] text-[#FDC62B] inline-flex items-center justify-center">
                      <Package className="w-3.5 h-3.5" />
                    </span>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D2B4E]">
                      1. Comportamiento del Inventario ({preview.impactoInventario.tipoInventario.replace(/_/g, ' ')})
                    </h3>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      preview.impactoInventario.tieneImpacto
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-white text-[#686B76] border-[#DCE2EC]'
                    }`}
                  >
                    {preview.impactoInventario.tieneImpacto
                      ? `${preview.impactoInventario.items.length} ítem(s) afectados`
                      : 'Sin afectación física'}
                  </span>
                </div>
                <div className="p-4 space-y-3">
                  <p className="text-xs text-[#4A5568] leading-relaxed flex items-start gap-2">
                    <Info className="w-4 h-4 text-[#686B76] shrink-0 mt-0.5" />
                    <span>{preview.impactoInventario.resumen}</span>
                  </p>
                  {preview.impactoInventario.items.length > 0 && (
                    <div className="overflow-x-auto border border-[#DCE2EC] rounded-xl">
                      <table className="w-full text-xs border-collapse">
                        <thead className="bg-[#F8FAFC] text-[#686B76] uppercase text-[10px] border-b border-[#E5E8EE]">
                          <tr>
                            <th className="px-3 py-2 text-left font-semibold">Código</th>
                            <th className="px-3 py-2 text-left font-semibold">Equipo / Insumo</th>
                            <th className="px-3 py-2 text-center font-semibold">Estado Actual</th>
                            <th className="px-3 py-2 text-center font-semibold">Estado Resultante</th>
                            <th className="px-3 py-2 text-right font-semibold">Stock Actual</th>
                            <th className="px-3 py-2 text-right font-semibold">Cambio</th>
                            <th className="px-3 py-2 text-right font-semibold">Stock Final</th>
                            <th className="px-3 py-2 text-left font-semibold">Efecto</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E8EE]">
                          {preview.impactoInventario.items.map((item) => (
                            <tr key={item.id} className="hover:bg-[#F8FAFC]">
                              <td className="px-3 py-2 font-mono font-semibold text-[#1D2B4E]">
                                {item.codigo}
                              </td>
                              <td className="px-3 py-2 font-semibold text-[#1D2B4E]">
                                {item.nombre}
                              </td>
                              <td className="px-3 py-2 text-center">
                                <span className="px-2 py-0.5 rounded bg-[#EEF2F8] text-[#1D2B4E] font-semibold">
                                  {item.estadoActual}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-center">
                                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                                  {item.estadoResultante}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums text-[#686B76]">
                                {item.stockActual}
                              </td>
                              <td
                                className={`px-3 py-2 text-right font-bold tabular-nums ${
                                  item.cambioStock > 0
                                    ? 'text-emerald-700'
                                    : item.cambioStock < 0
                                      ? 'text-rose-700'
                                      : 'text-[#686B76]'
                                }`}
                              >
                                {item.cambioStock > 0
                                  ? `+${item.cambioStock}`
                                  : item.cambioStock}
                              </td>
                              <td className="px-3 py-2 text-right font-bold tabular-nums text-[#1D2B4E]">
                                {item.stockResultante}
                              </td>
                              <td className="px-3 py-2 text-[#686B76]">{item.detalle}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* SECCIÓN 2: IMPACTO EN CUENTAS CONTABLES */}
              <div className="bg-white border border-[#DCE2EC] rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-5 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-[#1D2B4E] text-[#FDC62B] inline-flex items-center justify-center">
                      <Calculator className="w-3.5 h-3.5" />
                    </span>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D2B4E]">
                      2. Impacto en Cuentas Contables (Partida Doble y Saldos Antes / Después)
                    </h3>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      preview.impactoContable.tieneImpacto
                        ? preview.impactoContable.cuadrado
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-rose-50 text-rose-800 border-rose-200'
                        : 'bg-white text-[#686B76] border-[#DCE2EC]'
                    }`}
                  >
                    {preview.impactoContable.tieneImpacto
                      ? preview.impactoContable.cuadrado
                        ? 'Partida Cuadrada ✓'
                        : 'Descuadre detectado'
                      : 'Sin movimiento contable'}
                  </span>
                </div>
                <div className="p-4 space-y-4">
                  <p className="text-xs text-[#4A5568] leading-relaxed">
                    {preview.impactoContable.resumen}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#1D2B4E] block mb-1">
                        Efecto en Balance General
                      </span>
                      <p className="text-[#4A5568] leading-relaxed">
                        {preview.impactoContable.efectoBalanceGeneral}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#FFFDF5] border border-[#FDC62B]/55">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#1D2B4E] block mb-1">
                        Efecto en Estado de Resultados (P&amp;L)
                      </span>
                      <p className="text-[#4A5568] leading-relaxed">
                        {preview.impactoContable.efectoEstadoResultados}
                      </p>
                    </div>
                  </div>

                  {preview.impactoContable.partidasReversion.length > 0 && (
                    <div className="overflow-x-auto border border-[#DCE2EC] rounded-xl">
                      <table className="w-full text-xs border-collapse">
                        <thead className="bg-[#F8FAFC] text-[#686B76] uppercase text-[10px] border-b border-[#E5E8EE]">
                          <tr>
                            <th className="px-3 py-2.5 text-left font-semibold">Código</th>
                            <th className="px-3 py-2.5 text-left font-semibold">Cuenta Contable</th>
                            <th className="px-3 py-2.5 text-center font-semibold">Naturaleza</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Saldo Antes</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Debe (C$)</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Haber (C$)</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Saldo Después</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E8EE]">
                          {preview.impactoContable.partidasReversion.map((linea, idx) => (
                            <tr key={`${linea.cuentaCodigo}-${idx}`} className="hover:bg-[#F8FAFC]">
                              <td className="px-3 py-2.5 font-mono font-bold text-[#1D2B4E]">
                                {linea.cuentaCodigo}
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="font-semibold text-[#1D2B4E]">{linea.cuentaNombre}</div>
                                <div className="text-[11px] text-[#686B76]">{linea.concepto}</div>
                              </td>
                              <td className="px-3 py-2.5 text-center text-[11px] font-medium text-[#686B76]">
                                {linea.naturaleza}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums text-[#686B76]">
                                {fmtCurrency(linea.saldoAntes)}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums font-bold text-[#1D2B4E]">
                                {linea.debe > 0 ? fmtCurrency(linea.debe) : '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums font-bold text-rose-700">
                                {linea.haber > 0 ? fmtCurrency(linea.haber) : '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums font-bold text-[#1D2B4E]">
                                {fmtCurrency(linea.saldoDespues)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-[#EEF2F8] font-bold text-[#1D2B4E] border-t border-[#DCE2EC]">
                          <tr>
                            <td colSpan={4} className="px-3 py-2.5 text-right uppercase text-[11px]">
                              Totales Reversión:
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-[#1D2B4E]">
                              {fmtCurrency(preview.impactoContable.totalDebe)}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-rose-700">
                              {fmtCurrency(preview.impactoContable.totalHaber)}
                            </td>
                            <td className="px-3 py-2.5 text-right text-emerald-700 text-[11px]">
                              {preview.impactoContable.cuadrado ? 'CUADRADO' : 'REVISAR'}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* SECCIÓN 3: DOCUMENTOS RELACIONADOS */}
              {preview.documentosRelacionados.length > 0 && (
                <div className="bg-white border border-[#DCE2EC] rounded-2xl overflow-hidden shadow-2xs">
                  <div className="px-5 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-[#1D2B4E] text-[#FDC62B] inline-flex items-center justify-center">
                      <Link2 className="w-3.5 h-3.5" />
                    </span>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D2B4E]">
                      3. Documentos Vinculados que se Actualizarán
                    </h3>
                  </div>
                  <div className="divide-y divide-[#E5E8EE]">
                    {preview.documentosRelacionados.map((rel, idx) => (
                      <div
                        key={idx}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-bold text-[#1D2B4E]">
                            {rel.tipo.replace(/_/g, ' ')} · {rel.codigo}
                          </span>
                          <p className="text-[#686B76] mt-0.5">{rel.detalle}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 font-semibold text-[11px]">
                          <span className="px-2 py-0.5 rounded bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                            {rel.estadoActual}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#686B76]" />
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                            {rel.estadoResultante}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* CONFIRMACIÓN DE ANULACIÓN */}
              {preview.puedeAnular && canExecute && (
                <div className="bg-white border-2 border-rose-200 rounded-2xl p-5 space-y-4 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-rose-800 flex items-center gap-2">
                      <Ban className="w-4 h-4" />
                      Confirmar Anulación Permanente
                    </h4>
                    <span className="text-[11px] text-[#686B76]">
                      El folio quedará archivado como ANULADO
                    </span>
                  </div>

                  {/* Motivos frecuentes 1-clic */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-[#686B76] inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-[#D99B00]" />
                      Motivos frecuentes (clic para rellenar):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_REASONS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setMotivo(preset)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                            motivo === preset
                              ? 'bg-[#1D2B4E] text-white border-[#1D2B4E]'
                              : 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC] hover:bg-[#EEF2F8] hover:text-[#1D2B4E]'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="motivo-anulacion-input"
                      className="block text-xs font-semibold text-[#1D2B4E] mb-1.5"
                    >
                      Motivo oficial de anulación (obligatorio para bitácora y contabilidad) *
                    </label>
                    <textarea
                      id="motivo-anulacion-input"
                      rows={2}
                      value={motivo}
                      onChange={(e) => setMotivo(e.target.value)}
                      placeholder="Ej.: Consolidación de cortes en factura única / Error en tarifa aplicada / Factura duplicada..."
                      className="precision-input w-full px-3 py-2 text-xs"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-[#4A5568] cursor-pointer select-none p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE]">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                      className="mt-0.5 rounded border-[#DCE2EC] text-rose-600 focus:ring-rose-500"
                    />
                    <span>
                      He verificado el comportamiento detallado en <strong className="text-[#1D2B4E]">Inventario</strong> y{' '}
                      <strong className="text-[#1D2B4E]">Cuentas Contables</strong>, y autorizo ejecutar la anulación de{' '}
                      <strong className="text-[#1D2B4E]">{preview.codigo}</strong>.
                    </span>
                  </label>

                  {error && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800"
                    >
                      {error}
                    </div>
                  )}

                  <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2 border-t border-[#E5E8EE]">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={onClose}
                      className="btn-precision-outline text-xs py-2 px-4 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleExecute}
                      className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors"
                    >
                      <Ban className="w-4 h-4" />
                      {submitting ? 'Anulando documento...' : 'Confirmar Anulación'}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
