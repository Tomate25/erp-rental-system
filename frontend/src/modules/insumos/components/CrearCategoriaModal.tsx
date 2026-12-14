import React, { useState } from 'react';
import { Tag, Plus, AlertTriangle, Check, X } from 'lucide-react';
import { createCategoriaInsumo } from '../services/insumo.api';
import type { CategoriaInsumoRecord } from '../types/insumo.types';
import { ModalShell, inputCls, labelCls, btnOutlineCls, btnPrimaryCls } from './ModalShell';

interface CrearCategoriaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (categoria: CategoriaInsumoRecord) => void;
}

const COLORES_SUGERIDOS = [
  { label: 'Neutro', value: 'zinc', bg: 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]' },
  { label: 'Azul / Eléctrico', value: 'blue', bg: 'bg-blue-50 text-blue-800 border-blue-200' },
  { label: 'Ámbar / Lubricante', value: 'amber', bg: 'bg-amber-50 text-amber-800 border-amber-200' },
  { label: 'Esmeralda / Filtros', value: 'emerald', bg: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  { label: 'Rojo / Desgaste', value: 'rose', bg: 'bg-rose-50 text-rose-800 border-rose-200' },
  { label: 'Púrpura / Herramientas', value: 'purple', bg: 'bg-purple-50 text-purple-800 border-purple-200' },
];

export const CrearCategoriaModal: React.FC<CrearCategoriaModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [color, setColor] = useState('zinc');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) {
      setError('El nombre de la categoría es obligatorio.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const res = await createCategoriaInsumo({
        nombre: nombre.trim().toUpperCase(),
        descripcion: descripcion.trim() || undefined,
        color,
      });

      onSuccess(res);
      setNombre('');
      setDescripcion('');
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Error al crear la categoría.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Nueva Categoría de Insumos"
      subtitle="Creación instantánea para clasificar consumibles"
      icon={<Tag className="w-4 h-4" />}
      onClose={onClose}
      widthClass="sm:max-w-md"
      zClass="z-[60]"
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
          <div className="space-y-1">
            <label className={labelCls}>
              Nombre de la Categoría <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              placeholder="Ej. SISTEMA ELÉCTRICO / LLANTAS / PINTURA"
              value={nombre}
              onChange={(e) => setNombre(e.target.value.toUpperCase())}
              className={`${inputCls} font-semibold uppercase`}
            />
            <span className="text-[11px] text-[#686B76] block">
              Se guardará automáticamente en mayúsculas para mantener consistencia.
            </span>
          </div>

          <div className="space-y-1">
            <label className={labelCls}>Descripción o Alcance (opcional)</label>
            <textarea
              rows={2}
              placeholder="Ej. Baterías, alternadores, arrancadores, cableado y fusibles de maquinaria."
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="space-y-1">
            <label className={labelCls}>Color o Distintivo Visual</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {COLORES_SUGERIDOS.map((c) => {
                const isSelected = color === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setColor(c.value)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      c.bg
                    } ${isSelected ? 'ring-2 ring-[#FDC62B]' : 'opacity-80 hover:opacity-100'}`}
                  >
                    {isSelected && <Check className="w-3 h-3 inline" />}
                    <span>{c.label.split('/')[0].trim()}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-4 sm:px-5 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] shrink-0">
          <button type="button" onClick={onClose} disabled={saving} className={btnOutlineCls}>
            Cancelar
          </button>
          <button type="submit" disabled={saving} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Guardando...' : 'Guardar Categoría'}</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
