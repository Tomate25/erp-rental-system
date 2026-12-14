import { LoadingState } from '../../../shared/components/LoadingState';
import { ErrorAlert } from '../../../shared/components/ErrorAlert';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import type { Equipment, Category, Brand } from '../types/inventory.types';
import {
  getEquipments,
  getCategories,
  createCategory,
  deleteCategory,
  getBrands,
  createBrand,
  deleteBrand,
} from '../services/inventory.api';
import { EquipmentForm } from '../components/EquipmentForm';
import { GroupedInventoryView } from '../components/GroupedInventoryView';
import { buildGroupedDataFromEquipments } from '../utils/groupEquipments';
import {
  Plus,
  Wrench,
  AlertCircle,
  CheckCircle2,
  Trash2,
  FolderPlus,
  Layers,
  Building2,
  X,
  AlertTriangle,
} from 'lucide-react';
import { getStoredUser } from '../../../shared/utils/auth-storage';
import { resolveUserModuleAccess } from '../../../shared/constants/modules';

interface PendingCatalogDeletion {
  type: 'category' | 'brand';
  id: string;
  name: string;
}

export const InventoryPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'grouped' | 'categories' | 'brands'>('grouped');

  // Estados de inventario
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Control de formulario de maquinaria
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEquipment, setEditingEquipment] = useState<Equipment | null>(null);

  // Memoizar la transformación para evitar cálculos pesados y re-renders innecesarios
  const groupedData = useMemo(() => buildGroupedDataFromEquipments(equipments), [equipments]);

  // Estados para creación rápida de marcas y categorías en las pestañas independientes
  const [newCatName, setNewCatName] = useState('');
  const [newBrandName, setNewBrandName] = useState('');
  const [isSubmittingCatalog, setIsSubmittingCatalog] = useState(false);

  // Banner de feedback descartable (reemplaza window.alert y errores inline)
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Modal BM de confirmación para eliminar categoría o marca (reemplaza window.confirm)
  const [pendingDeletion, setPendingDeletion] = useState<PendingCatalogDeletion | null>(null);
  const [isDeletingCatalogItem, setIsDeletingCatalogItem] = useState(false);

  const user = useMemo(() => getStoredUser<any>() || {}, []);

  const userRoles = useMemo(() => {
    const rawRoles = user?.roles || user?.rol || user?.role || [];
    const rolesArray = Array.isArray(rawRoles) ? rawRoles : [rawRoles];
    return rolesArray.map((r: any) => {
      const val = typeof r === 'string' ? r : r?.nombre || r?.rol?.nombre || '';
      return String(val).toUpperCase();
    });
  }, [user]);

  const isAdmin = useMemo(() => userRoles.includes('ADMIN'), [userRoles]);

  const canCreateBrand = useMemo(() => {
    if (isAdmin) return true;
    const hasInventoryWrite = resolveUserModuleAccess(user, 'inventory') === 'ESCRITURA';
    if (!hasInventoryWrite) return false;
    if (user?.permisosModulosPersonalizados) return true;
    return userRoles.some((r) =>
      ['GERENTE', 'OPERACIONES', 'MANTENIMIENTO', 'BODEGA', 'INVENTARIO'].includes(r),
    );
  }, [isAdmin, user, userRoles]);

  const sucursales = useMemo(
    () => [
      {
        id: user.sucursalId || 'a98976b2-12ba-4995-a541-6526e0e68405',
        nombre: user.sucursal?.nombre || 'Sucursal Central Nicaragua',
      },
    ],
    [user]
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [eqResult, catsResult, brsResult] = await Promise.allSettled([
        getEquipments(),
        getCategories(),
        getBrands(),
      ]);

      const eqData = eqResult.status === 'fulfilled' && Array.isArray(eqResult.value) ? eqResult.value : [];
      const catsData = catsResult.status === 'fulfilled' && Array.isArray(catsResult.value) ? catsResult.value : [];
      const brsData = brsResult.status === 'fulfilled' && Array.isArray(brsResult.value) ? brsResult.value : [];

      if (eqResult.status === 'rejected') console.error('Error al cargar equipos:', eqResult.reason);
      if (catsResult.status === 'rejected') console.error('Error al cargar categorías:', catsResult.reason);
      if (brsResult.status === 'rejected') console.error('Error al cargar marcas:', brsResult.reason);

      setEquipments(eqData);
      setCategories(catsData);
      setBrands(brsData);
    } catch (err: any) {
      console.error('Error al cargar inventario:', err);
      setError(
        err.response?.data?.message ||
          err.message ||
          'No se pudo cargar el inventario de maquinaria. Por favor reintenta.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Cierre con Escape del modal de confirmación BM
  useEffect(() => {
    if (!pendingDeletion) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeletingCatalogItem) {
        setPendingDeletion(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingDeletion, isDeletingCatalogItem]);

  // Gestión de categorías
  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (trimmed === '' || isSubmittingCatalog) return;
    setFeedbackBanner(null);
    setIsSubmittingCatalog(true);
    try {
      await createCategory(trimmed);
      setNewCatName('');
      const updatedCats = await getCategories();
      setCategories(updatedCats);
      setFeedbackBanner({
        type: 'success',
        message: `Categoría "${trimmed}" registrada correctamente.`,
      });
    } catch (err: any) {
      setFeedbackBanner({
        type: 'error',
        message: err.response?.data?.message || 'Error al intentar guardar la categoría.',
      });
    } finally {
      setIsSubmittingCatalog(false);
    }
  };

  // Gestión de marcas
  const handleCreateBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newBrandName.trim();
    if (trimmed === '' || isSubmittingCatalog) return;
    setFeedbackBanner(null);
    setIsSubmittingCatalog(true);
    try {
      await createBrand(trimmed);
      setNewBrandName('');
      const updatedBrs = await getBrands();
      setBrands(updatedBrs);
      setFeedbackBanner({
        type: 'success',
        message: `Marca "${trimmed}" registrada correctamente.`,
      });
    } catch (err: any) {
      setFeedbackBanner({
        type: 'error',
        message: err.response?.data?.message || 'Error al intentar guardar la marca.',
      });
    } finally {
      setIsSubmittingCatalog(false);
    }
  };

  const handleConfirmDeletion = async () => {
    if (!pendingDeletion || isDeletingCatalogItem) return;
    setIsDeletingCatalogItem(true);
    setFeedbackBanner(null);
    try {
      if (pendingDeletion.type === 'category') {
        await deleteCategory(pendingDeletion.id);
        const updatedCats = await getCategories();
        setCategories(updatedCats);
        setFeedbackBanner({
          type: 'success',
          message: `Categoría "${pendingDeletion.name}" eliminada del catálogo.`,
        });
      } else {
        await deleteBrand(pendingDeletion.id);
        const updatedBrs = await getBrands();
        setBrands(updatedBrs);
        setFeedbackBanner({
          type: 'success',
          message: `Marca "${pendingDeletion.name}" eliminada del catálogo.`,
        });
      }
      setPendingDeletion(null);
    } catch (err: any) {
      setPendingDeletion(null);
      setFeedbackBanner({
        type: 'error',
        message:
          err.response?.data?.message ||
          'No se puede eliminar este registro. Verifica si tiene equipos asignados.',
      });
    } finally {
      setIsDeletingCatalogItem(false);
    }
  };

  const handleFormCancel = () => {
    setIsFormOpen(false);
    setEditingEquipment(null);
  };

  const handleFormSuccess = () => {
    setIsFormOpen(false);
    setEditingEquipment(null);
    loadData();
  };

  return (
    <div className="w-full space-y-4 font-sans">
      {/* Encabezado del Módulo */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-[#E5E8EE] pb-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shadow-2xs shrink-0">
            <Wrench className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#1D2B4E] tracking-tight leading-snug">
              Inventario de Maquinaria
            </h2>
            <p className="text-xs text-[#686B76] truncate">
              Controla el catálogo de equipos, disponibilidad operativa, marcas y categorías.
            </p>
          </div>
        </div>

        {/* Pestañas de catálogos y acción */}
        {!isFormOpen && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto">
            <div className="flex items-center gap-1 p-1 bg-[#EEF2F8] rounded-xl border border-[#DCE2EC] overflow-x-auto">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('grouped');
                  setFeedbackBanner(null);
                }}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'grouped'
                    ? 'bg-[#1D2B4E] text-white shadow-2xs'
                    : 'text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white/75'
                }`}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Inventario por Producto</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('categories');
                  setFeedbackBanner(null);
                }}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'categories'
                    ? 'bg-[#1D2B4E] text-white shadow-2xs'
                    : 'text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white/75'
                }`}
              >
                <span>Categorías</span>
                <span
                  className={`text-[10px] font-mono font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
                    activeTab === 'categories'
                      ? 'bg-white/15 text-white'
                      : 'bg-white text-[#1D2B4E] border border-[#DCE2EC]'
                  }`}
                >
                  {categories.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('brands');
                  setFeedbackBanner(null);
                }}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'brands'
                    ? 'bg-[#1D2B4E] text-white shadow-2xs'
                    : 'text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white/75'
                }`}
              >
                <span>Marcas</span>
                <span
                  className={`text-[10px] font-mono font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
                    activeTab === 'brands'
                      ? 'bg-white/15 text-white'
                      : 'bg-white text-[#1D2B4E] border border-[#DCE2EC]'
                  }`}
                >
                  {brands.length}
                </span>
              </button>
            </div>

            {activeTab !== 'grouped' && isAdmin && (
              <button
                type="button"
                onClick={() => setIsFormOpen(true)}
                className="btn-precision-primary text-xs py-2 px-3.5 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Registrar Equipo</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Banner de feedback descartable */}
      {feedbackBanner && (
        <div
          role={feedbackBanner.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs font-medium shadow-2xs ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedbackBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{feedbackBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="p-1 rounded-lg hover:bg-black/5 transition-colors cursor-pointer shrink-0"
            aria-label="Cerrar notificación"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {isLoading ? (
        <LoadingState message="Consultando catálogo de inventario..." />
      ) : error ? (
        <ErrorAlert message={error} onRetry={loadData} />
      ) : isFormOpen ? (
        <EquipmentForm
          initialData={editingEquipment}
          sucursales={sucursales}
          onCancel={handleFormCancel}
          onSubmitSuccess={handleFormSuccess}
        />
      ) : (
        <div className="animate-fadeIn">
          {/* --- TAB: INVENTARIO AGRUPADO POR PRODUCTO (VISTA PRINCIPAL) --- */}
          {activeTab === 'grouped' && (
            <GroupedInventoryView
              mockData={groupedData}
              categories={categories}
              brands={brands}
              sucursales={sucursales}
              onRefreshData={loadData}
            />
          )}

          {/* --- TAB: CATEGORÍAS --- */}
          {activeTab === 'categories' && (
            <div
              className={`grid grid-cols-1 ${isAdmin ? 'lg:grid-cols-3' : 'lg:grid-cols-1'} gap-4 animate-fadeIn`}
            >
              {/* Formulario rápido Categorías (Solo Administrador) */}
              {isAdmin && (
                <div className="lg:col-span-1 bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden self-start">
                  <div className="flex items-center gap-2 px-4 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE]">
                    <FolderPlus className="w-4 h-4 text-[#1D2B4E]" aria-hidden="true" />
                    <h3 className="text-xs font-semibold text-[#1D2B4E] uppercase tracking-wider">
                      Nueva Categoría
                    </h3>
                  </div>

                  <form onSubmit={handleCreateCategory} className="p-4 space-y-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="new-category-name"
                        className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider"
                      >
                        Nombre de Categoría
                      </label>
                      <input
                        id="new-category-name"
                        type="text"
                        placeholder="Ej. Compactación"
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        className="precision-input text-xs py-2"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isSubmittingCatalog}
                      className="btn-precision-primary w-full text-xs py-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>{isSubmittingCatalog ? 'Registrando...' : 'Registrar Categoría'}</span>
                    </button>
                  </form>
                </div>
              )}

              {/* Lista Categorías */}
              <div
                className={`${isAdmin ? 'lg:col-span-2' : 'lg:col-span-1'} bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden`}
              >
                <div className="flex items-center justify-between px-4 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE]">
                  <h3 className="text-xs font-semibold text-[#686B76] uppercase tracking-wider">
                    Listado de Categorías
                  </h3>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono font-semibold text-[#1D2B4E] bg-[#EEF2F8] border border-[#DCE2EC] px-2 py-0.5 rounded-md tabular-nums">
                      {categories.length}
                    </span>
                    {!isAdmin && (
                      <span className="text-[11px] font-semibold text-[#686B76] bg-white border border-[#DCE2EC] px-2 py-0.5 rounded-md">
                        Modo Consulta
                      </span>
                    )}
                  </div>
                </div>
                <div className="divide-y divide-[#E5E8EE] max-h-[460px] overflow-y-auto">
                  {categories.map((cat) => (
                    <div
                      key={cat.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors group"
                    >
                      <span className="text-xs font-semibold text-[#1D2B4E]">{cat.nombre}</span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDeletion({ type: 'category', id: cat.id, name: cat.nombre })
                          }
                          className="p-1.5 rounded-lg border border-transparent hover:border-red-200 text-[#686B76] hover:text-red-700 hover:bg-red-50 transition-all opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                          title="Eliminar categoría"
                          aria-label={`Eliminar categoría ${cat.nombre}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                  {categories.length === 0 && (
                    <p className="text-xs italic text-[#686B76] text-center py-8">
                      No hay categorías configuradas.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* --- TAB: MARCAS --- */}
          {activeTab === 'brands' && (
            <div
              className={`grid grid-cols-1 ${canCreateBrand ? 'lg:grid-cols-3' : 'lg:grid-cols-1'} gap-4 animate-fadeIn`}
            >
              {/* Formulario rápido Marcas */}
              {canCreateBrand && (
                <div className="lg:col-span-1 bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden self-start">
                  <div className="flex items-center gap-2 px-4 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE]">
                    <Building2 className="w-4 h-4 text-[#1D2B4E]" aria-hidden="true" />
                    <h3 className="text-xs font-semibold text-[#1D2B4E] uppercase tracking-wider">
                      Nueva Marca
                    </h3>
                  </div>

                  <form onSubmit={handleCreateBrand} className="p-4 space-y-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="new-brand-name"
                        className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider"
                      >
                        Nombre del Fabricante
                      </label>
                      <input
                        id="new-brand-name"
                        type="text"
                        placeholder="Ej. Sany"
                        value={newBrandName}
                        onChange={(e) => setNewBrandName(e.target.value)}
                        className="precision-input text-xs py-2"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isSubmittingCatalog}
                      className="btn-precision-primary w-full text-xs py-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>{isSubmittingCatalog ? 'Registrando...' : 'Registrar Marca'}</span>
                    </button>
                  </form>
                </div>
              )}

              {/* Lista Marcas */}
              <div
                className={`${canCreateBrand ? 'lg:col-span-2' : 'lg:col-span-1'} bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden`}
              >
                <div className="flex items-center justify-between px-4 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE]">
                  <h3 className="text-xs font-semibold text-[#686B76] uppercase tracking-wider">
                    Listado de Fabricantes / Marcas
                  </h3>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono font-semibold text-[#1D2B4E] bg-[#EEF2F8] border border-[#DCE2EC] px-2 py-0.5 rounded-md tabular-nums">
                      {brands.length}
                    </span>
                    {!canCreateBrand && (
                      <span className="text-[11px] font-semibold text-[#686B76] bg-white border border-[#DCE2EC] px-2 py-0.5 rounded-md">
                        Modo Consulta
                      </span>
                    )}
                  </div>
                </div>
                <div className="divide-y divide-[#E5E8EE] max-h-[460px] overflow-y-auto">
                  {brands.map((br) => (
                    <div
                      key={br.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors group"
                    >
                      <span className="text-xs font-semibold text-[#1D2B4E]">{br.nombre}</span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDeletion({ type: 'brand', id: br.id, name: br.nombre })
                          }
                          className="p-1.5 rounded-lg border border-transparent hover:border-red-200 text-[#686B76] hover:text-red-700 hover:bg-red-50 transition-all opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                          title="Eliminar marca"
                          aria-label={`Eliminar marca ${br.nombre}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                  {brands.length === 0 && (
                    <p className="text-xs italic text-[#686B76] text-center py-8">
                      No hay marcas configuradas.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal BM de Confirmación para Eliminar Categoría / Marca */}
      {pendingDeletion && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1D2B4E]/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="catalog-delete-modal-title"
          onClick={() => {
            if (!isDeletingCatalogItem) setPendingDeletion(null);
          }}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabecera Navy con borde Gold */}
            <div className="bg-[#1D2B4E] text-white px-5 py-3.5 border-b-2 border-[#FDC62B] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white/10 text-[#FDC62B] flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                </div>
                <h3
                  id="catalog-delete-modal-title"
                  className="text-sm font-semibold tracking-tight truncate"
                >
                  {pendingDeletion.type === 'category' ? 'Eliminar Categoría' : 'Eliminar Marca'}
                </h3>
              </div>
              <button
                type="button"
                disabled={isDeletingCatalogItem}
                onClick={() => setPendingDeletion(null)}
                className="p-1 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Cuerpo */}
            <div className="p-5 space-y-3">
              <p className="text-sm text-[#1D2B4E] leading-relaxed">
                ¿Confirmas que deseas eliminar{' '}
                {pendingDeletion.type === 'category' ? 'la categoría' : 'el fabricante'}{' '}
                <strong className="font-semibold">&ldquo;{pendingDeletion.name}&rdquo;</strong> del catálogo?
              </p>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                Esta acción no se puede deshacer. Si existen equipos vinculados, el sistema impedirá el borrado para proteger la integridad del inventario.
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={isDeletingCatalogItem}
                onClick={() => setPendingDeletion(null)}
                className="btn-precision-outline py-2 px-4 text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingCatalogItem}
                onClick={() => void handleConfirmDeletion()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold text-xs rounded-xl shadow-2xs transition-colors cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#FDC62B]"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isDeletingCatalogItem ? 'Eliminando...' : 'Sí, eliminar'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
