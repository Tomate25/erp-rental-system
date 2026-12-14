import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  X,
  Building2,
  CheckCircle2,
  ChevronRight,
  RefreshCw,
  Users,
  Wallet,
  FileText,
} from 'lucide-react';
import type { ClienteEstadoCuentaOption } from '../types/cxc.types';
import { cxcApi } from '../services/cxc.api';

interface CxcClientPickerProps {
  clientes: ClienteEstadoCuentaOption[];
  value: string;
  onChange: (clienteId: string, client?: ClienteEstadoCuentaOption) => void;
  placeholder?: string;
  disabled?: boolean;
  allowClear?: boolean;
  defaultFilter?: 'ALL' | 'WITH_BALANCE' | 'WITH_MOVEMENTS';
  title?: string;
  subtitle?: string;
  id?: string;
}

const getInitials = (name: string): string => {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const formatCordobas = (val?: number): string =>
  `C$ ${(Number(val) || 0).toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export const CxcClientPicker: React.FC<CxcClientPickerProps> = ({
  clientes,
  value,
  onChange,
  placeholder = 'Buscar y seleccionar cliente...',
  disabled = false,
  allowClear = false,
  defaultFilter = 'ALL',
  title = 'Seleccionar Cliente',
  subtitle = 'Busca por nombre comercial, razón social o RUC / Cédula',
  id,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'WITH_BALANCE' | 'WITH_MOVEMENTS'>(
    defaultFilter,
  );
  const [remoteClients, setRemoteClients] = useState<ClienteEstadoCuentaOption[] | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const catalog = useMemo(() => {
    const base = remoteClients && remoteClients.length > 0 ? remoteClients : clientes;
    const byId = new Map<string, ClienteEstadoCuentaOption>();
    for (const c of clientes) {
      byId.set(c.id, c);
    }
    for (const c of base) {
      byId.set(c.id, { ...byId.get(c.id), ...c });
    }
    return Array.from(byId.values());
  }, [clientes, remoteClients]);

  const selectedClient = useMemo(
    () => catalog.find((c) => c.id === value) || null,
    [catalog, value],
  );

  const loadRemoteCatalog = async () => {
    setLoadingRemote(true);
    try {
      const list = await cxcApi.getClientesEstadoCuenta();
      if (Array.isArray(list) && list.length > 0) {
        setRemoteClients(list);
      }
    } catch {
      // Mantiene el catálogo recibido por props
    } finally {
      setLoadingRemote(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setSearchTerm('');
    setFilterMode(defaultFilter);
    const hasMetadata = clientes.some(
      (c) => c.saldoPendiente !== undefined || c.totalMovimientos !== undefined,
    );
    if (!hasMetadata || clientes.length === 0) {
      void loadRemoteCatalog();
    }
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [isOpen, defaultFilter]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen]);

  const counts = useMemo(() => {
    const withBalance = catalog.filter((c) => Number(c.saldoPendiente || 0) > 0.01).length;
    const withMovements = catalog.filter((c) => Number(c.totalMovimientos || 0) > 0).length;
    return { total: catalog.length, withBalance, withMovements };
  }, [catalog]);

  const filteredClients = useMemo(() => {
    let list = catalog;
    if (filterMode === 'WITH_BALANCE') {
      list = list.filter((c) => Number(c.saldoPendiente || 0) > 0.01);
    } else if (filterMode === 'WITH_MOVEMENTS') {
      list = list.filter((c) => Number(c.totalMovimientos || 0) > 0);
    }

    const q = searchTerm.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          c.nombre.toLowerCase().includes(q) ||
          String(c.rfc || '')
            .toLowerCase()
            .includes(q) ||
          String(c.condicionPago || '')
            .toLowerCase()
            .includes(q),
      );
    }

    // Ordenar: primero clientes con saldo, luego con movimientos, luego alfabético
    return [...list].sort((a, b) => {
      const sa = Number(a.saldoPendiente || 0);
      const sb = Number(b.saldoPendiente || 0);
      if (sb !== sa) return sb - sa;
      const ma = Number(a.totalMovimientos || 0);
      const mb = Number(b.totalMovimientos || 0);
      if (mb !== ma) return mb - ma;
      return a.nombre.localeCompare(b.nombre, 'es');
    });
  }, [catalog, filterMode, searchTerm]);

  const handleSelect = (client: ClienteEstadoCuentaOption) => {
    onChange(client.id, client);
    setIsOpen(false);
  };

  return (
    <>
      {/* Trigger Interactivo BM Navy/Gold */}
      <div className="relative flex items-center gap-1.5">
        <button
          id={id}
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen(true)}
          className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            selectedClient
              ? 'bg-white border-[#1D2B4E]/35 hover:border-[#1D2B4E] shadow-2xs'
              : 'bg-[#F8FAFC] border-[#DCE2EC] hover:border-[#1D2B4E]/60 hover:bg-white'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {selectedClient ? (
              <>
                <span className="w-7 h-7 rounded-lg bg-[#1D2B4E] text-[#FDC62B] text-[11px] font-bold flex items-center justify-center shrink-0">
                  {getInitials(selectedClient.nombre)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#1D2B4E] truncate">
                    {selectedClient.nombre}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#686B76] truncate">
                    <span className="font-mono">{selectedClient.rfc || 'Sin RUC'}</span>
                    {selectedClient.saldoPendiente !== undefined &&
                      Number(selectedClient.saldoPendiente) > 0 && (
                        <span className="text-amber-700 font-semibold tabular-nums">
                          · Saldo {formatCordobas(selectedClient.saldoPendiente)}
                        </span>
                      )}
                  </div>
                </div>
              </>
            ) : (
              <>
                <span className="w-7 h-7 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] flex items-center justify-center shrink-0">
                  <Search className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-medium text-[#686B76] block truncate">
                    {placeholder}
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] text-[10px] font-semibold tabular-nums">
              <Search className="w-3 h-3" />
              {selectedClient ? 'Cambiar' : `Buscar (${counts.total})`}
            </span>
            <ChevronRight className="w-4 h-4 text-[#686B76]" />
          </div>
        </button>

        {allowClear && selectedClient && !disabled && (
          <button
            type="button"
            onClick={() => onChange('', undefined)}
            title="Limpiar cliente seleccionado"
            aria-label="Limpiar cliente seleccionado"
            className="p-2 rounded-xl border border-[#DCE2EC] bg-white text-[#686B76] hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Modal AJAX Buscador de Clientes */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[60] bg-[#1D2B4E]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false);
          }}
        >
          <div className="bg-white w-full sm:max-w-3xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#DCE2EC] flex flex-col max-h-[88vh] overflow-hidden">
            {/* Header Unificado BM */}
            <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-[#1D2B4E] leading-tight">
                    {title}
                  </h3>
                  <p className="text-xs text-[#686B76] truncate mt-0.5">{subtitle}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadRemoteCatalog()}
                  disabled={loadingRemote}
                  title="Actualizar saldos de clientes"
                  className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingRemote ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Cerrar buscador de clientes"
                  className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Buscador + Filtros rápidos */}
            <div className="px-5 py-3.5 bg-white border-b border-[#E5E8EE] space-y-3 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-[#686B76] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Escribe el nombre del cliente, RUC o cédula..."
                  className="w-full pl-10 pr-9 py-2.5 text-sm bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-[#1D2B4E] font-medium placeholder:text-[#686B76] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFilterMode('ALL')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                      filterMode === 'ALL'
                        ? 'bg-[#1D2B4E] text-white'
                        : 'bg-[#F4F6F9] text-[#4A5568] hover:bg-[#EEF2F8]'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    Todos ({counts.total})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode('WITH_BALANCE')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                      filterMode === 'WITH_BALANCE'
                        ? 'bg-[#1D2B4E] text-white'
                        : 'bg-[#F4F6F9] text-[#4A5568] hover:bg-[#EEF2F8]'
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    Con saldo ({counts.withBalance})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode('WITH_MOVEMENTS')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                      filterMode === 'WITH_MOVEMENTS'
                        ? 'bg-[#1D2B4E] text-white'
                        : 'bg-[#F4F6F9] text-[#4A5568] hover:bg-[#EEF2F8]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Con movimientos ({counts.withMovements})
                  </button>
                </div>

                <span className="text-[11px] font-medium text-[#686B76] tabular-nums">
                  {filteredClients.length} resultado{filteredClients.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            {/* Lista de Resultados */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2 bg-[#F4F6F9]/60 min-h-[260px]">
              {loadingRemote && catalog.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#686B76] font-medium">
                  Cargando clientes y saldos de cartera...
                </div>
              ) : filteredClients.length === 0 ? (
                <div className="py-12 px-4 text-center bg-white rounded-xl border border-[#DCE2EC]">
                  <p className="text-sm font-semibold text-[#1D2B4E]">
                    No se encontraron clientes
                  </p>
                  <p className="text-xs text-[#686B76] mt-1">
                    {filterMode !== 'ALL'
                      ? 'Prueba cambiando el filtro a "Todos" o ajustando tu búsqueda.'
                      : 'Verifica el nombre, RUC o cédula ingresada.'}
                  </p>
                  {filterMode !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setFilterMode('ALL')}
                      className="mt-3 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1D2B4E] text-white hover:bg-[#14203C] cursor-pointer"
                    >
                      Ver todos los clientes ({counts.total})
                    </button>
                  )}
                </div>
              ) : (
                filteredClients.slice(0, 120).map((client) => {
                  const isSelected = client.id === value;
                  const saldo = Number(client.saldoPendiente || 0);
                  const movs = Number(client.totalMovimientos || 0);
                  return (
                    <button
                      key={client.id}
                      type="button"
                      onClick={() => handleSelect(client)}
                      className={`w-full p-3.5 rounded-xl border text-left transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer ${
                        isSelected
                          ? 'bg-[#EEF2F8] border-[#1D2B4E] shadow-xs'
                          : 'bg-white border-[#DCE2EC] hover:border-[#1D2B4E]/50 hover:shadow-2xs'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                            isSelected
                              ? 'bg-[#1D2B4E] text-[#FDC62B]'
                              : 'bg-[#F4F6F9] text-[#1D2B4E] border border-[#DCE2EC]'
                          }`}
                        >
                          {getInitials(client.nombre)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs sm:text-sm font-semibold text-[#1D2B4E] truncate">
                              {client.nombre}
                            </span>
                            {isSelected && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-[#686B76]">
                            <span className="font-mono">{client.rfc || 'Sin RUC'}</span>
                            {client.condicionPago && (
                              <span className="px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#DCE2EC] text-[#4A5568] text-[10px] font-semibold">
                                {client.condicionPago}
                              </span>
                            )}
                            {movs > 0 && (
                              <span className="tabular-nums text-[#686B76]">
                                · {movs} mov.
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 pl-12 sm:pl-0 shrink-0">
                        <div className="text-left sm:text-right">
                          <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#686B76]">
                            Saldo pendiente
                          </span>
                          <span
                            className={`text-xs sm:text-sm font-bold tabular-nums ${
                              saldo > 0.01 ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatCordobas(saldo)}
                          </span>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                            isSelected
                              ? 'bg-[#1D2B4E] text-[#FDC62B]'
                              : 'bg-[#F4F6F9] text-[#1D2B4E]'
                          }`}
                        >
                          {isSelected ? 'Seleccionado' : 'Elegir'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
              {filteredClients.length > 120 && (
                <p className="text-center text-[11px] text-[#686B76] py-2">
                  Mostrando los primeros 120 clientes. Escribe en el buscador para filtrar entre los{' '}
                  {filteredClients.length} resultados.
                </p>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#E5E8EE] flex items-center justify-between text-xs text-[#686B76] shrink-0">
              <span>Haz clic en un cliente para seleccionarlo · Esc para cerrar</span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-[#DCE2EC] bg-white text-[#1D2B4E] font-semibold hover:bg-[#EEF2F8] cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
