import React, { useState, useEffect } from 'react';
import {
  X,
  Building2,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  Truck,
  Package,
  Wrench,
  Layers,
  User,
  FileText,
  AlertCircle,
} from 'lucide-react';
import type { Provider, TipoProveedor } from '../types/provider.types';
import { getProviderById } from '../services/providers.api';
import { formatCurrency } from '../../../shared/utils/formatters';

interface ProviderDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  providerId: string | null;
}

const getInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const getTypeMeta = (tipo?: TipoProveedor) => {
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

const getEquipmentStatusStyle = (estado?: string) => {
  switch (estado) {
    case 'DISPONIBLE':
      return {
        badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dot: 'bg-emerald-500',
      };
    case 'ALQUILADO':
    case 'DESPACHADO':
      return {
        badge: 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]',
        dot: 'bg-[#1D2B4E]',
      };
    case 'MANTENIMIENTO':
    case 'RESERVADO':
      return {
        badge: 'bg-amber-50 text-amber-800 border-amber-200',
        dot: 'bg-amber-500',
      };
    default:
      return {
        badge: 'bg-[#F8FAFC] text-[#686B76] border-[#DCE2EC]',
        dot: 'bg-[#94A3B8]',
      };
  }
};

export const ProviderDetailModal: React.FC<ProviderDetailModalProps> = ({
  isOpen,
  onClose,
  providerId,
}) => {
  const [provider, setProvider] = useState<Provider | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'EQUIPOS' | 'INSUMOS'>('EQUIPOS');

  useEffect(() => {
    if (isOpen && providerId) {
      setLoading(true);
      getProviderById(providerId)
        .then((data) => {
          setProvider(data);
          if (data.tipo === 'INSUMOS_Y_REPUESTOS') {
            setActiveTab('INSUMOS');
          } else {
            setActiveTab('EQUIPOS');
          }
        })
        .catch((err) => {
          console.error('Error cargando detalle del proveedor:', err);
          setProvider(null);
        })
        .finally(() => setLoading(false));
    } else {
      setProvider(null);
    }
  }, [isOpen, providerId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const equipos = provider?.equipos || [];
  const insumos = (provider as any)?.insumos || [];
  const typeMeta = getTypeMeta(provider?.tipo);
  const TypeIcon = typeMeta.icon;
  const isCredit = provider?.condicionPago === 'CREDITO';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1D2B4E]/50 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="provider-detail-title"
    >
      <div className="bg-white w-full sm:max-w-4xl rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header unificado BM */}
        <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-start sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center font-bold text-sm shrink-0">
              {provider ? getInitials(provider.nombre) : <Building2 className="w-5 h-5" />}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="provider-detail-title"
                  className="text-sm sm:text-base font-bold text-[#1D2B4E] truncate"
                >
                  {provider?.nombre || (loading ? 'Cargando proveedor...' : 'Ficha de Proveedor')}
                </h2>
                {provider && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      provider.activo
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-[#F8FAFC] text-[#686B76] border-[#DCE2EC]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        provider.activo ? 'bg-emerald-500' : 'bg-[#94A3B8]'
                      }`}
                      aria-hidden="true"
                    />
                    {provider.activo ? 'Activo' : 'Inactivo'}
                  </span>
                )}
              </div>

              {provider && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#686B76]">
                  {provider.razonSocial && (
                    <span className="truncate max-w-[240px] sm:max-w-xs">
                      {provider.razonSocial}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${typeMeta.badgeClass}`}
                  >
                    <TypeIcon className={`w-3 h-3 ${typeMeta.iconClass}`} />
                    {typeMeta.label}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border tabular-nums ${
                      isCredit
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-white text-[#1D2B4E] border-[#DCE2EC]'
                    }`}
                  >
                    <CreditCard
                      className={`w-3 h-3 ${isCredit ? 'text-amber-700' : 'text-[#686B76]'}`}
                    />
                    {isCredit
                      ? `CRÉDITO ${provider.plazoCreditoDias ? `${provider.plazoCreditoDias}d` : ''}`
                      : 'CONTADO'}
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            onClick={onClose}
            type="button"
            aria-label="Cerrar ficha de proveedor"
            className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cuerpo scrollable */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-7 h-7 mx-auto border-2 border-[#DCE2EC] border-t-[#1D2B4E] rounded-full animate-spin" />
              <p className="text-xs font-medium text-[#686B76]">
                Cargando ficha técnica y catálogo suministrado...
              </p>
            </div>
          ) : !provider ? (
            <div className="py-12 px-4 text-center space-y-2.5">
              <div className="w-10 h-10 mx-auto rounded-xl bg-red-50 border border-red-200 flex items-center justify-center text-red-600">
                <AlertCircle className="w-5 h-5" />
              </div>
              <p className="text-xs sm:text-sm font-semibold text-red-700">
                No se pudo obtener la información del proveedor seleccionado.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Tarjetas compactas de datos fiscales y contacto */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="bg-[#F8FAFC] rounded-xl border border-[#E5E8EE] p-3.5 space-y-2.5">
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                      Identificación Fiscal
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#1D2B4E] tabular-nums block mt-0.5">
                      {provider.identificacion || 'No registrada'}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[#E5E8EE]">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                      Contacto Directo
                    </span>
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#1D2B4E] mt-0.5">
                      <User className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                      <span className="truncate">{provider.contacto || 'No especificado'}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-[#F8FAFC] rounded-xl border border-[#E5E8EE] p-3.5 space-y-2.5">
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                      Teléfono / Móvil
                    </span>
                    <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-[#1D2B4E] tabular-nums mt-0.5">
                      <Phone className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                      <span className="truncate">{provider.telefono || 'Sin teléfono'}</span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[#E5E8EE]">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                      Correo Electrónico
                    </span>
                    <div className="flex items-center gap-1.5 text-xs text-[#1D2B4E] mt-0.5 min-w-0">
                      <Mail className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                      <span className="truncate">{provider.email || 'Sin correo'}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-[#F8FAFC] rounded-xl border border-[#E5E8EE] p-3.5 space-y-2.5 sm:col-span-2 lg:col-span-1">
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                      Condición Comercial
                    </span>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D2B4E] tabular-nums mt-0.5">
                      <CreditCard className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0" />
                      <span>{provider.condicionPago || 'CONTADO'}</span>
                      {provider.condicionPago === 'CREDITO' && (
                        <span className="text-[11px] font-normal text-[#686B76]">
                          ({provider.plazoCreditoDias || 0} días plazo)
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[#E5E8EE]">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                      Dirección Física
                    </span>
                    <div className="flex items-start gap-1.5 text-xs text-[#686B76] mt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-[#686B76] shrink-0 mt-0.5" />
                      <span className="leading-snug">
                        {provider.direccion || 'Sin dirección registrada'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Notas de negociación */}
              {provider.notas && (
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E5E8EE] text-xs text-[#4A5568]">
                  <FileText className="w-4 h-4 text-[#1D2B4E] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-[#1D2B4E]">Notas de negociación: </span>
                    <span>{provider.notas}</span>
                  </div>
                </div>
              )}

              {/* Pestañas de catálogo vinculado */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 border-b border-[#E5E8EE] overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setActiveTab('EQUIPOS')}
                    className={`pb-2.5 px-1 text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-2 border-b-2 whitespace-nowrap ${
                      activeTab === 'EQUIPOS'
                        ? 'border-[#1D2B4E] text-[#1D2B4E]'
                        : 'border-transparent text-[#686B76] hover:text-[#1D2B4E]'
                    }`}
                  >
                    <Truck className="w-4 h-4" />
                    <span>Maquinaria Externa</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                        activeTab === 'EQUIPOS'
                          ? 'bg-[#1D2B4E] text-[#FDC62B]'
                          : 'bg-[#EEF2F8] text-[#686B76]'
                      }`}
                    >
                      {equipos.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('INSUMOS')}
                    className={`pb-2.5 px-1 text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-2 border-b-2 whitespace-nowrap ${
                      activeTab === 'INSUMOS'
                        ? 'border-[#1D2B4E] text-[#1D2B4E]'
                        : 'border-transparent text-[#686B76] hover:text-[#1D2B4E]'
                    }`}
                  >
                    <Package className="w-4 h-4" />
                    <span>Insumos y Consumibles</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                        activeTab === 'INSUMOS'
                          ? 'bg-[#1D2B4E] text-[#FDC62B]'
                          : 'bg-[#EEF2F8] text-[#686B76]'
                      }`}
                    >
                      {insumos.length}
                    </span>
                  </button>
                </div>

                {/* Pestaña Equipos */}
                {activeTab === 'EQUIPOS' && (
                  <div className="border border-[#DCE2EC] rounded-xl overflow-hidden bg-white">
                    {equipos.length === 0 ? (
                      <div className="p-8 text-center space-y-1.5">
                        <div className="w-9 h-9 mx-auto rounded-xl bg-[#EEF2F8] flex items-center justify-center text-[#1D2B4E]">
                          <Truck className="w-4 h-4" />
                        </div>
                        <p className="text-xs font-semibold text-[#1D2B4E]">
                          Sin maquinaria asignada
                        </p>
                        <p className="text-[11px] text-[#686B76]">
                          No hay equipos en inventario vinculados con este proveedor actualmente.
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Tabla desktop */}
                        <div className="hidden md:block overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                                <th scope="col" className="py-2.5 px-4">
                                  Código
                                </th>
                                <th scope="col" className="py-2.5 px-3">
                                  Modelo / Maquinaria
                                </th>
                                <th scope="col" className="py-2.5 px-3">
                                  N° Serie
                                </th>
                                <th scope="col" className="py-2.5 px-3 text-right">
                                  Costo a BM (C$)
                                </th>
                                <th scope="col" className="py-2.5 px-4 text-center">
                                  Estado Operativo
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E5E8EE]">
                              {equipos.map((eq: any) => {
                                const st = getEquipmentStatusStyle(eq.estado);
                                return (
                                  <tr
                                    key={eq.id}
                                    className="hover:bg-[#F8FAFC] transition-colors"
                                  >
                                    <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-[#1D2B4E] whitespace-nowrap">
                                      {eq.codigo || 'S/C'}
                                    </td>
                                    <td className="py-2.5 px-3 font-semibold text-[#1D2B4E]">
                                      {eq.modelo}
                                    </td>
                                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#686B76] tabular-nums">
                                      {eq.numeroSerie || '---'}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                                      {eq.precioProveedor != null
                                        ? formatCurrency(Number(eq.precioProveedor))
                                        : '---'}
                                    </td>
                                    <td className="py-2.5 px-4 text-center whitespace-nowrap">
                                      <span
                                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${st.badge}`}
                                      >
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full ${st.dot}`}
                                          aria-hidden="true"
                                        />
                                        {eq.estado}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Tarjetas móvil */}
                        <div className="md:hidden divide-y divide-[#E5E8EE]">
                          {equipos.map((eq: any) => {
                            const st = getEquipmentStatusStyle(eq.estado);
                            return (
                              <div key={eq.id} className="p-3.5 space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <span className="font-mono text-[11px] font-semibold text-[#686B76] block">
                                      {eq.codigo || 'S/C'}
                                    </span>
                                    <p className="text-xs font-semibold text-[#1D2B4E] truncate">
                                      {eq.modelo}
                                    </p>
                                  </div>
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border shrink-0 ${st.badge}`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${st.dot}`}
                                      aria-hidden="true"
                                    />
                                    {eq.estado}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#F4F6F9]">
                                  <span className="text-[#686B76] font-mono tabular-nums">
                                    Serie: {eq.numeroSerie || '---'}
                                  </span>
                                  <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums">
                                    {eq.precioProveedor != null
                                      ? formatCurrency(Number(eq.precioProveedor))
                                      : '---'}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Pestaña Insumos */}
                {activeTab === 'INSUMOS' && (
                  <div className="border border-[#DCE2EC] rounded-xl overflow-hidden bg-white">
                    {insumos.length === 0 ? (
                      <div className="p-8 text-center space-y-1.5">
                        <div className="w-9 h-9 mx-auto rounded-xl bg-[#EEF2F8] flex items-center justify-center text-[#1D2B4E]">
                          <Package className="w-4 h-4" />
                        </div>
                        <p className="text-xs font-semibold text-[#1D2B4E]">
                          Sin insumos registrados
                        </p>
                        <p className="text-[11px] text-[#686B76]">
                          No hay consumibles o lubricantes de bodega asociados a este proveedor.
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Tabla desktop */}
                        <div className="hidden md:block overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                                <th scope="col" className="py-2.5 px-4">
                                  Código
                                </th>
                                <th scope="col" className="py-2.5 px-3">
                                  Insumo
                                </th>
                                <th scope="col" className="py-2.5 px-3">
                                  Categoría
                                </th>
                                <th scope="col" className="py-2.5 px-3 text-right">
                                  Existencia Bodega
                                </th>
                                <th scope="col" className="py-2.5 px-4 text-right">
                                  Último Costo (C$)
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E5E8EE]">
                              {insumos.map((ins: any) => (
                                <tr
                                  key={ins.id}
                                  className="hover:bg-[#F8FAFC] transition-colors"
                                >
                                  <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-[#1D2B4E] whitespace-nowrap">
                                    {ins.codigo || 'S/C'}
                                  </td>
                                  <td className="py-2.5 px-3 font-semibold text-[#1D2B4E]">
                                    {ins.nombre}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className="px-2 py-0.5 bg-[#EEF2F8] text-[#1D2B4E] rounded-md text-[10px] font-semibold border border-[#DCE2EC]">
                                      {ins.categoria}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                                    {Number(ins.stockActual)} {ins.unidadMedida}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#1D2B4E] tabular-nums whitespace-nowrap">
                                    {formatCurrency(Number(ins.costoUnitario))}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Tarjetas móvil */}
                        <div className="md:hidden divide-y divide-[#E5E8EE]">
                          {insumos.map((ins: any) => (
                            <div key={ins.id} className="p-3.5 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="font-mono text-[11px] font-semibold text-[#686B76] block">
                                    {ins.codigo || 'S/C'}
                                  </span>
                                  <p className="text-xs font-semibold text-[#1D2B4E] truncate">
                                    {ins.nombre}
                                  </p>
                                </div>
                                <span className="px-2 py-0.5 bg-[#EEF2F8] text-[#1D2B4E] rounded-md text-[10px] font-semibold border border-[#DCE2EC] shrink-0">
                                  {ins.categoria}
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#F4F6F9]">
                                <span className="text-[#686B76] font-mono tabular-nums">
                                  Stock: {Number(ins.stockActual)} {ins.unidadMedida}
                                </span>
                                <span className="font-mono font-semibold text-[#1D2B4E] tabular-nums">
                                  {formatCurrency(Number(ins.costoUnitario))}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer fijo */}
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#1D2B4E] bg-white hover:bg-[#F4F6F9] border border-[#DCE2EC] rounded-xl transition-colors cursor-pointer"
          >
            Cerrar Ficha
          </button>
        </div>
      </div>
    </div>
  );
};
