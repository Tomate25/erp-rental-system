import React, { useState, useEffect, useId, useMemo } from 'react';
import type { GroupedProduct } from '../types/grouped-inventory.types';
import type { Category, Brand } from '../types/inventory.types';
import {
  findSimilarProducts,
  suggestNextEquipmentCode,
  isSerialNumberDuplicate,
  type SimilarProductMatch,
} from '../utils/inventory-similarity';
import {
  emptyOrigenEquipoForm,
  origenEquipoFormHasErrors,
  toOrigenEquipoWrite,
  validateOrigenEquipoForm,
  type OrigenEquipoFormState,
  type OrigenEquipoWrite,
} from '../utils/origen-equipo-form';
import { OrigenEquipoFields } from './OrigenEquipoFields';
import { BrandSelectModal } from './BrandSelectModal';
import { CategorySelectModal } from './CategorySelectModal';
import {
  X,
  AlertTriangle,
  ArrowRight,
  ShieldAlert,
  Search,
  PackagePlus,
  Layers,
  Clock,
  Check,
} from 'lucide-react';

export interface NewProductSubmitPayload {
  tipoControl: 'SERIALIZADO' | 'POR_CANTIDAD';
  nombre: string;
  categoriaId: string;
  marcaId: string;
  sucursalId: string;
  tarifa: 'HORA' | 'DIA';
  precioRentaDia: number;
  precioDiaB?: number | null;
  precioDiaC?: number | null;
  precioRentaHora?: number;
  precioHoraB?: number | null;
  precioHoraC?: number | null;
  // Si es serializado:
  codigo: string;
  numeroSerie?: string;
  modelo?: string;
  // Si es por cantidad:
  cantidadInicial?: number;
  origen: OrigenEquipoWrite;
}

interface NewProductModalProps {
  existingProducts: GroupedProduct[];
  existingCodes: string[];
  existingSerials: string[];
  categories: Category[];
  brands: Brand[];
  sucursales: Array<{ id: string; nombre: string }>;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: NewProductSubmitPayload) => Promise<void>;
  onSelectExistingProduct: (product: GroupedProduct) => void;
}

const labelCls = 'block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1';
const inputCls =
  'w-full text-sm sm:text-xs px-3 py-2 rounded-lg border border-[#DCE2EC] bg-white text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] transition-colors';
const currencyInputCls =
  'w-full text-sm sm:text-xs pl-8 pr-3 py-2 rounded-lg border border-[#DCE2EC] bg-white text-[#1D2B4E] placeholder:text-[#686B76] font-mono font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] transition-colors';

export const NewProductModal: React.FC<NewProductModalProps> = ({
  existingProducts,
  existingCodes,
  existingSerials,
  categories,
  brands,
  sucursales,
  isOpen,
  onClose,
  onSubmit,
  onSelectExistingProduct,
}) => {
  const titleId = useId();
  const [tipoControl, setTipoControl] = useState<'SERIALIZADO' | 'POR_CANTIDAD'>('SERIALIZADO');
  const [nombre, setNombre] = useState('');
  const [categoriaId, setCategoriaId] = useState(categories[0]?.id || '');
  const [marcaId, setMarcaId] = useState(brands[0]?.id || '');
  const [sucursalId, setSucursalId] = useState(sucursales[0]?.id || '');
  const [tarifa, setTarifa] = useState<'HORA' | 'DIA'>('DIA');
  const [precioDia, setPrecioDia] = useState<number>(100);
  const [precioDiaB, setPrecioDiaB] = useState<string>('');
  const [precioDiaC, setPrecioDiaC] = useState<string>('');
  const [precioHora, setPrecioHora] = useState<number>(50);
  const [precioHoraB, setPrecioHoraB] = useState<string>('');
  const [precioHoraC, setPrecioHoraC] = useState<string>('');

  // Catálogos auxiliares seleccionados/creados mediante BrandSelectModal y CategorySelectModal
  const [extraCategories, setExtraCategories] = useState<Category[]>([]);
  const [extraBrands, setExtraBrands] = useState<Brand[]>([]);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isBrandModalOpen, setIsBrandModalOpen] = useState(false);

  // Serializado
  const [codigo, setCodigo] = useState('');
  const [numeroSerie, setNumeroSerie] = useState('');
  const [modelo, setModelo] = useState('');

  // Por cantidad
  const [cantidadInicial, setCantidadInicial] = useState<number>(100);
  const [origen, setOrigen] = useState<OrigenEquipoFormState>(emptyOrigenEquipoForm);
  const [origenErrors, setOrigenErrors] = useState(validateOrigenEquipoForm(emptyOrigenEquipoForm()));

  // Errores y estado de envío
  const [serialError, setSerialError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Buscar similitudes en tiempo real con debounce
  const [similarMatches, setSimilarMatches] = useState<SimilarProductMatch[]>([]);

  const mergedCategories = useMemo(() => {
    const map = new Map<string, Category>();
    categories.forEach((c) => map.set(c.id, c));
    extraCategories.forEach((c) => map.set(c.id, c));
    return Array.from(map.values());
  }, [categories, extraCategories]);

  const mergedBrands = useMemo(() => {
    const map = new Map<string, Brand>();
    brands.forEach((b) => map.set(b.id, b));
    extraBrands.forEach((b) => map.set(b.id, b));
    return Array.from(map.values());
  }, [brands, extraBrands]);

  useEffect(() => {
    if (!nombre.trim() || nombre.trim().length < 3) {
      setSimilarMatches([]);
      return;
    }

    const timer = setTimeout(() => {
      const matches = findSimilarProducts(
        nombre,
        existingProducts.map((p) => ({
          id: p.productoId,
          nombre: p.nombre,
          familia: p.familia,
          marca: p.marca,
        })),
        0.7
      );
      setSimilarMatches(matches);
    }, 200);

    return () => clearTimeout(timer);
  }, [nombre, existingProducts]);

  // Al abrir el modal, resetear campos y sugerir código
  useEffect(() => {
    if (isOpen) {
      setTipoControl('SERIALIZADO');
      setNombre('');
      setCategoriaId(categories[0]?.id || '');
      setMarcaId(brands[0]?.id || '');
      setSucursalId(sucursales[0]?.id || '');
      setTarifa('DIA');
      setPrecioDia(100);
      setPrecioDiaB('');
      setPrecioDiaC('');
      setPrecioHora(50);
      setPrecioHoraB('');
      setPrecioHoraC('');
      setModelo('');
      setNumeroSerie('');
      setCantidadInicial(100);
      setOrigen(emptyOrigenEquipoForm());
      setOrigenErrors({});
      setSerialError(null);
      setCodeError(null);
      setSubmitError(null);
      setSimilarMatches([]);
      setIsCategoryModalOpen(false);
      setIsBrandModalOpen(false);

      const suggested = suggestNextEquipmentCode(existingCodes, '01');
      setCodigo(suggested);
    }
  }, [isOpen, existingCodes, categories, brands, sucursales]);

  // Cierre con Escape (solo cuando no haya submodal abierto)
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting && !isCategoryModalOpen && !isBrandModalOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isSubmitting, isCategoryModalOpen, isBrandModalOpen, onClose]);

  const handleSerialChange = (val: string) => {
    setNumeroSerie(val);
    if (!val.trim()) {
      setSerialError('El número de serie es obligatorio.');
    } else if (isSerialNumberDuplicate(val, existingSerials)) {
      setSerialError(`La serie "${val}" ya se encuentra registrada en otro equipo.`);
    } else {
      setSerialError(null);
    }
  };

  const handleCodeChange = (val: string) => {
    setCodigo(val);
    if (!val.trim()) {
      setCodeError('El código es obligatorio.');
    } else if (existingCodes.some((c) => c.toLowerCase() === val.trim().toLowerCase())) {
      setCodeError(`El código "${val}" ya está asignado.`);
    } else {
      setCodeError(null);
    }
  };

  const handleRedirectToExisting = (match: SimilarProductMatch) => {
    const existing = existingProducts.find((p) => p.productoId === match.id);
    if (existing) {
      onClose();
      onSelectExistingProduct(existing);
    }
  };

  const handleSelectCategoryFromModal = (category: Category) => {
    setExtraCategories((prev) =>
      prev.some((c) => c.id === category.id) ? prev : [...prev, category]
    );
    setCategoriaId(category.id);
  };

  const handleSelectBrandFromModal = (brand: Brand) => {
    setExtraBrands((prev) => (prev.some((b) => b.id === brand.id) ? prev : [...prev, brand]));
    setMarcaId(brand.id);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!nombre.trim()) {
      setSubmitError('El nombre del producto es obligatorio.');
      return;
    }
    if (!codigo.trim()) {
      setCodeError('El código es obligatorio.');
      return;
    }
    if (tipoControl === 'SERIALIZADO') {
      if (!numeroSerie.trim()) {
        setSerialError('El número de serie es obligatorio.');
        return;
      }
      if (isSerialNumberDuplicate(numeroSerie, existingSerials)) {
        setSerialError(`La serie "${numeroSerie}" ya existe.`);
        return;
      }
    } else {
      if (cantidadInicial <= 0) {
        setSubmitError('La cantidad inicial debe ser mayor a 0.');
        return;
      }
    }

    const erroresOrigen = validateOrigenEquipoForm(origen);
    setOrigenErrors(erroresOrigen);
    if (origenEquipoFormHasErrors(erroresOrigen)) {
      setSubmitError('Complete el proveedor y el precio que cobra a BM.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit({
        tipoControl,
        nombre: nombre.trim(),
        categoriaId,
        marcaId,
        sucursalId,
        tarifa,
        precioRentaDia: Number(precioDia),
        precioDiaB: precioDiaB !== '' ? Number(precioDiaB) : null,
        precioDiaC: precioDiaC !== '' ? Number(precioDiaC) : null,
        precioRentaHora: tarifa === 'HORA' ? Number(precioHora) : undefined,
        precioHoraB: precioHoraB !== '' ? Number(precioHoraB) : null,
        precioHoraC: precioHoraC !== '' ? Number(precioHoraC) : null,
        codigo: codigo.trim(),
        numeroSerie: tipoControl === 'SERIALIZADO' ? numeroSerie.trim() : undefined,
        modelo: modelo.trim() || nombre.trim(),
        cantidadInicial: tipoControl === 'POR_CANTIDAD' ? cantidadInicial : 1,
        origen: toOrigenEquipoWrite(origen),
      });
      onClose();
    } catch (err: any) {
      setSubmitError(
        err?.response?.data?.message || err?.message || 'Error al crear el nuevo producto.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1D2B4E]/55 backdrop-blur-xs"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !isSubmitting && !isCategoryModalOpen && !isBrandModalOpen) {
            onClose();
          }
        }}
      >
        <div className="bg-white rounded-t-2xl sm:rounded-xl w-full sm:max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl border border-[#DCE2EC]">
          {/* CABECERA BM NAVY + BORDE GOLD */}
          <div className="px-4 sm:px-5 py-3.5 bg-[#1D2B4E] border-b-2 border-[#FDC62B] text-white flex items-start justify-between gap-3 shrink-0">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 text-[#FDC62B] flex items-center justify-center shrink-0 mt-0.5">
                <PackagePlus className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#FDC62B] block">
                  Catálogo Maestro
                </span>
                <h3 id={titleId} className="text-sm sm:text-base font-bold text-white">
                  Registrar Nuevo Producto en Inventario
                </h3>
                <p className="text-[11px] text-white/75">
                  Crea la ficha del producto y su primera unidad o stock inicial preservando la integridad del catálogo.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors shrink-0"
              aria-label="Cerrar modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1 text-xs">
            {/* CUERPO SCROLLABLE */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#F4F6F9]/40">
              {submitError && (
                <div
                  role="alert"
                  className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-medium flex items-start gap-2"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0 text-red-600 mt-px" />
                  <span className="flex-1">{submitError}</span>
                  <button
                    type="button"
                    onClick={() => setSubmitError(null)}
                    aria-label="Cerrar alerta"
                    className="text-red-600 hover:text-red-800"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* SECCIÓN 1: TIPO DE CONTROL E IDENTIDAD */}
              <section className="bg-white border border-[#DCE2EC] rounded-xl p-4 space-y-4 shadow-2xs">
                <div className="border-b border-[#E5E8EE] pb-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    1. Identificación y Clasificación
                  </h4>
                </div>

                {/* Clase de Producto */}
                <div>
                  <span className={labelCls}>Clase de Producto / Control de Inventario</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setTipoControl('SERIALIZADO')}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        tipoControl === 'SERIALIZADO'
                          ? 'bg-[#EEF2F8] border-[#1D2B4E] text-[#1D2B4E] ring-2 ring-[#FDC62B]/35'
                          : 'bg-[#F8FAFC] border-[#DCE2EC] text-[#4A5568] hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-xs text-[#1D2B4E]">Equipo con Serie</span>
                        {tipoControl === 'SERIALIZADO' && (
                          <span className="w-4 h-4 rounded-full bg-[#1D2B4E] text-[#FDC62B] inline-flex items-center justify-center">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#686B76] mt-1">
                        1 unidad única con serie de fábrica (Compactadora, Rodillo, Generador).
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTipoControl('POR_CANTIDAD')}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        tipoControl === 'POR_CANTIDAD'
                          ? 'bg-[#EEF2F8] border-[#1D2B4E] text-[#1D2B4E] ring-2 ring-[#FDC62B]/35'
                          : 'bg-[#F8FAFC] border-[#DCE2EC] text-[#4A5568] hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-xs text-[#1D2B4E]">Artículo por Cantidad</span>
                        {tipoControl === 'POR_CANTIDAD' && (
                          <span className="w-4 h-4 rounded-full bg-[#1D2B4E] text-[#FDC62B] inline-flex items-center justify-center">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#686B76] mt-1">
                        Material por lote sin serie individual (Cuñas, Andamios, Tablas, Placas).
                      </p>
                    </button>
                  </div>
                </div>

                {/* Nombre con Anti-Duplicados */}
                <div>
                  <label htmlFor="new-prod-nombre" className={labelCls}>
                    Nombre Normalizado del Producto <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="new-prod-nombre"
                    type="text"
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    placeholder="Ej. Mezcladora 2 sacos CIPSA, Compactadora Masalta MS60..."
                    className={inputCls}
                    required
                  />

                  {similarMatches.length > 0 && (
                    <div className="mt-2.5 p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold text-[11px] text-amber-800">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Posible duplicado detectado: ya existe un producto muy parecido</span>
                      </div>
                      {similarMatches.slice(0, 2).map((m) => (
                        <div
                          key={m.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white p-2.5 rounded-lg border border-amber-200 text-xs"
                        >
                          <div className="min-w-0">
                            <strong className="text-[#1D2B4E] block truncate">{m.nombre}</strong>
                            <span className="text-[11px] text-[#686B76] tabular-nums">
                              {Math.round(m.similarity * 100)}% de coincidencia · {m.familia || 'General'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRedirectToExisting(m)}
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#1D2B4E] bg-[#EEF2F8] hover:bg-[#DCE2EC] rounded-lg border border-[#DCE2EC] transition-colors shrink-0"
                          >
                            <span>Agregar a este grupo</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Categoría, Marca y Sucursal */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="new-prod-categoria" className={labelCls}>
                      Familia / Categoría <span className="text-red-600">*</span>
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        id="new-prod-categoria"
                        value={categoriaId}
                        onChange={(e) => setCategoriaId(e.target.value)}
                        className={`${inputCls} flex-1 min-w-0`}
                        required
                      >
                        {mergedCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nombre}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setIsCategoryModalOpen(true)}
                        title="Buscar o crear categoría"
                        aria-label="Buscar o crear categoría"
                        className="px-2.5 py-2 rounded-lg border border-[#DCE2EC] bg-[#F8FAFC] hover:bg-[#EEF2F8] text-[#1D2B4E] transition-colors shrink-0"
                      >
                        <Search className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="new-prod-marca" className={labelCls}>
                      Marca <span className="text-red-600">*</span>
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        id="new-prod-marca"
                        value={marcaId}
                        onChange={(e) => setMarcaId(e.target.value)}
                        className={`${inputCls} flex-1 min-w-0`}
                        required
                      >
                        {mergedBrands.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.nombre}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setIsBrandModalOpen(true)}
                        title="Buscar o crear marca"
                        aria-label="Buscar o crear marca"
                        className="px-2.5 py-2 rounded-lg border border-[#DCE2EC] bg-[#F8FAFC] hover:bg-[#EEF2F8] text-[#1D2B4E] transition-colors shrink-0"
                      >
                        <Search className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="new-prod-sucursal" className={labelCls}>
                      Sucursal <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="new-prod-sucursal"
                      value={sucursalId}
                      onChange={(e) => setSucursalId(e.target.value)}
                      className={inputCls}
                      required
                    >
                      {sucursales.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              {/* SECCIÓN 2: TARIFAS DE RENTA (C$) */}
              <section className="bg-white border border-[#DCE2EC] rounded-xl p-4 space-y-3.5 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E8EE] pb-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    2. Tarifas de Renta (C$)
                  </h4>
                  <div className="inline-flex rounded-lg border border-[#DCE2EC] bg-[#F8FAFC] p-0.5 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setTarifa('DIA')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        tarifa === 'DIA'
                          ? 'bg-[#1D2B4E] text-white'
                          : 'text-[#686B76] hover:text-[#1D2B4E]'
                      }`}
                    >
                      <Layers className="w-3 h-3" />
                      <span>Por día</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTarifa('HORA')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        tarifa === 'HORA'
                          ? 'bg-[#FDC62B] text-[#1D2B4E]'
                          : 'text-[#686B76] hover:text-[#1D2B4E]'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      <span>Por hora</span>
                    </button>
                  </div>
                </div>

                {/* Fila diaria */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="new-dia-a" className={labelCls}>
                      Precio A Día (C$) <span className="text-red-600">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                        C$
                      </span>
                      <input
                        id="new-dia-a"
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={precioDia}
                        onChange={(e) => setPrecioDia(parseFloat(e.target.value) || 0)}
                        className={currencyInputCls}
                        placeholder="0.00"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="new-dia-b" className={labelCls}>
                      Precio B Día (C$)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                        C$
                      </span>
                      <input
                        id="new-dia-b"
                        type="number"
                        min="0"
                        step="0.01"
                        value={precioDiaB}
                        onChange={(e) => setPrecioDiaB(e.target.value)}
                        className={currencyInputCls}
                        placeholder="Opcional"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="new-dia-c" className={labelCls}>
                      Precio C Día (C$)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                        C$
                      </span>
                      <input
                        id="new-dia-c"
                        type="number"
                        min="0"
                        step="0.01"
                        value={precioDiaC}
                        onChange={(e) => setPrecioDiaC(e.target.value)}
                        className={currencyInputCls}
                        placeholder="Opcional"
                      />
                    </div>
                  </div>
                </div>

                {/* Fila horaria */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    <label htmlFor="new-hora-a" className={labelCls}>
                      Precio A Hora (C$)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                        C$
                      </span>
                      <input
                        id="new-hora-a"
                        type="number"
                        min="0"
                        step="0.01"
                        value={precioHora}
                        onChange={(e) => setPrecioHora(parseFloat(e.target.value) || 0)}
                        className={currencyInputCls}
                        placeholder="0.00"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="new-hora-b" className={labelCls}>
                      Precio B Hora (C$)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                        C$
                      </span>
                      <input
                        id="new-hora-b"
                        type="number"
                        min="0"
                        step="0.01"
                        value={precioHoraB}
                        onChange={(e) => setPrecioHoraB(e.target.value)}
                        className={currencyInputCls}
                        placeholder="Opcional"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="new-hora-c" className={labelCls}>
                      Precio C Hora (C$)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#686B76]">
                        C$
                      </span>
                      <input
                        id="new-hora-c"
                        type="number"
                        min="0"
                        step="0.01"
                        value={precioHoraC}
                        onChange={(e) => setPrecioHoraC(e.target.value)}
                        className={currencyInputCls}
                        placeholder="Opcional"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* SECCIÓN 3: ORIGEN DEL EQUIPO */}
              <OrigenEquipoFields
                value={origen}
                onChange={(next) => {
                  setOrigen(next);
                  setOrigenErrors((prev) =>
                    origenEquipoFormHasErrors(prev) ? validateOrigenEquipoForm(next) : {}
                  );
                }}
                errors={origenErrors}
              />

              {/* SECCIÓN 4: PRIMERA UNIDAD O STOCK INICIAL */}
              {tipoControl === 'SERIALIZADO' ? (
                <section className="bg-white border border-[#DCE2EC] rounded-xl p-4 space-y-3 shadow-2xs">
                  <div className="border-b border-[#E5E8EE] pb-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#1D2B4E]">
                      3. Primera Unidad del Grupo
                    </h4>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="new-prod-codigo" className={labelCls}>
                        Código <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="new-prod-codigo"
                        type="text"
                        value={codigo}
                        onChange={(e) => handleCodeChange(e.target.value)}
                        placeholder="Ej. 01-17"
                        aria-invalid={Boolean(codeError)}
                        className={`${inputCls} font-mono tabular-nums ${
                          codeError ? 'border-red-400' : ''
                        }`}
                        required
                      />
                      {codeError && <p className="text-[10px] text-red-700 mt-1">{codeError}</p>}
                    </div>

                    <div>
                      <label htmlFor="new-prod-serie" className={labelCls}>
                        Número de Serie <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="new-prod-serie"
                        type="text"
                        value={numeroSerie}
                        onChange={(e) => handleSerialChange(e.target.value)}
                        placeholder="Serie de fábrica"
                        aria-invalid={Boolean(serialError)}
                        className={`${inputCls} font-mono tabular-nums ${
                          serialError ? 'border-red-400' : ''
                        }`}
                        required
                      />
                      {serialError && <p className="text-[10px] text-red-700 mt-1">{serialError}</p>}
                    </div>

                    <div>
                      <label htmlFor="new-prod-modelo" className={labelCls}>
                        Modelo
                      </label>
                      <input
                        id="new-prod-modelo"
                        type="text"
                        value={modelo}
                        onChange={(e) => setModelo(e.target.value)}
                        placeholder="Ej. MS60-4"
                        className={inputCls}
                      />
                    </div>
                  </div>
                </section>
              ) : (
                <section className="bg-white border border-[#DCE2EC] rounded-xl p-4 space-y-3 shadow-2xs">
                  <div className="border-b border-[#E5E8EE] pb-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#1D2B4E]">
                      3. Stock Inicial del Lote
                    </h4>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="new-lote-codigo" className={labelCls}>
                        Código de Lote <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="new-lote-codigo"
                        type="text"
                        value={codigo}
                        onChange={(e) => handleCodeChange(e.target.value)}
                        placeholder="Ej. CUN-01, AND-01"
                        aria-invalid={Boolean(codeError)}
                        className={`${inputCls} font-mono tabular-nums ${
                          codeError ? 'border-red-400' : ''
                        }`}
                        required
                      />
                      {codeError && <p className="text-[10px] text-red-700 mt-1">{codeError}</p>}
                    </div>

                    <div>
                      <label htmlFor="new-lote-cant" className={labelCls}>
                        Cantidad Inicial (Unidades) <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="new-lote-cant"
                        type="number"
                        min="1"
                        step="1"
                        value={cantidadInicial}
                        onChange={(e) =>
                          setCantidadInicial(Math.max(1, parseInt(e.target.value, 10) || 1))
                        }
                        className={`${inputCls} font-mono font-semibold tabular-nums`}
                        required
                      />
                    </div>
                  </div>
                </section>
              )}
            </div>

            {/* PIE FIJO */}
            <div className="px-4 sm:px-5 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold text-[#1D2B4E] bg-white hover:bg-[#F4F6F9] border border-[#DCE2EC] rounded-lg transition-colors disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting || Boolean(serialError) || Boolean(codeError)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1D2B4E] hover:bg-[#14203C] disabled:opacity-50 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5"
              >
                <PackagePlus className="w-3.5 h-3.5" />
                <span>{isSubmitting ? 'Creando...' : 'Crear Producto y Registrar Stock'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Submodales de selección/alta rápida de Categoría y Marca */}
      {isCategoryModalOpen && (
        <CategorySelectModal
          onClose={() => setIsCategoryModalOpen(false)}
          onSelect={handleSelectCategoryFromModal}
        />
      )}

      {isBrandModalOpen && (
        <BrandSelectModal
          onClose={() => setIsBrandModalOpen(false)}
          onSelect={handleSelectBrandFromModal}
        />
      )}
    </>
  );
};
