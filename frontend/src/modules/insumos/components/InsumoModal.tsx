import React, { useState, useEffect } from 'react';
import {
  Package,
  Tag,
  Warehouse,
  Plus,
  Check,
  AlertTriangle,
  ShoppingBag,
  X,
  Save,
} from 'lucide-react';
import type {
  Insumo,
  CreateInsumoPayload,
  UnidadMedidaInsumo,
} from '../types/insumo.types';
import { CATEGORIAS_SUGERIDAS } from '../types/insumo.types';
import { createInsumo, updateInsumo, getCategoriasInsumos } from '../services/insumo.api';
import { getProviders } from '../../providers/services/providers.api';
import type { Provider } from '../../providers/types/provider.types';
import { CrearCategoriaModal } from './CrearCategoriaModal';
import { ModalShell, inputCls, labelCls, btnOutlineCls, btnPrimaryCls } from './ModalShell';

interface InsumoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  insumoToEdit?: Insumo | null;
}

const UNIDADES: { value: UnidadMedidaInsumo; label: string }[] = [
  { value: 'GALON', label: 'Galón (gal)' },
  { value: 'LITRO', label: 'Litro (L)' },
  { value: 'PIEZA', label: 'Pieza (pza)' },
  { value: 'UNIDAD', label: 'Unidad (und)' },
  { value: 'PAR', label: 'Par' },
  { value: 'KG', label: 'Kilogramo (kg)' },
  { value: 'METRO', label: 'Metro (m)' },
];

const buildInitialFormData = (insumo?: Insumo | null): CreateInsumoPayload => {
  if (insumo) {
    return {
      nombre: insumo.nombre || '',
      codigo: insumo.codigo || '',
      descripcion: insumo.descripcion || '',
      categoria: insumo.categoria || 'LUBRICANTES',
      unidadMedida: insumo.unidadMedida || 'UNIDAD',
      stockActual: Number(insumo.stockActual) || 0,
      stockMinimo: Number(insumo.stockMinimo) || 0,
      costoUnitario: Number(insumo.costoUnitario) || 0,
      costoIncluyeIva: insumo.costoIncluyeIva ?? true,
      aplicaIva: insumo.aplicaIva ?? true,
      precioVenta:
        insumo.precioVenta !== null && insumo.precioVenta !== undefined
          ? Number(insumo.precioVenta)
          : null,
      proveedorId: insumo.proveedorId || '',
      activo: insumo.activo ?? true,
    };
  }
  return {
    nombre: '',
    codigo: '',
    descripcion: '',
    categoria: 'LUBRICANTES',
    unidadMedida: 'UNIDAD',
    stockActual: 0,
    stockMinimo: 0,
    costoUnitario: 0,
    costoIncluyeIva: true,
    aplicaIva: true,
    precioVenta: null,
    proveedorId: '',
    activo: true,
  };
};

export const InsumoModal: React.FC<InsumoModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  insumoToEdit,
}) => {
  const isEditing = Boolean(insumoToEdit);

  const [formData, setFormData] = useState<CreateInsumoPayload>(() =>
    buildInitialFormData(insumoToEdit),
  );
  const [providers, setProviders] = useState<Provider[]>([]);
  const [availableCategories, setAvailableCategories] = useState<string[]>(CATEGORIAS_SUGERIDAS);
  const [isCrearCategoriaOpen, setIsCrearCategoriaOpen] = useState(false);
  const [tieneExistenciaInicial, setTieneExistenciaInicial] = useState<boolean>(
    Boolean(insumoToEdit && Number(insumoToEdit.stockActual) > 0),
  );
  const [stockActualStr, setStockActualStr] = useState<string>(
    insumoToEdit && Number(insumoToEdit.stockActual) > 0
      ? String(Number(insumoToEdit.stockActual))
      : '',
  );
  const [stockMinimoStr, setStockMinimoStr] = useState<string>(
    insumoToEdit && Number(insumoToEdit.stockMinimo) > 0
      ? String(Number(insumoToEdit.stockMinimo))
      : '',
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (insumoToEdit) {
        const stockInicial = Number(insumoToEdit.stockActual) || 0;
        const stockMinInicial = Number(insumoToEdit.stockMinimo) || 0;
        setTieneExistenciaInicial(stockInicial > 0);
        setStockActualStr(stockInicial > 0 ? String(stockInicial) : '');
        setStockMinimoStr(stockMinInicial > 0 ? String(stockMinInicial) : '');
        setFormData(buildInitialFormData(insumoToEdit));
      } else {
        setTieneExistenciaInicial(false);
        setStockActualStr('');
        setStockMinimoStr('');
        setFormData(buildInitialFormData(null));
      }

      setError(null);

      void getProviders({ activo: true })
        .then(setProviders)
        .catch(() => setProviders([]));

      void getCategoriasInsumos()
        .then((cats) => {
          const merged = Array.from(new Set([...CATEGORIAS_SUGERIDAS, ...cats]));
          setAvailableCategories(merged);
        })
        .catch(() => setAvailableCategories(CATEGORIAS_SUGERIDAS));
    }
  }, [isOpen, insumoToEdit]);

  if (!isOpen) return null;

  const originalStock = insumoToEdit ? Number(insumoToEdit.stockActual) || 0 : 0;
  const currentStockNum = stockActualStr === '' ? 0 : Math.max(0, Number(stockActualStr) || 0);
  const stockDiff = Math.round((currentStockNum - originalStock) * 100) / 100;
  const stockModificado = isEditing && Math.abs(stockDiff) > 0.004;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nombre.trim()) {
      setError('El nombre del insumo es obligatorio.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const stockEnviar =
        isEditing || tieneExistenciaInicial ? Math.max(0, Number(stockActualStr) || 0) : 0;

      const payload: CreateInsumoPayload = {
        ...formData,
        nombre: formData.nombre.trim(),
        codigo: formData.codigo?.trim() || undefined,
        descripcion: formData.descripcion?.trim() || undefined,
        categoria: formData.categoria?.trim().toUpperCase() || 'LUBRICANTES',
        proveedorId: formData.proveedorId || null,
        stockActual: stockEnviar,
        stockMinimo: Math.max(0, Number(stockMinimoStr) || 0),
        costoUnitario: isEditing ? Number(formData.costoUnitario) || 0 : 0,
        precioVenta:
          isEditing &&
          formData.precioVenta !== null &&
          formData.precioVenta !== undefined &&
          formData.precioVenta !== ('' as any)
            ? Number(formData.precioVenta)
            : null,
      };

      if (isEditing && insumoToEdit) {
        await updateInsumo(insumoToEdit.id, payload);
      } else {
        await createInsumo(payload);
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Error al guardar el insumo en el catálogo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <ModalShell
        title={isEditing ? 'Editar Insumo de Bodega' : 'Registrar Nuevo Insumo'}
        subtitle="Catálogo de bodega y control de existencias. Costos, IVA y CxP se registran desde Compras."
        badge={isEditing ? 'Edición' : 'Catálogo'}
        icon={<Package className="w-4 h-4" />}
        onClose={onClose}
        widthClass="sm:max-w-2xl"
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
            {/* Sección 1: Identificación */}
            <section className="p-4 bg-white border border-[#DCE2EC] rounded-xl space-y-3.5">
              <div className="flex items-center gap-2 pb-2 border-b border-[#E5E8EE]">
                <Tag className="w-4 h-4 text-[#1D2B4E]" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1D2B4E]">
                  Identificación del Insumo
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className={labelCls}>
                    Nombre del Insumo <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Aceite 15W-40 Premium Diésel"
                    value={formData.nombre}
                    onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                    className={`${inputCls} font-medium`}
                  />
                </div>

                <div className="space-y-1">
                  <label className={labelCls}>Código Interno</label>
                  <input
                    type="text"
                    placeholder="INS-001"
                    value={formData.codigo || ''}
                    onChange={(e) => setFormData({ ...formData, codigo: e.target.value })}
                    className={`${inputCls} font-mono uppercase`}
                  />
                </div>
              </div>

              {/* Categoría */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className={labelCls}>
                    Categoría <span className="text-red-600">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsCrearCategoriaOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] hover:bg-[#DCE2EC] px-2.5 py-1 rounded-lg border border-[#DCE2EC] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nueva categoría</span>
                  </button>
                </div>

                <input
                  type="text"
                  required
                  list="categorias-disponibles"
                  placeholder="Ej. LUBRICANTES, FILTROS, ELECTRICO, HERRAMIENTAS..."
                  value={formData.categoria}
                  onChange={(e) => setFormData({ ...formData, categoria: e.target.value })}
                  className={`${inputCls} font-semibold uppercase`}
                />
                <datalist id="categorias-disponibles">
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] font-semibold text-[#686B76]">Sugeridas:</span>
                  {availableCategories.slice(0, 8).map((cat) => {
                    const isSelected = formData.categoria?.toUpperCase() === cat.toUpperCase();
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setFormData({ ...formData, categoria: cat })}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer border ${
                          isSelected
                            ? 'bg-[#1D2B4E] text-white border-[#1D2B4E]'
                            : 'bg-[#F8FAFC] text-[#686B76] border-[#DCE2EC] hover:text-[#1D2B4E] hover:bg-[#EEF2F8]'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                        <span>{cat}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className={labelCls}>Unidad de Medida</label>
                  <select
                    value={formData.unidadMedida}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        unidadMedida: e.target.value as UnidadMedidaInsumo,
                      })
                    }
                    className={`${inputCls} cursor-pointer`}
                  >
                    {UNIDADES.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className={labelCls}>Proveedor Habitual</label>
                  <select
                    value={formData.proveedorId || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, proveedorId: e.target.value || null })
                    }
                    className={`${inputCls} cursor-pointer`}
                  >
                    <option value="">-- Sin proveedor asociado / Compra libre --</option>
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} ({p.tipo})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className={labelCls}>Descripción o Especificaciones</label>
                <textarea
                  rows={2}
                  placeholder="Detalles técnicos, viscosidad, tipo de rosca, números de parte compatibles..."
                  value={formData.descripcion || ''}
                  onChange={(e) => setFormData({ ...formData, descripcion: e.target.value })}
                  className={inputCls}
                />
              </div>
            </section>

            {/* Sección 2: Control de Existencias */}
            <section className="p-4 bg-white border border-[#DCE2EC] rounded-xl space-y-3.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E8EE]">
                <div className="flex items-center gap-2">
                  <Warehouse className="w-4 h-4 text-[#1D2B4E]" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    Control de Existencias en Bodega
                  </h3>
                </div>
                <span className="text-[11px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] border border-[#DCE2EC] px-2.5 py-0.5 rounded-full">
                  Unidad: {formData.unidadMedida}
                </span>
              </div>

              {/* Aviso de integración Compras -> Contabilidad */}
              <div className="flex items-start gap-2.5 p-3 bg-[#F8FAFC] border border-[#DCE2EC] rounded-lg text-xs text-[#1D2B4E]">
                <div className="p-1.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] shrink-0">
                  <ShoppingBag className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-[#1D2B4E]">
                    Ingresos, costos e IVA se gestionan desde Compras
                  </p>
                  <p className="text-[11px] text-[#686B76] mt-0.5 leading-relaxed">
                    Al registrar una orden en <span className="font-semibold text-[#1D2B4E]">Compras</span> se actualizan automáticamente las existencias de bodega, el costo promedio, el inventario contable (121002), IVA acreditable (110702) y Cuentas por Pagar / Bancos.
                  </p>
                </div>
              </div>

              {!isEditing && (
                <label className="flex items-start gap-2.5 p-3 bg-[#F8FAFC] border border-[#DCE2EC] rounded-lg cursor-pointer hover:bg-[#EEF2F8]/50 transition-colors">
                  <input
                    type="checkbox"
                    id="tieneExistenciaInicial"
                    checked={tieneExistenciaInicial}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setTieneExistenciaInicial(checked);
                      if (!checked) {
                        setStockActualStr('');
                        setFormData((prev) => ({ ...prev, stockActual: 0 }));
                      }
                    }}
                    className="mt-0.5 rounded-sm border-[#DCE2EC] accent-[#1D2B4E] cursor-pointer"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-[#1D2B4E] block">
                      ¿Cuenta con existencias físicas iniciales? (opcional)
                    </span>
                    <span className="text-[11px] text-[#686B76] block mt-0.5">
                      Activa esta opción solo si ya existe inventario físico previo en bodega antes de registrar compras.
                    </span>
                  </div>
                </label>
              )}

              <div
                className={`grid grid-cols-1 ${
                  isEditing || tieneExistenciaInicial ? 'sm:grid-cols-2' : ''
                } gap-3`}
              >
                {(isEditing || tieneExistenciaInicial) && (
                  <div className="space-y-1">
                    <label className={labelCls}>
                      {isEditing ? 'Stock Físico Actual' : 'Cantidad Inicial en Bodega'} (
                      {formData.unidadMedida})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0"
                      value={stockActualStr}
                      onChange={(e) => {
                        setStockActualStr(e.target.value);
                        setFormData({
                          ...formData,
                          stockActual: e.target.value === '' ? 0 : Number(e.target.value),
                        });
                      }}
                      className={`${inputCls} font-semibold tabular-nums`}
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className={labelCls}>
                    Stock Mínimo de Alerta ({formData.unidadMedida})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0"
                    value={stockMinimoStr}
                    onChange={(e) => {
                      setStockMinimoStr(e.target.value);
                      setFormData({
                        ...formData,
                        stockMinimo: e.target.value === '' ? 0 : Number(e.target.value),
                      });
                    }}
                    className={`${inputCls} font-semibold tabular-nums`}
                  />
                </div>
              </div>

              {/* Aviso automático de AJUSTE en Kardex cuando se edita el stock */}
              {stockModificado && (
                <div className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="min-w-0 leading-relaxed">
                    <p className="font-semibold">
                      Cambio de existencias detectado:{' '}
                      <span className="tabular-nums">
                        {originalStock} → {currentStockNum} {formData.unidadMedida} (
                        {stockDiff > 0 ? '+' : '-'}
                        {Math.abs(stockDiff)})
                      </span>
                    </p>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Al guardar, la variación se registrará automáticamente como un movimiento{' '}
                      <span className="font-semibold">AJUSTE</span> en el Kardex con su asiento contable correspondiente.
                    </p>
                  </div>
                </div>
              )}

              <label
                htmlFor="insumoActivo"
                className="flex items-center gap-2 pt-1 cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  id="insumoActivo"
                  checked={formData.activo}
                  onChange={(e) => setFormData({ ...formData, activo: e.target.checked })}
                  className="rounded-sm border-[#DCE2EC] accent-[#1D2B4E] cursor-pointer"
                />
                <span className="text-xs font-medium text-[#1D2B4E]">
                  Insumo activo y disponible para despachos de bodega y órdenes de compra
                </span>
              </label>
            </section>
          </div>

          {/* Footer Fijo */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 px-4 sm:px-5 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] shrink-0">
            <span className="text-[11px] text-[#686B76]">
              Los campos marcados con <span className="text-red-600">*</span> son obligatorios.
            </span>
            <div className="flex items-center justify-end gap-2.5">
              <button type="button" onClick={onClose} disabled={saving} className={btnOutlineCls}>
                Cancelar
              </button>
              <button type="submit" disabled={saving} className={btnPrimaryCls}>
                {isEditing ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>
                  {saving
                    ? 'Guardando...'
                    : isEditing
                    ? 'Guardar Modificaciones'
                    : 'Registrar Insumo'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </ModalShell>

      <CrearCategoriaModal
        isOpen={isCrearCategoriaOpen}
        onClose={() => setIsCrearCategoriaOpen(false)}
        onSuccess={(nuevaCat) => {
          setAvailableCategories((prev) => Array.from(new Set([nuevaCat.nombre, ...prev])));
          setFormData((prev) => ({ ...prev, categoria: nuevaCat.nombre }));
        }}
      />
    </>
  );
};
