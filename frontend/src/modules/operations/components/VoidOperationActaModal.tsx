import React, { useState } from 'react';
import { AlertCircle, AlertTriangle, Ban, ShieldCheck, X } from 'lucide-react';
import {
  voidDespachoActa,
  voidRetornoActa,
} from '../services/operations.api';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { serverErrorMessage } from '../../../shared/utils/errors';

interface VoidOperationActaModalProps {
  type: 'despacho' | 'retorno';
  record: any;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const VoidOperationActaModal: React.FC<VoidOperationActaModalProps> = ({
  type,
  record,
  onClose,
  onSuccess,
}) => {
  const [motivo, setMotivo] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRetorno = type === 'retorno';
  const folio = record?.codigo || record?.actaRetornoData?.folio || record?.actaEntregaData?.folio || '—';
  const contratoCodigo = record?.contrato?.codigo || 'Sin código';
  const clienteNombre = record?.contrato?.cliente?.nombre || 'Cliente';
  const rawDate = isRetorno ? record?.fechaDevolucion : record?.fechaDespacho;
  const dateStr = rawDate
    ? new Date(rawDate).toLocaleDateString('es-NI', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = motivo.trim();
    if (clean.length < 5) {
      setError('Indica el motivo de la anulación (mínimo 5 caracteres).');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      if (isRetorno) {
        await voidRetornoActa(record.id, clean);
        onSuccess(`Acta de retorno ${folio} (${contratoCodigo}) anulada. Los equipos volvieron a figurar en obra.`);
      } else {
        await voidDespachoActa(record.id, clean);
        onSuccess(`Acta de despacho ${folio} (${contratoCodigo}) anulada. Los equipos quedaron listos para despacharse nuevamente.`);
      }
    } catch (err: any) {
      setError(
        serverErrorMessage(
          err,
          `No se pudo anular el acta de ${isRetorno ? 'retorno' : 'despacho'}.`,
        ),
      );
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn font-sans"
      onClick={() => !isSubmitting && onClose()}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-red-200 shadow-2xl max-w-lg w-full overflow-hidden flex flex-col"
      >
        <div className="px-6 py-4 bg-red-50/70 border-b border-red-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-red-100 text-red-700 border border-red-200">
              <Ban className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-neutral-950 tracking-tight">
                Anular Acta de {isRetorno ? 'Retorno' : 'Despacho'}
              </h3>
              <p className="text-xs text-neutral-700 font-medium">
                <span className="font-mono font-bold">{folio}</span> · {contratoCodigo} · {dateStr}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-950 hover:bg-white cursor-pointer disabled:opacity-50"
            title="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-300 text-red-800 text-xs font-bold rounded-xl flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <p className="font-bold">
                Cliente: {clienteNombre}
              </p>
              <p className="mt-0.5">
                {isRetorno
                  ? 'Al anular este retorno, los equipos volverán a figurar EN OBRA y se descontarán del inventario disponible para poder registrar el retorno con las cantidades correctas.'
                  : 'Al anular este despacho, la salida se revierte para que los equipos queden disponibles y pendientes de despacho en bodega.'}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-neutral-700 block">
              Equipos y cantidades que se revertirán
            </span>
            <div className="border border-neutral-200 rounded-xl divide-y divide-neutral-200 max-h-44 overflow-y-auto bg-neutral-50/50">
              {(record?.items || []).map((item: any, idx: number) => (
                <div
                  key={item.id || idx}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-medium text-neutral-900 truncate">
                    {formatEquipmentFullName(item.equipo, { includeCode: true })}
                  </span>
                  <span className="font-mono font-bold text-neutral-950 shrink-0">
                    {item.numeroSerie
                      ? item.numeroSerie
                      : `${isRetorno ? item.cantidadRetornada : item.cantidad} u.`}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-neutral-900 uppercase tracking-wide block mb-1">
              Motivo de anulación *
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={500}
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                setError(null);
              }}
              placeholder={
                isRetorno
                  ? 'Ej. Error en cantidades retornadas de barules, se volverá a registrar correctamente'
                  : 'Ej. Se seleccionaron equipos o cantidades incorrectas al emitir el despacho'
              }
              className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-neutral-900 focus:outline-none focus:border-red-500"
            />
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1D2B4E] shrink-0" />
            <span>
              No genera asientos contables. El folio <strong className="font-mono">{folio}</strong> quedará marcado como <strong>ANULADO</strong> en el registro de series y auditoría.
            </span>
          </div>
        </div>

        <div className="px-6 py-4 bg-neutral-50 border-t border-neutral-200 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-bold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isSubmitting || motivo.trim().length < 5}
            className="px-4 py-2 rounded-lg text-xs font-black text-white bg-red-600 hover:bg-red-700 cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
          >
            <Ban className="w-4 h-4" />
            {isSubmitting ? 'Anulando acta...' : 'Confirmar anulación'}
          </button>
        </div>
      </form>
    </div>
  );
};
