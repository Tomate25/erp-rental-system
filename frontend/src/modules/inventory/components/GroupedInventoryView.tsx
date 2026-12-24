import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { getStoredUser } from '../../../shared/utils/auth-storage';
import { canWriteInventory } from '../utils/inventory-access';
import type {
  GroupedProduct,
  InventorySummary,
  ProductUnitsResponse,
  UnitDetail,
  SerialUnitItem,
} from '../types/grouped-inventory.types';
import type { Category, Brand } from '../types/inventory.types';
import { InventorySummaryCards } from './InventorySummaryCards';
import { InventoryTabs, type InventoryTabType } from './InventoryTabs';
import { InventoryFilters, type InventoryFilterValues } from './InventoryFilters';
import {
  GroupedInventoryTable,
  type GroupedSortField,
  type GroupedSortDirection,
} from './GroupedInventoryTable';
import { UnitDetailDrawer, type UnitConfigWrite } from './UnitDetailDrawer';
import { deduplicateCategoriesForSelect } from '../utils/category-options';
import { AddSerialUnitModal, type AddSerialUnitPayload } from './AddSerialUnitModal';
import { AdjustQuantityModal, type AdjustQuantityPayload } from './AdjustQuantityModal';
import { NewProductModal, type NewProductSubmitPayload } from './NewProductModal';
import { InventoryImportModal } from './InventoryImportModal';
import { ProductBreakdownModal } from './ProductBreakdownModal';
import { EditProductPricingModal } from './EditProductPricingModal';
import {
  getInventorySummary,
  getGroupedInventory,
  getProductUnits,
  getUnitDetail,
} from '../services/grouped-inventory.api';
import { createEquipment, getEquipments, updateEquipment } from '../services/inventory.api';
import type { OrigenEquipoWrite } from '../utils/origen-equipo-form';
import { buildGroupedDataFromEquipments } from '../utils/groupEquipments';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FileSpreadsheet,
  Layers,
  Plus,
  UploadCloud,
  X,
} from 'lucide-react';

interface GroupedInventoryViewProps {
  /** Permite suministrar datos mock o iniciales si el backend aún está en propuesta */
  mockData?: {
    summary?: InventorySummary;
    products?: GroupedProduct[];
    unitsMap?: Record<string, ProductUnitsResponse>;
    detailsMap?: Record<string, UnitDetail>;
  };
  categories?: Category[];
  activeCategoryIds?: ReadonlySet<string>;
  brands?: Brand[];
  sucursales?: Array<{ id: string; nombre: string }>;
  onEditEquipment?: (equipmentId: string) => void;
  onRefreshData?: () => void;
  className?: string;
}

export const GroupedInventoryView: React.FC<GroupedInventoryViewProps> = ({
  mockData,
  categories = [],
  activeCategoryIds,
  brands = [],
  sucursales = [],
  onEditEquipment,
  onRefreshData,
  className = '',
}) => {
  // Tab principal
  const [activeTab, setActiveTab] = useState<InventoryTabType>('todo');

  // Filtros
  const [filters, setFilters] = useState<InventoryFilterValues>({
    query: '',
    familia: '',
    estado: '',
    marca: '',
    origen: '',
  });

  // Ordenamiento
  const [sortField, setSortField] = useState<GroupedSortField>('total');
  const [sortDirection, setSortDirection] = useState<GroupedSortDirection>('desc');

  // Paginación
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Estados de datos
  const [summary, setSummary] = useState<InventorySummary | null>(mockData?.summary || null);
  const [products, setProducts] = useState<GroupedProduct[]>(mockData?.products || []);
  const [isLoading, setIsLoading] = useState(!mockData);
  const [error, setError] = useState<string | null>(null);

  // Unidades expandidas
  const [expandedUnitsMap, setExpandedUnitsMap] = useState<Record<string, ProductUnitsResponse>>(
    mockData?.unitsMap || {}
  );
  const [loadingUnitsMap, setLoadingUnitsMap] = useState<Record<string, boolean>>({});

  // Drawer de unidad seleccionada
  const [selectedUnitDetail, setSelectedUnitDetail] = useState<UnitDetail | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isLoadingDrawer, setIsLoadingDrawer] = useState(false);

  // Modales de agregar / ajustar / importar / desglose
  const [selectedProductForBreakdown, setSelectedProductForBreakdown] = useState<GroupedProduct | null>(null);
  const [isBreakdownModalOpen, setIsBreakdownModalOpen] = useState(false);

  const [isAddSerialModalOpen, setIsAddSerialModalOpen] = useState(false);
  const [selectedProductForSerial, setSelectedProductForSerial] = useState<GroupedProduct | null>(null);

  const [isAdjustQuantityModalOpen, setIsAdjustQuantityModalOpen] = useState(false);
  const [selectedProductForAdjust, setSelectedProductForAdjust] = useState<GroupedProduct | null>(null);

  const [isNewProductModalOpen, setIsNewProductModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const [selectedProductForPricing, setSelectedProductForPricing] = useState<GroupedProduct | null>(null);
  const [isPricingModalOpen, setIsPricingModalOpen] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Escritura: ADMIN o permiso personalizado inventory: ESCRITURA
  const user = useMemo(() => getStoredUser<any>() || {}, []);
  const canWrite = useMemo(() => canWriteInventory(user), [user]);

  // Familias y Marcas extraídas dinámicamente de los productos o disponibles
  const familias = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.familia) set.add(p.familia);
    });
    return Array.from(set).sort();
  }, [products]);

  const marcas = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.marca && p.marca !== 'N/D') set.add(p.marca);
    });
    return Array.from(set).sort();
  }, [products]);

  // Recolección de códigos y series existentes para validaciones anti-duplicados
  const { allExistingCodes, allExistingSerials, existingEquipmentsForImport } = useMemo(() => {
    const codes = new Set<string>();
    const serials = new Set<string>();
    const eqList: Array<{ codigo?: string | null; numeroSerie?: string | null }> = [];

    // De los datos de unidades expandidas
    Object.values(expandedUnitsMap).forEach((res) => {
      if (res.tipoControl === 'SERIALIZADO') {
        res.unidades.forEach((u) => {
          if (u.codigo) {
            codes.add(u.codigo);
            eqList.push({ codigo: u.codigo, numeroSerie: u.serie || null });
          }
          if (u.serie && u.serie !== 'S/N') serials.add(u.serie);
        });
      }
    });

    return {
      allExistingCodes: Array.from(codes),
      allExistingSerials: Array.from(serials),
      existingEquipmentsForImport: eqList,
    };
  }, [expandedUnitsMap]);

  // Sincronización si cambian las props mockData (p.ej. al recargar en InventoryPage)
  useEffect(() => {
    if (mockData) {
      if (mockData.summary) setSummary(mockData.summary);
      if (mockData.unitsMap) setExpandedUnitsMap((prev) => ({ ...prev, ...mockData.unitsMap }));
    }
  }, [mockData]);

  // Carga de resumen
  const loadSummary = useCallback(async () => {
    if (mockData?.summary) {
      setSummary(mockData.summary);
      return;
    }
    try {
      const data = await getInventorySummary();
      setSummary(data);
    } catch {
      console.warn('Backend /inventory/summary no disponible aún, usando cálculo local si existe.');
    }
  }, [mockData]);

  // Carga de productos agrupados
  const loadProducts = useCallback(async () => {
    if (mockData?.products) {
      // Filtrar y ordenar en memoria si se usan mockData
      let filtered = [...mockData.products];
      if (activeTab === 'amarilla') {
        filtered = filtered.filter((p) => p.tarifa === 'HORA');
      } else if (activeTab === 'equipo') {
        filtered = filtered.filter((p) => p.tarifa === 'DIA');
      }
      if (filters.familia) {
        filtered = filtered.filter((p) => p.familia === filters.familia);
      }
      if (filters.marca) {
        filtered = filtered.filter((p) => p.marca.toLowerCase() === filters.marca.toLowerCase());
      }
      if (filters.query) {
        const q = filters.query.toLowerCase();
        filtered = filtered.filter(
          (p) => p.nombre.toLowerCase().includes(q) || p.familia.toLowerCase().includes(q)
        );
      }
      if (filters.estado) {
        const st = filters.estado as keyof GroupedProduct['porEstado'];
        filtered = filtered.filter((p) => (p.porEstado[st] || 0) > 0);
      }
      if (filters.origen === 'PROVEEDOR') {
        if (filters.proveedorId) {
          const provTerm = filters.proveedorId.toLowerCase().trim();
          filtered = filtered.filter((p) => {
            const entry = mockData.unitsMap?.[p.productoId];
            if (!entry) return p.incluyeProveedor;
            if (entry.tipoControl === 'SERIALIZADO') {
              return entry.unidades.some((u) => u.proveedorNombre?.toLowerCase().includes(provTerm));
            }
            return (entry.desglose?.lotes || []).some((l) => l.proveedorNombre?.toLowerCase().includes(provTerm));
          });
        } else {
          filtered = filtered.filter((p) => p.incluyeProveedor);
        }
      } else if (filters.origen === 'PROPIO') {
        filtered = filtered.filter((p) => p.incluyePropio);
      } else if (filters.origen === 'NO_RENTA') {
        filtered = filtered.filter((p) => p.tieneNoPromovible);
      }

      filtered.sort((a, b) => {
        let diff = 0;
        if (sortField === 'nombre') diff = a.nombre.localeCompare(b.nombre);
        else if (sortField === 'total') diff = a.total - b.total;
        else if (sortField === 'ocupacion') diff = a.porcentajeOcupacion - b.porcentajeOcupacion;
        return sortDirection === 'asc' ? diff : -diff;
      });

      const total = filtered.length;
      const pages = Math.max(1, Math.ceil(total / limit));
      const validPage = Math.min(Math.max(1, page), pages);
      const startIndex = (validPage - 1) * limit;
      const pagedProducts = filtered.slice(startIndex, startIndex + limit);

      setProducts(pagedProducts);
      setTotalCount(total);
      setTotalPages(pages);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const res = await getGroupedInventory({
        tab: activeTab,
        familia: filters.familia,
        estado: filters.estado,
        marca: filters.marca,
        q: filters.query,
        page,
        limit,
        sortBy: sortField,
        sortOrder: sortDirection,
      });
      setProducts(res.items);
      setTotalPages(res.totalPages);
      setTotalCount(res.total);
    } catch (err: unknown) {
      // Fallback resiliente: Si /inventory/grouped responde 404 (aún no en backend), agrupamos en front
      try {
        const eqs = await getEquipments();
        const fallbackData = buildGroupedDataFromEquipments(eqs);
        setSummary(fallbackData.summary);
        const total = fallbackData.products.length;
        const pages = Math.max(1, Math.ceil(total / limit));
        const validPage = Math.min(Math.max(1, page), pages);
        const startIndex = (validPage - 1) * limit;
        setProducts(fallbackData.products.slice(startIndex, startIndex + limit));
        setExpandedUnitsMap(fallbackData.unitsMap);
        setTotalPages(pages);
        setTotalCount(total);
      } catch (fallbackErr: unknown) {
        const msg =
          fallbackErr instanceof Error
            ? fallbackErr.message
            : err instanceof Error
            ? err.message
            : 'Error al conectar con la API de inventario';
        setError(msg);
      }
    } finally {
      setIsLoading(false);
    }
  }, [activeTab, filters, page, limit, sortField, sortDirection, mockData]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  // Manejo de ordenamiento
  const handleSortChange = (field: GroupedSortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'nombre' ? 'asc' : 'desc');
    }
  };

  // Expansión de unidades
  const handleToggleExpand = async (productoId: string) => {
    if (expandedUnitsMap[productoId]) {
      return; // Ya cargado en cache
    }
    setLoadingUnitsMap((prev) => ({ ...prev, [productoId]: true }));
    try {
      if (mockData?.unitsMap?.[productoId]) {
        setExpandedUnitsMap((prev) => ({
          ...prev,
          [productoId]: mockData.unitsMap![productoId],
        }));
      } else {
        const unitsRes = await getProductUnits(productoId);
        setExpandedUnitsMap((prev) => ({ ...prev, [productoId]: unitsRes }));
      }
    } catch (err) {
      console.error(`Error al cargar unidades de ${productoId}:`, err);
    } finally {
      setLoadingUnitsMap((prev) => ({ ...prev, [productoId]: false }));
    }
  };

  // Apertura de pantalla/modal de desglose completo de unidades
  const handleOpenBreakdownModal = (product: GroupedProduct) => {
    setSelectedProductForBreakdown(product);
    setIsBreakdownModalOpen(true);
    handleToggleExpand(product.productoId);
  };

  // Apertura de modal de configuración y edición de tarifas A, B y C
  const handleOpenPricingModal = (product: GroupedProduct) => {
    setSelectedProductForPricing(product);
    setIsPricingModalOpen(true);
  };

  const pricingCategories = useMemo(
    () =>
      deduplicateCategoriesForSelect(
        categories,
        activeCategoryIds,
        selectedProductForPricing?.categoriaId,
      ),
    [categories, activeCategoryIds, selectedProductForPricing?.categoriaId],
  );

  const unitCategories = useMemo(
    () =>
      deduplicateCategoriesForSelect(
        categories,
        activeCategoryIds,
        selectedUnitDetail?.categoriaId,
      ),
    [categories, activeCategoryIds, selectedUnitDetail?.categoriaId],
  );

  // Selección de unidad para drawer
  const handleSelectUnit = async (
    unit: SerialUnitItem | { codigo: string; nombre: string; productoId: string }
  ) => {
    setIsDrawerOpen(true);
    setIsLoadingDrawer(true);
    const metaDesdeLista =
      'origenEquipo' in unit
        ? {
            origenEquipo: unit.origenEquipo,
            proveedorNombre: unit.proveedorNombre ?? null,
            precioProveedor: unit.precioProveedor ?? null,
            disponibleParaRenta: unit.disponibleParaRenta,
            ...(unit.categoriaId !== undefined ? { categoriaId: unit.categoriaId } : {}),
            ...(unit.familia !== undefined ? { familia: unit.familia } : {}),
            ...(unit.subcategoriaId !== undefined ? { subcategoriaId: unit.subcategoriaId } : {}),
            ...(unit.modalidadRenta !== undefined ? { modalidadRenta: unit.modalidadRenta } : {}),
            ...(unit.precioRentaDia !== undefined ? { precioRentaDia: unit.precioRentaDia } : {}),
            ...(unit.precioDiaB !== undefined ? { precioDiaB: unit.precioDiaB } : {}),
            ...(unit.precioDiaC !== undefined ? { precioDiaC: unit.precioDiaC } : {}),
            ...(unit.precioRentaHora !== undefined ? { precioRentaHora: unit.precioRentaHora } : {}),
            ...(unit.precioHoraB !== undefined ? { precioHoraB: unit.precioHoraB } : {}),
            ...(unit.precioHoraC !== undefined ? { precioHoraC: unit.precioHoraC } : {}),
            ...(unit.minimoHoras !== undefined ? { minimoHoras: unit.minimoHoras } : {}),
          }
        : {};
    try {
      const unitId = 'id' in unit ? unit.id : unit.codigo;
      if (mockData?.detailsMap?.[unitId]) {
        setSelectedUnitDetail({ ...metaDesdeLista, ...mockData.detailsMap[unitId] });
      } else {
        const detail = await getUnitDetail(unitId);
        setSelectedUnitDetail({ ...detail, ...metaDesdeLista });
      }
    } catch {
      // Fallback amigable con los datos básicos
      setSelectedUnitDetail({
        id: 'id' in unit ? unit.id : unit.codigo,
        codigo: unit.codigo,
        productoNombre: 'modelo' in unit ? `${unit.marca} ${unit.modelo}` : unit.nombre,
        marca: 'marca' in unit ? unit.marca : 'N/D',
        modelo: 'modelo' in unit ? unit.modelo : '',
        serie: 'serie' in unit ? unit.serie : 'S/N',
        estado: 'estado' in unit ? unit.estado : 'DISPONIBLE',
        tipoControl: 'SERIALIZADO',
        clienteActual:
          'clienteAsignado' in unit && unit.clienteAsignado
            ? { id: 'cl-1', nombre: unit.clienteAsignado }
            : null,
        contratoActual:
          'contratoNumero' in unit && unit.contratoNumero
            ? {
                id: 'ct-1',
                numero: unit.contratoNumero,
                fechaInicio: '2026-06-01',
                fechaDevolucionPrevista: ('fechaDevolucion' in unit && unit.fechaDevolucion) || '2026-12-31',
              }
            : null,
        historialMantenimiento: [],
        ...metaDesdeLista,
      });
    } finally {
      setIsLoadingDrawer(false);
    }
  };

  // ==============================================================
  // ACCIONES: AGREGAR UNIDAD SERIALIZADA DENTRO DEL GRUPO
  // ==============================================================
  const handleAddSerialUnitSubmit = async (payload: AddSerialUnitPayload) => {
    const matchedCategory = selectedProductForSerial
      ? categories.find(
          (c) => c.nombre.trim().toUpperCase() === selectedProductForSerial.familia.trim().toUpperCase(),
        )
      : undefined;
    const matchedBrand = selectedProductForSerial
      ? brands.find(
          (b) => b.nombre.trim().toUpperCase() === selectedProductForSerial.marca.trim().toUpperCase(),
        )
      : undefined;

    await createEquipment({
        codigo: payload.codigo,
        modelo: payload.modelo || selectedProductForSerial?.nombre || '',
        descripcion: selectedProductForSerial?.nombre || payload.modelo || undefined,
        numeroSerie: payload.numeroSerie || undefined,
        categoriaId: payload.categoriaId || matchedCategory?.id || categories[0]?.id || 'cat-gen',
        marcaId: payload.marcaId || matchedBrand?.id || brands[0]?.id || 'marca-gen',
        sucursalId: payload.sucursalId || sucursales[0]?.id || 'suc-1',
        precioRentaDia: payload.precioRentaDia,
        precioDiaB: payload.precioDiaB,
        precioDiaC: payload.precioDiaC,
        precioRentaHora: payload.precioRentaHora,
        precioHoraB: payload.precioHoraB,
        precioHoraC: payload.precioHoraC,
        cantidadTotal: 1,
        cantidadDisponible: payload.estado === 'DISPONIBLE' ? 1 : 0,
        horometro: 0,
        estado: payload.estado === 'EN_REPARACION' ? 'FUERA_DE_SERVICIO' : (payload.estado as any),
        origenEquipo: payload.origen.origenEquipo,
        proveedorNombre: payload.origen.proveedorNombre,
        precioProveedor: payload.origen.precioProveedor,
        disponibleParaRenta: payload.origen.disponibleParaRenta,
      });

    // Actualización reactiva inmediata en el frontend
    if (selectedProductForSerial) {
      const prodId = selectedProductForSerial.productoId;
      const newUnit: SerialUnitItem = {
        id: `unit-${Date.now()}`,
        codigo: payload.codigo,
        marca: selectedProductForSerial.marca || 'N/D',
        modelo: payload.modelo || selectedProductForSerial.nombre,
        serie: payload.numeroSerie,
        estado: payload.estado,
        clienteAsignado: null,
        contratoNumero: null,
        fechaDevolucion: null,
        origenEquipo: payload.origen.origenEquipo,
        proveedorNombre: payload.origen.proveedorNombre,
        precioProveedor: payload.origen.precioProveedor,
        disponibleParaRenta: payload.origen.disponibleParaRenta,
      };

      // Inyectar en la lista de unidades de este grupo
      setExpandedUnitsMap((prev) => {
        const existing = prev[prodId];
        if (existing && existing.tipoControl === 'SERIALIZADO') {
          return {
            ...prev,
            [prodId]: {
              ...existing,
              unidades: [newUnit, ...existing.unidades],
            },
          };
        }
        return {
          ...prev,
          [prodId]: {
            productoId: prodId,
            tipoControl: 'SERIALIZADO',
            unidades: [newUnit],
          },
        };
      });

      // Actualizar conteos del producto en la lista
      setProducts((prev) =>
        prev.map((p) => {
          if (p.productoId !== prodId) return p;
          const newTotal = p.total + 1;
          const updatedPorEstado = {
            ...p.porEstado,
            [payload.estado]: (p.porEstado[payload.estado] || 0) + 1,
          };
          const activeRent = (updatedPorEstado.ALQUILADO || 0) + (updatedPorEstado.RESERVADO || 0);
          const nonBaja = newTotal - (updatedPorEstado.BAJA || 0);
          const newOcupacion = nonBaja > 0 ? Math.round((activeRent / nonBaja) * 100) : 0;
          const newRentado =
            nonBaja > 0 ? Math.round(((updatedPorEstado.ALQUILADO || 0) / nonBaja) * 100) : 0;
          return {
            ...p,
            total: newTotal,
            porEstado: updatedPorEstado,
            porcentajeOcupacion: newOcupacion,
            porcentajeRentado: newRentado,
            incluyeProveedor: p.incluyeProveedor || payload.origen.origenEquipo === 'PROVEEDOR',
            tieneNoPromovible: p.tieneNoPromovible || payload.origen.disponibleParaRenta === false,
          };
        })
      );

      // Actualizar resumen KPI
      setSummary((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          totalUnidades: prev.totalUnidades + 1,
          unidadesDisponibles:
            payload.estado === 'DISPONIBLE' ? prev.unidadesDisponibles + 1 : prev.unidadesDisponibles,
          unidadesEnReparacion:
            payload.estado === 'EN_REPARACION' ? prev.unidadesEnReparacion + 1 : prev.unidadesEnReparacion,
          unidadesReservadas:
            payload.estado === 'RESERVADO' ? prev.unidadesReservadas + 1 : prev.unidadesReservadas,
        };
      });
    }

    setIsAddSerialModalOpen(false);
    setSelectedProductForSerial(null);
    setFeedbackBanner({
      type: 'success',
      message: `Unidad "${payload.codigo}" agregada correctamente al inventario.`,
    });
    onRefreshData?.();
  };

  // ==============================================================
  // ACCIONES: AJUSTAR CANTIDAD EN ARTÍCULO POR LOTE (COMPRA/BAJA)
  // ==============================================================
  const handleAdjustQuantitySubmit = async (payload: AdjustQuantityPayload) => {
    if (selectedProductForAdjust) {
      const prodId = selectedProductForAdjust.productoId;
      const delta = payload.deltaCantidad;

      // Actualizar desglose en unidades
      setExpandedUnitsMap((prev) => {
        const existing = prev[prodId];
        if (existing && existing.tipoControl === 'POR_CANTIDAD') {
          const currentDisp = existing.desglose.porEstado.DISPONIBLE;
          return {
            ...prev,
            [prodId]: {
              ...existing,
              desglose: {
                ...existing.desglose,
                porEstado: {
                  ...existing.desglose.porEstado,
                  DISPONIBLE: Math.max(0, currentDisp + delta),
                },
              },
            },
          };
        }
        return prev;
      });

      // Actualizar producto en la lista
      setProducts((prev) =>
        prev.map((p) => {
          if (p.productoId !== prodId) return p;
          const newTotal = Math.max(0, p.total + delta);
          const newDisp = Math.max(0, (p.porEstado.DISPONIBLE || 0) + delta);
          const updatedPorEstado = {
            ...p.porEstado,
            DISPONIBLE: newDisp,
          };
          const activeRent = (updatedPorEstado.ALQUILADO || 0) + (updatedPorEstado.RESERVADO || 0);
          const nonBaja = newTotal - (updatedPorEstado.BAJA || 0);
          const newOcupacion = nonBaja > 0 ? Math.round((activeRent / nonBaja) * 100) : 0;
          return {
            ...p,
            total: newTotal,
            porEstado: updatedPorEstado,
            porcentajeOcupacion: newOcupacion,
          };
        })
      );

      // Actualizar resumen KPI
      setSummary((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          totalUnidades: Math.max(0, prev.totalUnidades + delta),
          unidadesDisponibles: Math.max(0, prev.unidadesDisponibles + delta),
        };
      });
    }

    setIsAdjustQuantityModalOpen(false);
    setSelectedProductForAdjust(null);
    setFeedbackBanner({
      type: 'success',
      message: 'Cantidad de lote ajustada correctamente.',
    });
    onRefreshData?.();
  };

  // ==============================================================
  // ACCIONES: CREAR NUEVA FICHA DE PRODUCTO
  // ==============================================================
  const handleNewProductSubmit = async (payload: NewProductSubmitPayload) => {
    await createEquipment({
        codigo: payload.codigo,
        modelo: payload.modelo || payload.nombre,
        numeroSerie: payload.numeroSerie || undefined,
        categoriaId: payload.categoriaId,
        marcaId: payload.marcaId,
        sucursalId: payload.sucursalId,
        precioRentaDia: payload.precioRentaDia,
        precioDiaB: payload.precioDiaB,
        precioDiaC: payload.precioDiaC,
        precioRentaHora: payload.precioRentaHora,
        precioHoraB: payload.precioHoraB,
        precioHoraC: payload.precioHoraC,
        cantidadTotal: payload.tipoControl === 'SERIALIZADO' ? 1 : payload.cantidadInicial || 1,
        cantidadDisponible: payload.tipoControl === 'SERIALIZADO' ? 1 : payload.cantidadInicial || 1,
        horometro: 0,
        estado: 'DISPONIBLE',
        origenEquipo: payload.origen.origenEquipo,
        proveedorNombre: payload.origen.proveedorNombre,
        precioProveedor: payload.origen.precioProveedor,
        disponibleParaRenta: payload.origen.disponibleParaRenta,
        tipoControl: payload.tipoControl,
      });

    const newProdId = `prod-new-${Date.now()}`;
    const totalQty = payload.tipoControl === 'SERIALIZADO' ? 1 : payload.cantidadInicial || 1;
    const catName = categories.find((c) => c.id === payload.categoriaId)?.nombre || 'General';
    const brandName = brands.find((b) => b.id === payload.marcaId)?.nombre || 'N/D';

    const newProduct: GroupedProduct = {
      productoId: newProdId,
      nombre: payload.nombre,
      familia: catName,
      marca: brandName,
      tarifa: payload.tarifa,
      tipoControl: payload.tipoControl,
      total: totalQty,
      porEstado: {
        DISPONIBLE: totalQty,
        ALQUILADO: 0,
        RESERVADO: 0,
        EN_REPARACION: 0,
        BAJA: 0,
      },
      porcentajeRentado: 0,
      porcentajeOcupacion: 0,
      precioDiaA: payload.precioRentaDia,
      precioDiaB: payload.precioDiaB,
      precioDiaC: payload.precioDiaC,
      precioHoraA: payload.precioRentaHora,
      precioHoraB: payload.precioHoraB,
      precioHoraC: payload.precioHoraC,
      incluyeProveedor: payload.origen.origenEquipo === 'PROVEEDOR',
      incluyePropio: payload.origen.origenEquipo !== 'PROVEEDOR',
      tieneNoPromovible: payload.origen.disponibleParaRenta === false,
    };

    if (payload.tipoControl === 'SERIALIZADO') {
      setExpandedUnitsMap((prev) => ({
        ...prev,
        [newProdId]: {
          productoId: newProdId,
          tipoControl: 'SERIALIZADO',
          unidades: [
            {
              id: `unit-${Date.now()}`,
              codigo: payload.codigo,
              marca: brandName,
              modelo: payload.modelo || payload.nombre,
              serie: payload.numeroSerie || 'S/N',
              estado: 'DISPONIBLE',
              clienteAsignado: null,
              contratoNumero: null,
              fechaDevolucion: null,
              origenEquipo: payload.origen.origenEquipo,
              proveedorNombre: payload.origen.proveedorNombre,
              precioProveedor: payload.origen.precioProveedor,
              disponibleParaRenta: payload.origen.disponibleParaRenta,
            },
          ],
        },
      }));
    } else {
      setExpandedUnitsMap((prev) => ({
        ...prev,
        [newProdId]: {
          productoId: newProdId,
          tipoControl: 'POR_CANTIDAD',
          desglose: {
            porEstado: {
              DISPONIBLE: totalQty,
              ALQUILADO: 0,
              RESERVADO: 0,
              EN_REPARACION: 0,
              BAJA: 0,
            },
            porCliente: [],
            lotes: [
              {
                id: `unit-${Date.now()}`,
                codigo: payload.codigo,
                origenEquipo: payload.origen.origenEquipo,
                proveedorNombre: payload.origen.proveedorNombre,
                precioProveedor: payload.origen.precioProveedor,
                disponibleParaRenta: payload.origen.disponibleParaRenta,
              },
            ],
          },
        },
      }));
    }

    setProducts((prev) => [newProduct, ...prev]);
    setTotalCount((prev) => prev + 1);

    setSummary((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        totalUnidades: prev.totalUnidades + totalQty,
        unidadesDisponibles: prev.unidadesDisponibles + totalQty,
      };
    });

    setIsNewProductModalOpen(false);
    setFeedbackBanner({
      type: 'success',
      message: `Producto "${payload.nombre}" creado correctamente en el catálogo.`,
    });
    onRefreshData?.();
  };

  // ==============================================================
  // ACCIONES: EXPORTAR TODO EL INVENTARIO A EXCEL (.xlsx)
  // ==============================================================
  const handleExportExcel = async () => {
    if (isExportingExcel) return;
    setIsExportingExcel(true);
    setError(null);
    try {
      let exportProducts = mockData?.products;
      let exportSummary = mockData?.summary ?? summary;
      let exportUnitsMap = mockData?.unitsMap ?? expandedUnitsMap;

      if (!exportProducts) {
        try {
          const allGrouped = await getGroupedInventory({
            tab: 'todo',
            page: 1,
            limit: 10000,
            sortBy: 'nombre',
            sortOrder: 'asc',
          });
          exportProducts = allGrouped.items;
        } catch {
          const eqs = await getEquipments();
          const built = buildGroupedDataFromEquipments(eqs);
          exportProducts = built.products;
          exportSummary = built.summary;
          exportUnitsMap = built.unitsMap;
        }

        if (Object.keys(exportUnitsMap).length === 0) {
          try {
            const eqs = await getEquipments();
            const built = buildGroupedDataFromEquipments(eqs);
            exportUnitsMap = built.unitsMap;
            if (!exportSummary) exportSummary = built.summary;
          } catch {
            // Si getEquipments falla, igual exportamos el catálogo agrupado completo
          }
        }
      }

      const { exportInventoryToExcel } = await import('../services/export-inventory.service');
      await exportInventoryToExcel({
        products: exportProducts || [],
        summary: exportSummary,
        unitsMap: exportUnitsMap,
      });
      setFeedbackBanner({
        type: 'success',
        message: 'Archivo Excel de inventario generado y descargado correctamente.',
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo generar el archivo Excel de inventario.';
      setFeedbackBanner({ type: 'error', message: msg });
    } finally {
      setIsExportingExcel(false);
    }
  };

  // ==============================================================
  // ACCIONES: CARGA MASIVA EXITOSA
  // ==============================================================
  const handleImportSuccess = (importedCount: number) => {
    setSummary((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        totalUnidades: prev.totalUnidades + importedCount,
        unidadesDisponibles: prev.unidadesDisponibles + importedCount,
      };
    });
    setIsImportModalOpen(false);
    setFeedbackBanner({
      type: 'success',
      message: `Carga masiva completada: ${importedCount.toLocaleString('es-NI')} unidades importadas.`,
    });
    onRefreshData?.();
  };

  const handleSaveUnitConfig = async (payload: UnitConfigWrite) => {
    if (!selectedUnitDetail) return;
    const unitId = selectedUnitDetail.id;
    await updateEquipment(unitId, payload);
    const nextFamilia =
      (payload.categoriaId
        ? categories.find((c) => c.id === payload.categoriaId)?.nombre
        : undefined) ?? selectedUnitDetail.familia;
    const patch = {
      ...payload,
      familia: nextFamilia,
      ...(payload.categoriaId && payload.categoriaId !== selectedUnitDetail.categoriaId
        ? { subcategoriaId: null }
        : {}),
    };
    setSelectedUnitDetail((prev) => (prev && prev.id === unitId ? { ...prev, ...patch } : prev));
    setExpandedUnitsMap((prev) => {
      const next: Record<string, ProductUnitsResponse> = {};
      for (const [productoId, data] of Object.entries(prev)) {
        if (data.tipoControl === 'SERIALIZADO') {
          next[productoId] = {
            ...data,
            unidades: data.unidades.map((unit) => (unit.id === unitId ? { ...unit, ...patch } : unit)),
          };
        } else {
          next[productoId] = {
            ...data,
            desglose: {
              ...data.desglose,
              lotes: data.desglose.lotes?.map((lote) => (lote.id === unitId ? { ...lote, ...patch } : lote)),
            },
          };
        }
      }
      return next;
    });
    setFeedbackBanner({
      type: 'success',
      message: `Familia y tarifas de la unidad "${selectedUnitDetail.codigo}" actualizadas correctamente.`,
    });
    onRefreshData?.();
  };

  const handleSaveOrigen = async (payload: OrigenEquipoWrite) => {
    if (!selectedUnitDetail) return;
    const unitId = selectedUnitDetail.id;
    await updateEquipment(unitId, payload);
    setSelectedUnitDetail((prev) => (prev && prev.id === unitId ? { ...prev, ...payload } : prev));
    setExpandedUnitsMap((prev) => {
      const next: Record<string, ProductUnitsResponse> = {};
      for (const [productoId, data] of Object.entries(prev)) {
        if (data.tipoControl === 'SERIALIZADO') {
          next[productoId] = {
            ...data,
            unidades: data.unidades.map((unit) => (unit.id === unitId ? { ...unit, ...payload } : unit)),
          };
        } else {
          next[productoId] = {
            ...data,
            desglose: {
              ...data.desglose,
              lotes: data.desglose.lotes?.map((lote) => (lote.id === unitId ? { ...lote, ...payload } : lote)),
            },
          };
        }
      }
      return next;
    });
    onRefreshData?.();
  };

  const tabCounts = useMemo(() => {
    if (mockData?.products) {
      let amarilla = 0;
      let equipo = 0;
      for (const p of mockData.products) {
        if (p.tarifa === 'HORA') amarilla += p.total;
        else equipo += p.total;
      }
      return {
        todo: summary?.totalUnidades ?? amarilla + equipo,
        amarilla,
        equipo,
      };
    }
    return {
      todo: summary?.totalUnidades,
    };
  }, [mockData?.products, summary?.totalUnidades]);

  return (
    <div className={`w-full space-y-4 font-sans ${className}`}>
      {/* Encabezado de Sección y Barra de Acciones */}
      <div className="bg-white rounded-xl border border-[#DCE2EC] px-4 py-3 shadow-2xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] text-[#1D2B4E] flex items-center justify-center shrink-0">
            <Layers className="w-4.5 h-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-[#1D2B4E] tracking-tight">
                Inventario Agrupado por Producto
              </h1>
              {summary && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F8FAFC] border border-[#DCE2EC] text-[11px] font-mono font-semibold text-[#4A5568] tabular-nums">
                  {summary.totalUnidades.toLocaleString('es-NI')} u.
                </span>
              )}
            </div>
            <p className="text-xs text-[#686B76] truncate">
              Supervisión integral de flota, control de ocupación y detalle operativo por unidad y lote.
            </p>
          </div>
        </div>

        {/* Acciones principales de inventario agrupado */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => void handleExportExcel()}
            disabled={isExportingExcel}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDC62B]"
            title="Exportar todo el inventario (productos, familias/categorías, tarifas y totales) a Excel con tablas y filtros"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>{isExportingExcel ? 'Exportando...' : 'Exportar Excel'}</span>
          </button>

          {canWrite ? (
            <>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(true)}
                className="btn-precision-outline py-2 px-3 text-xs cursor-pointer"
                title="Carga masiva de inventario desde archivo Excel (.xlsx) o CSV"
              >
                <UploadCloud className="w-4 h-4 text-[#1D2B4E] shrink-0" aria-hidden="true" />
                <span>Carga Masiva</span>
              </button>

              <button
                type="button"
                onClick={() => setIsNewProductModalOpen(true)}
                className="btn-precision-primary py-2 px-3.5 text-xs col-span-2 sm:col-span-1 cursor-pointer"
                title="Crear nueva ficha de producto o grupo en el inventario"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Nuevo Producto</span>
              </button>
            </>
          ) : (
            <div className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#F8FAFC] text-[#686B76] text-xs font-semibold border border-[#DCE2EC]">
              <span>Consulta Operativa</span>
            </div>
          )}
        </div>
      </div>

      {/* Banner de retroalimentación descartable */}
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

      {/* Tarjetas de Resumen KPI */}
      {summary && <InventorySummaryCards summary={summary} />}

      {/* Pestañas de Tarifa */}
      <InventoryTabs
        activeTab={activeTab}
        onChange={(tab) => {
          setActiveTab(tab);
          setPage(1);
        }}
        counts={tabCounts}
      />

      {/* Filtros y Buscador con Debounce */}
      <InventoryFilters
        values={filters}
        onChange={(newFilters) => {
          setFilters(newFilters);
          setPage(1);
        }}
        familias={familias}
        marcas={marcas}
      />

      {/* Tabla Agrupada con Filas Expandibles y Acciones */}
      <GroupedInventoryTable
        products={products}
        expandedUnitsMap={expandedUnitsMap}
        loadingUnitsMap={loadingUnitsMap}
        onToggleExpand={handleToggleExpand}
        onSelectUnit={handleSelectUnit}
        onAddSerialUnit={canWrite ? (p) => {
          setSelectedProductForSerial(p);
          setIsAddSerialModalOpen(true);
        } : undefined}
        onAdjustQuantity={canWrite ? (p) => {
          setSelectedProductForAdjust(p);
          setIsAdjustQuantityModalOpen(true);
        } : undefined}
        onOpenBreakdownModal={handleOpenBreakdownModal}
        onOpenPricingModal={canWrite ? handleOpenPricingModal : undefined}
        sortField={sortField}
        sortDirection={sortDirection}
        onSortChange={handleSortChange}
        isLoading={isLoading}
        error={error}
        onRetry={loadProducts}
      />

      {/* Paginador enriquecido y adaptable */}
      {totalCount > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between bg-white px-4 py-2.5 rounded-xl border border-[#DCE2EC] text-xs text-[#686B76] gap-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
            <span className="tabular-nums">
              Mostrando{' '}
              <strong className="text-[#1D2B4E] font-mono font-semibold">
                {Math.min((page - 1) * limit + 1, totalCount)} - {Math.min(page * limit, totalCount)}
              </strong>{' '}
              de <strong className="text-[#1D2B4E] font-mono font-semibold">{totalCount}</strong> productos
            </span>

            {/* Selector de cantidad por página */}
            <div className="flex items-center gap-1.5 sm:border-l sm:border-[#E5E8EE] sm:pl-3">
              <label htmlFor="inventory-page-limit" className="text-[11px] text-[#686B76]">
                Ver:
              </label>
              <select
                id="inventory-page-limit"
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className="py-1 px-2 rounded-lg bg-[#F8FAFC] border border-[#DCE2EC] text-xs font-semibold text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 cursor-pointer"
              >
                <option value={10}>10 / pág</option>
                <option value={25}>25 / pág</option>
                <option value={50}>50 / pág</option>
                <option value={100}>100 / pág</option>
                <option value={1000}>Todos</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(1)}
              className="p-1.5 rounded-lg border border-[#DCE2EC] text-[#4A5568] hover:bg-[#F4F6F9] hover:text-[#1D2B4E] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
              title="Primera página"
              aria-label="Primera página"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-[#DCE2EC] text-[#4A5568] hover:bg-[#F4F6F9] hover:text-[#1D2B4E] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
              title="Página anterior"
              aria-label="Página anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Números de páginas compactos */}
            <div className="flex items-center gap-1 px-1">
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
                .reduce<(number | string)[]>((acc, cur, idx, arr) => {
                  if (idx > 0 && cur - (arr[idx - 1] as number) > 1) {
                    acc.push('...');
                  }
                  acc.push(cur);
                  return acc;
                }, [])
                .map((item, idx) =>
                  typeof item === 'string' ? (
                    <span key={`ellipsis-${idx}`} className="px-1 text-[#686B76]">
                      ...
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setPage(item)}
                      className={`min-w-[28px] h-7 px-2 rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                        item === page
                          ? 'bg-[#1D2B4E] text-white shadow-2xs'
                          : 'hover:bg-[#EEF2F8] text-[#4A5568] hover:text-[#1D2B4E]'
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}
            </div>

            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-[#DCE2EC] text-[#4A5568] hover:bg-[#F4F6F9] hover:text-[#1D2B4E] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
              title="Página siguiente"
              aria-label="Página siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage(totalPages)}
              className="p-1.5 rounded-lg border border-[#DCE2EC] text-[#4A5568] hover:bg-[#F4F6F9] hover:text-[#1D2B4E] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
              title="Última página"
              aria-label="Última página"
            >
              <ChevronsRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Modal Pantalla Completa: Desglose de Unidades de Producto */}
      {selectedProductForBreakdown && (
        <ProductBreakdownModal
          product={selectedProductForBreakdown}
          unitsData={expandedUnitsMap[selectedProductForBreakdown.productoId]}
          isLoadingUnits={Boolean(loadingUnitsMap[selectedProductForBreakdown.productoId])}
          isOpen={isBreakdownModalOpen}
          onClose={() => {
            setIsBreakdownModalOpen(false);
            setSelectedProductForBreakdown(null);
          }}
          onSelectUnit={handleSelectUnit}
          onAddSerialUnit={canWrite ? (p) => {
            setSelectedProductForSerial(p);
            setIsAddSerialModalOpen(true);
          } : undefined}
          onAdjustQuantity={canWrite ? (p) => {
            setSelectedProductForAdjust(p);
            setIsAdjustQuantityModalOpen(true);
          } : undefined}
          onOpenPricingModal={canWrite ? handleOpenPricingModal : undefined}
        />
      )}

      {/* Modal: Configuración y modificación de tarifas A, B y C y familia */}
      {selectedProductForPricing && (
        <EditProductPricingModal
          product={selectedProductForPricing}
          categories={pricingCategories}
          isOpen={isPricingModalOpen}
          onClose={() => {
            setIsPricingModalOpen(false);
            setSelectedProductForPricing(null);
          }}
          onUpdated={() => {
            loadProducts();
            if (onRefreshData) onRefreshData();
          }}
        />
      )}

      {/* Drawer Lateral de Detalle de Unidad */}
      <UnitDetailDrawer
        unit={selectedUnitDetail}
        categories={unitCategories}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        isLoading={isLoadingDrawer}
        canEdit={canWrite}
        onSaveOrigen={handleSaveOrigen}
        onSaveUnitConfig={handleSaveUnitConfig}
        onEditFullUnit={
          canWrite && onEditEquipment
            ? (unitId) => {
                setIsDrawerOpen(false);
                setIsBreakdownModalOpen(false);
                onEditEquipment(unitId);
              }
            : undefined
        }
      />

      {/* Modal: Agregar unidad serializada a un grupo */}
      {selectedProductForSerial && (
        <AddSerialUnitModal
          product={selectedProductForSerial}
          existingCodes={allExistingCodes}
          existingSerials={allExistingSerials}
          sucursales={
            sucursales.length > 0 ? sucursales : [{ id: 'suc-1', nombre: 'Sucursal Central Nicaragua' }]
          }
          isOpen={isAddSerialModalOpen}
          onClose={() => {
            setIsAddSerialModalOpen(false);
            setSelectedProductForSerial(null);
          }}
          onSubmit={handleAddSerialUnitSubmit}
        />
      )}

      {/* Modal: Ajustar cantidad en lote */}
      {selectedProductForAdjust && (
        <AdjustQuantityModal
          product={selectedProductForAdjust}
          isOpen={isAdjustQuantityModalOpen}
          onClose={() => {
            setIsAdjustQuantityModalOpen(false);
            setSelectedProductForAdjust(null);
          }}
          onSubmit={handleAdjustQuantitySubmit}
        />
      )}

      {/* Modal: Crear nuevo producto en catálogo */}
      <NewProductModal
        existingProducts={products}
        existingCodes={allExistingCodes}
        existingSerials={allExistingSerials}
        categories={categories}
        brands={brands}
        sucursales={
          sucursales.length > 0 ? sucursales : [{ id: 'suc-1', nombre: 'Sucursal Central Nicaragua' }]
        }
        isOpen={isNewProductModalOpen}
        onClose={() => setIsNewProductModalOpen(false)}
        onSubmit={handleNewProductSubmit}
        onSelectExistingProduct={(p) => {
          setIsNewProductModalOpen(false);
          if (p.tipoControl === 'SERIALIZADO') {
            setSelectedProductForSerial(p);
            setIsAddSerialModalOpen(true);
          } else {
            setSelectedProductForAdjust(p);
            setIsAdjustQuantityModalOpen(true);
          }
        }}
      />

      {/* Modal: Carga masiva de inventario con previsualización */}
      <InventoryImportModal
        existingProducts={products}
        existingEquipments={existingEquipmentsForImport}
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={handleImportSuccess}
        canWrite={canWrite}
      />
    </div>
  );
};
