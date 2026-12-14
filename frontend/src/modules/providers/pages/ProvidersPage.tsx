import React, { useState, useEffect, useMemo } from 'react';
import {
  Building2,
  Plus,
  Search,
  X,
  Phone,
  Mail,
  Edit2,
  Trash2,
  Truck,
  Wrench,
  Package,
  Layers,
  Eye,
  CreditCard,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  User,
} from 'lucide-react';
import type { Provider, TipoProveedor } from '../types/provider.types';
import { getProviders, deleteProvider } from '../services/providers.api';
import { ProviderModal } from '../components/ProviderModal';
import { ProviderDetailModal } from '../components/ProviderDetailModal';

type StatusFilter = '' | 'ACTIVO' | 'INACTIVO';

const getInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const getTypeMeta = (tipo: TipoProveedor) => {
  switch (tipo) {
    case 'MAQUINARIA_EXTERNA':
      return {
        label: 'Maquinaria Externa',
        icon: Truck,
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        iconClass: 'text-amber-700',
      };
    case 'INSUMOS_Y_REPUESTOS':
      return {
        label: 'Insumos y Repuestos',
        icon: Package,
        badgeClass: 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]',
        iconClass: 'text-[#1D2B4E]',
      };
    case 'SERVICIOS_TALLER':
      return {
        label: 'Servicios de Taller',
        icon: Wrench,
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        iconClass: 'text-emerald-700',
      };
    default:
      return {
        label: 'General',
        icon: Layers,
        badgeClass: 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC]',
        iconClass: 'text-[#686B76]',
      };
  }
};

export const ProvidersPage: React.FC = () => {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Feedback inline (cero window.alert)
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Confirmación inline de desactivación / eliminación (cero window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Filtros
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');

  // Modal de alta/edición
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<Provider | null>(null);

  // Modal de detalle y maquinaria vinculada
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [detailProviderId, setDetailProviderId] = useState<string | null>(null);

  const fetchProviders = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getProviders();
      setProviders(data);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Error al cargar el catálogo de proveedores.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchProviders();
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const handleEdit = (provider: Provider) => {
    setConfirmDeleteId(null);
    setSelectedProvider(provider);
    setIsModalOpen(true);
  };

  const handleCreateNew = () => {
    setConfirmDeleteId(null);
    setSelectedProvider(null);
    setIsModalOpen(true);
  };

  const handleOpenDetail = (providerId: string) => {
    setConfirmDeleteId(null);
    setDetailProviderId(providerId);
    setIsDetailOpen(true);
  };

  const handleConfirmDelete = async (provider: Provider) => {
    setDeletingId(provider.id);
    setFeedback(null);
    const hasEquipments = (provider._count?.equipos || 0) > 0;
    try {
      const res: any = await deleteProvider(provider.id);
      setConfirmDeleteId(null);
      await fetchProviders();
      setFeedback({
        type: 'success',
        message:
          res?.message ||
          (hasEquipments || res?.softDeleted
            ? `Proveedor "${provider.nombre}" desactivado correctamente.`
            : `Proveedor "${provider.nombre}" eliminado del catálogo.`),
      });
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setFeedback({
        type: 'error',
        message: Array.isArray(msg)
          ? msg.join(' · ')
          : msg || 'No se pudo procesar la baja del proveedor.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleModalSuccess = async () => {
    const wasEditing = Boolean(selectedProvider);
    await fetchProviders();
    setFeedback({
      type: 'success',
      message: wasEditing
        ? 'Datos del proveedor actualizados correctamente.'
        : 'Nuevo proveedor registrado en el catálogo.',
    });
  };

  const clearFilters = () => {
    setSearchTerm('');
    setTypeFilter('');
    setStatusFilter('');
  };

  const hasActiveFilters = Boolean(searchTerm.trim() || typeFilter || statusFilter);

  // Métricas compactas
  const metrics = useMemo(() => {
    const total = providers.length;
    const activos = providers.filter((p) => p.activo).length;
    const maquinaria = providers.filter((p) => p.tipo === 'MAQUINARIA_EXTERNA').length;
    const insumos = providers.filter((p) => p.tipo === 'INSUMOS_Y_REPUESTOS').length;
    const taller = providers.filter((p) => p.tipo === 'SERVICIOS_TALLER').length;
    return { total, activos, maquinaria, insumos, taller };
  }, [providers]);

  // Lista filtrada
  const filteredProviders = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return providers.filter((p) => {
      const matchesSearch =
        !query ||
        p.nombre.toLowerCase().includes(query) ||
        (p.razonSocial && p.razonSocial.toLowerCase().includes(query)) ||
        (p.identificacion && p.identificacion.toLowerCase().includes(query)) ||
        (p.contacto && p.contacto.toLowerCase().includes(query)) ||
        (p.telefono && p.telefono.toLowerCase().includes(query));

      const matchesType = !typeFilter || p.tipo === typeFilter;
      const matchesStatus =
        !statusFilter ||
        (statusFilter === 'ACTIVO' && p.activo) ||
        (statusFilter === 'INACTIVO' && !p.activo);

      return matchesSearch && matchesType && matchesStatus;
    });
  }, [providers, searchTerm, typeFilter, statusFilter]);

  const renderTypeBadge = (tipo: TipoProveedor) => {
    const meta = getTypeMeta(tipo);
    const Icon = meta.icon;
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${meta.badgeClass}`}
      >
        <Icon className={`w-3 h-3 shrink-0 ${meta.iconClass}`} />
        {meta.label}
      </span>
    );
  };

  const renderPaymentBadge = (provider: Provider) => {
    const isCredit = provider.condicionPago === 'CREDITO';
    if (isCredit) {
      const days = provider.plazoCreditoDias ?? 0;
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 tabular-nums whitespace-nowrap">
          <CreditCard className="w-3 h-3 text-amber-700 shrink-0" />
          CRÉDITO {days > 0 ? `${days}d` : ''}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F8FAFC] text-[#1D2B4E] border border-[#DCE2EC] whitespace-nowrap">
        CONTADO
      </span>
    );
  };

  const renderStatusBadge = (activo: boolean) =>
    activo ? (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
        Activo
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F8FAFC] text-[#686B76] border border-[#DCE2EC] whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-[#94A3B8]" aria-hidden="true" />
        Inactivo
      </span>
    );

  const statusSegments: Array<{ value: StatusFilter; label: string }> = [
    { value: 'ACTIVO', label: 'Activos' },
    { value: '', label: 'Todos' },
    { value: 'INACTIVO', label: 'Inactivos' },
  ];

  return (
    <div className="w-full space-y-4 pb-8">
      {/* Encabezado corporativo BM */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#1D2B4E] flex items-center justify-center shrink-0 shadow-xs">
            <Building2 className="w-5 h-5 text-[#FDC62B]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] truncate">
              Catálogo de Proveedores
            </h1>
            <p className="text-xs text-[#686B76] truncate">
              Subarrendamiento de maquinaria externa, insumos, repuestos y servicios de taller
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCreateNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1D2B4E] hover:bg-[#14203C] active:bg-[#0F182E] text-white text-xs sm:text-sm font-semibold rounded-xl shadow-xs transition-colors cursor-pointer w-full sm:w-auto shrink-0"
        >
          <Plus className="w-4 h-4 text-[#FDC62B]" />
          Nuevo Proveedor
        </button>
      </div>

      {/* Banner de feedback inline */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span className="truncate">{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Cerrar notificación"
            className="p-1 rounded-lg hover:bg-black/5 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Barra compacta de KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] truncate">
              Total Proveedores
            </span>
            <span className="w-7 h-7 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] flex items-center justify-center shrink-0">
              <Building2 className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {metrics.total}
          </div>
          <p className="text-[11px] text-[#686B76] tabular-nums truncate">
            {metrics.activos} activos en catálogo
          </p>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] truncate">
              Maquinaria Externa
            </span>
            <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 border border-amber-200/70 flex items-center justify-center shrink-0">
              <Truck className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {metrics.maquinaria}
          </div>
          <p className="text-[11px] text-[#686B76] truncate">Subarrendamiento / Préstamo</p>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] truncate">
              Insumos y Repuestos
            </span>
            <span className="w-7 h-7 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] flex items-center justify-center shrink-0">
              <Package className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {metrics.insumos}
          </div>
          <p className="text-[11px] text-[#686B76] truncate">Aceites, filtros y consumibles</p>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] truncate">
              Servicios de Taller
            </span>
            <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/70 flex items-center justify-center shrink-0">
              <Wrench className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">
            {metrics.taller}
          </div>
          <p className="text-[11px] text-[#686B76] truncate">Torno y mecánica especializada</p>
        </div>
      </div>

      {/* Barra de filtros responsiva */}
      <div className="bg-white px-3.5 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col lg:flex-row lg:items-center gap-3">
        {/* Buscador */}
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76] pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nombre, razón social, RUC o contacto..."
            className="w-full text-xs sm:text-sm pl-9 pr-9 py-2 rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] text-[#1D2B4E] placeholder-[#686B76] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filtros de tipo y estado */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          <select
            aria-label="Filtrar por tipo de proveedor"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="text-xs sm:text-sm px-3 py-2 rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] text-[#1D2B4E] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
          >
            <option value="">Todos los tipos</option>
            <option value="MAQUINARIA_EXTERNA">Maquinaria Externa</option>
            <option value="INSUMOS_Y_REPUESTOS">Insumos y Repuestos</option>
            <option value="SERVICIOS_TALLER">Servicios de Taller</option>
            <option value="GENERAL">General</option>
          </select>

          {/* Segmento pills BM Navy para estado */}
          <div
            role="group"
            aria-label="Filtrar por estado"
            className="inline-flex items-center p-1 rounded-xl bg-[#F4F6F9] border border-[#DCE2EC]"
          >
            {statusSegments.map((seg) => {
              const isActive = statusFilter === seg.value;
              return (
                <button
                  key={seg.label}
                  type="button"
                  onClick={() => setStatusFilter(seg.value)}
                  className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#1D2B4E] text-white shadow-2xs'
                      : 'text-[#686B76] hover:text-[#1D2B4E]'
                  }`}
                >
                  {seg.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Contenido principal */}
      {isLoading ? (
        <div className="bg-white rounded-xl border border-[#DCE2EC] shadow-2xs py-14 px-4 text-center">
          <div className="w-7 h-7 mx-auto mb-3 border-2 border-[#DCE2EC] border-t-[#1D2B4E] rounded-full animate-spin" />
          <p className="text-xs font-medium text-[#686B76]">Cargando catálogo de proveedores...</p>
        </div>
      ) : error ? (
        <div className="bg-white rounded-xl border border-red-200 shadow-2xs py-10 px-4 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-xl bg-red-50 border border-red-200 flex items-center justify-center text-red-600">
            <AlertCircle className="w-5 h-5" />
          </div>
          <p className="text-xs font-semibold text-red-700">{error}</p>
          <button
            type="button"
            onClick={fetchProviders}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1D2B4E] bg-white hover:bg-[#F4F6F9] border border-[#DCE2EC] rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reintentar
          </button>
        </div>
      ) : filteredProviders.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#DCE2EC] shadow-2xs py-14 px-4 text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] flex items-center justify-center text-[#1D2B4E]">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#1D2B4E]">
              No se encontraron proveedores
            </p>
            <p className="text-xs text-[#686B76]">
              {hasActiveFilters
                ? 'Ajusta los filtros de búsqueda o limpia la selección actual.'
                : 'Aún no hay proveedores registrados en el sistema.'}
            </p>
          </div>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1D2B4E] bg-white hover:bg-[#F4F6F9] border border-[#DCE2EC] rounded-xl transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Limpiar filtros
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCreateNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D2B4E] hover:bg-[#14203C] rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#FDC62B]" />
              Nuevo Proveedor
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Resumen discreto de resultados */}
          <div className="flex items-center justify-between px-1 text-[11px] text-[#686B76]">
            <span className="tabular-nums">
              Mostrando <strong className="font-semibold text-[#1D2B4E]">{filteredProviders.length}</strong> de{' '}
              <strong className="font-semibold text-[#1D2B4E]">{providers.length}</strong> proveedores
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="font-semibold text-[#1D2B4E] hover:underline cursor-pointer"
              >
                Limpiar filtros
              </button>
            )}
          </div>

          {/* Vista Desktop: Tabla B2B de alta densidad */}
          <div className="hidden lg:block bg-white rounded-xl border border-[#DCE2EC] shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                    <th scope="col" className="py-2.5 px-4">
                      Proveedor
                    </th>
                    <th scope="col" className="py-2.5 px-3">
                      Tipo
                    </th>
                    <th scope="col" className="py-2.5 px-3">
                      Condición Pago
                    </th>
                    <th scope="col" className="py-2.5 px-3">
                      Contacto / Teléfono
                    </th>
                    <th scope="col" className="py-2.5 px-3 text-right">
                      Equipos
                    </th>
                    <th scope="col" className="py-2.5 px-3 text-center">
                      Estado
                    </th>
                    <th scope="col" className="py-2.5 px-4 text-right">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EE] text-xs">
                  {filteredProviders.map((provider) => {
                    const equipCount = provider._count?.equipos || 0;
                    const isConfirming = confirmDeleteId === provider.id;
                    const isDeleting = deletingId === provider.id;

                    return (
                      <tr
                        key={provider.id}
                        className="hover:bg-[#F8FAFC] transition-colors"
                      >
                        {/* Proveedor con avatar iniciales BM Navy */}
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-[#1D2B4E] text-[#FDC62B] text-[11px] font-bold flex items-center justify-center shrink-0">
                              {getInitials(provider.nombre)}
                            </div>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => handleOpenDetail(provider.id)}
                                className="font-semibold text-[#1D2B4E] hover:underline text-left block truncate cursor-pointer"
                              >
                                {provider.nombre}
                              </button>
                              <div className="flex items-center gap-2 text-[11px] text-[#686B76] truncate">
                                {provider.razonSocial && (
                                  <span className="truncate">{provider.razonSocial}</span>
                                )}
                                {provider.razonSocial && provider.identificacion && (
                                  <span aria-hidden="true">·</span>
                                )}
                                {provider.identificacion && (
                                  <span className="font-mono text-[11px] font-semibold text-[#4A5568] tabular-nums shrink-0">
                                    {provider.identificacion}
                                  </span>
                                )}
                                {!provider.razonSocial && !provider.identificacion && (
                                  <span>Sin RUC registrado</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Tipo */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {renderTypeBadge(provider.tipo)}
                        </td>

                        {/* Condición de Pago */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {renderPaymentBadge(provider)}
                        </td>

                        {/* Contacto / Teléfono */}
                        <td className="py-2.5 px-3">
                          <div className="space-y-0.5 min-w-0">
                            {provider.contacto && (
                              <div className="text-xs font-medium text-[#1D2B4E] truncate">
                                {provider.contacto}
                              </div>
                            )}
                            <div className="flex items-center gap-3 text-[11px] text-[#686B76]">
                              {provider.telefono && (
                                <span className="inline-flex items-center gap-1 font-mono tabular-nums whitespace-nowrap">
                                  <Phone className="w-3 h-3 text-[#686B76]" />
                                  {provider.telefono}
                                </span>
                              )}
                              {provider.email && (
                                <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                                  <Mail className="w-3 h-3 text-[#686B76] shrink-0" />
                                  <span className="truncate">{provider.email}</span>
                                </span>
                              )}
                            </div>
                            {!provider.contacto && !provider.telefono && !provider.email && (
                              <span className="text-[#686B76]">---</span>
                            )}
                          </div>
                        </td>

                        {/* Equipos */}
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span
                            className={`inline-flex items-center justify-center min-w-[2rem] px-2 py-0.5 rounded-md font-mono text-xs font-semibold tabular-nums border ${
                              equipCount > 0
                                ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                                : 'bg-[#F8FAFC] text-[#686B76] border-[#E5E8EE]'
                            }`}
                          >
                            {equipCount}
                          </span>
                        </td>

                        {/* Estado */}
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {renderStatusBadge(provider.activo)}
                        </td>

                        {/* Acciones / Confirmación inline */}
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {isConfirming ? (
                            <div className="inline-flex items-center justify-end gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                              <span className="text-[11px] font-semibold text-red-700 mr-1">
                                {equipCount > 0 ? '¿Desactivar?' : '¿Eliminar?'}
                              </span>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleConfirmDelete(provider)}
                                className="px-2 py-0.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {isDeleting ? '...' : 'Sí'}
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-0.5 rounded-md bg-white hover:bg-[#F4F6F9] text-[#1D2B4E] border border-[#DCE2EC] text-[11px] font-semibold transition-colors cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenDetail(provider.id)}
                                className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer"
                                title="Ver detalle y equipos"
                                aria-label={`Ver detalle de ${provider.nombre}`}
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEdit(provider)}
                                className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer"
                                title="Editar proveedor"
                                aria-label={`Editar ${provider.nombre}`}
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(provider.id)}
                                className="p-1.5 text-[#686B76] hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                title={equipCount > 0 ? 'Desactivar proveedor' : 'Eliminar proveedor'}
                                aria-label={
                                  equipCount > 0
                                    ? `Desactivar ${provider.nombre}`
                                    : `Eliminar ${provider.nombre}`
                                }
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Vista Móvil y Tablet: Tarjetas responsivas */}
          <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredProviders.map((provider) => {
              const equipCount = provider._count?.equipos || 0;
              const isConfirming = confirmDeleteId === provider.id;
              const isDeleting = deletingId === provider.id;

              return (
                <div
                  key={provider.id}
                  className="bg-white rounded-xl border border-[#DCE2EC] shadow-2xs overflow-hidden flex flex-col"
                >
                  <div className="p-4 space-y-3 flex-1">
                    {/* Encabezado de tarjeta */}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] text-xs font-bold flex items-center justify-center shrink-0">
                          {getInitials(provider.nombre)}
                        </div>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => handleOpenDetail(provider.id)}
                            className="text-sm font-semibold text-[#1D2B4E] hover:underline text-left block truncate cursor-pointer"
                          >
                            {provider.nombre}
                          </button>
                          {provider.razonSocial && (
                            <p className="text-[11px] text-[#686B76] truncate">
                              {provider.razonSocial}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0">{renderStatusBadge(provider.activo)}</div>
                    </div>

                    {/* Badges de clasificación */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {renderTypeBadge(provider.tipo)}
                      {renderPaymentBadge(provider)}
                    </div>

                    {/* Datos clave */}
                    <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#E5E8EE] text-xs">
                      <div className="min-w-0">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                          RUC / ID
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#1D2B4E] tabular-nums block truncate">
                          {provider.identificacion || '---'}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                          Equipos Asociados
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#1D2B4E] tabular-nums block">
                          {equipCount} {equipCount === 1 ? 'equipo' : 'equipos'}
                        </span>
                      </div>

                      <div className="col-span-2 space-y-1">
                        {provider.contacto && (
                          <div className="flex items-center gap-1.5 text-xs text-[#1D2B4E] truncate">
                            <User className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                            <span className="truncate">{provider.contacto}</span>
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#686B76]">
                          {provider.telefono && (
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                              <Phone className="w-3 h-3" />
                              {provider.telefono}
                            </span>
                          )}
                          {provider.email && (
                            <span className="inline-flex items-center gap-1 truncate max-w-full">
                              <Mail className="w-3 h-3 shrink-0" />
                              <span className="truncate">{provider.email}</span>
                            </span>
                          )}
                          {!provider.contacto && !provider.telefono && !provider.email && (
                            <span>Sin datos de contacto registrados</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Pie de acciones táctiles / confirmación inline */}
                  {isConfirming ? (
                    <div className="px-3.5 py-2.5 bg-red-50 border-t border-red-200 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-red-700">
                        {equipCount > 0
                          ? `Tiene ${equipCount} equipo(s). ¿Desactivar?`
                          : '¿Eliminar este proveedor?'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded-lg bg-white text-[#1D2B4E] border border-[#DCE2EC] text-xs font-semibold cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleConfirmDelete(provider)}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          {isDeleting ? 'Procesando...' : 'Confirmar'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-t border-[#E5E8EE] grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenDetail(provider.id)}
                        className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-white hover:bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Detalle
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEdit(provider)}
                        className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-white hover:bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(provider.id)}
                        className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-white hover:bg-red-50 text-red-700 border border-[#DCE2EC] hover:border-red-200 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {equipCount > 0 ? 'Desactivar' : 'Eliminar'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Modal de alta/edición */}
      <ProviderModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={handleModalSuccess}
        providerToEdit={selectedProvider}
      />

      {/* Modal de ficha técnica y maquinaria vinculada */}
      <ProviderDetailModal
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setDetailProviderId(null);
        }}
        providerId={detailProviderId}
      />
    </div>
  );
};
