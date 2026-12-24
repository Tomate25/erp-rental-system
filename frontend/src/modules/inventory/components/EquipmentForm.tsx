import React, { useState, useEffect, useId } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { equipmentSchema } from '../validators/inventory.validator';
import type { EquipmentFormValues } from '../validators/inventory.validator';
import type { Equipment, Category, Subcategory, Brand } from '../types/inventory.types';
import { createEquipment, updateEquipment, getCategories, getSubcategories } from '../services/inventory.api';
import { BrandSelectModal } from './BrandSelectModal';
import {
  EQUIPMENT_TERMINAL_STATE,
  getEquipmentStateLabel,
  isEditableEquipmentState,
} from '../constants/equipment-status';
import {
  buildEquipmentPayload,
  canSetEquipmentBaja,
  getEquipmentFormStateOptions,
  readStoredUserRoles,
} from '../utils/equipment-form';
import { Check, AlertTriangle, FileText, Search, Tag, X, ShieldAlert, Layers, Coins, Boxes } from 'lucide-react';
import { getProviders } from '../../providers/services/providers.api';
import type { Provider } from '../../providers/types/provider.types';

interface EquipmentFormProps {
  initialData?: Equipment | null;
  sucursales: { id: string; nombre: string }[];
  onCancel: () => void;
  onSubmitSuccess: () => void;
}

const labelCls = 'block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1';
const inputBaseCls =
  'w-full px-3 py-2 bg-white border rounded-lg text-sm sm:text-xs text-[#1D2B4E] font-medium placeholder-[#686B76] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-colors disabled:bg-[#F4F6F9] disabled:text-[#686B76] disabled:cursor-not-allowed';

export const EquipmentForm: React.FC<EquipmentFormProps> = ({
  initialData,
  sucursales,
  onCancel,
  onSubmitSuccess,
}) => {
  const bajaDialogTitleId = useId();
  const [apiError, setApiError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [pendingBajaData, setPendingBajaData] = useState<EquipmentFormValues | null>(null);

  // Categorías y Subcategorías para los desplegables dinámicos
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [isBrandModalOpen, setIsBrandModalOpen] = useState(false);

  const [selectedBrandName, setSelectedBrandName] = useState(initialData?.marca?.nombre || '');
  const [selectedCatId, setSelectedCatId] = useState(initialData?.categoriaId || '');
  const selectedCategory = categories.find((c) => c.id === selectedCatId);

  const isEditMode = !!initialData;
  // BAJA solo se ofrece a ADMIN y GERENTE (UX: el backend sigue siendo quien decide).
  const [userRoles] = useState<string[]>(readStoredUserRoles);
  const canDarDeBaja = canSetEquipmentBaja(userRoles);
  const stateOptions = getEquipmentFormStateOptions(userRoles);
  const isRepairing = initialData?.estado === 'EN_MANTENIMIENTO';
  // BAJA es terminal: el estado no se puede cambiar. Los estados de sistema (RESERVADO, DESPACHADO,
  // EN_MANTENIMIENTO) y los heredados tampoco se eligen a mano: solo se muestran.
  const isTerminalState = initialData?.estado === EQUIPMENT_TERMINAL_STATE;
  const canChangeEstado = !isEditMode || (isEditableEquipmentState(initialData?.estado) && !isTerminalState);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<EquipmentFormValues>({
    resolver: zodResolver(equipmentSchema),
    defaultValues: {
      codigo: initialData?.codigo || '',
      modelo: initialData?.modelo || '',
      numeroSerie: initialData?.numeroSerie || '',
      categoriaId: initialData?.categoriaId || '',
      subcategoriaId: initialData?.subcategoriaId || '',
      marcaId: initialData?.marcaId || '',
      precioRentaDia: initialData?.precioRentaDia || 0,
      precioDiaB:
        initialData?.precioDiaB ||
        (initialData?.precioRentaDia ? Math.round(Number(initialData.precioRentaDia) * 0.85 * 100) / 100 : 0),
      precioDiaC:
        initialData?.precioDiaC ||
        (initialData?.precioRentaDia ? Math.round(Number(initialData.precioRentaDia) * 0.75 * 100) / 100 : 0),
      precioRentaHora: initialData?.precioRentaHora || 0,
      precioHoraB:
        initialData?.precioHoraB ||
        (initialData?.precioRentaHora ? Math.round(Number(initialData.precioRentaHora) * 0.85 * 100) / 100 : 0),
      precioHoraC:
        initialData?.precioHoraC ||
        (initialData?.precioRentaHora ? Math.round(Number(initialData.precioRentaHora) * 0.75 * 100) / 100 : 0),
      minimoHoras: initialData?.minimoHoras || 0,
      modalidadRenta:
        initialData?.modalidadRenta ||
        (initialData?.categoria?.isLineaAmarilla ? 'SOLO_HORA' : 'SOLO_DIA'),
      tipoMedicionCombustible: initialData?.tipoMedicionCombustible ?? null,
      cantidadTotal: initialData?.cantidadTotal ?? 1,
      cantidadDisponible: initialData?.cantidadDisponible ?? 1,
      tieneHorometro: initialData?.tieneHorometro ?? (initialData?.categoria?.isLineaAmarilla ?? false),
      horometro: initialData?.horometro || 0,
      sucursalId: initialData?.sucursalId || (sucursales[0]?.id || ''),
      descripcion: initialData?.descripcion || '',
      origenEquipo: initialData?.origenEquipo || 'PROPIO',
      proveedorNombre: initialData?.proveedorNombre || '',
      precioProveedor: initialData?.precioProveedor != null ? Number(initialData.precioProveedor) : null,
      disponibleParaRenta: initialData?.disponibleParaRenta !== false,
      // Si el estado actual no es editable (sistema, heredado o BAJA) no se envía `estado` al guardar.
      estado: !isEditMode
        ? 'DISPONIBLE'
        : canChangeEstado
          ? (initialData?.estado as EquipmentFormValues['estado'])
          : undefined,
    },
  });

  const origenEquipo = watch('origenEquipo');
  const tieneHorometro = watch('tieneHorometro');
  const cantidadTotal = watch('cantidadTotal');
  const cantidadDisponible = watch('cantidadDisponible');
  const [providersList, setProvidersList] = useState<Provider[]>([]);

  // Validación espejo del backend: sin cantidades negativas y disponible <= total.
  const totalNum = Number(cantidadTotal);
  const dispNum = Number(cantidadDisponible);
  const cantidadTotalError: string | null = Number.isNaN(totalNum)
    ? 'Ingresa una cantidad total válida.'
    : totalNum < 0
      ? 'La cantidad total no puede ser negativa.'
      : null;

  const cantidadDisponibleError: string | null = isRepairing
    ? null
    : Number.isNaN(dispNum)
      ? 'Ingresa una cantidad disponible válida.'
      : dispNum < 0
        ? 'La cantidad disponible no puede ser negativa.'
        : !Number.isNaN(totalNum) && totalNum >= 0 && dispNum > totalNum
          ? 'La cantidad disponible no puede ser mayor que la cantidad total.'
          : null;

  const hasStockError = Boolean(cantidadTotalError || cantidadDisponibleError);

  useEffect(() => {
    getProviders({ activo: true })
      .then(setProvidersList)
      .catch(() => setProvidersList([]));
  }, []);

  // Cierre con Escape del diálogo de baja o del panel cuando no hay submodales activos
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingBajaData && !isLoading) {
        setPendingBajaData(null);
      } else if (!isBrandModalOpen && !isLoading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingBajaData, isBrandModalOpen, isLoading, onCancel]);

  // Cargar Categorías principales
  const initialCategoriaId = initialData?.categoriaId;
  useEffect(() => {
    const loadCategories = async () => {
      try {
        const cats = await getCategories();
        setCategories(cats);
        if (!initialCategoriaId && cats.length > 0) {
          setSelectedCatId(cats[0].id);
          setValue('categoriaId', cats[0].id);
        }
      } catch (err) {
        console.error('Error cargando categorías', err);
      }
    };
    void loadCategories();
  }, [initialCategoriaId, setValue]);

  // Cargar Subcategorías dinámicamente según la Categoría seleccionada
  useEffect(() => {
    const loadSubcategories = async () => {
      if (!selectedCatId) {
        setSubcategories([]);
        return;
      }
      try {
        const subs = await getSubcategories(selectedCatId);
        setSubcategories(subs);
      } catch (err) {
        console.error('Error cargando subcategorías', err);
      }
    };
    void loadSubcategories();
  }, [selectedCatId]);

  const handleCategoryChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const catId = e.target.value;
    setSelectedCatId(catId);
    setValue('categoriaId', catId, { shouldValidate: true });
    setValue('subcategoriaId', '', { shouldValidate: true });
  };

  // Errores de campos que no muestran su mensaje junto al input.
  const shownErrorFields = [
    'categoriaId',
    'modelo',
    'marcaId',
    'precioRentaDia',
    'proveedorNombre',
    'precioProveedor',
    'cantidadTotal',
    'cantidadDisponible',
  ];
  const otherErrors = Object.entries(errors)
    .filter(([field]) => !shownErrorFields.includes(field))
    .map(([, error]) => error?.message)
    .filter((message): message is string => typeof message === 'string' && message.length > 0);

  const executeSave = async (data: EquipmentFormValues) => {
    setIsLoading(true);
    setApiError(null);

    try {
      if (isEditMode && initialData) {
        await updateEquipment(initialData.id, data);
      } else {
        await createEquipment(data);
      }
      setPendingBajaData(null);
      onSubmitSuccess();
    } catch (error: any) {
      if (error.response?.data?.message) {
        const errMsg = error.response.data.message;
        setApiError(Array.isArray(errMsg) ? errMsg[0] : errMsg);
      } else {
        setApiError('Ocurrió un error al guardar el equipo. Por favor verifica los datos.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const onSubmit = async (formData: EquipmentFormValues) => {
    // Bloqueo defensivo de cantidades antes de enviar al backend
    const totalVal = Number(formData.cantidadTotal);
    const dispVal = Number(formData.cantidadDisponible);
    if (Number.isNaN(totalVal) || totalVal < 0) {
      setApiError('La cantidad total no puede ser negativa.');
      return;
    }
    if (!isRepairing) {
      if (Number.isNaN(dispVal) || dispVal < 0) {
        setApiError('La cantidad disponible no puede ser negativa.');
        return;
      }
      if (dispVal > totalVal) {
        setApiError('La cantidad disponible no puede ser mayor que la cantidad total.');
        return;
      }
    }

    const data = buildEquipmentPayload(formData, initialData);
    if (data.estado === EQUIPMENT_TERMINAL_STATE && initialData?.estado !== EQUIPMENT_TERMINAL_STATE && !canDarDeBaja) {
      setApiError('Solo un ADMIN o GERENTE puede dar de baja un equipo.');
      return;
    }
    if (data.estado === EQUIPMENT_TERMINAL_STATE && initialData?.estado !== EQUIPMENT_TERMINAL_STATE) {
      setPendingBajaData(data);
      return;
    }
    await executeSave(data);
  };

  const handleSelectBrand = (brand: Brand) => {
    setValue('marcaId', brand.id, { shouldValidate: true });
    setSelectedBrandName(brand.nombre);
  };

  return (
    <div className="bg-white rounded-2xl border border-[#DCE2EC] shadow-xs overflow-hidden font-sans">
      {/* Cabecera Corporativa BM Navy + Borde Gold */}
      <div className="bg-[#1D2B4E] border-b-2 border-[#FDC62B] px-4 sm:px-6 py-4 text-white flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#FDC62B] block">
            {isEditMode ? 'Edición de Activo' : 'Alta de Maquinaria'}
          </span>
          <h3 className="text-base sm:text-lg font-bold tracking-tight text-white mt-0.5">
            {isEditMode ? 'Editar Ficha del Activo' : 'Registrar Nuevo Equipo en Inventario'}
          </h3>
          <p className="text-xs text-white/75 mt-0.5">
            Estructura tu inventario en Categoría → Subcategoría → Producto/Modelo con sus atributos y tarifas.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={isLoading}
          className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          aria-label="Cerrar formulario"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="p-4 sm:p-6 space-y-5 bg-[#F4F6F9]/60">
          {/* Banner error API dismissible */}
          {apiError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs"
            >
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="flex-1 font-medium">{apiError}</span>
              <button
                type="button"
                onClick={() => setApiError(null)}
                aria-label="Cerrar error"
                className="text-red-600 hover:text-red-800 p-0.5 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Banner otros errores de validación */}
          {otherErrors.length > 0 && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs space-y-1"
            >
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                Corrige los siguientes campos:
              </p>
              <ul className="list-disc pl-5 font-medium space-y-0.5">
                {otherErrors.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* SECCIÓN 1: Identificación y Clasificación */}
          <section className="bg-white border border-[#DCE2EC] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b border-[#E5E8EE]">
              <Layers className="w-4 h-4 text-[#1D2B4E]" />
              <div>
                <h4 className="text-sm font-semibold text-[#1D2B4E]">Identificación y Clasificación</h4>
                <p className="text-[11px] text-[#686B76]">
                  Categoría, fabricante, código interno y trazabilidad del activo.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* 1. Categoría Principal */}
              <div>
                <label className={labelCls}>
                  Categoría Principal <span className="text-red-600">*</span>
                </label>
                <select
                  value={selectedCatId}
                  onChange={handleCategoryChange}
                  aria-invalid={Boolean(errors.categoriaId)}
                  className={`${inputBaseCls} ${errors.categoriaId ? 'border-red-400' : 'border-[#DCE2EC]'}`}
                >
                  <option value="">Selecciona Categoría...</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
                {errors.categoriaId && (
                  <p className="text-[11px] text-red-700 mt-1">{errors.categoriaId.message}</p>
                )}
              </div>

              {/* 2. Subcategoría */}
              <div>
                <label className={labelCls}>Subcategoría</label>
                <select
                  {...register('subcategoriaId')}
                  disabled={subcategories.length === 0}
                  className={`${inputBaseCls} border-[#DCE2EC]`}
                >
                  <option value="">
                    {subcategories.length === 0 ? 'Sin subcategorías' : 'Selecciona Subcategoría...'}
                  </option>
                  {subcategories.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.nombre}
                    </option>
                  ))}
                </select>
              </div>

              {/* 3. Producto / Modelo */}
              <div>
                <label className={labelCls}>
                  Producto / Nombre Equipo <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  {...register('modelo')}
                  placeholder="Ej. Retroexcavadora Backhoe, Placa de encofrado..."
                  aria-invalid={Boolean(errors.modelo)}
                  className={`${inputBaseCls} ${errors.modelo ? 'border-red-400' : 'border-[#DCE2EC]'}`}
                />
                {errors.modelo && <p className="text-[11px] text-red-700 mt-1">{errors.modelo.message}</p>}
              </div>

              {/* 4. Marca */}
              <div>
                <label className={labelCls}>
                  Marca / Fabricante <span className="text-red-600">*</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    placeholder="Selecciona Marca..."
                    value={selectedBrandName}
                    aria-invalid={Boolean(errors.marcaId)}
                    className={`${inputBaseCls} flex-1 bg-[#F8FAFC] ${
                      errors.marcaId ? 'border-red-400' : 'border-[#DCE2EC]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setIsBrandModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-semibold transition-colors shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Buscar</span>
                  </button>
                </div>
                {errors.marcaId && <p className="text-[11px] text-red-700 mt-1">{errors.marcaId.message}</p>}
              </div>

              {/* 5. Código de Activo */}
              <div>
                <label className={labelCls}>Código de Activo</label>
                <input
                  type="text"
                  {...register('codigo')}
                  placeholder="Ej. 01-02, 02-64"
                  className={`${inputBaseCls} border-[#DCE2EC] font-mono tabular-nums`}
                />
              </div>

              {/* 6. Número de Serie */}
              <div>
                <label className={labelCls}>Número de Serie (Opcional)</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#686B76]">
                    <Tag className="w-3.5 h-3.5" />
                  </div>
                  <input
                    type="text"
                    {...register('numeroSerie')}
                    placeholder="Ej. SD320/45064H00489540"
                    className={`${inputBaseCls} border-[#DCE2EC] pl-8 font-mono`}
                  />
                </div>
              </div>

              {/* 7. Medición de Combustible */}
              <div className="md:col-span-2 lg:col-span-3">
                <label className={labelCls}>Medición de Combustible</label>
                <select
                  {...register('tipoMedicionCombustible', { setValueAs: (value) => value || null })}
                  className={`${inputBaseCls} border-[#DCE2EC]`}
                >
                  <option value="">No aplica (equipo sin indicador de combustible)</option>
                  <option value="BARRAS">Barras (Panel: Backhoe / Minicargador / Rodo 3T)</option>
                  <option value="PORCENTAJE">Porcentaje % (Generadores Grandes / Compresores)</option>
                  <option value="PULGADAS">Pulgadas (Regla: Generador Pequeño / Compactadora / Torres)</option>
                </select>
                <p className="text-[11px] text-[#686B76] mt-1">
                  Al elegir Barras, Porcentaje o Pulgadas se habilita la lectura de combustible tanto en Despacho (salida) como en Retorno (devolución). Si marca «¿Tiene motor?» sin elegir escala, el sistema usará Porcentaje % por defecto.
                </p>
              </div>
            </div>
          </section>

          {/* SECCIÓN 2: Origen y Disponibilidad Comercial */}
          <section className="bg-white border border-[#DCE2EC] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="pb-2.5 border-b border-[#E5E8EE]">
              <h4 className="text-sm font-semibold text-[#1D2B4E]">Origen del Equipo</h4>
              <p className="text-[11px] text-[#686B76] mt-0.5">
                Use Proveedor cuando el equipo no es de BM y se presta o subalquila. El precio del proveedor es lo que nos cobran en córdobas (C$), no la tarifa al cliente.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className={labelCls}>Origen</label>
                <select {...register('origenEquipo')} className={`${inputBaseCls} border-[#DCE2EC]`}>
                  <option value="PROPIO">Propio (flota BM)</option>
                  <option value="PROVEEDOR">Proveedor (préstamo / subalquiler)</option>
                </select>
              </div>

              {origenEquipo === 'PROVEEDOR' && (
                <>
                  <div>
                    <label className={labelCls}>
                      Proveedor <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      {...register('proveedorNombre')}
                      list="proveedores-sugeridos-form"
                      placeholder="Nombre del proveedor"
                      aria-invalid={Boolean(errors.proveedorNombre)}
                      className={`${inputBaseCls} ${
                        errors.proveedorNombre ? 'border-red-400' : 'border-[#DCE2EC]'
                      }`}
                    />
                    <datalist id="proveedores-sugeridos-form">
                      {providersList.map((p) => (
                        <option key={p.id} value={p.nombre}>
                          {p.tipo}
                        </option>
                      ))}
                    </datalist>
                    {errors.proveedorNombre && (
                      <p className="text-[11px] text-red-700 mt-1">{errors.proveedorNombre.message}</p>
                    )}
                  </div>

                  <div>
                    <label className={labelCls}>
                      Precio del proveedor (C$) <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      {...register('precioProveedor', {
                        setValueAs: (value) => {
                          if (value === '' || value == null) return null;
                          const parsed = typeof value === 'number' ? value : Number(value);
                          return Number.isNaN(parsed) ? null : parsed;
                        },
                      })}
                      placeholder="0.00"
                      aria-invalid={Boolean(errors.precioProveedor)}
                      className={`${inputBaseCls} font-mono tabular-nums ${
                        errors.precioProveedor ? 'border-red-400' : 'border-[#DCE2EC]'
                      }`}
                    />
                    {errors.precioProveedor && (
                      <p className="text-[11px] text-red-700 mt-1">{errors.precioProveedor.message}</p>
                    )}
                  </div>
                </>
              )}

              <div className={origenEquipo === 'PROVEEDOR' ? 'md:col-span-2 lg:col-span-3' : 'md:col-span-1 lg:col-span-2'}>
                <span className={labelCls}>Visibilidad Comercial</span>
                <label className="flex items-center gap-2.5 px-3 py-2 bg-[#F8FAFC] border border-[#DCE2EC] rounded-lg text-xs font-semibold text-[#1D2B4E] cursor-pointer">
                  <input
                    type="checkbox"
                    {...register('disponibleParaRenta')}
                    className="rounded border-[#DCE2EC] accent-[#1D2B4E] w-4 h-4 cursor-pointer"
                  />
                  <span>Disponible para rentar</span>
                </label>
                <p className="text-[11px] text-[#686B76] mt-1">
                  Si se desmarca, el equipo queda en inventario pero no aparece en cotizaciones ni contratos.
                </p>
              </div>
            </div>
          </section>

          {/* SECCIÓN 3: Tarifas de Renta (C$) */}
          <section className="bg-white border border-[#DCE2EC] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 border-b border-[#E5E8EE]">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-[#1D2B4E]" />
                <div>
                  <h4 className="text-sm font-semibold text-[#1D2B4E]">Tarifas de Renta (C$)</h4>
                  <p className="text-[11px] text-[#686B76]">
                    {selectedCategory?.isLineaAmarilla
                      ? 'Línea Amarilla: medición principal en HORAS (Horómetro). Configure Precio A, B y C por hora.'
                      : 'Catálogo Estándar: medición principal en DÍAS. Configure Precio A, B y C por día.'}
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border w-fit shrink-0 ${
                  selectedCategory?.isLineaAmarilla
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    selectedCategory?.isLineaAmarilla ? 'bg-amber-500' : 'bg-emerald-600'
                  }`}
                />
                {selectedCategory?.isLineaAmarilla ? 'Medición: Horas' : 'Medición: Días'}
              </span>
            </div>

            {/* Modalidad de Renta */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label htmlFor="equipment-modalidad-renta" className={labelCls}>
                  Modalidad de Renta
                </label>
                <select
                  id="equipment-modalidad-renta"
                  {...register('modalidadRenta')}
                  className={`${inputBaseCls} border-[#DCE2EC]`}
                >
                  <option value="SOLO_DIA">Por Día (SOLO_DIA)</option>
                  <option value="SOLO_HORA">Por Hora (SOLO_HORA)</option>
                  <option value="DIA_Y_HORA">Día y Hora (DIA_Y_HORA)</option>
                </select>
              </div>
            </div>

            {/* Tarifas por Día */}
            <div className="space-y-2.5">
              <h5 className="text-xs font-semibold text-[#1D2B4E]">Tarifas por Día (C$)</h5>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#1D2B4E] uppercase tracking-wider mb-1">
                    Precio A (Día) <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    {...register('precioRentaDia', { valueAsNumber: true })}
                    placeholder="0.00"
                    aria-invalid={Boolean(errors.precioRentaDia)}
                    className={`${inputBaseCls} font-mono tabular-nums font-semibold ${
                      errors.precioRentaDia ? 'border-red-400' : 'border-[#DCE2EC]'
                    }`}
                  />
                  {errors.precioRentaDia && (
                    <p className="text-[11px] text-red-700 mt-1">{errors.precioRentaDia.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-emerald-700 uppercase tracking-wider mb-1">
                    Precio B (Día)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    {...register('precioDiaB', { valueAsNumber: true })}
                    placeholder="0.00 (~85% auto)"
                    className={`${inputBaseCls} border-[#DCE2EC] font-mono tabular-nums text-emerald-700 font-semibold`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-amber-700 uppercase tracking-wider mb-1">
                    Precio C (Día)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    {...register('precioDiaC', { valueAsNumber: true })}
                    placeholder="0.00 (~75% auto)"
                    className={`${inputBaseCls} border-[#DCE2EC] font-mono tabular-nums text-amber-700 font-semibold`}
                  />
                </div>
              </div>
            </div>

            {/* Tarifas por Hora */}
            <div className="space-y-2.5 pt-3 border-t border-[#E5E8EE]">
              <h5 className="text-xs font-semibold text-[#1D2B4E]">
                Tarifas por Hora (Maquinaria Pesada / Línea Amarilla)
              </h5>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#1D2B4E] uppercase tracking-wider mb-1">
                    Precio A (Hora)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    {...register('precioRentaHora', { valueAsNumber: true })}
                    placeholder="0.00 (Opcional)"
                    className={`${inputBaseCls} border-[#DCE2EC] font-mono tabular-nums font-semibold`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-emerald-700 uppercase tracking-wider mb-1">
                    Precio B (Hora)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    {...register('precioHoraB', { valueAsNumber: true })}
                    placeholder="0.00 (Opcional)"
                    className={`${inputBaseCls} border-[#DCE2EC] font-mono tabular-nums text-emerald-700 font-semibold`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-amber-700 uppercase tracking-wider mb-1">
                    Precio C (Hora)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    {...register('precioHoraC', { valueAsNumber: true })}
                    placeholder="0.00 (Opcional)"
                    className={`${inputBaseCls} border-[#DCE2EC] font-mono tabular-nums text-amber-700 font-semibold`}
                  />
                </div>

                <div>
                  <label className={labelCls}>Mínimo Horas / Jornada</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    {...register('minimoHoras', { valueAsNumber: true })}
                    placeholder="Ej. 8"
                    className={`${inputBaseCls} border-[#DCE2EC] font-mono tabular-nums`}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* SECCIÓN 4: Stock, Operación y Especificaciones */}
          <section className="bg-white border border-[#DCE2EC] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b border-[#E5E8EE]">
              <Boxes className="w-4 h-4 text-[#1D2B4E]" />
              <div>
                <h4 className="text-sm font-semibold text-[#1D2B4E]">Stock, Operación y Ubicación</h4>
                <p className="text-[11px] text-[#686B76]">
                  Cantidades disponibles, horómetro, sucursal asignada y especificaciones técnicas.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Cantidad Total */}
              <div>
                <label className={labelCls}>
                  Cantidad Total (Stock) <span className="text-red-600">*</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  {...register('cantidadTotal', { valueAsNumber: true })}
                  placeholder="1"
                  aria-invalid={Boolean(errors.cantidadTotal || cantidadTotalError)}
                  className={`${inputBaseCls} font-mono tabular-nums font-semibold ${
                    errors.cantidadTotal || cantidadTotalError ? 'border-red-400' : 'border-[#DCE2EC]'
                  }`}
                />
                {(cantidadTotalError || errors.cantidadTotal?.message) && (
                  <p className="text-[11px] text-red-700 mt-1 font-medium">
                    {cantidadTotalError || errors.cantidadTotal?.message}
                  </p>
                )}
              </div>

              {/* Cantidad Disponible */}
              <div>
                <label className={labelCls}>
                  Cantidad Disponible <span className="text-red-600">*</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  {...register('cantidadDisponible', { valueAsNumber: true })}
                  disabled={isRepairing}
                  placeholder="1"
                  aria-invalid={Boolean(errors.cantidadDisponible || cantidadDisponibleError)}
                  className={`${inputBaseCls} font-mono tabular-nums font-semibold ${
                    errors.cantidadDisponible || cantidadDisponibleError ? 'border-red-400' : 'border-[#DCE2EC]'
                  }`}
                />
                {isRepairing && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    En mantenimiento: la disponibilidad queda bloqueada hasta cerrar la orden.
                  </p>
                )}
                {(cantidadDisponibleError || errors.cantidadDisponible?.message) && (
                  <p className="text-[11px] text-red-700 mt-1 font-medium">
                    {cantidadDisponibleError || errors.cantidadDisponible?.message}
                  </p>
                )}
              </div>

              {/* Horómetro y Control de Motor */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[11px] font-semibold text-[#686B76] uppercase tracking-wider">
                    Horómetro Actual (Hrs)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-[#1D2B4E]">
                    <input
                      type="checkbox"
                      {...register('tieneHorometro')}
                      className="rounded border-[#DCE2EC] accent-[#1D2B4E] w-3.5 h-3.5 cursor-pointer"
                    />
                    <span>¿Tiene motor?</span>
                  </label>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  disabled={!tieneHorometro}
                  {...register('horometro', { valueAsNumber: true })}
                  placeholder={tieneHorometro ? '0.0' : 'N/A (Sin motor)'}
                  className={`${inputBaseCls} border-[#DCE2EC] font-mono tabular-nums`}
                />
                <p className="text-[11px] text-[#686B76] mt-1">
                  {tieneHorometro
                    ? 'Exigirá lectura de horas en despachos y retornos.'
                    : 'No solicitará horómetro en despachos ni devoluciones.'}
                </p>
              </div>

              {/* Sucursal */}
              <div>
                <label className={labelCls}>
                  Sucursal de Asignación <span className="text-red-600">*</span>
                </label>
                <select {...register('sucursalId')} className={`${inputBaseCls} border-[#DCE2EC]`}>
                  {sucursales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))}
                </select>
              </div>

              {/* Estado */}
              <div className="md:col-span-1 lg:col-span-2">
                <label className={labelCls}>Estado de Disponibilidad</label>
                {canChangeEstado ? (
                  <select {...register('estado')} className={`${inputBaseCls} border-[#DCE2EC]`}>
                    {stateOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <>
                    <div className="w-full px-3 py-2 bg-[#F4F6F9] border border-[#DCE2EC] rounded-lg text-sm sm:text-xs text-[#686B76] font-semibold">
                      {getEquipmentStateLabel(initialData?.estado)}
                    </div>
                    <p className="text-[11px] text-[#686B76] mt-1">
                      {isTerminalState
                        ? 'Un equipo dado de baja no puede cambiar de estado.'
                        : 'Este estado lo asigna el sistema (cotizaciones, despachos y mantenimientos); no se cambia a mano.'}
                    </p>
                  </>
                )}
              </div>

              {/* Descripción */}
              <div className="md:col-span-2 lg:col-span-3">
                <label className={labelCls}>Atributos, Medidas y Características Técnicas</label>
                <div className="relative">
                  <div className="absolute top-2.5 left-3 text-[#686B76] pointer-events-none">
                    <FileText className="w-4 h-4" />
                  </div>
                  <textarea
                    {...register('descripcion')}
                    rows={3}
                    placeholder="Ej. Tamaño: 24X8, Medidas: 4x8, Capacidad: 2 sacos, Potencia: 50kVA, Cuchilla frontal..."
                    className={`${inputBaseCls} border-[#DCE2EC] pl-9 resize-none`}
                  />
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Pie de acciones sticky en móvil */}
        <div className="sticky bottom-0 z-10 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 px-4 sm:px-6 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onCancel}
            disabled={isLoading}
            className="btn-precision-outline w-full sm:w-auto text-xs py-2.5 px-4"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isLoading || hasStockError}
            className="btn-precision-primary w-full sm:w-auto text-xs py-2.5 px-5"
          >
            {isLoading ? (
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>{isEditMode ? 'Guardar Cambios' : 'Registrar Equipo'}</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* MODAL AJAX MARCAS */}
      {isBrandModalOpen && (
        <BrandSelectModal
          onClose={() => setIsBrandModalOpen(false)}
          onSelect={handleSelectBrand}
        />
      )}

      {/* MODAL INTERNO BM: Confirmación de Baja Definitiva */}
      {pendingBajaData && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={bajaDialogTitleId}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1D2B4E]/50 animate-fadeIn"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !isLoading) setPendingBajaData(null);
          }}
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-xl border border-[#DCE2EC] shadow-xl overflow-hidden">
            <div className="flex items-start justify-between gap-3 bg-[#1D2B4E] border-b-2 border-[#FDC62B] px-4 py-3 text-white">
              <div className="min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#FDC62B] block">
                  Acción Irreversible
                </span>
                <h4 id={bajaDialogTitleId} className="text-sm font-semibold text-white">
                  Confirmar baja definitiva
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setPendingBajaData(null)}
                disabled={isLoading}
                className="p-1 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Cerrar confirmación"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3 text-xs text-[#1D2B4E]">
              <div className="flex items-start gap-3 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700">
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed font-medium">
                  Dar de baja es definitivo: un equipo dado de baja ya no podrá cambiar de estado ni volver a ponerse disponible para renta.
                </p>
              </div>
              <p className="text-[#686B76]">
                ¿Deseas confirmar la baja definitiva de{' '}
                <strong className="text-[#1D2B4E]">{initialData?.modelo || pendingBajaData.modelo}</strong>?
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => setPendingBajaData(null)}
                disabled={isLoading}
                className="flex-1 sm:flex-none px-4 py-2 text-xs font-semibold text-[#1D2B4E] bg-white border border-[#DCE2EC] hover:bg-[#F4F6F9] rounded-lg transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void executeSave(pendingBajaData)}
                disabled={isLoading}
                className="flex-1 sm:flex-none px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors disabled:opacity-50"
              >
                {isLoading ? 'Procesando...' : 'Sí, dar de baja'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
