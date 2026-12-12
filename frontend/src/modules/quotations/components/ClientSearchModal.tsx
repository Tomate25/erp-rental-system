import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { getClients } from '../../clients/services/clients.api';
import type { Client } from '../../clients/types/client.types';
import {
  Search,
  X,
  UserCheck,
  Users,
  Phone,
  Mail,
  FileText,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { getStoredUser } from '../../../shared/utils/auth-storage';

interface ClientSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (client: Client) => void;
}

const getInitials = (name?: string | null): string => {
  if (!name) return 'CL';
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const getPrimaryPhone = (client: Client): string | null => {
  return (
    client.telefono ||
    client.telClaro ||
    client.telMovistar ||
    client.telConvencional ||
    client.whatsappNumero ||
    null
  );
};

const getAdvisorName = (client: Client): string | null => {
  if (client.vendedor && client.vendedor.trim()) return client.vendedor.trim();
  if (client.vendedorAsignado) {
    const full = `${client.vendedorAsignado.nombre || ''} ${client.vendedorAsignado.apellido || ''}`.trim();
    if (full) return full;
  }
  return null;
};

export const ClientSearchModal: React.FC<ClientSearchModalProps> = ({ isOpen, onClose, onSelect }) => {
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const currentUser = useMemo(() => getStoredUser<any>(), []);

  const userRoles: string[] = useMemo(() => {
    return (currentUser?.roles || []).map((r: any) => {
      const val = typeof r === 'string' ? r : r?.nombre || r?.rol?.nombre || '';
      return String(val).toUpperCase();
    });
  }, [currentUser]);

  const isAdminOrManager = userRoles.includes('ADMIN') || userRoles.includes('GERENTE');
  const isAdvisor = userRoles.includes('COMERCIAL') || userRoles.includes('VENDEDOR');

  const [filterScope, setFilterScope] = useState<'MY_CLIENTS' | 'ALL'>('ALL');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      setFilterScope(isAdvisor && !isAdminOrManager ? 'MY_CLIENTS' : 'ALL');
      const load = async () => {
        setIsLoading(true);
        try {
          const data = await getClients();
          setClients(data);
        } catch (e) {
          console.error('Error al cargar clientes en modal:', e);
        } finally {
          setIsLoading(false);
        }
      };
      load();
      setSearch('');
    }
  }, [isOpen, isAdvisor, isAdminOrManager]);

  const isClientAssignedToUser = useCallback(
    (c: Client): boolean => {
      if (!currentUser?.id) return false;
      if (c.vendedorId && c.vendedorId === currentUser.id) return true;
      if (c.vendedorAsignado?.id && c.vendedorAsignado.id === currentUser.id) return true;

      const userName = `${currentUser.nombre || ''} ${currentUser.apellido || ''}`.trim().toLowerCase();
      const clientVendedor = (c.vendedor || '').trim().toLowerCase();
      if (userName && clientVendedor && (clientVendedor.includes(userName) || userName.includes(clientVendedor))) {
        return true;
      }
      return false;
    },
    [currentUser]
  );

  const myClientsCount = useMemo(() => {
    return clients.filter(isClientAssignedToUser).length;
  }, [clients, isClientAssignedToUser]);

  const scopedClients = useMemo(() => {
    if (filterScope === 'MY_CLIENTS') {
      return clients.filter(isClientAssignedToUser);
    }
    return clients;
  }, [clients, filterScope, isClientAssignedToUser]);

  const filtered = useMemo(() => {
    const s = search.toLowerCase().trim();
    if (!s) return scopedClients;

    return scopedClients.filter((c) => {
      const advisor = getAdvisorName(c)?.toLowerCase() || '';
      return (
        c.nombre.toLowerCase().includes(s) ||
        (c.razonSocial && c.razonSocial.toLowerCase().includes(s)) ||
        (c.numeroCliente && c.numeroCliente.toLowerCase().includes(s)) ||
        (c.rfc && c.rfc.toLowerCase().includes(s)) ||
        (c.cedula && c.cedula.toLowerCase().includes(s)) ||
        advisor.includes(s) ||
        (c.telefono && c.telefono.toLowerCase().includes(s)) ||
        (c.telMovistar && c.telMovistar.toLowerCase().includes(s)) ||
        (c.telClaro && c.telClaro.toLowerCase().includes(s)) ||
        (c.telConvencional && c.telConvencional.toLowerCase().includes(s)) ||
        (c.emailFacturacion && c.emailFacturacion.toLowerCase().includes(s))
      );
    });
  }, [scopedClients, search]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-search-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="bg-white w-full max-w-3xl rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-2xl overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[88vh]">
        {/* Header Unificado */}
        <div className="bg-[#F8FAFC] border-b border-[#E5E8EE] px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="client-search-modal-title"
                className="text-base sm:text-lg font-bold text-[#1D2B4E] tracking-tight truncate"
              >
                Buscar Cliente para Cotización
              </h3>
              <p className="text-xs text-[#686B76] mt-0.5">
                Selecciona un socio comercial de tu cartera o del directorio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador de clientes"
            title="Cerrar (Esc)"
            className="p-1.5 rounded-xl text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Ámbito y Buscador */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#E5E8EE] bg-white space-y-3 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="inline-flex items-center p-1 rounded-xl bg-[#F4F6F9] border border-[#DCE2EC] w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setFilterScope('MY_CLIENTS')}
                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  filterScope === 'MY_CLIENTS'
                    ? 'bg-[#1D2B4E] text-white shadow-2xs'
                    : 'text-[#686B76] hover:text-[#1D2B4E]'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Mis Clientes</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                    filterScope === 'MY_CLIENTS'
                      ? 'bg-white/15 text-[#FDC62B]'
                      : 'bg-[#EEF2F8] text-[#1D2B4E]'
                  }`}
                >
                  {myClientsCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setFilterScope('ALL')}
                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  filterScope === 'ALL'
                    ? 'bg-[#1D2B4E] text-white shadow-2xs'
                    : 'text-[#686B76] hover:text-[#1D2B4E]'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Todos los Clientes</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                    filterScope === 'ALL'
                      ? 'bg-white/15 text-[#FDC62B]'
                      : 'bg-[#EEF2F8] text-[#1D2B4E]'
                  }`}
                >
                  {clients.length}
                </span>
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#686B76] pointer-events-none" />
            <input
              type="text"
              autoFocus
              placeholder="Buscar por nombre, #cliente, RUC, cédula, teléfono, correo o asesor..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-9 py-2.5 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-xs sm:text-sm text-[#1D2B4E] placeholder-[#686B76] focus:bg-white focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpiar búsqueda"
                title="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Listado de Clientes */}
        <div className="overflow-y-auto flex-1 p-3 sm:p-4 bg-[#F4F6F9]">
          {isLoading ? (
            <div className="p-12 text-center flex flex-col items-center justify-center gap-2.5 text-xs text-[#686B76]">
              <Loader2 className="w-5 h-5 text-[#1D2B4E] animate-spin" />
              <span>Consultando directorio de clientes...</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center rounded-xl border border-dashed border-[#DCE2EC] bg-white space-y-2.5">
              <div className="w-10 h-10 mx-auto rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] flex items-center justify-center text-[#1D2B4E]">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#1D2B4E]">
                  No se encontraron clientes
                </p>
                <p className="text-xs text-[#686B76] mt-0.5">
                  {search
                    ? `Sin coincidencias para "${search.trim()}".`
                    : 'No hay clientes asignados en esta vista.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#1D2B4E] bg-[#EEF2F8] hover:bg-[#DCE2EC] transition-colors cursor-pointer"
                  >
                    Limpiar búsqueda
                  </button>
                )}
                {filterScope === 'MY_CLIENTS' && (
                  <button
                    type="button"
                    onClick={() => setFilterScope('ALL')}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#1D2B4E] hover:bg-[#14203C] transition-colors cursor-pointer tabular-nums"
                  >
                    Ver Directorio Completo ({clients.length})
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map((c) => {
                const phone = getPrimaryPhone(c);
                const advisor = getAdvisorName(c);
                const condicion = c.condicionPago?.trim();
                const isContado = condicion ? condicion.toUpperCase().includes('CONTADO') : false;

                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelect(c);
                      onClose();
                    }}
                    className="w-full text-left p-3.5 rounded-xl bg-white border border-[#DCE2EC] hover:border-[#1D2B4E] hover:bg-[#F8FAFC] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 group cursor-pointer"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] text-[#1D2B4E] font-bold text-xs flex items-center justify-center shrink-0 uppercase">
                        {getInitials(c.nombre)}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        {/* Línea 1: Nombre + #Cliente + Condición de pago */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-sm text-[#1D2B4E] group-hover:text-[#14203C] leading-snug">
                            {c.nombre}
                          </span>
                          {c.numeroCliente && (
                            <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] tabular-nums">
                              #{c.numeroCliente}
                            </span>
                          )}
                          {condicion && (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border uppercase tracking-wide ${
                                isContado
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                              }`}
                            >
                              {condicion}
                            </span>
                          )}
                        </div>

                        {/* Línea 2: Metadatos limpios */}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#686B76]">
                          {(c.rfc || c.cedula) && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <FileText className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                              <span>
                                {c.rfc ? `RUC: ${c.rfc}` : `Cédula: ${c.cedula}`}
                              </span>
                            </span>
                          )}
                          {c.rfc && c.cedula && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <span>Cédula: {c.cedula}</span>
                            </span>
                          )}
                          {phone && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Phone className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                              <span>{phone}</span>
                            </span>
                          )}
                          {c.emailFacturacion && (
                            <span className="inline-flex items-center gap-1 min-w-0 max-w-[220px]">
                              <Mail className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                              <span className="truncate">{c.emailFacturacion}</span>
                            </span>
                          )}
                          {advisor && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#F8FAFC] border border-[#E5E8EE] text-[#1D2B4E] text-[11px] font-medium">
                              <UserCheck className="w-3 h-3 text-[#686B76] shrink-0" />
                              <span>{advisor}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Botón Seleccionar */}
                    <div className="flex items-center justify-end sm:shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#E5E8EE]">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC] group-hover:bg-[#1D2B4E] group-hover:text-white group-hover:border-[#1D2B4E] transition-colors shrink-0">
                        <span>Seleccionar</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Discreto */}
        <div className="px-4 sm:px-6 py-3 border-t border-[#E5E8EE] bg-[#F8FAFC] flex items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-[#686B76] tabular-nums">
            Mostrando <span className="font-semibold text-[#1D2B4E]">{filtered.length}</span> de{' '}
            <span className="font-semibold text-[#1D2B4E]">{scopedClients.length}</span> clientes
          </p>
          <button
            type="button"
            onClick={onClose}
            className="btn-precision-outline !py-2 !px-4 !text-xs cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
