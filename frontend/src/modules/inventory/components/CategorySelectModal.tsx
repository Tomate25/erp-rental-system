import React, { useState, useEffect, useMemo } from 'react';
import type { Category } from '../types/inventory.types';
import { getCategories, createCategory } from '../services/inventory.api';
import { Search, Plus, Check, X, RefreshCw, AlertCircle } from 'lucide-react';

interface CategorySelectModalProps {
  onClose: () => void;
  onSelect: (category: Category) => void;
}

export const CategorySelectModal: React.FC<CategorySelectModalProps> = ({ onClose, onSelect }) => {
  const [items, setItems] = useState<Category[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoading(true);
      try {
        const data = await getCategories();
        if (active) setItems(data);
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return q === '' ? items : items.filter((i) => i.nombre.toLowerCase().includes(q));
  }, [items, searchQuery]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim() === '') return;
    setIsCreating(true);
    setError(null);
    try {
      const created = await createCategory(newName);
      onSelect(created);
      onClose();
    } catch {
      setError('Error al registrar la categoría en el catálogo.');
    } finally {
      setIsCreating(false);
    }
  };

  const inputCls =
    'w-full px-3 py-2 bg-white border border-[#DCE2EC] rounded-lg text-sm text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#FDC62B] transition-colors';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1D2B4E]/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buscar Categoría de Maquinaria"
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-[#DCE2EC] rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-md max-h-[90vh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#1D2B4E] border-b-2 border-[#FDC62B] shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white">Buscar Categoría de Maquinaria</h3>
            <p className="text-[11px] text-white/70 mt-0.5">Selecciona o da de alta una categoría en el catálogo.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-4 pb-2 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76] pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar categoría (ej: Elevación)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`${inputCls} pl-9`}
              autoFocus
            />
          </div>
          <p className="text-[11px] text-[#686B76] mt-1.5 tabular-nums">
            {filtered.length} de {items.length} resultados
          </p>
        </div>

        <div className="flex-1 overflow-y-auto min-h-[150px] max-h-[260px] px-4 pb-2 space-y-1">
          {isLoading ? (
            <div className="py-8 text-center text-[#686B76] text-xs font-semibold flex flex-col items-center justify-center">
              <RefreshCw className="w-5 h-5 animate-spin text-[#1D2B4E] mb-2" />
              Cargando catálogo...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-6 text-center text-[#686B76] text-xs">
              No se encontraron resultados en el catálogo.
            </div>
          ) : (
            filtered.map((i) => (
              <button
                key={i.id}
                type="button"
                onClick={() => {
                  onSelect(i);
                  onClose();
                }}
                className="w-full text-left px-3 py-2.5 rounded-lg border border-transparent hover:border-[#DCE2EC] hover:bg-[#F8FAFC] text-xs font-semibold text-[#1D2B4E] flex items-center justify-between group transition-colors"
              >
                <span>{i.nombre}</span>
                <Check className="w-4 h-4 text-[#1D2B4E] opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>
            ))
          )}
        </div>

        <form
          onSubmit={handleCreate}
          className="border-t border-[#E5E8EE] bg-[#F8FAFC] px-4 py-3 shrink-0 space-y-2"
        >
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Crear y seleccionar categoría nueva
          </label>
          {error && (
            <div role="alert" className="p-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              placeholder="Nueva categoría (ej: Demolición)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className={`${inputCls} flex-1`}
            />
            <button
              type="submit"
              disabled={isCreating || newName.trim() === ''}
              className="px-4 py-2 bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Registrar</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};